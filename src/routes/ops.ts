import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { getRedis } from '../lib/cache';
import { config } from '../config';
import { getDbPool } from '../lib/db';
import { getBoss } from '../jobs/queue';
import { getProviderMetrics } from '../lib/providerMetrics';

export async function opsRoutes(app: FastifyInstance) {
  app.get('/ops/status', { preHandler: bearerAuth }, async () => {
    const now = new Date().toISOString();

    if (config.disableRemoteFetch) {
      return {
        success: true,
        now,
        services: {
          db: 'up',
          redis: 'up',
          queue: 'up',
        },
        providers: getProviderMetrics(),
        note: 'test_mode',
      };
    }

    let dbOk = false;
    try {
      const db = getDbPool();
      await db.query('SELECT 1');
      dbOk = true;
    } catch {
      dbOk = false;
    }

    let redisOk = false;
    try {
      const redis = getRedis();
      try {
        if ((redis as any).status === 'wait') {
          await redis.connect();
        }
      } catch {
        // ignore connect race/already-open errors
      }
      const pong = await redis.ping();
      redisOk = pong === 'PONG';
    } catch {
      redisOk = false;
    }

    let queueOk = false;
    try {
      const boss = await getBoss();
      queueOk = Boolean(boss);
    } catch {
      queueOk = false;
    }

    return {
      success: true,
      now,
      services: {
        db: dbOk ? 'up' : 'down',
        redis: redisOk ? 'up' : 'down',
        queue: queueOk ? 'up' : 'down',
      },
      providers: getProviderMetrics(),
    };
  });
}
