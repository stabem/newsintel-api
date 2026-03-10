import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildApp } from './app';
import { config } from './config';
import { resetMetricsForTests } from './lib/metrics';
import { headlineFingerprint } from './lib/newsUtils';

type Req = {
  method: 'GET' | 'POST';
  url: string;
  payload?: Record<string, unknown>;
};

const VALID_TOKEN = 'test-newsintel-key';
const WORKSPACE_ONLY_TOKEN = 'workspace-only-key';
const INVALID_TOKEN = 'invalid-newsintel-key';

async function request(req: Req, token?: string, workspaceId?: string, opsAdminKey?: string) {
  const app = buildApp();
  const headers: Record<string, string> = {};

  if (token) headers.authorization = `Bearer ${token}`;
  if (workspaceId) headers['x-workspace-id'] = workspaceId;
  if (opsAdminKey) headers['x-ops-admin-key'] = opsAdminKey;

  const res = await app.inject({
    method: req.method,
    url: req.url,
    payload: req.payload,
    headers,
  });

  await app.close();
  return res;
}

test('GET /portal and /portal.js serve one-click self-serve portal assets', async () => {
  const portal = await request({ method: 'GET', url: '/portal' });
  assert.equal(portal.statusCode, 200);
  assert.match(String(portal.headers['content-type']), /text\/html/);
  assert.match(portal.body, /Connect with X/);

  const js = await request({ method: 'GET', url: '/portal.js' });
  assert.equal(js.statusCode, 200);
  assert.match(String(js.headers['content-type']), /javascript/);
  assert.match(js.body, /\/oauth\/x\/start/);

  // Guard against shipping malformed client JS (syntax errors in browser console).
  assert.doesNotThrow(() => new vm.Script(js.body), 'portal.js must be valid JavaScript');

  const favicon = await request({ method: 'GET', url: '/favicon.ico' });
  assert.equal(favicon.statusCode, 204);
});

test('GET /healthz returns service status', async () => {
  const res = await request({ method: 'GET', url: '/healthz' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.status, 'ok');
  assert.equal(body.data.service, 'newsintel-api');
});

test('GET /readyz returns deterministic readiness success in test/degraded mode', async () => {
  const res = await request({ method: 'GET', url: '/readyz' });
  assert.equal(res.statusCode, 200);
  const body = res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.status, 'ready');
  assert.equal(body.data.mode, 'degraded_test');
  assert.equal(typeof body.data.timestamp, 'string');

  assert.equal(body.data.checks.db.status, 'skipped');
  assert.equal(body.data.checks.redis.status, 'skipped');
  assert.equal(body.data.checks.queue.status, 'skipped');
});

test('GET /readyz returns structured payload with component statuses', async () => {
  const res = await request({ method: 'GET', url: '/readyz' });
  assert.equal(res.statusCode, 200);
  const body = res.json();

  assert.equal(typeof body.data.checks, 'object');
  for (const component of ['db', 'redis', 'queue'] as const) {
    assert.equal(typeof body.data.checks[component], 'object');
    assert.equal(typeof body.data.checks[component].status, 'string');
    assert.equal(typeof body.data.checks[component].latency_ms, 'number');
  }
});

