import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildApp } from './app';

const SNAPSHOT_PATH = path.resolve(process.cwd(), 'tests/snapshots/openapi.snapshot.json');

function stableSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stableSort(item));
  }

  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(entries.map(([key, child]) => [key, stableSort(child)]));
  }

  return value;
}

function toSnapshot(value: unknown): string {
  return `${JSON.stringify(stableSort(value), null, 2)}\n`;
}

test('GET /openapi.json matches committed contract snapshot', async () => {
  const app = buildApp();

  try {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' });
    assert.equal(res.statusCode, 200);

    const snapshot = toSnapshot(res.json());

    if (process.env.UPDATE_OPENAPI_SNAPSHOT === '1') {
      await mkdir(path.dirname(SNAPSHOT_PATH), { recursive: true });
      await writeFile(SNAPSHOT_PATH, snapshot, 'utf8');
      return;
    }

    const expected = await readFile(SNAPSHOT_PATH, 'utf8');
    assert.equal(
      snapshot,
      expected,
      [
        'OpenAPI snapshot drift detected.',
        'If the contract change is intentional, run:',
        'npm run test:openapi-snapshot:update',
      ].join('\n'),
    );
  } finally {
    await app.close();
  }
});
