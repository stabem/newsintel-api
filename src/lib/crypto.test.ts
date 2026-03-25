import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptString, encryptString } from './crypto';

test('encrypt/decrypt roundtrip works', () => {
  const raw = 'x-token-value-123';
  const enc = encryptString(raw);

  assert.notEqual(enc, raw);
  assert.equal(decryptString(enc), raw);
});

test('decrypt rejects invalid payload', () => {
  assert.throws(() => decryptString('invalid'), /Invalid encrypted payload format/);
});
