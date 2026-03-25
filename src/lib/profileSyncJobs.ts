import { randomUUID } from 'node:crypto';
import { getDbPool } from './db';
import { logger } from './logger';

export type ProfileSyncJobStatus = 'queued' | 'running' | 'completed' | 'failed';

type InMemoryProfileSyncJob = {
  id: string;
  user_key: string;
  mode: string;
  x_username: string | null;
  status: ProfileSyncJobStatus;
  queue_job_id: string | null;
  error_message: string | null;
  result_profile_provider: string | null;
  result_topics: unknown[];
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string;
};

const inMemoryJobs = new Map<string, InMemoryProfileSyncJob>();

function nowIso() {
  return new Date().toISOString();
}

function getInMemory(syncJobId: string) {
  return inMemoryJobs.get(syncJobId) || null;
}

export async function createProfileSyncJob(input: { userKey: string; mode: string; xUsername?: string }) {
  const id = randomUUID();
  const now = nowIso();

  inMemoryJobs.set(id, {
    id,
    user_key: input.userKey,
    mode: input.mode,
    x_username: input.xUsername || null,
    status: 'queued',
    queue_job_id: null,
    error_message: null,
    result_profile_provider: null,
    result_topics: [],
    created_at: now,
    started_at: null,
    finished_at: null,
    updated_at: now,
  });

  try {
    const db = getDbPool();
    await db.query(
      `
      INSERT INTO profile_sync_jobs (id, user_key, mode, x_username, status)
      VALUES ($1,$2,$3,$4,'queued')
    `,
      [id, input.userKey, input.mode, input.xUsername || null],
    );
  } catch (err) {
    logger.warn(
      { err, component: 'profileSyncJobs' },
      'createProfileSyncJob database unavailable, using in-memory fallback',
    );
  }
  return id;
}

export async function markProfileSyncJobQueued(syncJobId: string, queueJobId: string | null) {
  const local = getInMemory(syncJobId);
  if (local) {
    local.queue_job_id = queueJobId;
    local.status = 'queued';
    local.updated_at = nowIso();
  }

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
  } catch (err) {
    logger.warn({ err, component: 'profileSyncJobs' }, 'markProfileSyncJobQueued database update failed');
  }
}

export async function markProfileSyncJobRunning(syncJobId: string) {
  const local = getInMemory(syncJobId);
  if (local) {
    local.status = 'running';
    local.started_at = local.started_at || nowIso();
    local.updated_at = nowIso();
  }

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
  } catch (err) {
    logger.warn({ err, component: 'profileSyncJobs' }, 'markProfileSyncJobRunning database update failed');
  }
}

export async function markProfileSyncJobCompleted(
  syncJobId: string,
  result: { profileProvider: string; topics: unknown[] },
) {
  const local = getInMemory(syncJobId);
  if (local) {
    local.status = 'completed';
    local.result_profile_provider = result.profileProvider;
    local.result_topics = result.topics || [];
    local.finished_at = nowIso();
    local.updated_at = nowIso();
  }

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
  } catch (err) {
    logger.warn({ err, component: 'profileSyncJobs' }, 'markProfileSyncJobCompleted database update failed');
  }
}

export async function markProfileSyncJobFailed(syncJobId: string, errorMessage: string) {
  const local = getInMemory(syncJobId);
  if (local) {
    local.status = 'failed';
    local.error_message = errorMessage.slice(0, 400);
    local.finished_at = nowIso();
    local.updated_at = nowIso();
  }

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
  } catch (err) {
    logger.warn({ err, component: 'profileSyncJobs' }, 'markProfileSyncJobFailed database update failed');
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
  } catch (err) {
    logger.warn({ err, component: 'profileSyncJobs' }, 'reconcileProfileSyncJobsFromQueue database query failed');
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
    if (res.rows[0]) {
      const row = res.rows[0] as InMemoryProfileSyncJob;
      return {
        ...row,
        completed_at: row.finished_at || null,
      };
    }
  } catch (err) {
    logger.warn(
      { err, component: 'profileSyncJobs' },
      'getProfileSyncJob database unavailable, using in-memory fallback',
    );
  }

  return getInMemory(syncJobId);
}

export async function listProfileSyncJobs(userKey: string, limit = 20) {
  const bounded = Math.max(1, Math.min(100, limit));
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
      [userKey, bounded],
    );
    if (res.rows.length > 0) {
      return res.rows.map((row: InMemoryProfileSyncJob) => ({
        ...row,
        completed_at: row.finished_at || null,
      }));
    }
  } catch (err) {
    logger.warn(
      { err, component: 'profileSyncJobs' },
      'listProfileSyncJobs database unavailable, using in-memory fallback',
    );
  }

  return Array.from(inMemoryJobs.values())
    .filter((job) => job.user_key === userKey)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, bounded)
    .map((job) => ({
      id: job.id,
      mode: job.mode,
      x_username: job.x_username,
      status: job.status,
      queue_job_id: job.queue_job_id,
      error_message: job.error_message,
      result_profile_provider: job.result_profile_provider,
      created_at: job.created_at,
      started_at: job.started_at,
      finished_at: job.finished_at,
      completed_at: job.finished_at,
      updated_at: job.updated_at,
    }));
}
