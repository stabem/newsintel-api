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
    headers: { authorization: 'Bearer test-newsintel-key' },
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
    headers: { authorization: 'Bearer test-newsintel-key' },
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
    headers: { authorization: 'Bearer test-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(Array.isArray(body.items), true);
  await app.close();
});

test('GET /openapi.json returns schema', async () => {
  const app = buildApp();
  const res = await app.inject({ method: 'GET', url: '/openapi.json' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.openapi, '3.0.3');
  await app.close();
});

test('POST /briefing/feedback accepts payload (or degrades to async accepted=false)', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'POST',
    url: '/briefing/feedback',
    headers: { authorization: 'Bearer test-newsintel-key' },
    payload: { item_id: 'test-item', signal: 'like' },
  });
  assert.ok(res.statusCode === 200 || res.statusCode === 202);
  const body = res.json();
  assert.equal(body.success, true);
  await app.close();
});

test('POST /profile/sync supports x-browser mode', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'POST',
    url: '/profile/sync',
    headers: { authorization: 'Bearer test-newsintel-key' },
    payload: {
      mode: 'x-browser',
      x_username: 'gabriel_stl',
      free_text: 'AI crypto macro markets software API',
    },
  });

  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.profile.profile_provider, 'x-browser');
  await app.close();
});

test('GET /briefing for_agent returns digest + contract', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'GET',
    url: '/briefing?for_agent=1&limit=6',
    headers: { authorization: 'Bearer test-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(typeof body.digest_markdown, 'string');
  assert.equal(body.agent_contract?.name, 'secretaria.newsintel');
  await app.close();
});

test('GET /briefing/agent works', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'GET',
    url: '/briefing/agent?limit=6',
    headers: { authorization: 'Bearer test-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(typeof body.digest_markdown, 'string');
  await app.close();
});

test('GET /profile/sync list endpoint works', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'GET',
    url: '/profile/sync?limit=5',
    headers: { authorization: 'Bearer test-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(Array.isArray(body.jobs), true);
  await app.close();
});

test('GET /ops/status works with auth', async () => {
  const app = buildApp();
  const res = await app.inject({
    method: 'GET',
    url: '/ops/status',
    headers: { authorization: 'Bearer test-newsintel-key' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(typeof body.services, 'object');
  await app.close();
});
