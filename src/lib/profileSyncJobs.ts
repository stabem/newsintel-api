import { randomUUID } from 'node:crypto';
import { getDbPool } from './db';

export type ProfileSyncJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export async function createProfileSyncJob(input: {
  userKey: string;
  mode: string;
  xUsername?: string;
}) {
  const id = randomUUID();
  try {
    const db = getDbPool();
    await db.query(
      `
      INSERT INTO profile_sync_jobs (id, user_key, mode, x_username, status)
      VALUES ($1,$2,$3,$4,'queued')
    `,
      [id, input.userKey, input.mode, input.xUsername || null],
    );
  } catch {
    // best-effort
  }
  return id;
}

export async function markProfileSyncJobQueued(syncJobId: string, queueJobId: string | null) {
  try {
    const db = getDbPool();
    await db.query(
      `
      UPDATE profile_sync_jobs
      SET queue_job_id = $2,
          status = 'queued',
          updated_at = now()
      WHERE id = $1
    `,
      [syncJobId, queueJobId],
    );
  } catch {
    // no-op
  }
}

export async function markProfileSyncJobRunning(syncJobId: string) {
  try {
    const db = getDbPool();
    await db.query(
      `
      UPDATE profile_sync_jobs
      SET status = 'running',
          started_at = coalesce(started_at, now()),
          updated_at = now()
      WHERE id = $1
    `,
      [syncJobId],
    );
  } catch {
    // no-op
  }
}

export async function markProfileSyncJobCompleted(
  syncJobId: string,
  result: { profileProvider: string; topics: unknown[] },
) {
  try {
    const db = getDbPool();
    await db.query(
      `
      UPDATE profile_sync_jobs
      SET status = 'completed',
          result_profile_provider = $2,
          result_topics = $3::jsonb,
          finished_at = now(),
          updated_at = now()
      WHERE id = $1
    `,
      [syncJobId, result.profileProvider, JSON.stringify(result.topics || [])],
    );
  } catch {
    // no-op
  }
}

export async function markProfileSyncJobFailed(syncJobId: string, errorMessage: string) {
  try {
    const db = getDbPool();
    await db.query(
      `
      UPDATE profile_sync_jobs
      SET status = 'failed',
          error_message = $2,
          finished_at = now(),
          updated_at = now()
      WHERE id = $1
    `,
      [syncJobId, errorMessage.slice(0, 400)],
    );
  } catch {
    // no-op
  }
}

export async function reconcileProfileSyncJobsFromQueue() {
  try {
    const db = getDbPool();
    await db.query(`
      UPDATE profile_sync_jobs psj
      SET
        status = CASE
          WHEN j.state = 'active' THEN 'running'
          WHEN j.state = 'completed' THEN 'completed'
          WHEN j.state = 'failed' THEN 'failed'
          ELSE psj.status
        END,
        started_at = COALESCE(psj.started_at, j.started_on),
        finished_at = CASE
          WHEN j.state IN ('completed', 'failed') THEN COALESCE(psj.finished_at, j.completed_on, now())
          ELSE psj.finished_at
        END,
        error_message = CASE
          WHEN j.state = 'failed' AND psj.error_message IS NULL THEN 'queue_failed'
          ELSE psj.error_message
        END,
        updated_at = now()
      FROM pgboss.job j
      WHERE psj.queue_job_id = j.id::text
        AND psj.status IN ('queued', 'running')
    `);
  } catch {
    // no-op
  }
}

export async function getProfileSyncJob(syncJobId: string) {
  try {
    const db = getDbPool();
    const res = await db.query(
      `
      SELECT id, user_key, mode, x_username, status, queue_job_id, error_message,
             result_profile_provider, result_topics,
             created_at, started_at, finished_at, updated_at
      FROM profile_sync_jobs
      WHERE id = $1
      LIMIT 1
    `,
      [syncJobId],
    );
    return res.rows[0] || null;
  } catch {
    return null;
  }
}

export async function listProfileSyncJobs(userKey: string, limit = 20) {
  try {
    const db = getDbPool();
    const res = await db.query(
      `
      SELECT id, mode, x_username, status, queue_job_id,
             error_message, result_profile_provider,
             created_at, started_at, finished_at, updated_at
      FROM profile_sync_jobs
      WHERE user_key = $1
      ORDER BY created_at DESC
      LIMIT $2
    `,
      [userKey, Math.max(1, Math.min(100, limit))],
    );
    return res.rows;
  } catch {
    return [];
  }
}
