import { getBoss } from './queue';
import {
  markProfileSyncJobCompleted,
  markProfileSyncJobFailed,
  markProfileSyncJobRunning,
} from '../lib/profileSyncJobs';
import { syncProfile } from '../services/profileProvider';
import { incSyncFailures } from '../lib/metrics';

let started = false;

export async function startQueueWorkers() {
  if (started) return;
  started = true;

  try {
    const boss = await getBoss();
    if (!boss) return;

    await boss.createQueue('profile.sync');

    await boss.work('profile.sync', async (job: any) => {
      const data = (job?.data || {}) as {
        userKey?: string;
        mode?: string;
        x_username?: string;
        free_text?: string;
        topics?: string[];
        sync_job_id?: string;
      };

      const userKey = data.userKey || 'u_system_job';
      const syncJobId = data.sync_job_id;

      if (syncJobId) {
        await markProfileSyncJobRunning(syncJobId);
      }

      try {
        const profile = await syncProfile(userKey, {
          mode: data.mode || 'manual',
          x_username: data.x_username,
          free_text: data.free_text,
          topics: Array.isArray(data.topics) ? data.topics : undefined,
        });

        if (syncJobId) {
          await markProfileSyncJobCompleted(syncJobId, {
            profileProvider: profile.profile_provider,
            topics: profile.topics,
          });
        }

        return { ok: true, userKey, sync_job_id: syncJobId || null };
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('[worker] profile.sync job failed', { job: 'profile.sync', userKey, syncJobId, error: err });
        incSyncFailures('queue', data.mode || 'manual', 'worker');
        if (syncJobId) {
          await markProfileSyncJobFailed(syncJobId, err instanceof Error ? err.message : String(err));
        }
        throw err;
      }
    });

    // eslint-disable-next-line no-console
    console.log('[queue] workers started');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[queue] failed to start workers', err);
  }
}
