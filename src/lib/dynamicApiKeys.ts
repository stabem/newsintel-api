import crypto, { randomUUID, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { getDbPool } from './db';
import { logger } from './logger';
import { setAuthDegradedMode } from './metrics';
import { captureException } from './sentry';

const scryptAsync = promisify(scrypt);

export type DynamicApiKeyRecord = {
  id: string;
  workspace_id: string;
  user_key: string;
  key_prefix: string;
  key_hash: string;
  key_salt: string;
  name: string | null;
  status: 'active' | 'revoked';
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

const KEY_PREFIX = 'ni_live';
const inMemoryKeys = new Map<string, DynamicApiKeyRecord>();

/**
 * Tracks whether the dynamic API key subsystem is operating in degraded mode.
 * When the database is unreachable, auth operations fall back to an in-memory
 * store. This flag lets the health endpoint (/readyz) report the degradation.
 *
 * SECURITY NOTE: in-memory fallback means keys created before the current
 * process started are invisible — only keys created during this process
 * lifetime are validated. This is acceptable for availability but reduces
 * security coverage. Operators should treat "degraded" as an alert condition.
 */
let _authDegradedMode = false;
let _lastDegradedAt: string | null = null;
let _degradedSentryNotified = false;

export function isAuthDegraded(): { degraded: boolean; since: string | null } {
  return { degraded: _authDegradedMode, since: _lastDegradedAt };
}

function markDegraded(operation: string, err: unknown) {
  const enteringDegraded = !_authDegradedMode;
  _authDegradedMode = true;
  _lastDegradedAt = new Date().toISOString();
  setAuthDegradedMode(true);

  logger.error(
    {
      component: 'dynamicApiKeys',
      operation,
      inMemoryKeysCount: inMemoryKeys.size,
      degradedAt: _lastDegradedAt,
      err,
    },
    'DEGRADED AUTH (fail-safe): operation cannot use database; dynamic keys rejected until DB recovers',
  );

  if (enteringDegraded && !_degradedSentryNotified) {
    captureException(err instanceof Error ? err : new Error(String(err)), {
      component: 'auth',
      operation,
      mode: 'degraded_fail_safe',
      security_event: 'dynamic_api_key_validation_degraded',
    });
    _degradedSentryNotified = true;
  }
}

function clearDegraded() {
  if (_authDegradedMode) {
    logger.info({ component: 'dynamicApiKeys' }, 'Auth recovered — database is reachable again.');
  }
  _authDegradedMode = false;
  _lastDegradedAt = null;
  _degradedSentryNotified = false;
  setAuthDegradedMode(false);
}

function nowIso() {
  return new Date().toISOString();
}

function makePublicId() {
  return crypto.randomBytes(8).toString('hex');
}

function makeSecret() {
  return crypto.randomBytes(24).toString('base64url');
}

function buildPlaintextKey(publicId: string, secret: string) {
  return `${KEY_PREFIX}_${publicId}_${secret}`;
}

async function hashApiKey(plaintextKey: string, salt: string) {
  const derived = (await scryptAsync(plaintextKey, salt, 64)) as Buffer;
  return derived.toString('hex');
}

function secureEqualHex(aHex: string, bHex: string) {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isDynamicApiKeyToken(token: string): boolean {
  return parseDynamicApiKey(token) !== null;
}

function parseDynamicApiKey(token: string): { keyPrefix: string; publicId: string } | null {
  const trimmed = String(token || '').trim();
  const marker = `${KEY_PREFIX}_`;
  if (!trimmed.startsWith(marker)) return null;

  const rest = trimmed.slice(marker.length);
  const divider = rest.indexOf('_');
  if (divider <= 0) return null;

  const publicId = rest.slice(0, divider);
  const secret = rest.slice(divider + 1);

  if (!/^[a-f0-9]{16}$/.test(publicId)) return null;
  if (secret.length < 24) return null;

  return { keyPrefix: `${KEY_PREFIX}_${publicId}`, publicId };
}

function toPublicMeta(record: DynamicApiKeyRecord) {
  return {
    id: record.id,
    workspace_id: record.workspace_id,
    user_key: record.user_key,
    key_prefix: record.key_prefix,
    name: record.name,
    status: record.status,
    revoked_at: record.revoked_at,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };
}

export async function createDynamicApiKey(input: { workspaceId: string; userKey: string; name?: string }) {
  const id = randomUUID();
  const createdAt = nowIso();
  const publicId = makePublicId();
  const keyPrefix = `${KEY_PREFIX}_${publicId}`;
  const plaintext = buildPlaintextKey(publicId, makeSecret());
  const keySalt = crypto.randomBytes(16).toString('hex');
  const keyHash = await hashApiKey(plaintext, keySalt);

  const record: DynamicApiKeyRecord = {
    id,
    workspace_id: input.workspaceId,
    user_key: input.userKey,
    key_prefix: keyPrefix,
    key_hash: keyHash,
    key_salt: keySalt,
    name: input.name?.trim() || null,
    status: 'active',
    revoked_at: null,
    created_at: createdAt,
    updated_at: createdAt,
  };

  inMemoryKeys.set(id, record);

  try {
    const db = getDbPool();
    await db.query(
      `
      INSERT INTO dynamic_api_keys (
        id, workspace_id, user_key, key_prefix, key_hash, key_salt, name,
        status, revoked_at, created_at, updated_at
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,'active',NULL,now(),now())
    `,
      [
        record.id,
        record.workspace_id,
        record.user_key,
        record.key_prefix,
        record.key_hash,
        record.key_salt,
        record.name,
      ],
    );
  } catch (err) {
    // FALLBACK: key exists in-memory only — it will not survive a process restart.
    markDegraded('createDynamicApiKey', err);
  }

  return {
    key: plaintext,
    ...toPublicMeta(record),
  };
}

export async function listDynamicApiKeys(workspaceId: string, userKey?: string) {
  try {
    const db = getDbPool();
    const params: string[] = [workspaceId];
    let query = `
      SELECT id, workspace_id, user_key, key_prefix, key_hash, key_salt, name,
             status, revoked_at, created_at, updated_at
      FROM dynamic_api_keys
      WHERE workspace_id = $1
    `;

    if (userKey) {
      query += ' AND user_key = $2';
      params.push(userKey);
    }

    query += ' ORDER BY created_at DESC';
    const res = await db.query(query, params);
    clearDegraded();
    return res.rows.map((row) => toPublicMeta(row as DynamicApiKeyRecord));
  } catch (err) {
    // FALLBACK: returns only keys created during this process lifetime.
    markDegraded('listDynamicApiKeys', err);
    return [...inMemoryKeys.values()]
      .filter((row) => row.workspace_id === workspaceId && (!userKey || row.user_key === userKey))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map(toPublicMeta);
  }
}

export async function revokeDynamicApiKey(input: { id: string; workspaceId: string }) {
  const now = nowIso();

  const mem = inMemoryKeys.get(input.id);
  if (mem && mem.workspace_id === input.workspaceId && mem.status !== 'revoked') {
    inMemoryKeys.set(input.id, { ...mem, status: 'revoked', revoked_at: now, updated_at: now });
  }

  try {
    const db = getDbPool();
    const res = await db.query(
      `
      UPDATE dynamic_api_keys
      SET status = 'revoked', revoked_at = now(), updated_at = now()
      WHERE id = $1 AND workspace_id = $2 AND status <> 'revoked'
      RETURNING id, workspace_id, user_key, key_prefix, key_hash, key_salt,
                name, status, revoked_at, created_at, updated_at
    `,
      [input.id, input.workspaceId],
    );

    clearDegraded();
    if (res.rows[0]) return toPublicMeta(res.rows[0] as DynamicApiKeyRecord);
  } catch (err) {
    // FALLBACK: revocation applied to in-memory only — DB row stays active until DB reconnects.
    markDegraded('revokeDynamicApiKey', err);
  }

  const updated = inMemoryKeys.get(input.id);
  if (updated && updated.workspace_id === input.workspaceId) return toPublicMeta(updated);
  return null;
}

export async function provisionDynamicApiKeyForIdentity(input: {
  workspaceId: string;
  userKey: string;
  name?: string;
}) {
  // Keep previously issued active keys valid to preserve long-lived browser sessions.
  // Explicit revocation remains available via /keys/:id/revoke.
  const created = await createDynamicApiKey(input);
  return { ...created, revoked_count: 0 };
}

export async function isValidDynamicApiKey(input: { token: string; workspaceId: string }) {
  const parsed = parseDynamicApiKey(input.token);
  if (!parsed) return false;

  try {
    const db = getDbPool();
    const res = await db.query(
      `
      SELECT id, workspace_id, user_key, key_prefix, key_hash, key_salt, name,
             status, revoked_at, created_at, updated_at
      FROM dynamic_api_keys
      WHERE workspace_id = $1 AND key_prefix = $2
      LIMIT 1
    `,
      [input.workspaceId, parsed.keyPrefix],
    );

    const row = res.rows[0] as DynamicApiKeyRecord | undefined;
    if (!row || row.status !== 'active' || row.revoked_at) return false;
    const candidateHash = await hashApiKey(input.token, row.key_salt);
    clearDegraded();
    return secureEqualHex(candidateHash, row.key_hash);
  } catch (err) {
    // FAIL-SAFE: never silently weaken auth when DB is unavailable.
    markDegraded('isValidDynamicApiKey', err);
    return false;
  }
}
