import { logger } from './logger';

type ProviderMetric = {
  ok: number;
  fail: number;
  lastOkAt?: string;
  lastFailAt?: string;
  lastError?: string;
  lastUpdatedAt: number;
};

const MAX_PROVIDERS = 500;
const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const state: Record<string, ProviderMetric> = {};

function purgeStaleProviders() {
  const keys = Object.keys(state);
  if (keys.length <= MAX_PROVIDERS) return;

  const now = Date.now();
  let purged = 0;
  for (const key of keys) {
    if (now - state[key].lastUpdatedAt > TTL_MS) {
      delete state[key];
      purged++;
    }
  }

  // If still over limit after TTL purge, remove oldest entries
  const remaining = Object.keys(state);
  if (remaining.length > MAX_PROVIDERS) {
    const sorted = remaining.sort((a, b) => state[a].lastUpdatedAt - state[b].lastUpdatedAt);
    const toRemove = sorted.slice(0, sorted.length - MAX_PROVIDERS);
    for (const key of toRemove) {
      delete state[key];
      purged++;
    }
  }

  if (purged > 0) {
    logger.warn({ component: 'providerMetrics', purged }, 'purged stale provider entries');
  }
}

export function markProviderResult(provider: string, ok: boolean, err?: unknown) {
  purgeStaleProviders();

  const m = (state[provider] ||= { ok: 0, fail: 0, lastUpdatedAt: Date.now() });
  m.lastUpdatedAt = Date.now();
  if (ok) {
    m.ok += 1;
    m.lastOkAt = new Date().toISOString();
  } else {
    m.fail += 1;
    m.lastFailAt = new Date().toISOString();
    m.lastError = err instanceof Error ? err.message : err ? String(err) : 'unknown_error';
  }
}

export function getProviderMetrics() {
  return state;
}
