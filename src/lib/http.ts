import { logger } from './logger';

type FetchJsonOpts = {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  headers?: Record<string, string>;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchJsonWithRetry<T = any>(url: string, opts?: FetchJsonOpts): Promise<T | null> {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const retries = opts?.retries ?? 2;
  const retryDelayMs = opts?.retryDelayMs ?? 400;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'newsintel-api/0.1',
          ...(opts?.headers || {}),
        },
      });

      if (!res.ok) {
        if (attempt < retries && res.status >= 500) {
          await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        return null;
      }

      return (await res.json()) as T;
    } catch (err) {
      logger.warn({ err, component: 'http', attempt: attempt + 1, url }, 'fetchJsonWithRetry failed');
      if (attempt < retries) {
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}