test('GET /readyz returns 503 with strict mode when dependencies are unavailable', async () => {
  const originalDisableRemoteFetch = config.disableRemoteFetch;
  const originalDatabaseUrl = config.databaseUrl;
  const originalRedisUrl = config.redisUrl;

  (config as { disableRemoteFetch: boolean }).disableRemoteFetch = false;
  (config as { databaseUrl: string }).databaseUrl = '';
  (config as { redisUrl: string }).redisUrl = '';

  try {
    const startedAt = Date.now();
    const res = await request({ method: 'GET', url: '/readyz' });
    const elapsedMs = Date.now() - startedAt;

    assert.equal(res.statusCode, 503);

    const body = res.json();
    assert.equal(body.success, false);
    assert.equal(body.data.status, 'not_ready');
    assert.equal(body.data.mode, 'strict');

    assert.equal(body.data.checks.db.status, 'down');
    assert.equal(body.data.checks.redis.status, 'down');
    assert.equal(body.data.checks.queue.status, 'down');

    assert.equal(typeof body.data.checks.db.detail, 'string');
    assert.equal(typeof body.data.checks.redis.detail, 'string');
    assert.equal(typeof body.data.checks.queue.detail, 'string');

    // Ensure readiness checks are bounded and do not hang indefinitely.
    assert.ok(elapsedMs < 2500, `readyz check took too long: ${elapsedMs}ms`);
  } finally {
    (config as { disableRemoteFetch: boolean }).disableRemoteFetch = originalDisableRemoteFetch;
    (config as { databaseUrl: string }).databaseUrl = originalDatabaseUrl;
    (config as { redisUrl: string }).redisUrl = originalRedisUrl;
  }
});

test('protected endpoints return 401 without bearer token', async () => {
  const protectedEndpoints: Req[] = [
    { method: 'GET', url: '/profile' },
    { method: 'POST', url: '/profile/sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/profile/sync' },
    { method: 'GET', url: '/profile/sync/any-job-id' },
    { method: 'GET', url: '/sources' },
    { method: 'GET', url: '/news/search' },
    { method: 'GET', url: '/briefing' },
    { method: 'GET', url: '/briefing/agent' },
    { method: 'POST', url: '/briefing/feedback', payload: { item_id: 'id-1', signal: 'like' } },
    { method: 'GET', url: '/ops/status' },
    { method: 'POST', url: '/hooks/trigger-sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/keys' },
    { method: 'POST', url: '/keys', payload: { name: 'my key' } },
    { method: 'POST', url: '/keys/any-key-id/revoke' },
  ];

  for (const req of protectedEndpoints) {
    const res = await request(req);
    assert.equal(res.statusCode, 401, `${req.method} ${req.url} should reject missing token`);
    assert.equal(res.json().error, 'unauthorized');
  }
});

test('protected endpoints return 401 with invalid bearer token', async () => {
  const protectedEndpoints: Req[] = [
    { method: 'GET', url: '/profile' },
    { method: 'POST', url: '/profile/sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/profile/sync' },
    { method: 'GET', url: '/profile/sync/any-job-id' },
    { method: 'GET', url: '/sources' },
    { method: 'GET', url: '/news/search' },
    { method: 'GET', url: '/briefing' },
    { method: 'GET', url: '/briefing/agent' },
    { method: 'POST', url: '/briefing/feedback', payload: { item_id: 'id-1', signal: 'like' } },
    { method: 'GET', url: '/ops/status' },
    { method: 'POST', url: '/hooks/trigger-sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/keys' },
    { method: 'POST', url: '/keys', payload: { name: 'my key' } },
    { method: 'POST', url: '/keys/any-key-id/revoke' },
  ];

  for (const req of protectedEndpoints) {
    const res = await request(req, INVALID_TOKEN);
    assert.equal(res.statusCode, 401, `${req.method} ${req.url} should reject invalid token`);
    assert.equal(res.json().error, 'unauthorized');
  }
});

test('workspace-scoped API key works only for its configured workspace', async () => {
  const allowed = await request({ method: 'GET', url: '/profile' }, WORKSPACE_ONLY_TOKEN, 'workspace-only');
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.json().success, true);
  assert.equal(allowed.json().workspace_id, 'workspace-only');

  const denied = await request({ method: 'GET', url: '/profile' }, WORKSPACE_ONLY_TOKEN, 'default');
  assert.equal(denied.statusCode, 401);
  assert.equal(denied.json().error, 'unauthorized');
});

