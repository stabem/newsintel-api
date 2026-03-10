import * as PgBossModule from 'pg-boss';
import { config } from '../config';

let boss: any = null;

export async function getBoss() {
  if (!config.databaseUrl) return null;
  if (!boss) {
    const PgBossCtor: any =
      (PgBossModule as any).PgBoss || (PgBossModule as any).default || PgBossModule;
    boss = new PgBossCtor({
      connectionString: config.databaseUrl,
      retentionDays: 7,
      archiveCompletedAfterSeconds: 86_400,
      deleteAfterDays: 14,
      expireInMinutes: 15,
    });
    boss.on('error', (err: unknown) => {
      // eslint-disable-next-line no-console
      console.error('[queue] pg-boss error', err);
    });
    await boss.start();
  }
  return boss;
}

export async function enqueueProfileSync(
  userKey: string,
  payload?: {
    mode?: string;
    x_username?: string;
    free_text?: string;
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
    force: Boolean(payload?.force),
    reason: payload?.reason,
    sync_job_id: payload?.sync_job_id,
    ts: new Date().toISOString(),
  });
}
