import { config } from '../config';

let boss: any = null;

export async function getBoss() {
  if (!config.databaseUrl) return null;
  if (!boss) {
    const mod: any = await import('pg-boss');
    const PgBossCtor = mod.default || mod;
    boss = new PgBossCtor({ connectionString: config.databaseUrl });
    await boss.start();
  }
  return boss;
}

export async function enqueueProfileSync(
  userKey: string,
  payload?: { mode?: string; x_username?: string; free_text?: string },
) {
  const b = await getBoss();
  if (!b) return null;
  return b.send('profile.sync', {
    userKey,
    mode: payload?.mode || 'manual',
    x_username: payload?.x_username,
    free_text: payload?.free_text,
    ts: new Date().toISOString(),
  });
}
