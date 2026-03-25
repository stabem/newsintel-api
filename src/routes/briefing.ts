import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { getDbPool } from '../lib/db';
import { logger } from '../lib/logger';
import { userKeyFromAuth, workspaceIdFromHeaders } from '../lib/userKey';
import { generateBriefing } from '../services/briefingEngine';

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
        error: {
          type: 'object',
          properties: {
            code: { type: 'string' },
            message: { type: 'string' },
          },
        },
      },
      additionalProperties: true,
    },
  },
} as const;

const briefingQuerySchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      country: { type: 'string', maxLength: 5 },
      topics: { type: 'string', maxLength: 500 },
      bias: { type: 'string', maxLength: 200 },
      since_hours: { type: 'string', pattern: '^[0-9]+$' },
      limit: { type: 'string', pattern: '^[0-9]+$' },
      lang: { type: 'string', maxLength: 50 },
      for_agent: { type: 'string', enum: ['0', '1'] },
      format: { type: 'string', enum: ['json', 'digest'] },
    },
  },
} as const;

export async function briefingRoutes(app: FastifyInstance) {
  app.get('/briefing', { preHandler: bearerAuth, schema: briefingQuerySchema }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    return generateBriefing(query, {
      userKey,
      workspaceId,
      forceAgentFormat: query.for_agent === '1',
    });
  });

  app.get('/briefing/agent', { preHandler: bearerAuth, schema: briefingQuerySchema }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    return generateBriefing(
      { ...query, for_agent: '1', format: 'digest' },
      { userKey, workspaceId, forceAgentFormat: true },
    );
  });

  app.post('/briefing/feedback', { preHandler: bearerAuth, schema: briefingFeedbackSchema }, async (request, reply) => {
    const body = request.body as { item_id: string; signal: 'like' | 'skip' | 'save' | 'irrelevant' };
    const itemId = body.item_id;
    const signal = body.signal;

    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);

    try {
      const db = getDbPool();
      await db.query(`INSERT INTO briefing_feedback (id, user_key, item_id, signal) VALUES ($1,$2,$3,$4)`, [
        randomUUID(),
        userKey,
        itemId,
        signal,
      ]);
      return { success: true, accepted: true };
    } catch (err) {
      logger.warn({ err, component: 'briefing' }, 'feedback database insert failed');
      return reply.code(202).send({ success: true, accepted: false, note: 'db_unavailable' });
    }
  });
}
