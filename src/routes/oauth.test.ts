import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { buildApp } from '../app';
import { withTestConfig } from '../config';
import { setOAuthTokenExchangerForTests, setOAuthUserInfoFetcherForTests } from './oauth';

afterEach(() => {
  setOAuthTokenExchangerForTests(null);
  setOAuthUserInfoFetcherForTests(null);
});

async function withApp<T>(fn: (app: ReturnType<typeof buildApp>) => Promise<T>) {
  const app = buildApp();
  try {
    return await fn(app);
  } finally {
    await app.close();
  }
}

const TEST_REDIRECT_URI = 'https://example.com/callback';
const TEST_ALLOWLIST = { oauthRedirectAllowlist: [TEST_REDIRECT_URI, 'https://app.newsintelapi.com/oauth/done'] };

function extractApiKeyFromHtml(html: string) {
  const match = html.match(/ni_live_[a-f0-9]{16}_[A-Za-z0-9_-]{24,}/);
  return match?.[0] || null;
}

/** Extract the state parameter from the authorize_url returned by /start */
function extractStateFromAuthorizeUrl(url: string): string {
  return new URL(url).searchParams.get('state') || '';
}

test('self-serve happy path: start -> callback -> plaintext key success page', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => ({
        access_token: 'x-access-token',
        refresh_token: 'x-refresh-token',
        token_type: 'bearer',
        scope: 'tweet.read users.read',
        expires_in: 3600,
        refresh_token_expires_in: 86400,
      }));

      setOAuthUserInfoFetcherForTests(async () => ({
        id: '19898989898',
        username: 'gabriel_stl',
        name: 'Gabriel',
      }));

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });

      assert.equal(startRes.statusCode, 200);
      assert.equal(startRes.json().success, true);
      assert.ok(startRes.json().poll_token, 'should return poll_token');
      assert.equal(startRes.json().state, undefined, 'state must not be returned directly');

      const authorizeUrl = startRes.json().authorize_url as string;
      const state = extractStateFromAuthorizeUrl(authorizeUrl);
      assert.ok(state, 'state must be embedded in authorize_url');

      const callbackRes = await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=auth-code-1`,
      });

      assert.equal(callbackRes.statusCode, 200);
      assert.match(String(callbackRes.headers['content-type']), /text\/html/);
      assert.match(callbackRes.body, /X connection completed/);
      const apiKey = extractApiKeyFromHtml(callbackRes.body);
      assert.ok(apiKey, 'plaintext key should be visible once on success page');

      const profileRes = await app.inject({
        method: 'GET',
        url: '/v1/profile',
        headers: {
          authorization: `Bearer ${apiKey}`,
        },
      });

      assert.equal(profileRes.statusCode, 503);
      assert.equal(profileRes.json().error?.code, 'auth_degraded_fail_safe');
    }),
  );
});

test('callback rejects invalid state', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'GET',
      url: '/oauth/x/callback?state=bad-state&code=abc',
    });

    assert.equal(res.statusCode, 400);
    assert.match(res.body, /Invalid or already used OAuth state/);
  });
});

test('callback rejects expired state', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      const now = Date.now();
      const originalNow = Date.now;

      try {
        Date.now = () => now;
        const startRes = await app.inject({
          method: 'POST',
          url: '/oauth/x/start',
          payload: { redirect_uri: TEST_REDIRECT_URI },
        });

        const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);
        Date.now = () => now + 601_000;

        const res = await app.inject({
          method: 'GET',
          url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=abc`,
        });

        assert.equal(res.statusCode, 400);
        assert.match(res.body, /state expired/i);
      } finally {
        Date.now = originalNow;
      }
    }),
  );
});

test('callback rejects replayed state', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => ({ access_token: 'x-access-token' }));
      setOAuthUserInfoFetcherForTests(async () => ({ id: '12345', username: 'user1' }));

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });

      const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);

      const first = await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=abc`,
      });
      assert.equal(first.statusCode, 200);

      const replay = await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=abc2`,
      });
      assert.equal(replay.statusCode, 400);
      assert.match(replay.body, /already used OAuth state/);
    }),
  );
});

