import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { upsertXOAuthTokens, refreshXOAuthToken, getXOAuthTokensWithRefresh, getXOAuthTokens } from './xOAuthTokens';

// Unique key generator per test to avoid in-memory store collisions
let keyCounter = 0;
function uniqueKey() {
  return `test_xoauth_${++keyCounter}_${Date.now()}`;
}

// --- refreshXOAuthToken ---

test('refreshXOAuthToken returns null when no tokens exist for userKey', async () => {
  const result = await refreshXOAuthToken('nonexistent_key_refresh');
  assert.equal(result, null);
});

test('refreshXOAuthToken returns null when token has no refreshToken', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'access-only',
    // no refreshToken
    expiresAt: new Date(Date.now() + 3600_000),
  });

  const result = await refreshXOAuthToken(userKey);
  assert.equal(result, null);
});

test('refreshXOAuthToken returns null when X API returns HTTP error', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'stale-access',
    refreshToken: 'valid-refresh',
    expiresAt: new Date(Date.now() + 60_000),
  });

  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 401 }),
  );

  try {
    const result = await refreshXOAuthToken(userKey);
    assert.equal(result, null);
  } finally {
    fetchMock.mock.restore();
  }
});

test('refreshXOAuthToken returns null when X API response has no access_token', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'stale-access',
    refreshToken: 'valid-refresh',
    expiresAt: new Date(Date.now() + 60_000),
  });

  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({ token_type: 'bearer' }), { status: 200 }),
  );

  try {
    const result = await refreshXOAuthToken(userKey);
    assert.equal(result, null);
  } finally {
    fetchMock.mock.restore();
  }
});

test('refreshXOAuthToken happy path: updates stored tokens and returns new values', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'old-access',
    refreshToken: 'old-refresh',
    expiresAt: new Date(Date.now() + 60_000),
  });

  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    new Response(
      JSON.stringify({
        access_token: 'new-access-token',
        refresh_token: 'new-refresh-token',
        token_type: 'bearer',
        scope: 'tweet.read users.read',
        expires_in: 7200,
        refresh_token_expires_in: 86400,
      }),
      { status: 200 },
    ),
  );

  try {
    const result = await refreshXOAuthToken(userKey);
    assert.ok(result !== null, 'Expected result to be non-null');
    assert.equal(result!.accessToken, 'new-access-token');
    assert.equal(result!.refreshToken, 'new-refresh-token');

    // Verify the stored token is updated
    const stored = await getXOAuthTokens(userKey);
    assert.equal(stored?.accessToken, 'new-access-token');
    assert.equal(stored?.refreshToken, 'new-refresh-token');
  } finally {
    fetchMock.mock.restore();
  }
});

test('refreshXOAuthToken with no new refresh_token in response preserves null', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'old-access',
    refreshToken: 'old-refresh',
    expiresAt: new Date(Date.now() + 60_000),
  });

  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    new Response(
      JSON.stringify({ access_token: 'new-access-only', token_type: 'bearer' }),
      { status: 200 },
    ),
  );

  try {
    const result = await refreshXOAuthToken(userKey);
    assert.ok(result !== null);
    assert.equal(result!.accessToken, 'new-access-only');
    assert.equal(result!.refreshToken, null);
  } finally {
    fetchMock.mock.restore();
  }
});

// --- getXOAuthTokensWithRefresh ---

test('getXOAuthTokensWithRefresh returns null when no tokens exist', async () => {
  const result = await getXOAuthTokensWithRefresh('nonexistent_key_withrefresh');
  assert.equal(result, null);
});

test('getXOAuthTokensWithRefresh returns tokens as-is when no expiresAt', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'persistent-access',
    refreshToken: 'persistent-refresh',
    // no expiresAt
  });

  const result = await getXOAuthTokensWithRefresh(userKey);
  assert.ok(result !== null);
  assert.equal(result!.accessToken, 'persistent-access');
});

test('getXOAuthTokensWithRefresh returns tokens as-is when expiresAt is far in the future', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'fresh-access',
    refreshToken: 'valid-refresh',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour from now
  });

  // No fetch should be called
  const fetchCalls: unknown[] = [];
  const fetchMock = mock.method(globalThis, 'fetch', async (...args: unknown[]) => {
    fetchCalls.push(args);
    return new Response('', { status: 500 });
  });

  try {
    const result = await getXOAuthTokensWithRefresh(userKey);
    assert.ok(result !== null);
    assert.equal(result!.accessToken, 'fresh-access');
    assert.equal(fetchCalls.length, 0, 'fetch should not be called when token is fresh');
  } finally {
    fetchMock.mock.restore();
  }
});

test('getXOAuthTokensWithRefresh triggers refresh when token expires within 5 minutes', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'expiring-access',
    refreshToken: 'valid-refresh',
    expiresAt: new Date(Date.now() + 2 * 60 * 1000), // 2 min from now (< 5 min buffer)
  });

  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    new Response(
      JSON.stringify({
        access_token: 'refreshed-access',
        refresh_token: 'refreshed-refresh',
        token_type: 'bearer',
        expires_in: 7200,
      }),
      { status: 200 },
    ),
  );

  try {
    const result = await getXOAuthTokensWithRefresh(userKey);
    assert.ok(result !== null);
    assert.equal(result!.accessToken, 'refreshed-access');
    assert.equal(result!.refreshToken, 'refreshed-refresh');
    assert.equal(fetchMock.mock.callCount(), 1, 'fetch should be called once for token refresh');
  } finally {
    fetchMock.mock.restore();
  }
});

test('getXOAuthTokensWithRefresh returns original tokens when refresh fails', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'expiring-access',
    refreshToken: 'valid-refresh',
    expiresAt: new Date(Date.now() + 2 * 60 * 1000), // 2 min, within buffer
  });

  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({ error: 'server_error' }), { status: 500 }),
  );

  try {
    const result = await getXOAuthTokensWithRefresh(userKey);
    // Refresh failed, falls through to return original tokens
    assert.ok(result !== null);
    assert.equal(result!.accessToken, 'expiring-access');
  } finally {
    fetchMock.mock.restore();
  }
});

test('getXOAuthTokensWithRefresh does not refresh when token has no refreshToken even if expiring', async () => {
  const userKey = uniqueKey();
  await upsertXOAuthTokens({
    userKey,
    accessToken: 'expiring-access-no-refresh',
    // no refreshToken
    expiresAt: new Date(Date.now() + 2 * 60 * 1000),
  });

  const fetchCalls: unknown[] = [];
  const fetchMock = mock.method(globalThis, 'fetch', async (...args: unknown[]) => {
    fetchCalls.push(args);
    return new Response('', { status: 500 });
  });

  try {
    const result = await getXOAuthTokensWithRefresh(userKey);
    assert.ok(result !== null);
    assert.equal(result!.accessToken, 'expiring-access-no-refresh');
    assert.equal(fetchCalls.length, 0, 'fetch should not be called without a refresh token');
  } finally {
    fetchMock.mock.restore();
  }
});
