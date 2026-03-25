import type { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { config } from '../config';
import { createProfileSyncJob, markProfileSyncJobQueued } from '../lib/profileSyncJobs';
import { userKeyFromAuth, workspaceIdFromHeaders } from '../lib/userKey';
import { incSyncFailures } from '../lib/metrics';

const triggerSyncSchema = {
  body: {
    type: 'object',
    required: ['mode'],
    additionalProperties: false,
    properties: {
      mode: { type: 'string', enum: ['manual', 'x-browser', 'x-api'] },
      force: { type: 'boolean', default: false },
      reason: { type: 'string', minLength: 1, maxLength: 500 },
    },
  },
  response: {
    202: {
      type: 'object',
      required: ['success', 'accepted', 'workspace_id', 'sync_job_id', 'status'],
      properties: {
        success: { type: 'boolean', const: true },
        accepted: { type: 'boolean', const: true },
        workspace_id: { type: 'string' },
        sync_job_id: { type: 'string' },
        job_id: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        status: { type: 'string', enum: ['queued'] },
        note: {
          anyOf: [
            { type: 'string', enum: ['queue_disabled_test_mode', 'queue_unavailable'] },
            { type: 'null' },
          ],
        },
      },
    },
    400: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        error: { type: 'string' },
        message: { type: 'string' },
        code: { type: 'string' },
        statusCode: { type: 'number' },
      },
      additionalProperties: true,
    },
  },
} as const;

export async function hooksRoutes(app: FastifyInstance) {
  app.post('/hooks/trigger-sync', { preHandler: bearerAuth, schema: triggerSyncSchema }, async (request, reply) => {
    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, any>);
    const userKey = userKeyFromAuth(request.headers.authorization, workspaceId);
    const body = request.body as { mode: 'manual' | 'x-browser' | 'x-api'; force?: boolean; reason?: string };

    const syncJobId = await createProfileSyncJob({
      userKey,
      mode: body.mode,
    });

    app.log.info(
      {
        event: 'trigger_sync_requested',
        workspace_id: workspaceId,
        user_key: userKey,
        sync_job_id: syncJobId,
        mode: body.mode,
        force: Boolean(body.force),
        reason_present: Boolean(body.reason),
      },
      'trigger sync requested',
    );

    if (config.disableRemoteFetch) {
      app.log.info(
        {
          event: 'trigger_sync_enqueued',
          workspace_id: workspaceId,
          user_key: userKey,
          sync_job_id: syncJobId,
          queue_job_id: null,
          note: 'queue_disabled_test_mode',
        },
        'trigger sync accepted without queue due to disabled remote fetch mode',
      );

      return reply.code(202).send({
        success: true,
        accepted: true,
        workspace_id: workspaceId,
        sync_job_id: syncJobId,
        job_id: null,
        status: 'queued',
        note: 'queue_disabled_test_mode',
      });
    }

    try {
      const { enqueueProfileSync } = await import('../jobs/queue');
      const queueJobId = await enqueueProfileSync(userKey, {
        mode: body.mode,
        free_text: body.reason,
        force: Boolean(body.force),
        reason: body.reason,
        sync_job_id: syncJobId,
      });

      await markProfileSyncJobQueued(syncJobId, queueJobId || null);

      app.log.info(
        {
          event: 'trigger_sync_enqueued',
          workspace_id: workspaceId,
          user_key: userKey,
          sync_job_id: syncJobId,
          queue_job_id: queueJobId || null,
          note: null,
        },
        'trigger sync accepted and queue enqueue attempted',
      );

      return reply.code(202).send({
        success: true,
        accepted: true,
        workspace_id: workspaceId,
        sync_job_id: syncJobId,
        job_id: queueJobId || null,
        status: 'queued',
        note: null,
      });
    } catch (err) {
      incSyncFailures(workspaceId, body.mode, 'queue_enqueue');
      app.log.warn(
        {
          event: 'trigger_sync_enqueue_failed',
          workspace_id: workspaceId,
          user_key: userKey,
          sync_job_id: syncJobId,
          error: err instanceof Error ? err.message : 'unknown_error',
          note: 'queue_unavailable',
        },
        'trigger sync accepted but queue enqueue failed',
      );

      return reply.code(202).send({
        success: true,
        accepted: true,
        workspace_id: workspaceId,
        sync_job_id: syncJobId,
        job_id: null,
        status: 'queued',
        note: 'queue_unavailable',
      });
    }
  });
}
