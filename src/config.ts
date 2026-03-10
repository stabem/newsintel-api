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

export const config = {
  port: Number(process.env.PORT || 8090),
  host: process.env.HOST || '0.0.0.0',
  apiKeys,
  defaultWorkspaceId: (process.env.DEFAULT_WORKSPACE_ID || 'default').trim().toLowerCase(),
  workspaceApiKeys,
  briefingSize: Number(process.env.NEWS_BRIEFING_SIZE || 15),
  databaseUrl: process.env.DATABASE_URL || '',
  dbPoolMax: Math.max(1, Number(process.env.DB_POOL_MAX || 20)),
  dbPoolIdleTimeoutMs: Math.max(0, Number(process.env.DB_POOL_IDLE_TIMEOUT_MS || 30_000)),
  dbPoolConnectionTimeoutMs: Math.max(0, Number(process.env.DB_POOL_CONNECTION_TIMEOUT_MS || 5_000)),
  dbStatementTimeoutMs: Math.max(0, Number(process.env.DB_STATEMENT_TIMEOUT_MS || 30_000)),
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
  xOAuthScopes: (process.env.X_OAUTH_SCOPES || 'tweet.read users.read offline.access')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean),
  oauthStateTtlSec: Number(process.env.X_OAUTH_STATE_TTL_SEC || 600),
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
};
