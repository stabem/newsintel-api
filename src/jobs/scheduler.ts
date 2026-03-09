import cron from 'node-cron';
import { syncProfile } from '../services/profileProvider';

let started = false;

export function startSchedulers() {
  if (started) return;
  started = true;

  // Daily profile refresh (07:00 UTC)
  cron.schedule('0 7 * * *', async () => {
    try {
      await syncProfile('u_system_daily', { mode: 'manual', free_text: 'ai,macro,crypto,markets' });
      // eslint-disable-next-line no-console
      console.log('[scheduler] profile daily sync ok');
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[scheduler] profile daily sync failed', err);
    }
  });
}
