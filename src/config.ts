import dotenv from 'dotenv';

dotenv.config();

function parseWorkspaceApiKeys(raw: string): Record<string, string[]> {
  // format: "secretaria:key1|key2,default:key3"
  const out: Record<string, string[]> = {};
  const parts = (raw || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const [workspace, keysRaw] = part.split(':', 2);
    if (!workspace || !keysRaw) continue;
    const keys = keysRaw
      .split('|')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keys.length > 0) {
      out[workspace.trim().toLowerCase()] = keys;
    }
  }

  return out;
}

function parseApiKeys(raw: string): string[] {
  return (raw || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

function parseBiasTargets(raw: string): Array<'left' | 'center' | 'right'> {
  const seen = new Set<'left' | 'center' | 'right'>();
  for (const token of (raw || '').split(',')) {
    const normalized = token.trim().toLowerCase();
    if (normalized === 'left' || normalized === 'center' || normalized === 'right') {
      seen.add(normalized);
    }
  }
  return [...seen];
}

const workspaceApiKeys = parseWorkspaceApiKeys(process.env.WORKSPACE_API_KEYS || '');
const apiKeys = parseApiKeys(process.env.API_KEYS || process.env.API_KEY || '');
const isTestMode = process.env.NODE_ENV === 'test' || Boolean(process.env.TAP);

if (!isTestMode && apiKeys.length === 0) {
  throw new Error('API_KEYS (or API_KEY) must be configured with at least one non-empty value');
}

if (!isTestMode && !(process.env.TOKEN_ENCRYPTION_SECRET || '').trim()) {
  throw new Error('TOKEN_ENCRYPTION_SECRET must be configured in non-test environments');
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return defaultValue;
}

function parseHttpDate(value: string | undefined): string | undefined {
  const raw = (value || '').trim();
  if (!raw) return undefined;

  const epochMs = Date.parse(raw);
  if (!Number.isFinite(epochMs)) return undefined;

  return new Date(epochMs).toUTCString();
}

const _config = {
  port: Number(process.env.PORT || 8090),
  host: process.env.HOST || '0.0.0.0',
  apiKeys,
  defaultWorkspaceId: (process.env.DEFAULT_WORKSPACE_ID || 'default').trim().toLowerCase(),
  workspaceApiKeys,
  briefingSize: Number(process.env.NEWS_BRIEFING_SIZE || 15),
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  guardianApiKey: process.env.GUARDIAN_API_KEY || '',
  nitterBaseUrls: (process.env.NITTER_BASE_URLS || 'https://nitter.net,https://nitter.poast.org')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  briefingCacheTtlSec: Number(process.env.BRIEFING_CACHE_TTL_SEC || 3600),
  briefingSourceMinReliability: Number(process.env.BRIEFING_SOURCE_MIN_RELIABILITY || 0.7),
  briefingBiasTargets: parseBiasTargets(process.env.BRIEFING_BIAS_TARGETS || 'left,center,right'),
  briefingBiasStrict: process.env.BRIEFING_BIAS_STRICT === 'true',
  imageEnrichmentTimeoutMs: Math.max(200, Number(process.env.IMAGE_ENRICHMENT_TIMEOUT_MS || 1200)),
  imageEnrichmentMaxItemsPerResponse: Math.max(0, Number(process.env.IMAGE_ENRICHMENT_MAX_ITEMS_PER_RESPONSE || 24)),
  imageEnrichmentCacheTtlSec: Math.max(30, Number(process.env.IMAGE_ENRICHMENT_CACHE_TTL_SEC || 900)),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 120),
  rateLimitWindowSec: Number(process.env.RATE_LIMIT_WINDOW_SEC || 60),
  legacyApiSunset: parseHttpDate(process.env.LEGACY_API_SUNSET),
  disableRemoteFetch:
    process.env.NEWSINTEL_DISABLE_REMOTE_FETCH === 'true' ||
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.TAP),
  schemaVersion: '1.0',
  opsAdminKey: (process.env.OPS_ADMIN_KEY || '').trim(),
  tokenEncryptionSecret: (process.env.TOKEN_ENCRYPTION_SECRET || '').trim(),
  xOAuthClientId: (process.env.X_OAUTH_CLIENT_ID || '').trim(),
  xOAuthClientSecret: (process.env.X_OAUTH_CLIENT_SECRET || '').trim(),
  xOAuthAuthorizeUrl: (process.env.X_OAUTH_AUTHORIZE_URL || 'https://x.com/i/oauth2/authorize').trim(),
  xOAuthTokenUrl: (process.env.X_OAUTH_TOKEN_URL || 'https://api.x.com/2/oauth2/token').trim(),
  xOAuthRedirectUri: (process.env.X_OAUTH_REDIRECT_URI || '').trim(),
  xOAuthScopes: (process.env.X_OAUTH_SCOPES || 'tweet.read users.read follows.read offline.access')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean),
  oauthStateTtlSec: Number(process.env.X_OAUTH_STATE_TTL_SEC || 600),
  oauthRedirectAllowlist: (process.env.OAUTH_REDIRECT_ALLOWLIST || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  xFollowingPageSize: Number(process.env.X_FOLLOWING_PAGE_SIZE || 100),
  xFollowingMaxPages: Number(process.env.X_FOLLOWING_MAX_PAGES || 5),
  xFollowingMaxUsers: Number(process.env.X_FOLLOWING_MAX_USERS || 500),
  schedulerEnabled: parseBoolean(process.env.SCHEDULER_ENABLED, true),
  schedulerSyncDailyCron: (process.env.SCHEDULER_SYNC_DAILY_CRON || '0 7 * * *').trim(),
  schedulerSyncDailyIntervalMs: Number(process.env.SCHEDULER_SYNC_DAILY_INTERVAL_MS || 0),
  schedulerSyncDailyUserKey: (process.env.SCHEDULER_SYNC_DAILY_USER_KEY || 'u_system_daily').trim(),
  schedulerSyncDailyFreeText: (process.env.SCHEDULER_SYNC_DAILY_FREE_TEXT || 'ai,macro,crypto,markets').trim(),
  schedulerBriefingPrewarmCron: (process.env.SCHEDULER_BRIEFING_PREWARM_CRON || '30 7 * * *').trim(),
  schedulerBriefingPrewarmIntervalMs: Number(process.env.SCHEDULER_BRIEFING_PREWARM_INTERVAL_MS || 0),
  schedulerBriefingPrewarmWorkspaceId: (process.env.SCHEDULER_BRIEFING_PREWARM_WORKSPACE_ID || 'default').trim(),
  schedulerBriefingPrewarmUserKey: (process.env.SCHEDULER_BRIEFING_PREWARM_USER_KEY || 'u_system_daily').trim(),
  schedulerBriefingPrewarmTopics: (process.env.SCHEDULER_BRIEFING_PREWARM_TOPICS || 'ai,macro,crypto,markets').trim(),
  schedulerRetryMaxAttempts: Math.max(1, Number(process.env.SCHEDULER_RETRY_MAX_ATTEMPTS || 3)),
  schedulerRetryInitialBackoffMs: Math.max(1, Number(process.env.SCHEDULER_RETRY_INITIAL_BACKOFF_MS || 500)),
  schedulerRetryMaxBackoffMs: Math.max(1, Number(process.env.SCHEDULER_RETRY_MAX_BACKOFF_MS || 10_000)),
  schedulerRetryBackoffMultiplier: Math.max(1, Number(process.env.SCHEDULER_RETRY_BACKOFF_MULTIPLIER || 2)),
  shutdownGraceMs: Math.max(1_000, Number(process.env.SHUTDOWN_GRACE_MS || 30_000)),
  bodyLimit: Math.max(1024, Number(process.env.BODY_LIMIT || 1_048_576)),
  corsOrigin: (process.env.CORS_ORIGIN || '').trim() || false as string | false,
  dbSsl: Boolean((process.env.DATABASE_URL || '').includes('sslmode=') || process.env.DB_SSL),
  dbSslRejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
  dbSslCa: (process.env.DB_SSL_CA || '').trim() || undefined as string | undefined,
};

