import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config';
import { isValidDynamicApiKey } from './dynamicApiKeys';

export const PORTAL_COOKIE_NAME = 'newsintel_session';
const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60; // 7 days

export function getPortalSessionToken(request: FastifyRequest): string {
  const raw = request.headers.cookie || '';
  const pattern = new RegExp(`(?:^|;\\s*)${PORTAL_COOKIE_NAME}=([^;]*)`);
  const match = raw.match(pattern);
  return match ? decodeURIComponent(match[1]) : '';
}

/**
 * Validate that a session cookie token is a real, usable API key.
 * Returns true only if the token would pass bearer auth.
 */
export async function isValidSessionToken(token: string): Promise<boolean> {
  if (!token) return false;

  // Check against global static keys
  if (config.apiKeys.includes(token)) return true;

  // Check against dynamic keys
  return isValidDynamicApiKey({ token, workspaceId: config.defaultWorkspaceId });
}

function isSecureRequest(request: FastifyRequest): boolean {
  // Trust X-Forwarded-Proto from reverse proxies (Cloudflare, nginx, etc.)
  const proto = (request.headers['x-forwarded-proto'] || '').toString().split(',')[0].trim();
  if (proto === 'https') return true;

  // Fastify raw socket check
  const socket = request.raw?.socket as { encrypted?: boolean } | undefined;
  return Boolean(socket?.encrypted);
}

function buildCookieParts(token: string, request: FastifyRequest, maxAge?: number): string[] {
  const parts = [
    `${PORTAL_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
  ];
  if (maxAge !== undefined) {
    parts.push(`Max-Age=${maxAge}`);
  }
  // Only set Secure flag when served over HTTPS (avoids breaking http://localhost dev)
  if (isSecureRequest(request)) {
    parts.push('Secure');
  }
  return parts;
}

export function setPortalSessionCookie(reply: FastifyReply, token: string, request: FastifyRequest): void {
  const parts = buildCookieParts(token, request, SESSION_MAX_AGE_SEC);
  reply.header('set-cookie', parts.join('; '));
}

export function clearPortalSessionCookie(reply: FastifyReply, request: FastifyRequest): void {
  const parts = buildCookieParts('', request, 0);
  reply.header('set-cookie', parts.join('; '));
}