test('start rejects redirect_uri not in allowlist', async () => {
  await withTestConfig({ oauthRedirectAllowlist: ['https://allowed.example.com/cb'] }, () =>
    withApp(async (app) => {
      const cases = [
        { uri: 'https://evil.com/steal', label: 'https not in allowlist' },
        { uri: 'https://example.com/callback', label: 'https not in allowlist (similar domain)' },
        { uri: 'javascript:alert(1)', label: 'javascript scheme' },
        { uri: 'data:text/html,<h1>evil</h1>', label: 'data scheme' },
        { uri: '//evil.com/steal', label: 'protocol-relative' },
        { uri: 'ftp://evil.com/path', label: 'ftp scheme' },
        { uri: 'not-a-url', label: 'bare string' },
      ];

      for (const { uri, label } of cases) {
        const res = await app.inject({
          method: 'POST',
          url: '/oauth/x/start',
          payload: { redirect_uri: uri },
        });
        assert.equal(res.statusCode, 400, `${label} should be rejected`);
        assert.equal(res.json().error, 'invalid_redirect_uri', `${label} error code`);
      }
    }),
  );
});

test('start accepts redirect_uri in allowlist and http://localhost', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      const validCases = [
        TEST_REDIRECT_URI,
        'https://app.newsintelapi.com/oauth/done',
        'http://localhost:3000/callback',
        'http://localhost/callback',
      ];

      for (const uri of validCases) {
        const res = await app.inject({
          method: 'POST',
          url: '/oauth/x/start',
          payload: { redirect_uri: uri },
        });
        assert.equal(res.statusCode, 200, `${uri} should be accepted`);
        assert.equal(res.json().success, true);
      }
    }),
  );
});

test('start rejects non-localhost http even if in allowlist', async () => {
  await withTestConfig({ oauthRedirectAllowlist: ['http://evil.com/callback'] }, () =>
    withApp(async (app) => {
      const res = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: 'http://evil.com/callback' },
      });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error, 'invalid_redirect_uri');
    }),
  );
});

test('poll returns pending for unknown poll_token', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'GET',
      url: '/oauth/x/poll?poll_token=abcdef1234abcdef1234abcdef1234ab',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().success, true);
    assert.equal(res.json().status, 'pending');
  });
});

test('poll returns 400 for empty or short poll_token', async () => {
  await withApp(async (app) => {
    const empty = await app.inject({ method: 'GET', url: '/oauth/x/poll' });
    assert.equal(empty.statusCode, 400);

    const short = await app.inject({ method: 'GET', url: '/oauth/x/poll?poll_token=abc' });
    assert.equal(short.statusCode, 400);
    assert.equal(short.json().error, 'invalid_poll_token');
  });
});

test('poll returns completed with api_key using poll_token from start', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => ({
        access_token: 'x-access-poll',
        refresh_token: 'x-refresh-poll',
        token_type: 'bearer',
        scope: 'tweet.read users.read',
        expires_in: 3600,
      }));

      setOAuthUserInfoFetcherForTests(async () => ({
        id: '77777777',
        username: 'poll_user',
        name: 'Poll User',
      }));

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });
      const pollToken = startRes.json().poll_token as string;
      const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);

      // Before callback — should be pending
      const pendingRes = await app.inject({
        method: 'GET',
        url: `/oauth/x/poll?poll_token=${encodeURIComponent(pollToken)}`,
      });
      assert.equal(pendingRes.json().status, 'pending');

      // Complete the callback
      await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=poll-code`,
      });

      // After callback — should be completed with key
      const completedRes = await app.inject({
        method: 'GET',
        url: `/oauth/x/poll?poll_token=${encodeURIComponent(pollToken)}`,
      });
      assert.equal(completedRes.json().success, true);
      assert.equal(completedRes.json().status, 'completed');
      assert.ok(completedRes.json().api_key, 'should return api_key');
      assert.match(completedRes.json().api_key, /^ni_live_/);
      assert.equal(completedRes.json().username, 'poll_user');
      assert.equal(completedRes.json().workspace_id, 'default');
    }),
  );
});

test('poll cannot retrieve api_key using OAuth state (only poll_token works)', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => ({
        access_token: 'x-access-state-theft',
        token_type: 'bearer',
      }));

      setOAuthUserInfoFetcherForTests(async () => ({
        id: '88888888',
        username: 'state_theft_target',
      }));

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });
      const pollToken = startRes.json().poll_token as string;
      const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);

      // Complete the callback
      await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=steal-code`,
      });

      // Attacker tries to poll using the state they intercepted from the redirect URL
      const attackRes = await app.inject({
        method: 'GET',
        url: `/oauth/x/poll?poll_token=${encodeURIComponent(state)}`,
      });
      // State is not a valid poll_token — result should be pending (not found), not completed
      assert.equal(attackRes.json().status, 'pending', 'state alone must not retrieve api_key');
      assert.equal(attackRes.json().api_key, undefined, 'api_key must not leak via state');

      // Legitimate caller with poll_token can still retrieve
      const legitimateRes = await app.inject({
        method: 'GET',
        url: `/oauth/x/poll?poll_token=${encodeURIComponent(pollToken)}`,
      });
      assert.equal(legitimateRes.json().status, 'completed');
      assert.ok(legitimateRes.json().api_key, 'poll_token holder should get the key');
    }),
  );
});

