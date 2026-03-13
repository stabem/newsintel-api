import Redis from 'ioredis';
import { config } from '../config';
import { logger } from './logger';

let redis: Redis | null = null;

function buildRedisClient() {
  if (!config.redisUrl) throw new Error('REDIS_URL is not configured');
  const client = new Redis(config.redisUrl, {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: 1200,
    retryStrategy: (times) => Math.min(times * 200, 1200),
  });
  client.on('error', (err: unknown) => {
    logger.warn({ err, component: 'cache' }, 'redis connection error');
  });
  return client;
}

export function getRedis() {
  if (!redis || redis.status === 'end' || redis.status === 'close') {
    redis = buildRedisClient();
  }
  return redis;
}
