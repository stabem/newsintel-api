import cron from 'node-cron';
import { config } from '../config';
import { generateBriefing } from '../services/briefingEngine';
import { syncProfile } from '../services/profileProvider';
import { logger as pinoLogger } from '../lib/logger';
import { captureException } from '../lib/sentry';

type Logger = Pick<Console, 'log' | 'warn' | 'error'>;
type SchedulerStopHandle = { stop: () => void };
type CronScheduleFn = (expr: string, task: () => void | Promise<void>) => SchedulerStopHandle;
type IntervalScheduleFn = (ms: number, task: () => void | Promise<void>) => SchedulerStopHandle;
type SleepFn = (ms: number) => Promise<void>;

type SchedulerDeps = {
  scheduleCron: CronScheduleFn;
  scheduleInterval: IntervalScheduleFn;
  sleep: SleepFn;
  logger: Logger;
};

type JobRuntimeOptions = {
  retries: {
    maxAttempts: number;
    initialBackoffMs: number;
    maxBackoffMs: number;
    multiplier: number;
  };
};

type JobDefinition = {
  name: 'daily-sync' | 'briefing-prewarm';
  cronExpr: string;
  intervalMs: number;
  run: () => Promise<void>;
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultCronSchedule(expr: string, task: () => void | Promise<void>): SchedulerStopHandle {
  const job = cron.schedule(expr, task);
  return { stop: () => job.stop() };
}

function defaultIntervalSchedule(ms: number, task: () => void | Promise<void>): SchedulerStopHandle {
  const handle = setInterval(() => {
    void task();
  }, ms);
  return { stop: () => clearInterval(handle) };
}

async function runWithRetry(
  jobName: JobDefinition['name'],
  run: () => Promise<void>,
  deps: SchedulerDeps,
  options: JobRuntimeOptions,
): Promise<void> {
  const maxAttempts = Math.max(1, options.retries.maxAttempts);
  let attempt = 1;

  while (attempt <= maxAttempts) {
    deps.logger.log(`[scheduler] job=${jobName} status=attempt attempt=${attempt}/${maxAttempts}`);

    try {
      await run();
      deps.logger.log(`[scheduler] job=${jobName} status=success attempt=${attempt}/${maxAttempts}`);
      return;
    } catch (err) {
      deps.logger.error(`[scheduler] job=${jobName} status=failed attempt=${attempt}/${maxAttempts}`, err);

      if (attempt >= maxAttempts) {
        deps.logger.error(`[scheduler] job=${jobName} status=exhausted attempts=${maxAttempts}`);
        captureException(err, { component: 'scheduler', job: jobName, attempts: String(maxAttempts) });
        return;
      }

      const backoffMs = Math.min(
        options.retries.maxBackoffMs,
        Math.round(options.retries.initialBackoffMs * options.retries.multiplier ** (attempt - 1)),
      );
      deps.logger.warn(`[scheduler] job=${jobName} status=retrying next_in_ms=${backoffMs}`);
      await deps.sleep(backoffMs);
      attempt += 1;
    }
  }
}

export function createSchedulerRuntime(
  definitions: JobDefinition[],
  deps?: Partial<SchedulerDeps>,
  runtimeOptions?: Partial<JobRuntimeOptions>,
) {
  const resolvedDeps: SchedulerDeps = {
    scheduleCron: deps?.scheduleCron || defaultCronSchedule,
    scheduleInterval: deps?.scheduleInterval || defaultIntervalSchedule,
    sleep: deps?.sleep || defaultSleep,
    logger: deps?.logger || console,
  };

  const options: JobRuntimeOptions = {
    retries: {
      maxAttempts: runtimeOptions?.retries?.maxAttempts || config.schedulerRetryMaxAttempts,
      initialBackoffMs: runtimeOptions?.retries?.initialBackoffMs || config.schedulerRetryInitialBackoffMs,
      maxBackoffMs: runtimeOptions?.retries?.maxBackoffMs || config.schedulerRetryMaxBackoffMs,
      multiplier: runtimeOptions?.retries?.multiplier || config.schedulerRetryBackoffMultiplier,
    },
  };

  const runningLocks = new Set<string>();
  const stopHandles: SchedulerStopHandle[] = [];

  const runJob = async (definition: JobDefinition): Promise<void> => {
    if (runningLocks.has(definition.name)) {
      resolvedDeps.logger.warn(`[scheduler] job=${definition.name} status=skipped reason=already_running`);
      return;
    }

    runningLocks.add(definition.name);
    try {
      await runWithRetry(definition.name, definition.run, resolvedDeps, options);
    } finally {
      runningLocks.delete(definition.name);
    }
  };

  const start = () => {
    for (const definition of definitions) {
      const usingInterval = definition.intervalMs > 0;
      if (usingInterval) {
        stopHandles.push(
          resolvedDeps.scheduleInterval(definition.intervalMs, () => runJob(definition)),
        );
        resolvedDeps.logger.log(
          `[scheduler] job=${definition.name} schedule=interval interval_ms=${definition.intervalMs}`,
        );
      } else {
        stopHandles.push(
          resolvedDeps.scheduleCron(definition.cronExpr, () => runJob(definition)),
        );
        resolvedDeps.logger.log(
          `[scheduler] job=${definition.name} schedule=cron expression="${definition.cronExpr}"`,
        );
      }
    }
  };

  const stop = () => {
    for (const handle of stopHandles.splice(0, stopHandles.length)) {
      handle.stop();
    }
  };

  return { start, stop, runJob };
}

let started = false;
let stopCurrent: (() => void) | null = null;

export function startSchedulers() {
  if (started) return;
  started = true;

  if (!config.schedulerEnabled) {
    pinoLogger.info({ component: 'scheduler' }, 'scheduler disabled');
    return;
  }

  const runtime = createSchedulerRuntime([
    {
      name: 'daily-sync',
      cronExpr: config.schedulerSyncDailyCron,
      intervalMs: config.schedulerSyncDailyIntervalMs,
      run: async () => {
        await syncProfile(config.schedulerSyncDailyUserKey, {
          mode: 'manual',
          free_text: config.schedulerSyncDailyFreeText,
        });
      },
    },
    {
      name: 'briefing-prewarm',
      cronExpr: config.schedulerBriefingPrewarmCron,
      intervalMs: config.schedulerBriefingPrewarmIntervalMs,
      run: async () => {
        await generateBriefing(
          {
            topics: config.schedulerBriefingPrewarmTopics,
            format: 'digest',
          },
          {
            workspaceId: config.schedulerBriefingPrewarmWorkspaceId,
            userKey: config.schedulerBriefingPrewarmUserKey,
            forceAgentFormat: true,
          },
        );
      },
    },
  ]);

  runtime.start();
  stopCurrent = runtime.stop;
}

export function stopSchedulers() {
  stopCurrent?.();
  stopCurrent = null;
  started = false;
}

export function stopSchedulersForTests() {
  stopSchedulers();
}