test('poll returns error after failed callback', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => {
        throw new Error('exchange_failed');
      });

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });
      const pollToken = startRes.json().poll_token as string;
      const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);

      // Trigger failed callback
      await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=fail-code`,
      });

      // Poll should return error
      const errorRes = await app.inject({
        method: 'GET',
        url: `/oauth/x/poll?poll_token=${encodeURIComponent(pollToken)}`,
      });
      assert.equal(errorRes.json().success, false);
      assert.equal(errorRes.json().status, 'error');
      assert.equal(errorRes.json().error, 'authorization_failed');
    }),
  );
});

test('callback returns safe provider error page on token exchange failure', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => {
        throw new Error('provider_down_with_sensitive_token_abc123');
      });

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });

      const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);

      const res = await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=abc`,
      });

      assert.equal(res.statusCode, 502);
      assert.match(res.body, /Could not complete X authorization/);
      assert.equal(res.body.includes('abc123'), false);
    }),
  );
});

test('success page does not contain localStorage', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => ({
        access_token: 'x-access-token',
      }));
      setOAuthUserInfoFetcherForTests(async () => ({
        id: '333',
        username: 'no_ls_user',
      }));

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });
      const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);

      const res = await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=code1`,
      });

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.includes('localStorage'), false, 'success page must not reference localStorage');
    }),
  );
});

test('successful callback sets HttpOnly session cookie', async () => {
  await withTestConfig(TEST_ALLOWLIST, () =>
    withApp(async (app) => {
      setOAuthTokenExchangerForTests(async () => ({
        access_token: 'x-access-cookie',
        refresh_token: 'x-refresh-cookie',
        token_type: 'bearer',
        scope: 'tweet.read users.read',
        expires_in: 3600,
      }));
      setOAuthUserInfoFetcherForTests(async () => ({
        id: '444',
        username: 'cookie_user',
      }));

      const startRes = await app.inject({
        method: 'POST',
        url: '/oauth/x/start',
        payload: { redirect_uri: TEST_REDIRECT_URI },
      });
      const state = extractStateFromAuthorizeUrl(startRes.json().authorize_url);

      const res = await app.inject({
        method: 'GET',
        url: `/oauth/x/callback?state=${encodeURIComponent(state)}&code=code2`,
      });

      assert.equal(res.statusCode, 200);
      const setCookie = String(res.headers['set-cookie'] || '');
      assert.match(setCookie, /newsintel_session=/, 'should set session cookie');
      assert.match(setCookie, /HttpOnly/i, 'cookie must be HttpOnly');
      assert.match(setCookie, /SameSite=Lax/i, 'cookie must be SameSite=Lax');
      assert.match(setCookie, /Max-Age=604800/i, 'cookie must have 7-day Max-Age');
    }),
  );
});

test('/portal/session returns authenticated when session cookie holds valid key', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'GET',
      url: '/portal/session',
      headers: {
        cookie: 'newsintel_session=test-newsintel-key',
      },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().authenticated, true);
  });
});

test('/portal/session returns unauthenticated for invalid token', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'GET',
      url: '/portal/session',
      headers: {
        cookie: 'newsintel_session=garbage-invalid-token',
      },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().authenticated, false, 'invalid token must not be treated as authenticated');
  });
});

test('/portal/session returns unauthenticated without cookie', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'GET',
      url: '/portal/session',
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().authenticated, false);
  });
});

test('/portal/session/clear removes session cookie', async () => {
  await withApp(async (app) => {
    const res = await app.inject({
      method: 'POST',
      url: '/portal/session/clear',
      headers: {
        cookie: 'newsintel_session=some-test-token',
      },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().success, true);
    const setCookie = String(res.headers['set-cookie'] || '');
    assert.match(setCookie, /newsintel_session=/, 'should clear session cookie');
    assert.match(setCookie, /Max-Age=0/i, 'cookie must be expired');
  });
});

test('API auth accepts session cookie as fallback', async () => {
  await withApp(async (app) => {
    // Use a valid static API key via cookie instead of Authorization header
    const res = await app.inject({
      method: 'GET',
      url: '/v1/profile',
      headers: {
        cookie: 'newsintel_session=test-newsintel-key',
      },
    });

    // Should not be 401 — the cookie should be accepted as auth
    assert.notEqual(res.statusCode, 401, 'session cookie should be accepted for auth');
  });
});
