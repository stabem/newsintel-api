import { createHash, randomBytes } from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { config } from '../config';
import { bearerAuth } from '../lib/auth';
import { userKeyFromRequest } from '../lib/userKey';
import { upsertXOAuthTokens } from '../lib/xOAuthTokens';

type PendingState = {
  state: string;
  codeVerifier: string;
  userKey: string;
  redirectUri: string;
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

type TokenExchanger = (input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}) => Promise<TokenExchangeResult>;

let tokenExchanger: TokenExchanger | null = null;

function base64Url(input: Buffer) {
  return input
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

function codeChallengeFromVerifier(verifier: string) {
  return base64Url(createHash('sha256').update(verifier, 'utf8').digest());
}

function getTokenExchanger(): TokenExchanger {
  if (tokenExchanger) return tokenExchanger;

  return async ({ code, codeVerifier, redirectUri }) => {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      client_id: config.xOAuthClientId,
    });

    if (config.xOAuthClientSecret) {
      body.set('client_secret', config.xOAuthClientSecret);
    }

    const res = await fetch(config.xOAuthTokenUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!res.ok) {
      const msg = await res.text().catch(() => 'token_exchange_failed');
      throw new Error(`token_exchange_failed:${res.status}:${msg.slice(0, 200)}`);
    }

    return (await res.json()) as TokenExchangeResult;
  };
}

function purgeExpiredStates(ttlMs: number) {
  const now = Date.now();
  for (const [state, entry] of pendingStates.entries()) {
    if (now - entry.createdAt > ttlMs) {
      pendingStates.delete(state);
    }
  }
}

export function setOAuthTokenExchangerForTests(fn: TokenExchanger | null) {
  tokenExchanger = fn;
}

export async function oauthRoutes(app: FastifyInstance) {
  app.post('/oauth/x/start', { preHandler: bearerAuth }, async (request, reply) => {
    if (!config.xOAuthClientId) {
      return reply.code(503).send({ success: false, error: 'oauth_not_configured' });
    }

    const body = (request.body || {}) as { redirect_uri?: string };
    const redirectUri = (body.redirect_uri || config.xOAuthRedirectUri || '').trim();
    if (!redirectUri) {
      return reply.code(400).send({ success: false, error: 'missing_redirect_uri' });
    }

    purgeExpiredStates(config.oauthStateTtlSec * 1000);

    const state = base64Url(randomBytes(24));
    const codeVerifier = base64Url(randomBytes(64));
    const codeChallenge = codeChallengeFromVerifier(codeVerifier);
    const userKey = userKeyFromRequest(request as any);

    pendingStates.set(state, {
      state,
      codeVerifier,
      userKey,
      redirectUri,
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

    return {
      success: true,
      provider: 'x',
      authorize_url: authUrl.toString(),
      state,
    };
  });

  app.get('/oauth/x/callback', async (request, reply) => {
    const query = (request.query || {}) as Record<string, string | undefined>;
    const state = (query.state || '').trim();
    const code = (query.code || '').trim();

    if (!state) {
      return reply.code(400).send({ success: false, error: 'missing_state' });
    }

    const pending = pendingStates.get(state);
    if (!pending) {
      return reply.code(400).send({ success: false, error: 'invalid_state' });
    }

    pendingStates.delete(state);

    if (Date.now() - pending.createdAt > config.oauthStateTtlSec * 1000) {
      return reply.code(400).send({ success: false, error: 'invalid_state' });
    }

    if (!code) {
      return reply.code(400).send({ success: false, error: 'missing_code' });
    }

    try {
      const tokenData = await getTokenExchanger()({
        code,
        codeVerifier: pending.codeVerifier,
        redirectUri: pending.redirectUri,
      });

      if (!tokenData.access_token) {
        throw new Error('token_exchange_missing_access_token');
      }

      const now = Date.now();
      const expiresAt = tokenData.expires_in ? new Date(now + tokenData.expires_in * 1000) : null;
      const refreshExpiresAt = tokenData.refresh_token_expires_in
        ? new Date(now + tokenData.refresh_token_expires_in * 1000)
        : null;

      const stored = await upsertXOAuthTokens({
        userKey: pending.userKey,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenType: tokenData.token_type,
        scope: tokenData.scope,
        expiresAt,
        refreshExpiresAt,
      });

      return {
        success: true,
        provider: 'x',
        token: {
          token_type: stored.token_type,
          scope: stored.scope,
          expires_at: stored.expires_at,
          refresh_expires_at: stored.refresh_expires_at,
          updated_at: stored.updated_at,
        },
      };
    } catch (error) {
      request.log.error({ err: error }, 'x_oauth_callback_failed');
      return reply.code(502).send({ success: false, error: 'token_exchange_failed' });
    }
  });
}
