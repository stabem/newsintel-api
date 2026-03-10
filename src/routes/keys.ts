import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { createDynamicApiKey, listDynamicApiKeys, revokeDynamicApiKey } from '../lib/dynamicApiKeys';
import { userKeyFromRequest, workspaceIdFromHeaders } from '../lib/userKey';

export async function keyRoutes(app: FastifyInstance) {
  app.post('/keys', { preHandler: bearerAuth }, async (request, reply) => {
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

  app.post('/keys/:id/revoke', { preHandler: bearerAuth }, async (request, reply) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, unknown>);
    const params = request.params as { id?: string };

    const id = String(params.id || '').trim();
    if (!id) return reply.code(400).send({ success: false, error: 'invalid_key_id' });

    const revoked = await revokeDynamicApiKey({ id, workspaceId });
    if (!revoked) return reply.code(404).send({ success: false, error: 'key_not_found' });

    return { success: true, key: revoked };
  });
}
