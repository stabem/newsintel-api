import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  const steps = Number(process.argv[2]) || 1;

  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const appliedRes = await client.query<{ id: string }>(
      'SELECT id FROM schema_migrations ORDER BY id DESC LIMIT $1',
      [steps]
    );

    if (appliedRes.rows.length === 0) {
      console.log('no migrations to roll back');
      return;
    }

    const migrationsDir = path.join(process.cwd(), 'migrations');

    for (const row of appliedRes.rows) {
      const upFile = row.id;
      const downFile = upFile.replace('.sql', '.down.sql');
      const downPath = path.join(migrationsDir, downFile);

      try {
        await fs.access(downPath);
      } catch {
        throw new Error(`down migration not found: ${downFile}`);
      }

      const sql = await fs.readFile(downPath, 'utf8');
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('DELETE FROM schema_migrations WHERE id = $1', [upFile]);
      await client.query('COMMIT');
      console.log(`rolled back: ${upFile}`);
    }

    console.log('rollback complete');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
