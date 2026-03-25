import crypto from 'node:crypto';
import { config } from '../config';

export function workspaceIdFromHeaders(headers?: Record<string, any>) {
  const raw = String(headers?.['x-workspace-id'] || headers?.['X-Workspace-Id'] || '').trim();
  return (raw || config.defaultWorkspaceId).toLowerCase();
}

export function userKeyFromAuth(authHeader?: string, workspaceId?: string) {
  const raw = String(authHeader || 'anonymous').trim();
  const token = raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw;
  const ws = (workspaceId || config.defaultWorkspaceId).toLowerCase();
  const digest = crypto.createHash('sha256').update(token).digest('hex').slice(0, 24);
  return `u_${ws}_${digest}`;
}

export function userKeyFromXIdentity(xUserId: string, workspaceId?: string) {
  const ws = (workspaceId || config.defaultWorkspaceId).toLowerCase();
  const stableId = String(xUserId || '').trim();
  const digest = crypto.createHash('sha256').update(stableId).digest('hex').slice(0, 24);
  return `u_${ws}_x_${digest}`;
}

export function userKeyFromRequest(request: { headers?: Record<string, any> }) {
  const workspaceId = workspaceIdFromHeaders(request.headers);
  const authHeader = String(request.headers?.authorization || '');
  return userKeyFromAuth(authHeader, workspaceId);
}
