import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { config } from '../config';
import { getRedis } from '../lib/cache';
import { logger } from '../lib/logger';
import { provisionDynamicApiKeyForIdentity } from '../lib/dynamicApiKeys';
import { setPortalSessionCookie } from '../lib/portalSession';
import { userKeyFromAuth, userKeyFromXIdentity } from '../lib/userKey';
import { upsertXOAuthTokens } from '../lib/xOAuthTokens';
import { linkXIdentityToProfile, syncProfile } from '../services/profileProvider';

type PendingState = {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  workspaceId: string;
  pollTokenHash: string;
  createdAt: number;
};

type OAuthResult = {
  status: 'completed' | 'error';
  api_key?: string;
  username?: string;
  workspace_id?: string;
  error?: string;
  completedAt: number;
};

/* In-memory fallback when Redis is unavailable */
const pendingStates = new Map<string, PendingState>();
const oauthResults = new Map<string, OAuthResult>();

const OAUTH_STATE_PREFIX = 'oauth:state:';
const OAUTH_RESULT_PREFIX = 'oauth:result:';
const OAUTH_STATE_TTL_SEC = 600;
const OAUTH_RESULT_TTL_SEC = 300;

async function storeResult(state: string, result: OAuthResult): Promise<void> {
  oauthResults.set(state, result);
  try {
    const redis = getRedis();
    await redis.set(
      `${OAUTH_RESULT_PREFIX}${state}`,
      JSON.stringify(result),
      'EX',
      OAUTH_RESULT_TTL_SEC,
    );
  } catch {
    /* Redis unavailable — in-memory is sufficient */
  }
}

async function getResult(state: string): Promise<OAuthResult | null> {
  const mem = oauthResults.get(state);
  if (mem) return mem;
  try {
    const redis = getRedis();
    const raw = await redis.get(`${OAUTH_RESULT_PREFIX}${state}`);
    if (raw) return JSON.parse(raw) as OAuthResult;
  } catch {
    /* Redis unavailable */
  }
  return null;
}

async function storeState(state: string, entry: PendingState): Promise<void> {
  try {
    const redis = getRedis();
    await redis.set(
      `${OAUTH_STATE_PREFIX}${state}`,
      JSON.stringify(entry),
      'EX',
      OAUTH_STATE_TTL_SEC,
    );
    return;
  } catch {
    /* Redis unavailable — fall back to in-memory */
  }
  pendingStates.set(state, entry);
}

async function consumeState(state: string): Promise<PendingState | null> {
  try {
    const redis = getRedis();
    const key = `${OAUTH_STATE_PREFIX}${state}`;
    const raw = await redis.get(key);
    if (raw) {
      await redis.del(key);
      return JSON.parse(raw) as PendingState;
    }
    /* Key not found in Redis — could have been stored in-memory (mixed mode) */
  } catch {
    /* Redis unavailable — fall back to in-memory */
  }

  const entry = pendingStates.get(state) ?? null;
  if (entry) pendingStates.delete(state);
  return entry;
}

type TokenExchangeResult = {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  scope?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
};

type XUserInfoResult = {
  id: string;
  username?: string;
  name?: string;
};

type TokenExchanger = (input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}) => Promise<TokenExchangeResult>;

type UserInfoFetcher = (input: { accessToken: string }) => Promise<XUserInfoResult>;

