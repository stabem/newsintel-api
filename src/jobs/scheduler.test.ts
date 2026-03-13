import test from 'node:test';
import assert from 'node:assert/strict';
import { createSchedulerRuntime } from './scheduler';

test('scheduler registers jobs and triggers interval handlers', async () => {
  const intervalTasks: Array<() => void | Promise<void>> = [];
  const cronTasks: Array<() => void | Promise<void>> = [];
  let syncRuns = 0;
  let prewarmRuns = 0;

  const runtime = createSchedulerRuntime(
    [
      {
        name: 'daily-sync',
        intervalMs: 1_000,
        cronExpr: '0 7 * * *',
        run: async () => {
          syncRuns += 1;
        },
      },
      {
        name: 'briefing-prewarm',
        intervalMs: 0,
        cronExpr: '30 7 * * *',
        run: async () => {
          prewarmRuns += 1;
        },
      },
    ],
    {
      scheduleInterval: (_ms, task) => {
        intervalTasks.push(task);
        return { stop: () => undefined };
      },
      scheduleCron: (_expr, task) => {
        cronTasks.push(task);
        return { stop: () => undefined };
      },
      sleep: async () => undefined,
      logger: { log: () => undefined, warn: () => undefined, error: () => undefined },
    },
  );

  runtime.start();
  assert.equal(intervalTasks.length, 1);
  assert.equal(cronTasks.length, 1);

  await intervalTasks[0]();
  await cronTasks[0]();

  assert.equal(syncRuns, 1);
  assert.equal(prewarmRuns, 1);
});

test('scheduler retries failed jobs and succeeds on later attempt', async () => {
  let attempts = 0;
  const sleepCalls: number[] = [];
  const logs: string[] = [];

  const runtime = createSchedulerRuntime(
    [
      {
        name: 'daily-sync',
        intervalMs: 0,
        cronExpr: '* * * * *',
        run: async () => {
          attempts += 1;
          if (attempts < 2) {
            throw new Error('transient_fail');
          }
        },
      },
    ],
    {
      scheduleCron: (_expr, _task) => ({ stop: () => undefined }),
      scheduleInterval: (_ms, _task) => ({ stop: () => undefined }),
      sleep: async (ms) => {
        sleepCalls.push(ms);
      },
      logger: {
        log: (msg) => logs.push(msg),
        warn: (msg) => logs.push(msg),
        error: (msg) => logs.push(msg),
      },
    },
    {
      retries: {
        maxAttempts: 3,
        initialBackoffMs: 10,
        maxBackoffMs: 100,
        multiplier: 2,
      },
    },
  );

  await runtime.runJob({
    name: 'daily-sync',
    intervalMs: 0,
    cronExpr: '* * * * *',
    run: async () => {
      attempts += 1;
      if (attempts < 2) throw new Error('transient_fail');
    },
  });

  assert.equal(attempts, 2);
  assert.deepEqual(sleepCalls, [10]);
  assert.ok(logs.some((line) => line.includes('status=retrying')));
  assert.ok(logs.some((line) => line.includes('status=success')));
});

test('scheduler skips duplicate concurrent execution for same job', async () => {
  let runs = 0;
  let release: (() => void) | null = null;
  const warnings: string[] = [];

  const runtime = createSchedulerRuntime(
    [
      {
        name: 'daily-sync',
        intervalMs: 0,
        cronExpr: '* * * * *',
        run: async () => {
          runs += 1;
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        },
      },
    ],
    {
      scheduleCron: (_expr, _task) => ({ stop: () => undefined }),
      scheduleInterval: (_ms, _task) => ({ stop: () => undefined }),
      sleep: async () => undefined,
      logger: {
        log: () => undefined,
        warn: (msg) => warnings.push(msg),
        error: () => undefined,
      },
    },
  );

  const job = {
    name: 'daily-sync' as const,
    intervalMs: 0,
    cronExpr: '* * * * *',
    run: async () => {
      runs += 1;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
  };

  const firstRun = runtime.runJob(job);
  const secondRun = runtime.runJob(job);

  await Promise.resolve();
  assert.equal(runs, 1);
  assert.ok(warnings.some((line) => line.includes('already_running')));

  const resolver = release as (() => void) | null;
  if (typeof resolver !== 'function') {
    throw new Error('missing release callback');
  }
  resolver();

  await Promise.all([firstRun, secondRun]);
});

test('scheduler logs exhaustion and does not throw when all retries fail', async () => {
  const logs: string[] = [];
  let attempts = 0;

  const runtime = createSchedulerRuntime(
    [
      {
        name: 'daily-sync',
        intervalMs: 0,
        cronExpr: '* * * * *',
        run: async () => {
          throw new Error('persistent_failure');
        },
      },
    ],
    {
      scheduleCron: (_expr, _task) => ({ stop: () => undefined }),
      scheduleInterval: (_ms, _task) => ({ stop: () => undefined }),
      sleep: async () => undefined,
      logger: {
        log: (msg) => logs.push(msg),
        warn: (msg) => logs.push(msg),
        error: (msg) => logs.push(msg),
      },
    },
    {
      retries: {
        maxAttempts: 2,
        initialBackoffMs: 1,
        maxBackoffMs: 10,
        multiplier: 2,
      },
    },
  );

  // Should not throw even when all attempts fail
  await runtime.runJob({
    name: 'daily-sync',
    intervalMs: 0,
    cronExpr: '* * * * *',
    run: async () => {
      attempts += 1;
      throw new Error('persistent_failure');
    },
  });

  assert.equal(attempts, 2, 'should attempt exactly maxAttempts times');
  assert.ok(logs.some((line) => line.includes('status=exhausted')));
  assert.ok(logs.some((line) => line.includes('attempts=2')));
  assert.ok(logs.some((line) => line.includes('status=failed')));
  assert.ok(logs.some((line) => line.includes('status=retrying')));
});
