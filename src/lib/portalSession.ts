import type { FastifyReply, FastifyRequest } from 'fastify';

export const PORTAL_COOKIE_NAME = 'newsintel_session';

export function getPortalSessionToken(request: FastifyRequest): string {
  const raw = request.headers.cookie || '';
  const pattern = new RegExp(`(?:^|;\\s*)${PORTAL_COOKIE_NAME}=([^;]*)`);
  const match = raw.match(pattern);
  return match ? decodeURIComponent(match[1]) : '';
}

export function setPortalSessionCookie(reply: FastifyReply, token: string): void {
  const parts = [
    `${PORTAL_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Secure',
    'Path=/',
  ];
  reply.header('set-cookie', parts.join('; '));
}

export function clearPortalSessionCookie(reply: FastifyReply): void {
  const parts = [
    `${PORTAL_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Secure',
    'Path=/',
    'Max-Age=0',
  ];
  reply.header('set-cookie', parts.join('; '));
}
