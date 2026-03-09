import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../app';
import { getXOAuthTokens } from '../lib/xOAuthTokens';
import { setOAuthTokenExchangerForTests } from './oauth';
import { userKeyFromAuth } from '../lib/userKey';

const VALID_TOKEN = 'test-newsintel-key';

afterEach(() => {
  setOAuthTokenExchangerForTests(null);
});

async function withApp<T>(fn: (app: ReturnType<typeof buildApp>) => Promise<T>) {
  const app = buildApp();
  try {
    return await fn(app);
  } finally {
    await app.close();
  }
}

test('oauth callback success persists encrypted tokens (via helper)', async () => {
  await withApp(async (app) => {
    setOAuthTokenExchangerForTests(async () => ({
      access_token: 'x-access-token',
      refresh_token: 'x-refresh-token',
      token_type: 'bearer',
      scope: 'tweet.read users.read',
      expires_in: 3600,
      refresh_token_expires_in: 86400,
    }));

    const startRes = await app.inject({
      method: 'POST',
      url: '/oauth/x/start',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      payload: { redirect_uri: 'https://example.com/callback' },
    });

    assert.equal(startRes.statusCode, 200);
    const state = startRes.json().state as string;
    assert.equal(typeof state, 'string');

    const callbackRes = await app.inject({
      method: 'GET',
      url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=auth-code-1`,
    });

    assert.equal(callbackRes.statusCode, 200);
    assert.equal(callbackRes.json().success, true);

    const tokens = await getXOAuthTokens(userKeyFromAuth(`Bearer ${VALID_TOKEN}`, 'default'));
    assert.ok(tokens);
    assert.equal(tokens?.accessToken, 'x-access-token');
    assert.equal(tokens?.refreshToken, 'x-refresh-token');
    assert.equal(tokens?.tokenType, 'bearer');
    assert.equal(tokens?.scope, 'tweet.read users.read');
    assert.equal(typeof tokens?.createdAt, 'string');
    assert.equal(typeof tokens?.updatedAt, 'string');
  });
});

test('oauth callback fails with invalid state', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'GET',
      url: '/oauth/x/callback?state=bad-state&code=abc',
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'invalid_state');
  });
});

test('oauth callback fails when state is missing', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'GET',
      url: '/oauth/x/callback?code=abc',
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'missing_state');
  });
});

test('oauth callback fails when state is expired', async () => {
  await withApp(async (app) => {
    const now = Date.now();
    const originalNow = Date.now;

    try {
      Date.now = () => now;
      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        headers: { authorization: `Bearer ${VALID_TOKEN}` },
        payload: { redirect_uri: 'https://example.com/callback' },
      });

      const state = startRes.json().state as string;

      Date.now = () => now + 601_000;
      const res = await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=abc`,
      });

      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error, 'invalid_state');
    } finally {
      Date.now = originalNow;
    }
  });
});

test('oauth callback fails when code is missing', async () => {
  await withApp(async (app) => {
    const startRes = await app.inject({
      method: 'POST',
      url: '/oauth/x/start',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      payload: { redirect_uri: 'https://example.com/callback' },
    });

    const state = startRes.json().state as string;

    const res = await app.inject({
      method: 'GET',
      url: `/oauth/x/callback?state=${encodeURIComponent(state)}`,
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error, 'missing_code');
  });
});

test('oauth callback returns token_exchange_failed when provider exchange errors', async () => {
  await withApp(async (app) => {
    setOAuthTokenExchangerForTests(async () => {
      throw new Error('provider_down');
    });

    const startRes = await app.inject({
      method: 'POST',
      url: '/oauth/x/start',
      headers: { authorization: `Bearer ${VALID_TOKEN}` },
      payload: { redirect_uri: 'https://example.com/callback' },
    });

    const state = startRes.json().state as string;

    const res = await app.inject({
      method: 'GET',
      url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=abc`,
    });

    assert.equal(res.statusCode, 502);
    assert.equal(res.json().error, 'token_exchange_failed');
  });
});
