import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from './app';

test('GET /healthz returns ok', async () => {
  const app = buildApp();
  const res = await app.inject({ method: 'GET', url: '/healthz' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  await app.close();
});

test('GET /briefing requires auth', async () => {
  const app = buildApp();
  const res = await app.inject({ method: 'GET', url: '/briefing' });
  assert.equal(res.statusCode, 401);
  await app.close();
});

test('GET /briefing digest works with auth', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'GET',
    url: '/briefing?format=digest&limit=5',
    headers: { authorization: 'Bearer dev-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(typeof body.digest_markdown, 'string');
  await app.close();
});

test('GET /sources works with auth', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'GET',
    url: '/sources',
    headers: { authorization: 'Bearer dev-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(Array.isArray(body.sources), true);
  await app.close();
});

test('GET /news/search returns filtered items with auth', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'GET',
    url: '/news/search?topics=ai&limit=10',
    headers: { authorization: 'Bearer dev-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(Array.isArray(body.items), true);
  await app.close();
});
