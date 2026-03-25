import { randomUUID } from 'node:crypto';
import { decryptString, encryptString } from './crypto';
import { getDbPool } from './db';
import { logger } from './logger';

type TokenRecord = {
  id: string;
  user_key: string;
  provider: 'x';
  access_token_enc: string;
  refresh_token_enc: string | null;
  token_type: string | null;
  scope: string | null;
  expires_at: string | null;
  refresh_expires_at: string | null;
  created_at: string;
  updated_at: string;
};

const inMemoryTokens = new Map<string, TokenRecord>();

function nowIso() {
  return new Date().toISOString();
}

function toIso(value: string | null | undefined): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

export async function upsertXOAuthTokens(input: {
  userKey: string;
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  scope?: string;
  expiresAt?: Date | null;
  refreshExpiresAt?: Date | null;
}) {
  const now = nowIso();
  const current = inMemoryTokens.get(input.userKey);
  const record: TokenRecord = {
    id: current?.id || randomUUID(),
    user_key: input.userKey,
    provider: 'x',
    access_token_enc: encryptString(input.accessToken),
    refresh_token_enc: input.refreshToken ? encryptString(input.refreshToken) : null,
    token_type: input.tokenType || null,
    scope: input.scope || null,
    expires_at: input.expiresAt ? input.expiresAt.toISOString() : null,
    refresh_expires_at: input.refreshExpiresAt ? input.refreshExpiresAt.toISOString() : null,
    created_at: current?.created_at || now,
    updated_at: now,
  };

  inMemoryTokens.set(input.userKey, record);

  try {
    const db = getDbPool();
    await db.query(
      `
      INSERT INTO x_oauth_tokens (
        id, user_key, provider,
        access_token_enc, refresh_token_enc, token_type, scope,
        expires_at, refresh_expires_at, created_at, updated_at
      )
      VALUES ($1,$2,'x',$3,$4,$5,$6,$7,$8,now(),now())
      ON CONFLICT (user_key, provider) DO UPDATE
      SET access_token_enc = EXCLUDED.access_token_enc,
          refresh_token_enc = EXCLUDED.refresh_token_enc,
          token_type = EXCLUDED.token_type,
          scope = EXCLUDED.scope,
          expires_at = EXCLUDED.expires_at,
          refresh_expires_at = EXCLUDED.refresh_expires_at,
          updated_at = now()
    `,
      [
        record.id,
        record.user_key,
        record.access_token_enc,
        record.refresh_token_enc,
        record.token_type,
        record.scope,
        record.expires_at,
        record.refresh_expires_at,
      ],
    );
  } catch (err) {
    logger.warn(
      { err, component: 'xOAuthTokens' },
      'upsertXOAuthTokens database unavailable, using in-memory fallback',
    );
  }

  return {
    provider: 'x' as const,
    user_key: record.user_key,
    token_type: record.token_type,
    scope: record.scope,
    expires_at: record.expires_at,
    refresh_expires_at: record.refresh_expires_at,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };
}

export async function refreshXOAuthToken(
  userKey: string,
): Promise<{ accessToken: string; refreshToken: string | null } | null> {
  const current = await getXOAuthTokens(userKey);
  if (!current?.refreshToken) return null;

  const { config } = await import('../config');
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: current.refreshToken,
    client_id: config.xOAuthClientId,
  });

  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' };
  if (config.xOAuthClientSecret) {
    headers.authorization = `Basic ${Buffer.from(`${config.xOAuthClientId}:${config.xOAuthClientSecret}`).toString('base64')}`;
  }

  const res = await fetch(config.xOAuthTokenUrl, { method: 'POST', headers, body: body.toString() });
  if (!res.ok) {
    logger.warn({ component: 'xOAuthTokens', status: res.status }, 'refreshXOAuthToken failed');
    return null;
  }

  const json = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    token_type?: string;
    scope?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
  };

  if (!json.access_token) return null;

  const now = Date.now();
  await upsertXOAuthTokens({
    userKey,
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    tokenType: json.token_type,
    scope: json.scope,
    expiresAt: json.expires_in ? new Date(now + json.expires_in * 1000) : null,
    refreshExpiresAt: json.refresh_token_expires_in ? new Date(now + json.refresh_token_expires_in * 1000) : null,
  });

  return { accessToken: json.access_token, refreshToken: json.refresh_token || null };
}

export async function getXOAuthTokensWithRefresh(userKey: string) {
  const tokens = await getXOAuthTokens(userKey);
  if (!tokens) return null;

  // Check if access token expires within 5 minutes
  if (tokens.expiresAt) {
    const expiresMs = new Date(tokens.expiresAt).getTime();
    const bufferMs = 5 * 60 * 1000;
    if (Date.now() + bufferMs >= expiresMs && tokens.refreshToken) {
      const refreshed = await refreshXOAuthToken(userKey);
      if (refreshed) {
        return { ...tokens, accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken };
      }
    }
  }

  return tokens;
}

export async function getXOAuthTokens(userKey: string) {
  try {
    const db = getDbPool();
    const res = await db.query(
      `
      SELECT id, user_key, provider,
             access_token_enc, refresh_token_enc, token_type, scope,
             expires_at, refresh_expires_at, created_at, updated_at
      FROM x_oauth_tokens
      WHERE user_key = $1 AND provider = 'x'
      LIMIT 1
    `,
      [userKey],
    );

    if (res.rows[0]) {
      const row = res.rows[0] as TokenRecord;
      return {
        accessToken: decryptString(row.access_token_enc),
        refreshToken: row.refresh_token_enc ? decryptString(row.refresh_token_enc) : null,
        tokenType: row.token_type,
        scope: row.scope,
        expiresAt: toIso(row.expires_at),
        refreshExpiresAt: toIso(row.refresh_expires_at),
        createdAt: toIso(row.created_at),
        updatedAt: toIso(row.updated_at),
      };
    }
  } catch (err) {
    logger.warn({ err, component: 'xOAuthTokens' }, 'getXOAuthTokens database unavailable, using in-memory fallback');
  }

  const row = inMemoryTokens.get(userKey);
  if (!row) return null;

  return {
    accessToken: decryptString(row.access_token_enc),
    refreshToken: row.refresh_token_enc ? decryptString(row.refresh_token_enc) : null,
    tokenType: row.token_type,
    scope: row.scope,
    expiresAt: toIso(row.expires_at),
    refreshExpiresAt: toIso(row.refresh_expires_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}
