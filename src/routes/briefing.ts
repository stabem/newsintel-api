import { randomUUID } from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { generateBriefing } from '../services/briefingEngine';
import { getDbPool } from '../lib/db';
import { userKeyFromAuth, workspaceIdFromHeaders } from '../lib/userKey';

export async function briefingRoutes(app: FastifyInstance) {
  app.get('/briefing', { preHandler: bearerAuth }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    return generateBriefing(query, {
      userKey,
      workspaceId,
      forceAgentFormat: query.for_agent === '1',
    });
  });

  app.get('/briefing/agent', { preHandler: bearerAuth }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    return generateBriefing(
      { ...query, for_agent: '1', format: 'digest' },
      { userKey, workspaceId, forceAgentFormat: true },
    );
  });

  app.post('/briefing/feedback', { preHandler: bearerAuth }, async (request, reply) => {
    const body = (request.body || {}) as Record<string, string | undefined>;
    const itemId = body.item_id || '';
    const signal = body.signal || '';

    if (!itemId || !signal) {
      return reply.code(400).send({ success: false, error: 'item_id and signal are required' });
    }

    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);

    try {
      const db = getDbPool();
      await db.query(
        `INSERT INTO briefing_feedback (id, user_key, item_id, signal) VALUES ($1,$2,$3,$4)`,
        [randomUUID(), userKey, itemId, signal],
      );
      return { success: true, accepted: true };
    } catch {
      return reply.code(202).send({ success: true, accepted: false, note: 'db_unavailable' });
    }
  });
}