export type Config = typeof _config;

/**
 * Config singleton. Readonly at the TypeScript level to prevent accidental mutation.
 * Use `withTestConfig()` in tests to safely apply scoped overrides with guaranteed cleanup.
 * Direct property assignment (e.g. `config.foo = x`) will throw a TypeError at runtime
 * to catch mutation bugs early.
 */
export const config: Readonly<Config> = new Proxy(_config, {
  set(_target, prop, _value) {
    throw new TypeError(
      `Cannot assign to config.${String(prop)} — use withTestConfig() for test overrides`,
    );
  },
});

/**
 * Safely apply config overrides for a test callback with guaranteed cleanup.
 * Bypasses the Proxy guard and mutates the underlying config store directly.
 * Original values are restored even if the callback throws.
 */
export async function withTestConfig<T>(
  overrides: Partial<Config>,
  fn: () => T | Promise<T>,
): Promise<T> {
  const saved: Partial<Record<keyof Config, unknown>> = {};
  const keys = Object.keys(overrides) as Array<keyof Config>;

  for (const key of keys) {
    saved[key] = _config[key];
    (_config as Record<string, unknown>)[key] = overrides[key];
  }

  try {
    return await fn();
  } finally {
    for (const key of keys) {
      (_config as Record<string, unknown>)[key] = saved[key];
    }
  }
}
