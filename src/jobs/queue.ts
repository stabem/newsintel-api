import { PgBoss } from 'pg-boss';
import { config } from '../config';
import { logger } from '../lib/logger';

let boss: PgBoss | null = null;

export async function getBoss() {
  if (!config.databaseUrl) return null;
  if (!boss) {
    boss = new PgBoss({
      connectionString: config.databaseUrl,
    });
    boss.on('error', (err: unknown) => {
      logger.error({ err, component: 'queue' }, 'pg-boss error');
    });
    await boss.start();
  }
  return boss;
}

export async function stopBoss() {
  if (!boss) return;
  await boss.stop();
  boss = null;
}

export async function enqueueProfileSync(
  userKey: string,
  payload?: {
    mode?: string;
    x_username?: string;
    free_text?: string;
    topics?: string[];
    force?: boolean;
    reason?: string;
    sync_job_id?: string;
  },
) {
  const b = await getBoss();
  if (!b) return null;
  await b.createQueue('profile.sync');
  return b.send('profile.sync', {
    userKey,
    mode: payload?.mode || 'manual',
    x_username: payload?.x_username,
    free_text: payload?.free_text,
    topics: Array.isArray(payload?.topics) ? payload?.topics : undefined,
    force: Boolean(payload?.force),
    reason: payload?.reason,
    sync_job_id: payload?.sync_job_id,
    ts: new Date().toISOString(),
  });
}
