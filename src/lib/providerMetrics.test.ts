import test from 'node:test';
import assert from 'node:assert/strict';
import { markProviderResult, getProviderMetrics } from './providerMetrics';

test('markProviderResult tracks success counts', () => {
  markProviderResult('test-provider-ok', true);
  markProviderResult('test-provider-ok', true);

  const metrics = getProviderMetrics();
  const m = metrics['test-provider-ok'];

  assert.ok(m, 'Expected metric entry for test-provider-ok');
  assert.ok(m.ok >= 2, `Expected at least 2 ok, got ${m.ok}`);
  assert.ok(typeof m.lastOkAt === 'string');
});

test('markProviderResult tracks failure counts and error message', () => {
  markProviderResult('test-provider-fail', false, new Error('timeout'));
  markProviderResult('test-provider-fail', false, 'connection_refused');

  const metrics = getProviderMetrics();
  const m = metrics['test-provider-fail'];

  assert.ok(m, 'Expected metric entry for test-provider-fail');
  assert.ok(m.fail >= 2, `Expected at least 2 fail, got ${m.fail}`);
  assert.ok(typeof m.lastFailAt === 'string');
  assert.equal(m.lastError, 'connection_refused');
});

test('markProviderResult tracks both ok and fail for same provider', () => {
  markProviderResult('test-provider-mixed', true);
  markProviderResult('test-provider-mixed', false, 'err');
  markProviderResult('test-provider-mixed', true);

  const metrics = getProviderMetrics();
  const m = metrics['test-provider-mixed'];

  assert.ok(m.ok >= 2);
  assert.ok(m.fail >= 1);
  assert.ok(typeof m.lastOkAt === 'string');
  assert.ok(typeof m.lastFailAt === 'string');
});

test('markProviderResult handles Error objects for error message', () => {
  markProviderResult('test-provider-error-obj', false, new Error('specific error'));

  const metrics = getProviderMetrics();
  assert.equal(metrics['test-provider-error-obj'].lastError, 'specific error');
});

test('markProviderResult handles undefined error gracefully', () => {
  markProviderResult('test-provider-undef-err', false);

  const metrics = getProviderMetrics();
  assert.equal(metrics['test-provider-undef-err'].lastError, 'unknown_error');
});
