/**
 * Structured logger for non-request contexts (workers, scheduler, queue, startup).
 *
 * Uses the same pino instance that Fastify uses internally, ensuring consistent
 * JSON log output with timestamps, levels, and structured metadata.
 *
 * For request-scoped logging, use `request.log` (Fastify provides requestId automatically).
 */

import pino from 'pino';

export const logger = pino({
  name: 'newsintel-api',
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
});
