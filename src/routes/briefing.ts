import { randomUUID } from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { generateBriefing } from '../services/briefingEngine';
import { getDbPool } from '../lib/db';
import { userKeyFromAuth, workspaceIdFromHeaders } from '../lib/userKey';

const briefingFeedbackSchema = {
  body: {
    type: 'object',
    required: ['item_id', 'signal'],
    additionalProperties: false,
    properties: {
      item_id: { type: 'string', minLength: 1 },
      signal: { type: 'string', enum: ['like', 'skip', 'save', 'irrelevant'] },
    },
  },
  response: {
    200: {
      type: 'object',
      required: ['success', 'accepted'],
      properties: {
        success: { type: 'boolean', const: true },
        accepted: { type: 'boolean', const: true },
      },
    },
    202: {
      type: 'object',
      required: ['success', 'accepted', 'note'],
      properties: {
        success: { type: 'boolean', const: true },
        accepted: { type: 'boolean', const: false },
        note: { type: 'string', const: 'db_unavailable' },
      },
    },
    400: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        error: { type: 'string' },
        message: { type: 'string' },
        code: { type: 'string' },
        statusCode: { type: 'number' },
      },
      additionalProperties: true,
    },
  },
} as const;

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

  app.post(
    '/briefing/feedback',
    { preHandler: bearerAuth, schema: briefingFeedbackSchema },
    async (request, reply) => {
    const body = request.body as { item_id: string; signal: 'like' | 'skip' | 'save' | 'irrelevant' };
    const itemId = body.item_id;
    const signal = body.signal;

    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);

    try {
      const db = getDbPool();
      await db.query(
        `INSERT INTO briefing_feedback (id, user_key, item_id, signal) VALUES ($1,$2,$3,$4)`,
        [randomUUID(), userKey, itemId, signal],
      );
      return { success: true, accepted: true };
    } catch (err) {
      console.warn('[briefing] feedback database insert failed', err);
      return reply.code(202).send({ success: true, accepted: false, note: 'db_unavailable' });
    }
  });
}
