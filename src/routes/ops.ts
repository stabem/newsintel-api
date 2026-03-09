import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { getRedis } from '../lib/cache';
import { getDbPool } from '../lib/db';
import { getBoss } from '../jobs/queue';
import { getProviderMetrics } from '../lib/providerMetrics';

export async function opsRoutes(app: FastifyInstance) {
  app.get('/ops/status', { preHandler: bearerAuth }, async () => {
    const now = new Date().toISOString();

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
      await redis.connect();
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
