import { createHash, randomBytes } from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { config } from '../config';
import { provisionDynamicApiKeyForIdentity } from '../lib/dynamicApiKeys';
import { userKeyFromAuth, userKeyFromXIdentity } from '../lib/userKey';
import { upsertXOAuthTokens } from '../lib/xOAuthTokens';

type PendingState = {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  workspaceId: string;
  createdAt: number;
};

const pendingStates = new Map<string, PendingState>();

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

    let res;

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

    const json = (await res.json()) as any;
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

function successPage(input: { key: string; username?: string; workspaceId: string }) {
  const username = input.username ? `@${input.username}` : 'sua conta';
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel Portal · Conexão concluída</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; background: #060a12; color: #e8edf7; font-family: Inter, system-ui, sans-serif; }
    .wrap { max-width: 860px; margin: 48px auto; padding: 0 18px; }
    .card { background:#0f1625; border:1px solid #26344b; border-radius:20px; padding:24px; box-shadow:0 18px 40px rgba(1,6,14,.35); }
    h1 { margin:0 0 8px; font-size:30px; }
    p { color:#b4bfd2; margin: 0 0 18px; }
    .key { background:#0a111d; border:1px solid #2f425d; border-radius:14px; padding:14px; word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .hint { margin-top:14px; font-size:13px; color:#93a1b7; }
    .row { display:flex; gap:10px; flex-wrap:wrap; margin-top:12px; }
    button, a.btn { background:#1f7aed; color:#fff; border:none; border-radius:999px; padding:10px 16px; font-weight:700; cursor:pointer; text-decoration:none; display:inline-flex; align-items:center; }
    .ghost { background:transparent; border:1px solid #385172; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Conexão com X concluída</h1>
      <p>Chave gerada para ${username} no workspace <strong>${input.workspaceId}</strong>. Redirecionando para o dashboard em <strong id="count">2</strong>s.</p>
      <div class="key" id="key">${input.key}</div>
      <div class="row">
        <button id="copyBtn">Copiar token</button>
        <a class="btn ghost" href="/portal">Ir agora para o dashboard</a>
      </div>
      <div class="hint">A chave também fica salva neste navegador para você não precisar reconectar toda hora.</div>
    </div>
  </div>
  <script>
    (function(){
      const txt = document.getElementById('key').textContent || '';
      try { localStorage.setItem('newsintel_api_key', txt); } catch {}

      document.getElementById('copyBtn').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(txt);
          document.getElementById('copyBtn').textContent = 'Token copiado';
        } catch {}
      });

      let left = 2;
      const c = document.getElementById('count');
      const timer = setInterval(() => {
        left -= 1;
        if (c) c.textContent = String(Math.max(0, left));
        if (left <= 0) {
          clearInterval(timer);
          window.location.href = '/portal';
        }
      }, 1000);
    })();
  </script>
</body>
</html>`;
}

function errorPage(message: string) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel Portal · Conexão pendente</title>
  <style>
    body { margin:0; background:#060a12; color:#e8edf7; font-family:Inter,system-ui,sans-serif; }
    .wrap{max-width:860px;margin:48px auto;padding:0 18px}
    .card{background:#0f1625;border:1px solid #26344b;border-radius:20px;padding:24px;box-shadow:0 18px 40px rgba(1,6,14,.35)}
    h1{margin:0 0 8px;font-size:30px}
    p{color:#b4bfd2;margin:0 0 16px}
    .row{display:flex;gap:10px;flex-wrap:wrap}
    a.btn{background:#1f7aed;color:#fff;border:none;border-radius:999px;padding:10px 16px;font-weight:700;text-decoration:none;display:inline-flex;align-items:center}
    a.btn.ghost{background:transparent;border:1px solid #385172}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Não foi possível concluir a conexão</h1>
      <p>${message}</p>
      <div class="row">
        <a class="btn" href="/portal">Voltar ao dashboard</a>
        <a class="btn ghost" href="/portal#connect">Tentar novamente</a>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function setOAuthTokenExchangerForTests(fn: TokenExchanger | null) {
  tokenExchanger = fn;
}

export function setOAuthUserInfoFetcherForTests(fn: UserInfoFetcher | null) {
  userInfoFetcher = fn;
}

export async function oauthRoutes(app: FastifyInstance) {
  app.post('/oauth/x/start', { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (!config.xOAuthClientId) return reply.code(503).send({ success: false, error: 'oauth_not_configured' });

    const body = (request.body || {}) as { redirect_uri?: string; workspace_id?: string };
    const redirectUri = (body.redirect_uri || config.xOAuthRedirectUri || '').trim();
    const workspaceId = String(body.workspace_id || config.defaultWorkspaceId).trim().toLowerCase();

    if (!redirectUri) return reply.code(400).send({ success: false, error: 'missing_redirect_uri' });

    purgeExpiredStates(config.oauthStateTtlSec * 1000);

    const state = base64Url(randomBytes(24));
    const codeVerifier = base64Url(randomBytes(64));
    const codeChallenge = codeChallengeFromVerifier(codeVerifier);

    pendingStates.set(state, {
      state,
      codeVerifier,
      redirectUri,
      workspaceId,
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

    return { success: true, provider: 'x', authorize_url: authUrl.toString(), state };
  });

  app.get('/oauth/x/callback', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const query = (request.query || {}) as Record<string, string | undefined>;
    const state = (query.state || '').trim();
    const code = (query.code || '').trim();

    if (!state) {
      return reply.code(400).type('text/html; charset=utf-8').send(errorPage('Missing state parameter.'));
    }

    const pending = pendingStates.get(state);
    if (!pending) {
      return reply.code(400).type('text/html; charset=utf-8').send(errorPage('Invalid or already used OAuth state.'));
    }

    pendingStates.delete(state);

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
      return reply.code(502).type('text/html; charset=utf-8').send(errorPage('Could not complete X authorization. Please retry.'));
    }
  });
}