test('dynamic key provisioning authenticates and listing never exposes plaintext', async () => {
  const created = await request({ method: 'POST', url: '/keys', payload: { name: 'ci-key' } }, VALID_TOKEN, 'ws-dyn-1');
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().success, true);
  assert.equal(typeof created.json().key, 'string');
  assert.equal(created.json().key.startsWith('ni_live_'), true);

  const dynamicKey = created.json().key as string;
  const profileOk = await request({ method: 'GET', url: '/profile' }, dynamicKey, 'ws-dyn-1');
  assert.equal(profileOk.statusCode, 200);

  const listed = await request({ method: 'GET', url: '/keys' }, VALID_TOKEN, 'ws-dyn-1');
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.json().success, true);
  assert.equal(Array.isArray(listed.json().keys), true);
  assert.ok(listed.json().keys.length >= 1);
  for (const row of listed.json().keys as Array<Record<string, unknown>>) {
    assert.equal(row.key, undefined);
    assert.equal(row.key_hash, undefined);
    assert.equal(row.key_salt, undefined);
  }
});

test('dynamic key revoked or invalid token is rejected by bearer auth', async () => {
  const created = await request({ method: 'POST', url: '/keys', payload: { name: 'revoke-me' } }, VALID_TOKEN, 'ws-dyn-2');
  assert.equal(created.statusCode, 201);

  const dynamicKey = created.json().key as string;
  const keyId = created.json().meta.id as string;

  const beforeRevoke = await request({ method: 'GET', url: '/profile' }, dynamicKey, 'ws-dyn-2');
  assert.equal(beforeRevoke.statusCode, 200);

  const revoked = await request({ method: 'POST', url: `/keys/${keyId}/revoke` }, VALID_TOKEN, 'ws-dyn-2');
  assert.equal(revoked.statusCode, 200);
  assert.equal(revoked.json().key.status, 'revoked');

  const afterRevoke = await request({ method: 'GET', url: '/profile' }, dynamicKey, 'ws-dyn-2');
  assert.equal(afterRevoke.statusCode, 401);
  assert.equal(afterRevoke.json().error, 'unauthorized');

  const invalidDyn = await request({ method: 'GET', url: '/profile' }, 'ni_live_deadbeefdeadbeef_invalidsecret', 'ws-dyn-2');
  assert.equal(invalidDyn.statusCode, 401);
});

test('GET /profile returns normalized profile with valid auth', async () => {
  const res = await request({ method: 'GET', url: '/profile' }, VALID_TOKEN);
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(typeof body.workspace_id, 'string');
  assert.equal(typeof body.profile, 'object');
});

test('POST /profile/sync (manual) returns accepted sync response', async () => {
  const res = await request(
    {
      method: 'POST',
      url: '/profile/sync',
      payload: { mode: 'manual', free_text: 'AI crypto macro' },
    },
    VALID_TOKEN,
  );

  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.accepted, true);
  assert.equal(typeof body.sync_job_id, 'string');
  assert.equal(typeof body.execution?.status, 'string');
  assert.equal(typeof body.profile?.normalized?.country, 'string');
});

test('POST /profile/sync (x-browser) supports expected mode', async () => {
  const res = await request(
    {
      method: 'POST',
      url: '/profile/sync',
      payload: {
        mode: 'x-browser',
        x_username: 'gabriel_stl',
        free_text: 'AI crypto macro markets software API',
      },
    },
    VALID_TOKEN,
  );

  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.profile.profile_provider, 'x-browser');
  assert.equal(typeof body.profile.normalized.country, 'string');
});

test('POST /profile/sync rejects invalid mode', async () => {
  const res = await request(
    {
      method: 'POST',
      url: '/profile/sync',
      payload: { mode: 'invalid-mode' },
    },
    VALID_TOKEN,
  );

  assert.equal(res.statusCode, 400);
  assert.equal(res.json().error, 'invalid_mode');
});

