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

export async function enqueueProfileSync(userKey: string) {
  const b = await getBoss();
  if (!b) return null;
  return b.send('profile.sync', { userKey, ts: new Date().toISOString() });
}
