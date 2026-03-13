import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// ---------------------------------------------------------------------------
// tracing module — opt-in guard and no-op safety
// ---------------------------------------------------------------------------
// Mirrors the same patterns as sentry.test.ts.
// In the test environment (NODE_ENV=test) tracing is always disabled regardless
// of OTEL_EXPORTER_OTLP_ENDPOINT, so all paths below exercise the disabled/no-op
// branches without requiring a real OTLP endpoint.
// ---------------------------------------------------------------------------

describe('tracing module', () => {
  it('exports tracingEnabled as false in test env', async () => {
    const { tracingEnabled } = await import('./tracing');
    assert.strictEqual(tracingEnabled, false);
  });

  it('initTracing is a no-op when disabled (does not throw)', async () => {
    const { initTracing } = await import('./tracing');
    assert.doesNotThrow(() => initTracing());
  });

  it('initTracing is idempotent (safe to call multiple times)', async () => {
    const { initTracing } = await import('./tracing');
    assert.doesNotThrow(() => initTracing());
    assert.doesNotThrow(() => initTracing());
  });

  it('shutdownTracing resolves when tracing was never started', async () => {
    const { shutdownTracing } = await import('./tracing');
    await assert.doesNotReject(() => shutdownTracing());
  });

  it('shutdownTracing is idempotent (safe to call multiple times)', async () => {
    const { shutdownTracing } = await import('./tracing');
    await assert.doesNotReject(() => shutdownTracing());
    await assert.doesNotReject(() => shutdownTracing());
  });
});
