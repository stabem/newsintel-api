import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { config } from '../config';

export async function profileRoutes(app: FastifyInstance) {

  app.post('/profile/sync', { preHandler: bearerAuth }, async (request) => {
    const userKey = (request.headers.authorization || 'anonymous').slice(-12) || 'anonymous';
    try {
      const { enqueueProfileSync } = await import('../jobs/queue');
      const jobId = await enqueueProfileSync(userKey);
      return { success: true, accepted: true, job_id: jobId || null };
    } catch {
      return { success: true, accepted: true, job_id: null, note: 'queue_unavailable' };
    }
  });

  app.get('/profile', { preHandler: bearerAuth }, async () => {
    return {
      success: true,
      schema_version: config.schemaVersion,
      profile: {
        x_username: null,
        country_code: 'BR',
        languages: ['pt', 'en'],
        topics: [
          { label: 'ai', confidence: 0.9 },
          { label: 'crypto', confidence: 0.8 },
          { label: 'macro', confidence: 0.7 },
        ],
        bias_spectrum: { left: 0.3, center: 0.4, right: 0.3 },
        profile_provider: 'manual',
        last_synced_at: null,
      },
    };
  });
}