test('POST /hooks/trigger-sync returns 202 contract with valid auth', async () => {
  const res = await request(
    {
      method: 'POST',
      url: '/hooks/trigger-sync',
      payload: { mode: 'manual', force: true, reason: 'on-demand sync' },
    },
    VALID_TOKEN,
  );

  assert.equal(res.statusCode, 202);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.accepted, true);
  assert.equal(body.status, 'queued');
  assert.equal(typeof body.workspace_id, 'string');
  assert.equal(typeof body.sync_job_id, 'string');
  assert.equal(body.job_id, null);
});

test('POST /hooks/trigger-sync returns 400 for invalid payload', async () => {
  const invalidMode = await request(
    {
      method: 'POST',
      url: '/hooks/trigger-sync',
      payload: { mode: 'invalid-mode' },
    },
    VALID_TOKEN,
  );

  assert.equal(invalidMode.statusCode, 400);

  const invalidForce = await request(
    {
      method: 'POST',
      url: '/hooks/trigger-sync',
      payload: { mode: 'manual', force: 'yes' as unknown as boolean },
    },
    VALID_TOKEN,
  );

  assert.equal(invalidForce.statusCode, 400);
});

test('GET /profile/sync returns recent jobs list (with limit)', async () => {
  await request({ method: 'POST', url: '/profile/sync', payload: { mode: 'manual' } }, VALID_TOKEN);

  const res = await request({ method: 'GET', url: '/profile/sync?limit=3' }, VALID_TOKEN);
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(Array.isArray(body.jobs), true);
  assert.ok(body.jobs.length <= 3);
});

test('GET /profile/sync/:syncJobId returns job details and 404 for unknown ids', async () => {
  const create = await request(
    { method: 'POST', url: '/profile/sync', payload: { mode: 'manual' } },
    VALID_TOKEN,
  );

  const syncJobId = create.json().sync_job_id as string;
  const found = await request({ method: 'GET', url: `/profile/sync/${syncJobId}` }, VALID_TOKEN);
  assert.equal(found.statusCode, 200);
  assert.equal(found.json().success, true);

  const missing = await request({ method: 'GET', url: '/profile/sync/non-existent-sync-job' }, VALID_TOKEN);
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.json().error, 'sync_job_not_found');
});

test('profile sync job enforces workspace isolation (forbidden across workspaces)', async () => {
  const created = await request(
    { method: 'POST', url: '/profile/sync', payload: { mode: 'manual' } },
    VALID_TOKEN,
    'workspace-a',
  );
  assert.equal(created.statusCode, 200);
  const syncJobId = created.json().sync_job_id as string;

  const forbidden = await request(
    { method: 'GET', url: `/profile/sync/${syncJobId}` },
    VALID_TOKEN,
    'workspace-b',
  );

  assert.equal(forbidden.statusCode, 403);
  assert.equal(forbidden.json().error, 'forbidden_job_scope');
});

test('GET /sources returns source registry contract with valid auth', async () => {
  const res = await request({ method: 'GET', url: '/sources' }, VALID_TOKEN);
  assert.equal(res.statusCode, 200);
  const body = res.json();

  assert.equal(body.success, true);
  assert.equal(typeof body.count, 'number');
  assert.equal(Array.isArray(body.sources), true);
  assert.equal(body.count, body.sources.length);

  assert.ok(body.sources.length > 0, 'expected at least one source');
  const first = body.sources[0] as Record<string, unknown>;

  assert.equal(typeof first.id, 'string');
  assert.equal(typeof first.name, 'string');
  assert.equal(typeof first.bias_label, 'string');
  assert.ok(['left', 'center', 'right', 'unknown'].includes(first.bias_label as string));
  assert.equal(typeof first.reliability_score, 'number');
  assert.equal(typeof first.enabled, 'boolean');
  assert.equal(Array.isArray(first.tags), true);
});

