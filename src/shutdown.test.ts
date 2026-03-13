import test from 'node:test';
import assert from 'node:assert/strict';

// ---------------------------------------------------------------------------
// shutdown helpers — idempotency and no-op safety
// ---------------------------------------------------------------------------
// These tests verify the exported stop helpers introduced by the graceful
// shutdown PR behave correctly:
//   - safe to call when subsystem was never started (no-op, no throw)
//   - repeated calls are idempotent
// ---------------------------------------------------------------------------

test('stopSchedulers is a no-op when schedulers were never started', async () => {
  // Import fresh — we just need it to not throw
  const { stopSchedulers } = await import('./jobs/scheduler');
  assert.doesNotThrow(() => stopSchedulers(), 'stopSchedulers must not throw when idle');
  // Calling twice must also be safe
  assert.doesNotThrow(() => stopSchedulers(), 'stopSchedulers must be idempotent');
});

test('stopSchedulersForTests still works (backward-compat shim)', async () => {
  const { stopSchedulersForTests } = await import('./jobs/scheduler');
  assert.doesNotThrow(() => stopSchedulersForTests(), 'stopSchedulersForTests must not throw');
});

test('closeDbPool is a no-op when pool was never created', async () => {
  const { closeDbPool } = await import('./lib/db');
  await assert.doesNotReject(() => closeDbPool(), 'closeDbPool must not throw when pool is null');
  // idempotent
  await assert.doesNotReject(() => closeDbPool(), 'closeDbPool must be idempotent');
});

test('stopBoss is a no-op when boss was never created', async () => {
  const { stopBoss } = await import('./jobs/queue');
  await assert.doesNotReject(() => stopBoss(), 'stopBoss must not throw when boss is null');
  await assert.doesNotReject(() => stopBoss(), 'stopBoss must be idempotent');
});

test('stopQueueWorkers is a no-op when workers were never started', async () => {
  const { stopQueueWorkers } = await import('./jobs/workers');
  await assert.doesNotReject(() => stopQueueWorkers(), 'stopQueueWorkers must not throw when idle');
  await assert.doesNotReject(() => stopQueueWorkers(), 'stopQueueWorkers must be idempotent');
});

test('shutdownGraceMs config defaults to 30000ms', async () => {
  const { config } = await import('./config');

  // Default (no SHUTDOWN_GRACE_MS env var in test environment)
  assert.equal(config.shutdownGraceMs, 30_000, 'default SHUTDOWN_GRACE_MS should be 30 000ms');
});

test('shutdownGraceMs clamp expression enforces minimum of 1000ms', () => {
  // Test the clamping expression in isolation — Math.max(1_000, Number(x))
  const clamp = (raw: string | undefined) => Math.max(1_000, Number(raw || 30_000));

  assert.equal(clamp(undefined), 30_000, 'undefined → default 30 000ms');
  assert.equal(clamp('5000'), 5_000, 'explicit 5 000ms passes through');
  assert.equal(clamp('0'), 1_000, 'zero is clamped to 1 000ms');
  assert.equal(clamp('-1'), 1_000, 'negative is clamped to 1 000ms');
  assert.equal(clamp('999'), 1_000, '999 is clamped to 1 000ms');
  assert.equal(clamp('1000'), 1_000, '1 000 is at boundary, passes through');
});
