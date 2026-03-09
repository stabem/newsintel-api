import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { config } from '../config';
import {
  createProfileSyncJob,
  getProfileSyncJob,
  listProfileSyncJobs,
  markProfileSyncJobFailed,
  markProfileSyncJobQueued,
  reconcileProfileSyncJobsFromQueue,
} from '../lib/profileSyncJobs';
import { userKeyFromAuth } from '../lib/userKey';
import { getProfile, syncProfile } from '../services/profileProvider';

export async function profileRoutes(app: FastifyInstance) {
  app.post('/profile/sync', { preHandler: bearerAuth }, async (request) => {
    const userKey = userKeyFromAuth(request.headers.authorization);
    const body = (request.body || {}) as Record<string, string | undefined>;
    const mode = body.mode || 'manual';

    const profile = await syncProfile(userKey, {
      mode,
      x_username: body.x_username,
      free_text: body.free_text,
    });

    const syncJobId = await createProfileSyncJob({
      userKey,
      mode,
      xUsername: body.x_username,
    });

    if (config.disableRemoteFetch) {
      return {
        success: true,
        accepted: true,
        job_id: null,
        sync_job_id: syncJobId,
        note: 'queue_disabled_test_mode',
        profile,
      };
    }

    try {
      const { enqueueProfileSync } = await import('../jobs/queue');
      const queueJobId = await enqueueProfileSync(userKey, {
        mode,
        x_username: body.x_username,
        free_text: body.free_text,
        sync_job_id: syncJobId,
      });
      await markProfileSyncJobQueued(syncJobId, queueJobId || null);
      return {
        success: true,
        accepted: true,
        job_id: queueJobId || null,
        sync_job_id: syncJobId,
        profile,
      };
    } catch (err) {
      await markProfileSyncJobFailed(syncJobId, err instanceof Error ? err.message : String(err));
      return {
        success: true,
        accepted: true,
        job_id: null,
        sync_job_id: syncJobId,
        note: 'queue_unavailable',
        profile,
      };
    }
  });

  app.get('/profile/sync/:syncJobId', { preHandler: bearerAuth }, async (request, reply) => {
    await reconcileProfileSyncJobsFromQueue();
    const params = request.params as { syncJobId: string };
    const job = await getProfileSyncJob(params.syncJobId);
    if (!job) {
      return reply.code(404).send({ success: false, error: 'sync_job_not_found' });
    }
    return { success: true, job };
  });

  app.get('/profile/sync', { preHandler: bearerAuth }, async (request) => {
    await reconcileProfileSyncJobsFromQueue();
    const userKey = userKeyFromAuth(request.headers.authorization);
    const query = request.query as Record<string, string | undefined>;
    const limit = Number(query.limit || 20);
    const jobs = await listProfileSyncJobs(userKey, limit);
    return { success: true, count: jobs.length, jobs };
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