let tokenExchanger: TokenExchanger | null = null;
let userInfoFetcher: UserInfoFetcher | null = null;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function base64Url(input: Buffer) {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function codeChallengeFromVerifier(verifier: string) {
  return base64Url(createHash('sha256').update(verifier, 'utf8').digest());
}

function getTokenExchanger(): TokenExchanger {
  if (tokenExchanger) return tokenExchanger;

  return async ({ code, codeVerifier, redirectUri }) => {
    const bodyBase = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      client_id: config.xOAuthClientId,
    });

    const sendTokenRequest = async (headers: Record<string, string>, body: URLSearchParams) => {
      return fetch(config.xOAuthTokenUrl, {
        method: 'POST',
        headers,
        body: body.toString(),
      });
    };

    let res: Response;

    if (config.xOAuthClientSecret) {
      // Confidential client flow preferred by many OAuth providers (including X):
      // client credentials via HTTP Basic auth.
      const basic = Buffer.from(`${config.xOAuthClientId}:${config.xOAuthClientSecret}`).toString('base64');
      res = await sendTokenRequest(
        {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${basic}`,
        },
        new URLSearchParams(bodyBase),
      );

      // Fallback: some app configs behave like public clients (PKCE only, no secret auth).
      if (!res.ok && (res.status === 400 || res.status === 401)) {
        res = await sendTokenRequest(
          { 'content-type': 'application/x-www-form-urlencoded' },
          new URLSearchParams(bodyBase),
        );
      }
    } else {
      res = await sendTokenRequest(
        { 'content-type': 'application/x-www-form-urlencoded' },
        new URLSearchParams(bodyBase),
      );
    }

    if (!res.ok) throw new Error(`token_exchange_failed:${res.status}`);
    return (await res.json()) as TokenExchangeResult;
  };
}

function getUserInfoFetcher(): UserInfoFetcher {
  if (userInfoFetcher) return userInfoFetcher;

  return async ({ accessToken }) => {
    const res = await fetch('https://api.x.com/2/users/me?user.fields=username,name', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'newsintel-api/1.0',
      },
    });

    if (!res.ok) throw new Error(`userinfo_fetch_failed:${res.status}`);

    type XUserMeResponse = { data?: { id?: string; username?: string; name?: string } };
    const json = (await res.json()) as XUserMeResponse;
    const data = json?.data || {};
    const id = String(data.id || '').trim();
    if (!id) throw new Error('userinfo_missing_id');

    return {
      id,
      username: data.username ? String(data.username) : undefined,
      name: data.name ? String(data.name) : undefined,
    };
  };
}

function purgeExpiredStates(ttlMs: number) {
  const now = Date.now();
  for (const [state, entry] of pendingStates.entries()) {
    if (now - entry.createdAt > ttlMs) pendingStates.delete(state);
  }
}

/**
 * Validate that a redirect URI is in the server-side allowlist.
 * Prevents open-redirect attacks by requiring exact match against
 * OAUTH_REDIRECT_ALLOWLIST / X_OAUTH_REDIRECT_URI config values.
 * http://localhost is always allowed for local development.
 */
function isAllowedRedirectUri(uri: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }

  // Always allow http://localhost for local development
  if (parsed.protocol === 'http:' && parsed.hostname === 'localhost') return true;

  // Reject anything that isn't https://
  if (parsed.protocol !== 'https:') return false;

  // Build effective allowlist from explicit config + server redirect URI
  const allowlist = [...config.oauthRedirectAllowlist];
  if (config.xOAuthRedirectUri && !allowlist.includes(config.xOAuthRedirectUri)) {
    allowlist.push(config.xOAuthRedirectUri);
  }

  // Must match an entry exactly
  return allowlist.length > 0 && allowlist.includes(uri);
}

function portalLikePage(title: string, body: string, actionsHtml: string, extraScript = '') {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel Portal</title>
  <style>
    :root {
      color-scheme: dark;
      --bg-0: #060a12;
      --bg-1: #090f18;
      --bg-2: #0d1522;
      --surface: #0f141d;
      --line: #2a3446;
      --text: #e8edf7;
      --muted: #b7c3d9;
      --muted-2: #95a4be;
      --primary: #1f7aed;
      --primary-line: #385172;
    }
    body {
      margin: 0;
      min-height: 100vh;
      background: radial-gradient(circle at 20% 0%, var(--bg-2) 0%, var(--bg-1) 45%, var(--bg-0) 100%);
      color: var(--text);
      font-family: Inter, system-ui, sans-serif;
      display: grid;
      place-items: center;
      padding: 20px;
    }
    .shell {
      width: min(860px, 100%);
      border-radius: 22px;
      border: 1px solid var(--line);
      background: var(--surface);
      box-shadow: 0 18px 42px rgba(2, 8, 20, .38);
      padding: 26px;
    }
    .brand { color: #9fb3d1; font-size: 13px; margin-bottom: 8px; }
    h1 { margin: 0 0 8px; font-size: 30px; }
    p { color: var(--muted); margin: 0 0 16px; line-height: 1.5; }
    .key { background:#0a111d; border:1px solid #2f425d; border-radius:14px; padding:14px; word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .row { display:flex; gap:10px; flex-wrap:wrap; margin-top:12px; }
    .btn { background:var(--primary); color:#fff; border:none; border-radius:999px; padding:10px 16px; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; cursor:pointer; }
    .btn.ghost { background:transparent; border:1px solid var(--primary-line); }
    .hint { margin-top:12px; font-size:13px; color:var(--muted-2); }
  </style>
</head>
<body>
  <main class="shell">
    <div class="brand">NewsIntel Portal</div>
    <h1>${title}</h1>
    <p>${body}</p>
    ${actionsHtml}
  </main>
  ${extraScript}
</body>
</html>`;
}

function successPage(input: { key: string; username?: string; workspaceId: string }) {
  const username = input.username ? `@${escapeHtml(input.username)}` : 'your account';
  const wsId = escapeHtml(input.workspaceId);
  const key = escapeHtml(input.key);
  const body = `Key issued for ${username} in workspace <strong>${wsId}</strong>. Redirecting to dashboard in <strong id="count">2</strong>s.`;
  const actions = `
    <div class="key" id="key">${key}</div>
    <div class="row">
      <button id="copyBtn" class="btn">Copy token</button>
      <a class="btn ghost" href="/portal">Go to dashboard now</a>
    </div>
    <div class="hint">Your session has been saved. Copy this key now if you need it for CLI access.</div>
  `;

  const script = `<script>(function(){
      const txt = document.getElementById('key').textContent || '';
      document.getElementById('copyBtn').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(txt); document.getElementById('copyBtn').textContent = 'Token copied'; } catch {}
      });
      let left = 2; const c = document.getElementById('count');
      const timer = setInterval(() => {
        left -= 1; if (c) c.textContent = String(Math.max(0, left));
        if (left <= 0) { clearInterval(timer); window.location.href = '/portal'; }
      }, 1000);
    })();</script>`;

  return portalLikePage('X connection completed', body, actions, script);
}

function errorPage(message: string) {
  const actions = `
    <div class="row">
      <a class="btn" href="/portal">Back to dashboard</a>
      <a class="btn ghost" href="/portal#connect">Try again</a>
    </div>
  `;
  return portalLikePage('Could not complete the connection', escapeHtml(message), actions);
}

export function setOAuthTokenExchangerForTests(fn: TokenExchanger | null) {
  tokenExchanger = fn;
}

export function setOAuthUserInfoFetcherForTests(fn: UserInfoFetcher | null) {
  userInfoFetcher = fn;
}

const oauthStartBodySchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      redirect_uri: { type: 'string', maxLength: 2000 },
      workspace_id: { type: 'string', maxLength: 100 },
    },
  },
} as const;

const oauthCallbackQuerySchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      state: { type: 'string', maxLength: 500 },
      code: { type: 'string', maxLength: 2000 },
      error: { type: 'string', maxLength: 200 },
    },
  },
} as const;

export async function oauthRoutes(app: FastifyInstance) {
  if (config.xOAuthClientId && config.oauthRedirectAllowlist.length === 0 && !config.xOAuthRedirectUri) {
    logger.warn({ component: 'oauth' }, 'OAUTH_REDIRECT_ALLOWLIST and X_OAUTH_REDIRECT_URI are both empty — all non-localhost OAuth starts will be rejected');
  }

  app.post('/oauth/x/start', { config: { rateLimit: { max: 12, timeWindow: '1 minute' } }, schema: oauthStartBodySchema }, async (request, reply) => {
    if (!config.xOAuthClientId) return reply.code(503).send({ success: false, error: 'oauth_not_configured' });

    const body = (request.body || {}) as { redirect_uri?: string; workspace_id?: string };
    const redirectUri = (body.redirect_uri || config.xOAuthRedirectUri || '').trim();
    const workspaceId = String(body.workspace_id || config.defaultWorkspaceId).trim().toLowerCase();

    if (!redirectUri) return reply.code(400).send({ success: false, error: 'missing_redirect_uri' });
    if (!isAllowedRedirectUri(redirectUri)) return reply.code(400).send({ success: false, error: 'invalid_redirect_uri' });

    purgeExpiredStates(config.oauthStateTtlSec * 1000);

    const state = base64Url(randomBytes(24));
    const codeVerifier = base64Url(randomBytes(64));
    const codeChallenge = codeChallengeFromVerifier(codeVerifier);
    const pollToken = base64Url(randomBytes(24));
    const pollTokenHash = createHash('sha256').update(pollToken, 'utf8').digest('hex');

    await storeState(state, {
      state,
      codeVerifier,
      redirectUri,
      workspaceId,
      pollTokenHash,
      createdAt: Date.now(),
    });

    const authUrl = new URL(config.xOAuthAuthorizeUrl);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', config.xOAuthClientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('scope', config.xOAuthScopes.join(' '));
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');

    return { success: true, provider: 'x', authorize_url: authUrl.toString(), poll_token: pollToken };
  });

  // CLI polling endpoint — returns JSON with API key after callback completes.
  // Requires poll_token (returned from /start), NOT the OAuth state parameter.
  // This prevents key theft by anyone who only intercepts the state from redirect URLs.
  app.get('/oauth/x/poll', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const query = (request.query || {}) as Record<string, string | undefined>;
    const pollToken = (query.poll_token || '').trim();
    if (!pollToken || pollToken.length < 10 || pollToken.length > 500) {
      return reply.code(400).send({ success: false, error: 'invalid_poll_token' });
    }

    const pollTokenHash = createHash('sha256').update(pollToken, 'utf8').digest('hex');
    const result = await getResult(pollTokenHash);
    if (!result) {
      return { success: true, status: 'pending' };
    }

    // Clean up after delivery to avoid memory leaks
    oauthResults.delete(pollTokenHash);

    if (result.status === 'error') {
      return { success: false, status: 'error', error: result.error };
    }

    return {
      success: true,
      status: 'completed',
      api_key: result.api_key,
      username: result.username,
      workspace_id: result.workspace_id,
    };
  });

  app.get('/oauth/x/callback', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: oauthCallbackQuerySchema }, async (request, reply) => {
    const query = (request.query || {}) as Record<string, string | undefined>;
    const state = (query.state || '').trim();
    const code = (query.code || '').trim();

    if (!state) {
      return reply.code(400).type('text/html; charset=utf-8').send(errorPage('Missing state parameter.'));
    }

    const pending = await consumeState(state);
    if (!pending) {
      return reply.code(400).type('text/html; charset=utf-8').send(errorPage('Invalid or already used OAuth state.'));
    }

    if (Date.now() - pending.createdAt > config.oauthStateTtlSec * 1000) {
      return reply.code(400).type('text/html; charset=utf-8').send(errorPage('OAuth state expired. Please try again.'));
    }

    if (!code) {
      return reply.code(400).type('text/html; charset=utf-8').send(errorPage('Missing authorization code.'));
    }

    try {
      const tokenData = await getTokenExchanger()({
        code,
        codeVerifier: pending.codeVerifier,
        redirectUri: pending.redirectUri,
      });

      if (!tokenData.access_token) throw new Error('token_exchange_missing_access_token');

      const me = await getUserInfoFetcher()({ accessToken: tokenData.access_token });
      const userKey = userKeyFromXIdentity(me.id, pending.workspaceId);

      const now = Date.now();
      const expiresAt = tokenData.expires_in ? new Date(now + tokenData.expires_in * 1000) : null;
      const refreshExpiresAt = tokenData.refresh_token_expires_in
        ? new Date(now + tokenData.refresh_token_expires_in * 1000)
        : null;

      await upsertXOAuthTokens({
        userKey,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenType: tokenData.token_type,
        scope: tokenData.scope,
        expiresAt,
        refreshExpiresAt,
      });

      const created = await provisionDynamicApiKeyForIdentity({
        workspaceId: pending.workspaceId,
        userKey,
        name: me.username ? `selfserve-x-${me.username}` : 'selfserve-x',
      });

      // Backward-compatible mapping: runtime routes often derive userKey from the presented bearer.
      // Keep token available for both identity-based and bearer-derived user keys.
      const bearerDerivedUserKey = userKeyFromAuth(created.key, pending.workspaceId);
      if (bearerDerivedUserKey !== userKey) {
        await upsertXOAuthTokens({
          userKey: bearerDerivedUserKey,
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token,
          tokenType: tokenData.token_type,
          scope: tokenData.scope,
          expiresAt,
          refreshExpiresAt,
        });
      }

      // Link X identity to both user_key variants so x-api sync works
      for (const key of [userKey, bearerDerivedUserKey]) {
        linkXIdentityToProfile(key, me.id, me.username).catch(() => {});
      }

      // Fire-and-forget: sync following list for both userKey variants
      const keysToSync = [userKey];
      if (bearerDerivedUserKey !== userKey) keysToSync.push(bearerDerivedUserKey);

      for (const syncKey of keysToSync) {
        syncProfile(syncKey, { mode: 'x-api', x_username: me.username }).catch((err) => {
          request.log.warn({ code: 'auto_sync_failed', userKey: syncKey, error: String(err?.message) }, 'auto_sync_failed');
        });
      }

      // Store result for CLI polling — keyed by pollTokenHash so only the /start caller can retrieve it
      await storeResult(pending.pollTokenHash, {
        status: 'completed',
        api_key: created.key,
        username: me.username,
        workspace_id: pending.workspaceId,
        completedAt: Date.now(),
      });

      // Set HttpOnly session cookie for portal browser flow
      setPortalSessionCookie(reply, created.key, request);

      return reply.type('text/html; charset=utf-8').send(
        successPage({ key: created.key, username: me.username, workspaceId: pending.workspaceId }),
      );
    } catch (error: any) {
      request.log.error(
        {
          code: 'x_oauth_callback_failed',
          reason: String(error?.message || 'unknown_error').slice(0, 140),
        },
        'x_oauth_callback_failed',
      );

      // Store error result for CLI polling — keyed by pollTokenHash
      await storeResult(pending.pollTokenHash, {
        status: 'error',
        error: 'authorization_failed',
        completedAt: Date.now(),
      });

      return reply.code(502).type('text/html; charset=utf-8').send(errorPage('Could not complete X authorization. Please retry.'));
    }
  });
}
