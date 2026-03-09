import { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config';
import { workspaceIdFromHeaders } from './userKey';

export async function bearerAuth(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);

  const workspaceKeys = config.workspaceApiKeys[workspaceId] || [];
  const globalAllowed = config.apiKeys.includes(token);
  const workspaceAllowed = workspaceKeys.length > 0 && workspaceKeys.includes(token);

  const authorized = Boolean(token) && (globalAllowed || workspaceAllowed || config.disableRemoteFetch);

  if (!authorized) {
    return reply.code(401).send({ success: false, error: 'unauthorized', workspace_id: workspaceId });
  }
}
