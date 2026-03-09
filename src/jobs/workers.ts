import { getBoss } from './queue';
import { syncProfile } from '../services/profileProvider';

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
      };

      const userKey = data.userKey || 'u_system_job';
      await syncProfile(userKey, {
        mode: data.mode || 'manual',
        x_username: data.x_username,
        free_text: data.free_text,
      });

      return { ok: true, userKey };
    });

    // eslint-disable-next-line no-console
    console.log('[queue] workers started');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[queue] failed to start workers', err);
  }
}
