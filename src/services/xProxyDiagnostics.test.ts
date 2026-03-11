import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyXProxyStatus } from './xProxyDiagnostics';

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