test('GET /news/search respects limit bounds and returns deterministic fallback data', async () => {
  const low = await request({ method: 'GET', url: '/news/search?topics=ai&limit=1' }, VALID_TOKEN);
  assert.equal(low.statusCode, 200);
  assert.equal(low.json().success, true);
  assert.ok(low.json().items.length >= 1);
  assert.ok(low.json().items.length <= 5, 'limit should clamp to minimum of 5');
  const firstLow = low.json().items[0] as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(firstLow, 'image_url'), true);
  assert.ok(firstLow.image_url === null || typeof firstLow.image_url === 'string');
  assert.equal(firstLow.thumbnail_url, firstLow.image_url);
  assert.equal(typeof firstLow.focus_score, 'number');
  assert.ok((firstLow.focus_score as number) >= 0 && (firstLow.focus_score as number) <= 1);
  assert.equal(typeof firstLow.title, 'string');
  assert.equal(typeof firstLow.summary, 'string');
  assert.equal(/[ÃÂâð�]/.test(String(firstLow.title)), false);
  assert.equal(/[ÃÂâð�]/.test(String(firstLow.summary)), false);

  const high = await request({ method: 'GET', url: '/news/search?topics=ai&limit=999' }, VALID_TOKEN);
  assert.equal(high.statusCode, 200);
  assert.ok(high.json().items.length <= 50, 'limit should clamp to maximum of 50');
});

test('GET /briefing returns digest payload and supports for_agent mode', async () => {
  const digest = await request({ method: 'GET', url: '/briefing?format=digest&limit=6' }, VALID_TOKEN);
  assert.equal(digest.statusCode, 200);
  assert.equal(typeof digest.json().digest_markdown, 'string');
  const digestBody = digest.json();
  const allBriefingItems = [
    ...(digestBody.sections?.breaking || []),
    ...(digestBody.sections?.local || []),
    ...(digestBody.sections?.world || []),
    ...(digestBody.sections?.topics || []),
  ] as Array<Record<string, unknown>>;

  assert.equal(digestBody.meta?.items, allBriefingItems.length);

  const fingerprints = new Set<string>();
  for (const item of allBriefingItems) {
    const fp = headlineFingerprint(String(item.title || ''));
    if (fp.length >= 24) {
      assert.equal(fingerprints.has(fp), false, `duplicate fingerprint in final briefing payload: ${fp}`);
      fingerprints.add(fp);
    }
  }

  const firstBriefingItem = digestBody.sections?.world?.[0] as Record<string, unknown> | undefined;
  if (firstBriefingItem) {
    assert.equal(Object.prototype.hasOwnProperty.call(firstBriefingItem, 'image_url'), true);
    assert.ok(firstBriefingItem.image_url === null || typeof firstBriefingItem.image_url === 'string');
    assert.equal(firstBriefingItem.thumbnail_url, firstBriefingItem.image_url);
    assert.equal(typeof firstBriefingItem.focus_score, 'number');
    assert.ok((firstBriefingItem.focus_score as number) >= 0 && (firstBriefingItem.focus_score as number) <= 1);
    assert.equal(typeof firstBriefingItem.title, 'string');
    assert.equal(typeof firstBriefingItem.summary, 'string');
    assert.equal(/[ÃÂâð�]/.test(String(firstBriefingItem.title)), false);
    assert.equal(/[ÃÂâð�]/.test(String(firstBriefingItem.summary)), false);
  }

  const forAgent = await request({ method: 'GET', url: '/briefing?for_agent=1&limit=6' }, VALID_TOKEN);
  assert.equal(forAgent.statusCode, 200);
  assert.equal(forAgent.json().agent_contract?.name, 'secretaria.newsintel');
  assert.equal(typeof forAgent.json().digest_markdown, 'string');
});

test('GET /briefing/agent returns contract-ready digest', async () => {
  const res = await request({ method: 'GET', url: '/briefing/agent?limit=6' }, VALID_TOKEN);
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(typeof body.digest_markdown, 'string');
  assert.equal(body.agent_contract?.ready, true);
});

