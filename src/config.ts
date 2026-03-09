import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 8090),
  host: process.env.HOST || '0.0.0.0',
  apiKeys: (process.env.API_KEYS || process.env.API_KEY || 'dev-newsintel-key')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean),
  briefingSize: Number(process.env.NEWS_BRIEFING_SIZE || 15),
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  guardianApiKey: process.env.GUARDIAN_API_KEY || '',
  nitterBaseUrls: (process.env.NITTER_BASE_URLS || 'https://nitter.net,https://nitter.poast.org')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  briefingCacheTtlSec: Number(process.env.BRIEFING_CACHE_TTL_SEC || 3600),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 120),
  rateLimitWindowSec: Number(process.env.RATE_LIMIT_WINDOW_SEC || 60),
  disableRemoteFetch:
    process.env.NEWSINTEL_DISABLE_REMOTE_FETCH === 'true' ||
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.TAP),
  schemaVersion: '1.0',
};
