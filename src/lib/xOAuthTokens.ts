import { randomUUID } from 'node:crypto';
import { decryptString, encryptString } from './crypto';
import { getDbPool } from './db';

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
    console.warn('[xOAuthTokens] upsertXOAuthTokens database unavailable, using in-memory fallback', err);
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
    console.warn('[xOAuthTokens] getXOAuthTokens database unavailable, using in-memory fallback', err);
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
