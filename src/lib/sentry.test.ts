import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('sentry module', () => {
  it('exports sentryEnabled as false in test env', async () => {
    const { sentryEnabled } = await import('./sentry');
    assert.strictEqual(sentryEnabled, false);
  });

  it('captureException is a no-op when disabled', async () => {
    const { captureException } = await import('./sentry');
    // Should not throw when Sentry is not configured
    assert.doesNotThrow(() => {
      captureException(new Error('test error'), { workspace: 'test' });
    });
  });

  it('flushSentry resolves when disabled', async () => {
    const { flushSentry } = await import('./sentry');
    await assert.doesNotReject(flushSentry());
  });

  it('initSentry is a no-op when disabled', async () => {
    const { initSentry } = await import('./sentry');
    assert.doesNotThrow(() => initSentry());
  });
});
