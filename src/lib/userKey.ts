import { config } from '../config';

export function workspaceIdFromHeaders(headers?: Record<string, any>) {
  const raw = String(headers?.['x-workspace-id'] || headers?.['X-Workspace-Id'] || '').trim();
  return (raw || config.defaultWorkspaceId).toLowerCase();
}

export function userKeyFromAuth(authHeader?: string, workspaceId?: string) {
  const raw = authHeader || 'anonymous';
  const ws = (workspaceId || config.defaultWorkspaceId).toLowerCase();
  return `u_${ws}_${raw.slice(-12)}`;
}
