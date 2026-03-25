import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { getRedis } from '../lib/cache';
import { config } from '../config';
import { getDbPool } from '../lib/db';
import { getBoss } from '../jobs/queue';
import { getProviderMetrics } from '../lib/providerMetrics';
import { getFeedQuality } from '../lib/feedQuality';
import { workspaceIdFromHeaders } from '../lib/userKey';
import { logger } from '../lib/logger';

export async function opsAdminAuth(request: FastifyRequest, reply: FastifyReply) {
  if (!config.opsAdminKey) {
    return reply.code(403).send({ success: false, error: 'ops_admin_key_not_configured' });
  }

  const adminKeyHeader = request.headers['x-ops-admin-key'];
  const adminKey = typeof adminKeyHeader === 'string' ? adminKeyHeader.trim() : '';

  if (!adminKey) {
    return reply.code(403).send({ success: false, error: 'forbidden_ops_admin_key_required' });
  }

  const expected = Buffer.from(config.opsAdminKey, 'utf8');
  const received = Buffer.from(adminKey, 'utf8');

  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return reply.code(403).send({ success: false, error: 'forbidden_ops_admin_key_invalid' });
  }
}

export async function opsRoutes(app: FastifyInstance) {
  app.get('/ops/feed-quality', { preHandler: [bearerAuth, opsAdminAuth] }, async (request) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, string | string[] | undefined>);
    const snapshot = getFeedQuality(workspaceId);
    return {
      success: true,
      workspace_id: workspaceId,
      quality: snapshot,
    };
  });

  app.get('/ops/status', { preHandler: [bearerAuth, opsAdminAuth] }, async () => {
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
    } catch (err) {
      logger.warn({ err, component: 'ops' }, 'database health check failed');
      dbOk = false;
    }

    let redisOk = false;
    try {
      const redis = getRedis();
      try {
        if (redis.status === 'wait') {
          await redis.connect();
        }
      } catch (err) {
        logger.warn({ err, component: 'ops' }, 'redis connect race/already-open error');
      }
      const pong = await redis.ping();
      redisOk = pong === 'PONG';
    } catch (err) {
      logger.warn({ err, component: 'ops' }, 'redis health check failed');
      redisOk = false;
    }

    let queueOk = false;
    try {
      const boss = await getBoss();
      queueOk = Boolean(boss);
    } catch (err) {
      logger.warn({ err, component: 'ops' }, 'queue health check failed');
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
