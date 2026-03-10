import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import crypto from 'node:crypto';
import { bearerAuth } from '../lib/auth';
import { getRedis } from '../lib/cache';
import { config } from '../config';
import { getDbPool } from '../lib/db';
import { getBoss } from '../jobs/queue';
import { getProviderMetrics } from '../lib/providerMetrics';
import { getFeedQuality } from '../lib/feedQuality';
import { workspaceIdFromHeaders } from '../lib/userKey';

function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Compare against self to keep constant time, then return false
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

async function opsAdminAuth(request: FastifyRequest, reply: FastifyReply) {
  if (!config.opsAdminKey) {
    return reply.code(403).send({ success: false, error: 'ops_admin_key_not_configured' });
  }

  const adminKeyHeader = request.headers['x-ops-admin-key'];
  const adminKey = typeof adminKeyHeader === 'string' ? adminKeyHeader.trim() : '';

  if (!adminKey) {
    return reply.code(401).send({ success: false, error: 'ops_admin_key_required' });
  }

  if (!timingSafeEqual(adminKey, config.opsAdminKey)) {
    return reply.code(403).send({ success: false, error: 'ops_admin_key_invalid' });
  }
}

export async function opsRoutes(app: FastifyInstance) {
  app.get('/ops/feed-quality', { preHandler: [bearerAuth, opsAdminAuth] }, async (request) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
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