test('GET /briefing returns explicit strict diversity note when gate fails', async () => {
  const prevStrict = config.briefingBiasStrict;
  const prevTargets = [...config.briefingBiasTargets];

  (config as { briefingBiasStrict: boolean }).briefingBiasStrict = true;
  (config as { briefingBiasTargets: string[] }).briefingBiasTargets = ['left', 'center', 'right'];

  try {
    const apiRes = await request({ method: 'GET', url: '/briefing?limit=6' }, VALID_TOKEN);
    assert.equal(apiRes.statusCode, 200);
    const apiBody = apiRes.json();
    assert.equal(apiBody.status, 'degraded');
    assert.equal(apiBody.meta?.stale_reason, 'bias_diversity_unmet_strict');
    assert.equal(typeof apiBody.meta?.note, 'string');
    assert.equal(apiBody.meta?.gates?.bias_diversity?.strict_mode, true);
    assert.equal(apiBody.meta?.gates?.bias_diversity?.passed, false);

    const agentRes = await request({ method: 'GET', url: '/briefing/agent?limit=6' }, VALID_TOKEN);
    assert.equal(agentRes.statusCode, 200);
    const agentBody = agentRes.json();
    assert.equal(agentBody.status, 'degraded');
    assert.equal(agentBody.meta?.stale_reason, 'bias_diversity_unmet_strict');
    assert.equal(typeof agentBody.meta?.note, 'string');
    assert.equal(agentBody.meta?.gates?.bias_diversity?.strict_mode, true);
    assert.equal(agentBody.meta?.gates?.bias_diversity?.passed, false);
  } finally {
    (config as { briefingBiasStrict: boolean }).briefingBiasStrict = prevStrict;
    (config as { briefingBiasTargets: string[] }).briefingBiasTargets = prevTargets;
  }
});

test('POST /briefing/feedback validates schema and enforces response contract', async () => {
  const invalidCases: Array<Record<string, unknown>> = [
    { item_id: 'item-123' },
    { item_id: '', signal: 'like' },
    { item_id: 'item-123', signal: 'unknown' },
  ];

  for (const payload of invalidCases) {
    const invalid = await request({ method: 'POST', url: '/briefing/feedback', payload }, VALID_TOKEN);
    assert.equal(invalid.statusCode, 400);
    const invalidBody = invalid.json();
    assert.equal(typeof invalidBody.code, 'string');
    assert.equal(typeof invalidBody.message, 'string');
    assert.equal(invalidBody.error, 'Bad Request');
  }

  const valid = await request(
    { method: 'POST', url: '/briefing/feedback', payload: { item_id: 'item-123', signal: 'like' } },
    VALID_TOKEN,
  );
  assert.ok(valid.statusCode === 200 || valid.statusCode === 202);

  const body = valid.json();
  assert.equal(body.success, true);
  assert.equal(typeof body.accepted, 'boolean');

  if (valid.statusCode === 200) {
    assert.equal(body.accepted, true);
    assert.equal(body.note, undefined);
  } else {
    assert.equal(valid.statusCode, 202);
    assert.equal(body.accepted, false);
    assert.equal(body.note, 'db_unavailable');
  }
});

