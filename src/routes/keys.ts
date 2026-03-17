import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { createDynamicApiKey, listDynamicApiKeys, revokeDynamicApiKey } from '../lib/dynamicApiKeys';
import { userKeyFromRequest, workspaceIdFromHeaders } from '../lib/userKey';

const createKeyBodySchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', maxLength: 120 },
    },
  },
} as const;

const keyIdParamsSchema = {
  params: {
    type: 'object',
    required: ['id'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', minLength: 1 },
    },
  },
} as const;

export async function keyRoutes(app: FastifyInstance) {
  app.post('/keys', { preHandler: bearerAuth, schema: createKeyBodySchema }, async (request, reply) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, unknown>);
    const userKey = userKeyFromRequest(request as { headers?: Record<string, unknown> });
    const body = (request.body || {}) as { name?: string };

    const created = await createDynamicApiKey({
      workspaceId,
      userKey,
      name: typeof body.name === 'string' ? body.name : undefined,
    });

    const { key, ...meta } = created;
    return reply.code(201).send({ success: true, key, meta });
  });

  app.get('/keys', { preHandler: bearerAuth }, async (request) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, unknown>);
    const userKey = userKeyFromRequest(request as { headers?: Record<string, unknown> });
    const keys = await listDynamicApiKeys(workspaceId, userKey);

    return {
      success: true,
      count: keys.length,
      keys,
    };
  });

  async function revokeHandler(request: FastifyRequest, reply: FastifyReply) {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, unknown>);
    const params = request.params as { id?: string };

    const id = String(params.id || '').trim();
    if (!id)
      return reply.code(400).send({ success: false, error: { code: 'invalid_key_id', message: 'Key ID is required' } });

    const revoked = await revokeDynamicApiKey({ id, workspaceId });
    if (!revoked)
      return reply
        .code(404)
        .send({ success: false, error: { code: 'key_not_found', message: 'Key not found or already revoked' } });

    return { success: true, key: revoked };
  }

  app.delete('/keys/:id', { preHandler: bearerAuth, schema: keyIdParamsSchema }, revokeHandler);

  app.post('/keys/:id/revoke', { preHandler: bearerAuth, schema: keyIdParamsSchema }, async (request, reply) => {
    reply.header('Deprecation', 'true');
    reply.header('Link', '</keys/:id>; rel="successor-version"');
    return revokeHandler(request, reply);
  });
}
