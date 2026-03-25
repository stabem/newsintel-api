import type { FastifyInstance } from 'fastify';
import { config } from '../config';
import { getBoss } from '../jobs/queue';
import { getRedis } from '../lib/cache';
import { getDbPool } from '../lib/db';
import { isAuthDegraded } from '../lib/dynamicApiKeys';
import { logger } from '../lib/logger';

type CheckStatus = 'up' | 'down' | 'skipped';

type ComponentReadiness = {
  status: CheckStatus;
  latency_ms: number;
  detail?: string;
};

const CHECK_TIMEOUT_MS = 1200;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutRef: NodeJS.Timeout | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutRef = setTimeout(() => reject(new Error(`timeout_after_${timeoutMs}ms`)), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutRef) clearTimeout(timeoutRef);
  }
}

async function runCheck(check: () => Promise<void>): Promise<ComponentReadiness> {
  const start = Date.now();
  try {
    await withTimeout(check(), CHECK_TIMEOUT_MS);
    return { status: 'up', latency_ms: Date.now() - start };
  } catch (error) {
    return {
      status: 'down',
      latency_ms: Date.now() - start,
      detail: error instanceof Error ? error.message : 'unknown_error',
    };
  }
}

async function checkDb() {
  const db = getDbPool();
  await db.query('SELECT 1');
}

async function checkRedis() {
  const redis = getRedis();
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
  } catch (err) {
    logger.warn({ err, component: 'healthz' }, 'redis connect race/already-open error');
  }
  const pong = await redis.ping();
  if (pong !== 'PONG') {
    throw new Error('redis_ping_failed');
  }
}

async function checkQueue() {
  const boss = await getBoss();
  if (!boss) {
    throw new Error('queue_not_configured');
  }
}

export async function healthzRoutes(app: FastifyInstance) {
  app.get('/healthz', async () => {
    return {
      success: true,
      data: {
        status: 'ok',
        service: 'newsintel-api',
        now: new Date().toISOString(),
      },
    };
  });

  app.get('/readyz', async (request, reply) => {
    const timestamp = new Date().toISOString();

    if (config.disableRemoteFetch) {
      return {
        success: true,
        data: {
          status: 'ready',
          mode: 'degraded_test',
          timestamp,
          checks: {
            db: { status: 'skipped', latency_ms: 0, detail: 'skipped_in_test_mode' },
            redis: { status: 'skipped', latency_ms: 0, detail: 'skipped_in_test_mode' },
            queue: { status: 'skipped', latency_ms: 0, detail: 'skipped_in_test_mode' },
          },
        },
      };
    }

    const [db, redis, queue] = await Promise.all([runCheck(checkDb), runCheck(checkRedis), runCheck(checkQueue)]);
    const authStatus = isAuthDegraded();

    const ready = db.status === 'up' && redis.status === 'up' && queue.status === 'up';
    const statusCode = ready ? 200 : 503;

    reply.code(statusCode);

    // Only expose component details to authenticated requests
    const auth = request.headers.authorization || '';
    const hasAuth = auth.startsWith('Bearer ') && auth.length > 7;

    if (!hasAuth) {
      return {
        success: ready,
        data: {
          status: ready ? 'ready' : 'not_ready',
          timestamp,
          ...(authStatus.degraded ? { auth_mode: 'degraded_in_memory' } : {}),
        },
      };
    }

    return {
      success: ready,
      data: {
        status: ready ? 'ready' : 'not_ready',
        mode: authStatus.degraded ? 'degraded' : 'strict',
        timestamp,
        checks: {
          db,
          redis,
          queue,
          ...(authStatus.degraded
            ? {
                auth: {
                  status: 'down' as CheckStatus,
                  latency_ms: 0,
                  detail: `in_memory_fallback_since_${authStatus.since}`,
                },
              }
            : {}),
        },
      },
    };
  });
}
