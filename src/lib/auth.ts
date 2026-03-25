import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config';
import { isAuthDegraded, isDynamicApiKeyToken, isValidDynamicApiKey } from './dynamicApiKeys';
import { getPortalSessionToken } from './portalSession';
import { workspaceIdFromHeaders } from './userKey';

function timingSafeIncludes(candidates: string[], token: string): boolean {
  const tokenBuf = Buffer.from(token);
  let found = false;
  for (const candidate of candidates) {
    const candidateBuf = Buffer.from(candidate);
    if (candidateBuf.length !== tokenBuf.length) continue;
    if (crypto.timingSafeEqual(candidateBuf, tokenBuf)) found = true;
  }
  return found;
}

export async function bearerAuth(request: FastifyRequest, reply: FastifyReply) {
  const auth = request.headers.authorization || '';
  let token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';

  // Fallback: portal browser flow uses HttpOnly session cookie
  if (!token) {
    token = getPortalSessionToken(request);
  }
  const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);

  const workspaceKeys = config.workspaceApiKeys[workspaceId] || [];
  const globalAllowed = timingSafeIncludes(config.apiKeys, token);
  const workspaceAllowed = workspaceKeys.length > 0 && timingSafeIncludes(workspaceKeys, token);
  const dynamicAllowed = token ? await isValidDynamicApiKey({ token, workspaceId }) : false;

  const authorized = Boolean(token) && (globalAllowed || workspaceAllowed || dynamicAllowed);

  if (!authorized) {
    const authState = isAuthDegraded();
    if (token && isDynamicApiKeyToken(token) && authState.degraded) {
      return reply.code(503).send({
        success: false,
        error: {
          code: 'auth_degraded_fail_safe',
          message: 'Dynamic API key auth is temporarily unavailable while auth storage is degraded',
        },
      });
    }

    return reply
      .code(401)
      .send({ success: false, error: { code: 'unauthorized', message: 'Invalid or missing API key' } });
  }
}
