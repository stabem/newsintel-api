import * as Sentry from '@sentry/node';

const dsn = (process.env.SENTRY_DSN || '').trim();

/** True when Sentry is configured and active. */
export const sentryEnabled = dsn.length > 0 && process.env.NODE_ENV !== 'test';

export function initSentry(): void {
  if (!sentryEnabled) return;

  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'production',
    release: process.env.SENTRY_RELEASE || undefined,
    sampleRate: 1.0,
    beforeSend(event) {
      // Scrub sensitive headers from request data
      if (event.request?.headers) {
        const headers = event.request.headers;
        for (const key of Object.keys(headers)) {
          const lower = key.toLowerCase();
          if (
            lower === 'authorization' ||
            lower === 'x-ops-admin-key' ||
            lower === 'cookie' ||
            lower === 'x-api-key'
          ) {
            headers[key] = '[Filtered]';
          }
        }
      }
      return event;
    },
  });
}

/**
 * Capture an exception in Sentry with optional context tags.
 * No-op when Sentry is not configured.
 */
export function captureException(
  err: unknown,
  context?: Record<string, string>,
): void {
  if (!sentryEnabled) return;
  Sentry.captureException(err, {
    tags: context,
  });
}

/**
 * Flush pending Sentry events (useful before process exit).
 */
export async function flushSentry(timeoutMs = 2000): Promise<void> {
  if (!sentryEnabled) return;
  await Sentry.flush(timeoutMs);
}
