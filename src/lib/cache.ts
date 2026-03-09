import Redis from 'ioredis';
import { config } from '../config';

let redis: Redis | null = null;

export function getRedis() {
  if (!redis) {
    if (!config.redisUrl) throw new Error('REDIS_URL is not configured');
    redis = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    redis.on('error', () => {
      // swallow connection errors; cache is best-effort
    });
  }
  return redis;
}
