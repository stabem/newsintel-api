import { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config';
import { isValidDynamicApiKey } from './dynamicApiKeys';
import { workspaceIdFromHeaders } from './userKey';

export async function bearerAuth(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);

  const workspaceKeys = config.workspaceApiKeys[workspaceId] || [];
  const globalAllowed = config.apiKeys.includes(token);
  const workspaceAllowed = workspaceKeys.length > 0 && workspaceKeys.includes(token);
  const dynamicAllowed = token ? await isValidDynamicApiKey({ token, workspaceId }) : false;

  const authorized = Boolean(token) && (globalAllowed || workspaceAllowed || dynamicAllowed);

  if (!authorized) {
    return reply.code(401).send({ success: false, error: { code: 'unauthorized', message: 'Invalid or missing API key' } });
  }
}
