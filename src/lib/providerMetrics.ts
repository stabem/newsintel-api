type ProviderMetric = {
  ok: number;
  fail: number;
  lastOkAt?: string;
  lastFailAt?: string;
  lastError?: string;
};

const state: Record<string, ProviderMetric> = {};

export function markProviderResult(provider: string, ok: boolean, err?: unknown) {
  const m = (state[provider] ||= { ok: 0, fail: 0 });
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