test('GET /metrics exposes Prometheus-format baseline metrics', async () => {
  resetMetricsForTests();

  const briefingOk = await request({ method: 'GET', url: '/briefing?limit=6' }, VALID_TOKEN, 'workspace-metrics');
  assert.equal(briefingOk.statusCode, 200);

  const syncInvalid = await request(
    {
      method: 'POST',
      url: '/profile/sync',
      payload: { mode: 'invalid-mode' },
    },
    VALID_TOKEN,
    'workspace-metrics',
  );
  assert.equal(syncInvalid.statusCode, 400);

  const syncQueueDegraded = await request(
    {
      method: 'POST',
      url: '/profile/sync',
      payload: { mode: 'manual', free_text: 'AI macro' },
    },
    VALID_TOKEN,
    'workspace-metrics',
  );
  assert.equal(syncQueueDegraded.statusCode, 200);

  const metrics = await request({ method: 'GET', url: '/metrics' });
  assert.equal(metrics.statusCode, 200);
  assert.match(String(metrics.headers['content-type']), /text\/plain/);

  const body = metrics.body;
  assert.match(body, /# TYPE briefing_generated_total counter/);
  assert.match(body, /briefing_generated_total\{status="ok",workspace="workspace-metrics"\} 1/);
  assert.match(body, /# TYPE briefing_latency_seconds histogram/);
  assert.match(body, /briefing_latency_seconds_count\{status="ok",workspace="workspace-metrics"\} 1/);
  assert.match(body, /# TYPE sync_duration_seconds histogram/);
  assert.match(body, /sync_duration_seconds_count\{mode="manual",status="success",workspace="workspace-metrics"\} 1/);
  assert.match(body, /# TYPE briefing_cache_hit_ratio gauge/);
  assert.match(body, /briefing_cache_hit_ratio\{workspace="workspace-metrics"\} 0/);
});

test('sync metrics reflect queue enqueue result (degraded or success)', async () => {
  resetMetricsForTests();

  const originalDisableRemoteFetch = config.disableRemoteFetch;
  (config as { disableRemoteFetch: boolean }).disableRemoteFetch = false;

  try {
    const res = await request(
      {
        method: 'POST',
        url: '/profile/sync',
        payload: { mode: 'manual', free_text: 'AI crypto' },
      },
      VALID_TOKEN,
      'workspace-sync-fail',
    );

    assert.equal(res.statusCode, 200);

    const metrics = await request({ method: 'GET', url: '/metrics' });
    assert.equal(metrics.statusCode, 200);

    const body = metrics.body;
    if (res.json().note === 'queue_unavailable') {
      assert.match(
        body,
        /sync_failures_total\{mode="manual",stage="queue_enqueue",workspace="workspace-sync-fail"\} 1/,
      );
      assert.match(
        body,
        /sync_duration_seconds_count\{mode="manual",status="degraded",workspace="workspace-sync-fail"\} 1/,
      );
    } else {
      assert.match(
        body,
        /sync_duration_seconds_count\{mode="manual",status="success",workspace="workspace-sync-fail"\} 1/,
      );
    }
  } finally {
    (config as { disableRemoteFetch: boolean }).disableRemoteFetch = originalDisableRemoteFetch;
  }
});

test('GET /ops/status returns 401 without ops admin key', async () => {
  const res = await request({ method: 'GET', url: '/ops/status' }, VALID_TOKEN);
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, 'ops_admin_key_required');
});

test('GET /ops/status returns 403 with invalid ops admin key', async () => {
  const res = await request({ method: 'GET', url: '/ops/status' }, VALID_TOKEN, undefined, 'invalid-ops-admin-key');
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().error, 'ops_admin_key_invalid');
});

test('GET /ops/status returns explicit deny when OPS_ADMIN_KEY is not configured', async () => {
  const original = config.opsAdminKey;
  (config as { opsAdminKey: string }).opsAdminKey = '';

  try {
    const res = await request({ method: 'GET', url: '/ops/status' }, VALID_TOKEN, undefined, 'any-key');
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error, 'ops_admin_key_not_configured');
  } finally {
    (config as { opsAdminKey: string }).opsAdminKey = original;
  }
});

test('GET /ops/status returns service health in test mode with valid ops admin key', async () => {
  const res = await request({ method: 'GET', url: '/ops/status' }, VALID_TOKEN, undefined, 'test-ops-admin-key');
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(typeof body.services, 'object');
  assert.equal(typeof body.providers, 'object');
  assert.equal(body.note, 'test_mode');
});
