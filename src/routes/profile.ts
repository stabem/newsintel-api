import type { FastifyInstance } from 'fastify';
import { config } from '../config';
import { bearerAuth } from '../lib/auth';
import { incSyncFailures, observeSyncDuration } from '../lib/metrics';
import {
  createProfileSyncJob,
  getProfileSyncJob,
  listProfileSyncJobs,
  markProfileSyncJobFailed,
  markProfileSyncJobQueued,
  reconcileProfileSyncJobsFromQueue,
} from '../lib/profileSyncJobs';
import { userKeyFromAuth, workspaceIdFromHeaders } from '../lib/userKey';
import { getProfile, syncProfile } from '../services/profileProvider';

const profileSyncBodySchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    properties: {
      mode: { type: 'string', maxLength: 50 },
      x_username: { type: 'string', maxLength: 200 },
      free_text: { type: 'string', maxLength: 2000 },
      topics: {
        type: 'array',
        maxItems: 20,
        items: { type: 'string', maxLength: 80 },
      },
    },
  },
} as const;

const profileSyncListQuerySchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      limit: { type: 'string', pattern: '^[0-9]+$' },
    },
  },
} as const;

const profileSyncJobParamsSchema = {
  params: {
    type: 'object',
    required: ['syncJobId'],
    additionalProperties: false,
    properties: {
      syncJobId: { type: 'string', minLength: 1 },
    },
  },
} as const;

export async function profileRoutes(app: FastifyInstance) {
  app.post('/profile/sync', { preHandler: bearerAuth, schema: profileSyncBodySchema }, async (request, reply) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    const body = (request.body || {}) as Record<string, unknown>;
    const mode = typeof body.mode === 'string' ? body.mode : 'manual';

    if (mode !== 'manual' && mode !== 'x-browser' && mode !== 'x-api') {
      return reply.code(400).send({ success: false, error: 'invalid_mode' });
    }

    const startedAt = process.hrtime.bigint();
    let syncStatus: 'success' | 'degraded' | 'error' = 'error';

    try {
      const profile = await syncProfile(userKey, {
        mode,
        x_username: typeof body.x_username === 'string' ? body.x_username : undefined,
        free_text: typeof body.free_text === 'string' ? body.free_text : undefined,
        topics: Array.isArray(body.topics) ? (body.topics as string[]) : undefined,
      });

      const syncJobId = await createProfileSyncJob({
        userKey,
        mode,
        xUsername: typeof body.x_username === 'string' ? body.x_username : undefined,
      });

      if (config.disableRemoteFetch) {
        syncStatus = 'success';
        return {
          success: true,
          accepted: true,
          workspace_id: workspaceId,
          job_id: null,
          sync_job_id: syncJobId,
          note: 'queue_disabled_test_mode',
          execution: {
            mode,
            provider: profile.profile_provider,
            following_count: profile.following_count ?? 0,
            started_at: new Date().toISOString(),
            completed_at: new Date().toISOString(),
            status: 'completed',
          },
          profile,
        };
      }

      try {
        const { enqueueProfileSync } = await import('../jobs/queue');
        const queueJobId = await enqueueProfileSync(userKey, {
          mode,
          x_username: typeof body.x_username === 'string' ? body.x_username : undefined,
          free_text: typeof body.free_text === 'string' ? body.free_text : undefined,
          topics: Array.isArray(body.topics) ? (body.topics as string[]) : undefined,
          sync_job_id: syncJobId,
        });
        await markProfileSyncJobQueued(syncJobId, queueJobId || null);
        syncStatus = 'success';

        return {
          success: true,
          accepted: true,
          workspace_id: workspaceId,
          job_id: queueJobId || null,
          sync_job_id: syncJobId,
          execution: {
            mode,
            provider: profile.profile_provider,
            following_count: profile.following_count ?? 0,
            status: 'queued',
          },
          profile,
        };
      } catch (err) {
        incSyncFailures(workspaceId, mode, 'queue_enqueue');
        await markProfileSyncJobFailed(syncJobId, err instanceof Error ? err.message : String(err));
        syncStatus = 'degraded';

        return {
          success: true,
          accepted: true,
          workspace_id: workspaceId,
          job_id: null,
          sync_job_id: syncJobId,
          note: 'queue_unavailable',
          execution: {
            mode,
            provider: profile.profile_provider,
            following_count: profile.following_count ?? 0,
            status: 'completed',
          },
          profile,
        };
      }
    } catch (err) {
      incSyncFailures(workspaceId, mode, 'sync_profile');
      throw err;
    } finally {
      const elapsedSeconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
      observeSyncDuration(workspaceId, mode, syncStatus, elapsedSeconds);
    }
  });

  app.get(
    '/profile/sync/:syncJobId',
    { preHandler: bearerAuth, schema: profileSyncJobParamsSchema },
    async (request, reply) => {
      await reconcileProfileSyncJobsFromQueue();
      const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
      const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);

      const params = request.params as { syncJobId: string };
      const job = await getProfileSyncJob(params.syncJobId);
      if (!job) {
        return reply.code(404).send({ success: false, error: 'sync_job_not_found' });
      }

      if (job.user_key !== userKey) {
        return reply.code(403).send({ success: false, error: 'forbidden_job_scope' });
      }

      return { success: true, workspace_id: workspaceId, job };
    },
  );

  app.get('/profile/sync', { preHandler: bearerAuth, schema: profileSyncListQuerySchema }, async (request) => {
    await reconcileProfileSyncJobsFromQueue();
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    const query = request.query as Record<string, string | undefined>;
    const limit = Number(query.limit || 20);
    const jobs = await listProfileSyncJobs(userKey, limit);
    return { success: true, workspace_id: workspaceId, count: jobs.length, jobs };
  });

  app.get('/profile', { preHandler: bearerAuth }, async (request) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    const profile = await getProfile(userKey);

    return {
      success: true,
      schema_version: config.schemaVersion,
      workspace_id: workspaceId,
      profile,
    };
  });
}
