import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { config } from '../config';
import { userKeyFromAuth } from '../lib/userKey';
import { getProfile, syncProfile } from '../services/profileProvider';

export async function profileRoutes(app: FastifyInstance) {
  app.post('/profile/sync', { preHandler: bearerAuth }, async (request) => {
    const userKey = userKeyFromAuth(request.headers.authorization);
    const body = (request.body || {}) as Record<string, string | undefined>;

    const profile = await syncProfile(userKey, {
      mode: body.mode || 'manual',
      x_username: body.x_username,
      free_text: body.free_text,
    });

    try {
      const { enqueueProfileSync } = await import('../jobs/queue');
      const jobId = await enqueueProfileSync(userKey, {
        mode: body.mode || 'manual',
        x_username: body.x_username,
        free_text: body.free_text,
      });
      return { success: true, accepted: true, job_id: jobId || null, profile };
    } catch {
      return { success: true, accepted: true, job_id: null, note: 'queue_unavailable', profile };
    }
  });

  app.get('/profile', { preHandler: bearerAuth }, async (request) => {
    const userKey = userKeyFromAuth(request.headers.authorization);
    const profile = await getProfile(userKey);

    return {
      success: true,
      schema_version: config.schemaVersion,
      profile,
    };
  });
}
