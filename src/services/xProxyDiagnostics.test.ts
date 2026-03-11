import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyXProxyStatus, runXProxyDiagnostics } from './xProxyDiagnostics';

test('classifyXProxyStatus marks healthy proxy as ok', () => {
  const status = classifyXProxyStatus({ xCode: 200, apiCode: 401 });
  assert.equal(status, 'ok');
});

test('classifyXProxyStatus marks blocked responses', () => {
  const status = classifyXProxyStatus({ xCode: 403, apiCode: 401 });
  assert.equal(status, 'blocked');
});

test('classifyXProxyStatus marks unreachable proxy from detail', () => {
  const status = classifyXProxyStatus({ xCode: null, apiCode: null, detail: 'Failed to connect to 127.0.0.1 port 40081' });
  assert.equal(status, 'proxy_unreachable');
});

test('classifyXProxyStatus marks auth_error when api returns 401 and x probe is unavailable', () => {
  const status = classifyXProxyStatus({ xCode: null, apiCode: 401 });
  assert.equal(status, 'auth_error');
});

test('classifyXProxyStatus marks unknown for non-mapped statuses', () => {
  const status = classifyXProxyStatus({ xCode: 302, apiCode: null });
  assert.equal(status, 'unknown');
});

test('runXProxyDiagnostics disabled mode returns non-probing result', async () => {
  const out = await runXProxyDiagnostics({ enabled: false, proxyUrl: '' });
  assert.equal(out.enabled, false);
  assert.equal(out.status, 'unknown');
  assert.equal(out.checks.xDotComHttpCode, null);
  assert.equal(out.checks.apiTwitterHttpCode, null);
});
