import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildApp } from './app';
import { config, withTestConfig } from './config';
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

test('GET / serves a minimal public landing page', async () => {
  const res = await request({ method: 'GET', url: '/' });
  assert.equal(res.statusCode, 200);
  assert.match(String(res.headers['content-type']), /text\/html/);
  assert.match(res.body, /NewsIntel API/);
  assert.match(res.body, /href="\/portal"/);
  assert.match(res.body, /href="\/docs"/);
  assert.match(res.body, /github.com\/stabem\/newsintel-api/);
});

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

test('portal HTML contains no inline event-handler attributes', async () => {
  const portal = await request({ method: 'GET', url: '/portal' });
  assert.equal(portal.statusCode, 200);
  // Match onclick, onload, onerror, onmouseover etc. in HTML attributes
  assert.doesNotMatch(portal.body, /\son\w+\s*=/i, 'portal HTML must not contain inline event handlers');
});

test('portal CSP does not allow unsafe-inline for scripts', async () => {
  const portal = await request({ method: 'GET', url: '/portal' });
  const csp = String(portal.headers['content-security-policy'] || '');
  // Extract the script-src directive value
  const scriptSrc = csp.match(/script-src\s+([^;]+)/)?.[1] || '';
  assert.ok(!scriptSrc.includes("'unsafe-inline'"), 'script-src must not contain unsafe-inline');
});

test('portal.js contains URL validation via isSafeUrl', async () => {
  const js = await request({ method: 'GET', url: '/portal.js' });
  assert.match(js.body, /isSafeUrl/, 'portal.js must include URL validation helper');
  assert.doesNotMatch(js.body, /onclick\s*=/, 'portal.js must not generate inline onclick attributes');
  assert.doesNotMatch(js.body, /\.innerHTML\s*=/, 'portal.js must not use innerHTML assignment');
});

test('portal.js isSafeUrl rejects javascript: and data: URIs', async () => {
  const js = await request({ method: 'GET', url: '/portal.js' });
  // Execute the IIFE in a sandboxed context and extract helpers
  const noop = () => {};
  const sandbox = {
    window: { location: { origin: 'https://example.com' }, addEventListener: noop, innerHeight: 0, scrollY: 0 },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      querySelector: () => null,
      createElement: () => ({ style: {}, className: '', textContent: '', appendChild: noop, addEventListener: noop }),
      body: { offsetHeight: 0 },
    },
    localStorage: { getItem: () => null, removeItem: () => {} },
    URL: URL,
    fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }),
    setInterval: () => 0,
    clearInterval: noop,
    setTimeout: () => 0,
    clearTimeout: noop,
    Date: Date,
    Number: Number,
    Math: Math,
    String: String,
    Boolean: Boolean,
    Array: Array,
    Promise: Promise,
    IntersectionObserver: undefined,
    navigator: { clipboard: { writeText: () => Promise.resolve() } },
    console: { log: noop, error: noop },
  };
  // Expose helpers on sandbox.window for extraction
  const wrappedJs = js.body.replace(
    /^\(\(\) => \{/,
    '(() => { window.__isSafeUrl = null; window.__sanitizeHref = null;'
  ).replace(
    /function isSafeUrl/,
    'window.__isSafeUrl = isSafeUrl; function isSafeUrl'
  ).replace(
    /function sanitizeHref/,
    'window.__sanitizeHref = sanitizeHref; function sanitizeHref'
  );
  const ctx = vm.createContext(sandbox);
  vm.runInContext(wrappedJs, ctx);
  const isSafeUrl = (sandbox.window as Record<string, unknown>).__isSafeUrl as ((url: unknown) => boolean) | null;
  const sanitizeHref = (sandbox.window as Record<string, unknown>).__sanitizeHref as ((url: unknown) => string) | null;
  assert.ok(isSafeUrl, 'isSafeUrl must be defined');
  assert.ok(sanitizeHref, 'sanitizeHref must be defined');

  // Dangerous URIs must be rejected
  assert.equal(isSafeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeUrl('vbscript:MsgBox("xss")'), false);
  assert.equal(isSafeUrl(''), false);
  assert.equal(isSafeUrl(null), false);

  // Safe URIs must be accepted
  assert.equal(isSafeUrl('https://example.com/article'), true);
  assert.equal(isSafeUrl('http://localhost:3000/test'), true);
  assert.equal(isSafeUrl('/relative/path'), true);

  // sanitizeHref must fallback to '#' for bad URIs
  assert.equal(sanitizeHref('javascript:alert(1)'), '#');
  assert.equal(sanitizeHref('https://example.com'), 'https://example.com');
});

test('GET /healthz returns service status', async () => {
  const res = await request({ method: 'GET', url: '/healthz' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(body.data.status, 'ok');
  assert.equal(body.data.service, 'newsintel-api');
});

test('legacy aliases return RFC 8594 deprecation headers on redirect', async () => {
  await withTestConfig({ legacyApiSunset: 'Sat, 01 Aug 2026 00:00:00 GMT' }, async () => {
    const res = await request({ method: 'GET', url: '/briefing?format=digest' }, VALID_TOKEN);

    assert.equal(res.statusCode, 302);
    assert.equal(res.headers.location, '/v1/briefing?format=digest');
    assert.equal(res.headers.deprecation, 'true');
    assert.equal(res.headers.link, '</v1/briefing>; rel="successor-version"');
    assert.equal(res.headers.sunset, 'Sat, 01 Aug 2026 00:00:00 GMT');
  });
});

test('legacy aliases emit deprecation headers without Sunset when LEGACY_API_SUNSET is unset', async () => {
  await withTestConfig({ legacyApiSunset: undefined }, async () => {
    const res = await request({ method: 'GET', url: '/briefing' }, VALID_TOKEN);

    assert.equal(res.statusCode, 302);
    assert.equal(res.headers.deprecation, 'true');
    assert.equal(res.headers.link, '</v1/briefing>; rel="successor-version"');
    assert.equal(res.headers.sunset, undefined);
  });
});

test('versioned routes do not emit deprecation headers', async () => {
  const res = await request({ method: 'GET', url: '/v1/briefing?limit=6' }, VALID_TOKEN);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers.deprecation, undefined);
  assert.equal(res.headers.sunset, undefined);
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
  await withTestConfig({ disableRemoteFetch: false, databaseUrl: '', redisUrl: '' }, async () => {
    const startedAt = Date.now();
    // Without auth, /readyz hides component details
    const resNoAuth = await request({ method: 'GET', url: '/readyz' });
    assert.equal(resNoAuth.statusCode, 503);
    const bodyNoAuth = resNoAuth.json();
    assert.equal(bodyNoAuth.data.status, 'not_ready');
    assert.equal(bodyNoAuth.data.checks, undefined);

    // With auth, /readyz shows full component details
    const res = await request({ method: 'GET', url: '/readyz' }, VALID_TOKEN);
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
  });
});

test('protected endpoints return 401 without bearer token', async () => {
  const protectedEndpoints: Req[] = [
    { method: 'GET', url: '/v1/profile' },
    { method: 'POST', url: '/v1/profile/sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/v1/profile/sync' },
    { method: 'GET', url: '/v1/profile/sync/any-job-id' },
    { method: 'GET', url: '/v1/sources' },
    { method: 'GET', url: '/v1/news/search' },
    { method: 'GET', url: '/v1/briefing' },
    { method: 'GET', url: '/v1/briefing/agent' },
    { method: 'POST', url: '/v1/briefing/feedback', payload: { item_id: 'id-1', signal: 'like' } },
    { method: 'GET', url: '/v1/ops/status' },
    { method: 'POST', url: '/v1/hooks/trigger-sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/v1/keys' },
    { method: 'POST', url: '/v1/keys', payload: { name: 'my key' } },
    { method: 'POST', url: '/v1/keys/any-key-id/revoke' },
  ];

  for (const req of protectedEndpoints) {
    const res = await request(req);
    assert.equal(res.statusCode, 401, `${req.method} ${req.url} should reject missing token`);
    assert.equal(res.json().error.code, 'unauthorized');
  }
});

test('protected endpoints return 401 with invalid bearer token', async () => {
  const protectedEndpoints: Req[] = [
    { method: 'GET', url: '/v1/profile' },
    { method: 'POST', url: '/v1/profile/sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/v1/profile/sync' },
    { method: 'GET', url: '/v1/profile/sync/any-job-id' },
    { method: 'GET', url: '/v1/sources' },
    { method: 'GET', url: '/v1/news/search' },
    { method: 'GET', url: '/v1/briefing' },
    { method: 'GET', url: '/v1/briefing/agent' },
    { method: 'POST', url: '/v1/briefing/feedback', payload: { item_id: 'id-1', signal: 'like' } },
    { method: 'GET', url: '/v1/ops/status' },
    { method: 'POST', url: '/v1/hooks/trigger-sync', payload: { mode: 'manual' } },
    { method: 'GET', url: '/v1/keys' },
    { method: 'POST', url: '/v1/keys', payload: { name: 'my key' } },
    { method: 'POST', url: '/v1/keys/any-key-id/revoke' },
  ];

  for (const req of protectedEndpoints) {
    const res = await request(req, INVALID_TOKEN);
    assert.equal(res.statusCode, 401, `${req.method} ${req.url} should reject invalid token`);
    assert.equal(res.json().error.code, 'unauthorized');
  }
});

test('workspace-scoped API key works only for its configured workspace', async () => {
  const allowed = await request({ method: 'GET', url: '/v1/profile' }, WORKSPACE_ONLY_TOKEN, 'workspace-only');
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.json().success, true);
  assert.equal(allowed.json().workspace_id, 'workspace-only');

  const denied = await request({ method: 'GET', url: '/v1/profile' }, WORKSPACE_ONLY_TOKEN, 'default');
  assert.equal(denied.statusCode, 401);
  assert.equal(denied.json().error.code, 'unauthorized');
});

test('dynamic key provisioning is fail-safe explicit when auth storage is degraded', async () => {
  const created = await request(
    { method: 'POST', url: '/v1/keys', payload: { name: 'ci-key' } },
    VALID_TOKEN,
    'ws-dyn-1',
  );
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().success, true);
  assert.equal(typeof created.json().key, 'string');
  assert.equal(created.json().key.startsWith('ni_live_'), true);

  const dynamicKey = created.json().key as string;
  const profileBlocked = await request({ method: 'GET', url: '/v1/profile' }, dynamicKey, 'ws-dyn-1');
  assert.equal(profileBlocked.statusCode, 503);
  assert.equal(profileBlocked.json().error.code, 'auth_degraded_fail_safe');

  const listed = await request({ method: 'GET', url: '/v1/keys' }, VALID_TOKEN, 'ws-dyn-1');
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

test('dynamic key returns explicit fail-safe response in degraded mode', async () => {
  const created = await request(
    { method: 'POST', url: '/v1/keys', payload: { name: 'revoke-me' } },
    VALID_TOKEN,
    'ws-dyn-2',
  );
  assert.equal(created.statusCode, 201);

  const dynamicKey = created.json().key as string;
  const keyId = created.json().meta.id as string;

  const beforeRevoke = await request({ method: 'GET', url: '/v1/profile' }, dynamicKey, 'ws-dyn-2');
  assert.equal(beforeRevoke.statusCode, 503);
  assert.equal(beforeRevoke.json().error.code, 'auth_degraded_fail_safe');

  const revoked = await request({ method: 'POST', url: `/v1/keys/${keyId}/revoke` }, VALID_TOKEN, 'ws-dyn-2');
  assert.equal(revoked.statusCode, 200);
  assert.equal(revoked.json().key.status, 'revoked');

  const afterRevoke = await request({ method: 'GET', url: '/v1/profile' }, dynamicKey, 'ws-dyn-2');
  assert.equal(afterRevoke.statusCode, 503);
  assert.equal(afterRevoke.json().error.code, 'auth_degraded_fail_safe');

  const invalidDyn = await request(
    { method: 'GET', url: '/v1/profile' },
    'ni_live_deadbeefdeadbeef_invalidsecret',
    'ws-dyn-2',
  );
  assert.equal(invalidDyn.statusCode, 401);
  assert.equal(invalidDyn.json().error.code, 'unauthorized');
});

test('auth degraded mode is exposed in Prometheus metrics', async () => {
  resetMetricsForTests();

  const created = await request(
    { method: 'POST', url: '/v1/keys', payload: { name: 'metric-key' } },
    VALID_TOKEN,
    'ws-auth-metric',
  );
  assert.equal(created.statusCode, 201);

  const dynamicKey = created.json().key as string;
  const blocked = await request({ method: 'GET', url: '/v1/profile' }, dynamicKey, 'ws-auth-metric');
  assert.equal(blocked.statusCode, 503);

  const metrics = await request({ method: 'GET', url: '/v1/metrics' }, VALID_TOKEN, undefined, 'test-ops-admin-key');
  assert.equal(metrics.statusCode, 200);
  assert.match(metrics.body, /auth_degraded_mode 1/);
});

test('GET /profile returns normalized profile with valid auth', async () => {
  const res = await request({ method: 'GET', url: '/v1/profile' }, VALID_TOKEN);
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
      url: '/v1/profile/sync',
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
      url: '/v1/profile/sync',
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
      url: '/v1/profile/sync',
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
      url: '/v1/hooks/trigger-sync',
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
      url: '/v1/hooks/trigger-sync',
      payload: { mode: 'invalid-mode' },
    },
    VALID_TOKEN,
  );

  assert.equal(invalidMode.statusCode, 400);

  const invalidForce = await request(
    {
      method: 'POST',
      url: '/v1/hooks/trigger-sync',
      payload: { mode: 'manual', force: 'yes' as unknown as boolean },
    },
    VALID_TOKEN,
  );

  assert.equal(invalidForce.statusCode, 400);
});

test('GET /profile/sync returns recent jobs list (with limit)', async () => {
  await request({ method: 'POST', url: '/v1/profile/sync', payload: { mode: 'manual' } }, VALID_TOKEN);

  const res = await request({ method: 'GET', url: '/v1/profile/sync?limit=3' }, VALID_TOKEN);
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(Array.isArray(body.jobs), true);
  assert.ok(body.jobs.length <= 3);
});

test('GET /profile/sync/:syncJobId returns job details and 404 for unknown ids', async () => {
  const create = await request({ method: 'POST', url: '/v1/profile/sync', payload: { mode: 'manual' } }, VALID_TOKEN);

  const syncJobId = create.json().sync_job_id as string;
  const found = await request({ method: 'GET', url: `/v1/profile/sync/${syncJobId}` }, VALID_TOKEN);
  assert.equal(found.statusCode, 200);
  assert.equal(found.json().success, true);

  const missing = await request({ method: 'GET', url: '/v1/profile/sync/non-existent-sync-job' }, VALID_TOKEN);
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.json().error, 'sync_job_not_found');
});

test('profile sync job enforces workspace isolation (forbidden across workspaces)', async () => {
  const created = await request(
    { method: 'POST', url: '/v1/profile/sync', payload: { mode: 'manual' } },
    VALID_TOKEN,
    'workspace-a',
  );
  assert.equal(created.statusCode, 200);
  const syncJobId = created.json().sync_job_id as string;

  const forbidden = await request({ method: 'GET', url: `/v1/profile/sync/${syncJobId}` }, VALID_TOKEN, 'workspace-b');

  assert.equal(forbidden.statusCode, 403);
  assert.equal(forbidden.json().error, 'forbidden_job_scope');
});

test('GET /sources returns source registry contract with valid auth', async () => {
  const res = await request({ method: 'GET', url: '/v1/sources' }, VALID_TOKEN);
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
  const low = await request({ method: 'GET', url: '/v1/news/search?topics=ai&limit=1' }, VALID_TOKEN);
  assert.equal(low.statusCode, 200);
  assert.equal(low.json().success, true);
  assert.ok(low.json().items.length >= 1);
  assert.ok(low.json().items.length <= 5, 'limit should clamp to minimum of 5');
  assert.ok(low.json().pagination, 'response must include pagination envelope');
  assert.equal(typeof low.json().pagination.has_more, 'boolean');
  assert.ok(low.json().personalization, 'response must include personalization envelope');
  assert.ok(['following+topics', 'topics-only'].includes(String(low.json().personalization.mode)));
  assert.equal(typeof low.json().personalization.following_keywords_used, 'number');
  assert.equal(typeof low.json().personalization.topics_used, 'number');
  const firstLow = low.json().items[0] as Record<string, unknown>;
  assert.equal(Object.hasOwn(firstLow, 'image_url'), true);
  assert.ok(firstLow.image_url === null || typeof firstLow.image_url === 'string');
  assert.equal(typeof firstLow.title, 'string');
  // Ensure no debug/internal fields leak through
  assert.equal(firstLow.score_components, undefined);
  assert.equal(firstLow.story_key, undefined);

  const high = await request({ method: 'GET', url: '/v1/news/search?topics=ai&limit=999' }, VALID_TOKEN);
  assert.equal(high.statusCode, 200);
  assert.ok(high.json().items.length <= 50, 'limit should clamp to maximum of 50');
});

test('GET /news/search personalization includes topic_relevant_items count', async () => {
  // With explicit topics: field must be present, numeric, and bounded by items returned
  const withTopics = await request({ method: 'GET', url: '/v1/news/search?topics=ai&limit=10' }, VALID_TOKEN);
  assert.equal(withTopics.statusCode, 200);
  const bodyWith = withTopics.json();
  const pWith = bodyWith.personalization as Record<string, unknown>;
  assert.ok(Object.hasOwn(pWith, 'topic_relevant_items'), 'topic_relevant_items must be present when topics queried');
  assert.equal(typeof pWith.topic_relevant_items, 'number', 'topic_relevant_items must be a number');
  assert.ok((pWith.topic_relevant_items as number) >= 0, 'topic_relevant_items must be >= 0');
  assert.ok(
    (pWith.topic_relevant_items as number) <= bodyWith.items.length,
    'topic_relevant_items must not exceed items count',
  );

  // topics_used and topic_relevant_items must both be numeric in same response
  assert.equal(typeof pWith.topics_used, 'number');
  assert.equal(typeof pWith.topic_relevant_items, 'number');
});

test('GET /briefing returns digest payload and supports for_agent mode', async () => {
  const digest = await request({ method: 'GET', url: '/v1/briefing?format=digest&limit=6' }, VALID_TOKEN);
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
    assert.equal(Object.hasOwn(firstBriefingItem, 'image_url'), true);
    assert.ok(firstBriefingItem.image_url === null || typeof firstBriefingItem.image_url === 'string');
    assert.equal(firstBriefingItem.thumbnail_url, firstBriefingItem.image_url);
    assert.equal(typeof firstBriefingItem.focus_score, 'number');
    assert.ok((firstBriefingItem.focus_score as number) >= 0 && (firstBriefingItem.focus_score as number) <= 1);
    assert.equal(typeof firstBriefingItem.title, 'string');
    assert.equal(typeof firstBriefingItem.summary, 'string');
    assert.equal(/[ÃÂâð�]/.test(String(firstBriefingItem.title)), false);
    assert.equal(/[ÃÂâð�]/.test(String(firstBriefingItem.summary)), false);
  }

  const forAgent = await request({ method: 'GET', url: '/v1/briefing?for_agent=1&limit=6' }, VALID_TOKEN);
  assert.equal(forAgent.statusCode, 200);
  assert.equal(forAgent.json().agent_contract?.name, 'secretaria.newsintel');
  assert.equal(typeof forAgent.json().digest_markdown, 'string');
});

test('GET /briefing/agent returns contract-ready digest', async () => {
  const res = await request({ method: 'GET', url: '/v1/briefing/agent?limit=6' }, VALID_TOKEN);
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(typeof body.digest_markdown, 'string');
  assert.equal(body.agent_contract?.ready, true);
});

test('GET /briefing returns explicit strict diversity note when gate fails', async () => {
  await withTestConfig({ briefingBiasStrict: true, briefingBiasTargets: ['left', 'center', 'right'] }, async () => {
    const apiRes = await request({ method: 'GET', url: '/v1/briefing?limit=6' }, VALID_TOKEN);
    assert.equal(apiRes.statusCode, 200);
    const apiBody = apiRes.json();
    assert.equal(apiBody.status, 'degraded');
    assert.equal(apiBody.meta?.stale_reason, 'bias_diversity_unmet_strict');
    assert.equal(typeof apiBody.meta?.note, 'string');
    assert.equal(apiBody.meta?.gates?.bias_diversity?.strict_mode, true);
    assert.equal(apiBody.meta?.gates?.bias_diversity?.passed, false);

    const agentRes = await request({ method: 'GET', url: '/v1/briefing/agent?limit=6' }, VALID_TOKEN);
    assert.equal(agentRes.statusCode, 200);
    const agentBody = agentRes.json();
    assert.equal(agentBody.status, 'degraded');
    assert.equal(agentBody.meta?.stale_reason, 'bias_diversity_unmet_strict');
    assert.equal(typeof agentBody.meta?.note, 'string');
    assert.equal(agentBody.meta?.gates?.bias_diversity?.strict_mode, true);
    assert.equal(agentBody.meta?.gates?.bias_diversity?.passed, false);
  });
});

test('POST /briefing/feedback validates schema and enforces response contract', async () => {
  const invalidCases: Array<Record<string, unknown>> = [
    { item_id: 'item-123' },
    { item_id: '', signal: 'like' },
    { item_id: 'item-123', signal: 'unknown' },
  ];

  for (const payload of invalidCases) {
    const invalid = await request({ method: 'POST', url: '/v1/briefing/feedback', payload }, VALID_TOKEN);
    assert.equal(invalid.statusCode, 400);
    const invalidBody = invalid.json();
    assert.equal(invalidBody.success, false);
    assert.equal(typeof invalidBody.error.code, 'string');
    assert.equal(typeof invalidBody.error.message, 'string');
  }

  const valid = await request(
    { method: 'POST', url: '/v1/briefing/feedback', payload: { item_id: 'item-123', signal: 'like' } },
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

  const briefingOk = await request({ method: 'GET', url: '/v1/briefing?limit=6' }, VALID_TOKEN, 'workspace-metrics');
  assert.equal(briefingOk.statusCode, 200);

  const syncInvalid = await request(
    {
      method: 'POST',
      url: '/v1/profile/sync',
      payload: { mode: 'invalid-mode' },
    },
    VALID_TOKEN,
    'workspace-metrics',
  );
  assert.equal(syncInvalid.statusCode, 400);

  const syncQueueDegraded = await request(
    {
      method: 'POST',
      url: '/v1/profile/sync',
      payload: { mode: 'manual', free_text: 'AI macro' },
    },
    VALID_TOKEN,
    'workspace-metrics',
  );
  assert.equal(syncQueueDegraded.statusCode, 200);

  const syncById = await request({ method: 'GET', url: '/v1/profile/sync/abc123' }, VALID_TOKEN, 'workspace-metrics');
  assert.equal(syncById.statusCode, 404);

  const metricsUnauth = await request({ method: 'GET', url: '/v1/metrics' });
  assert.equal(metricsUnauth.statusCode, 401, '/metrics requires bearer auth');

  const metricsNoAdmin = await request({ method: 'GET', url: '/v1/metrics' }, VALID_TOKEN);
  assert.equal(metricsNoAdmin.statusCode, 403, '/metrics requires ops admin key');

  const metrics = await request({ method: 'GET', url: '/v1/metrics' }, VALID_TOKEN, undefined, 'test-ops-admin-key');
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
  assert.match(body, /# TYPE auth_degraded_mode gauge/);
  assert.match(body, /auth_degraded_mode 0/);
  assert.match(body, /# TYPE http_requests_total counter/);
  assert.match(body, /http_requests_total\{method="GET",route="\/v1\/briefing",status="200"\} 1/);
  assert.match(body, /http_requests_total\{method="GET",route="\/v1\/profile\/sync\/:syncJobId",status="404"\} 1/);
  assert.match(body, /# TYPE http_request_duration_seconds histogram/);
  assert.match(body, /http_request_duration_seconds_count\{method="POST",route="\/v1\/profile\/sync",status="400"\} 1/);
});

test('sync metrics reflect queue enqueue result (degraded or success)', async () => {
  resetMetricsForTests();

  await withTestConfig({ disableRemoteFetch: false }, async () => {
    const res = await request(
      {
        method: 'POST',
        url: '/v1/profile/sync',
        payload: { mode: 'manual', free_text: 'AI crypto' },
      },
      VALID_TOKEN,
      'workspace-sync-fail',
    );

    assert.equal(res.statusCode, 200);

    const metrics = await request({ method: 'GET', url: '/v1/metrics' }, VALID_TOKEN, undefined, 'test-ops-admin-key');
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
  });
});

test('GET /ops/status returns 403 without ops admin key', async () => {
  const res = await request({ method: 'GET', url: '/v1/ops/status' }, VALID_TOKEN);
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().error, 'forbidden_ops_admin_key_required');
});

test('GET /ops/status returns 403 with invalid ops admin key (timing-safe)', async () => {
  // Wrong key, same length as valid key — exercises timingSafeEqual path
  const sameLen = 'x'.repeat('test-ops-admin-key'.length);
  const sameLenRes = await request({ method: 'GET', url: '/v1/ops/status' }, VALID_TOKEN, undefined, sameLen);
  assert.equal(sameLenRes.statusCode, 403);
  assert.equal(sameLenRes.json().error, 'forbidden_ops_admin_key_invalid');

  // Wrong key, different length — exercises length-check guard before timingSafeEqual
  const diffLenRes = await request({ method: 'GET', url: '/v1/ops/status' }, VALID_TOKEN, undefined, 'short');
  assert.equal(diffLenRes.statusCode, 403);
  assert.equal(diffLenRes.json().error, 'forbidden_ops_admin_key_invalid');
});

test('GET /ops/status returns explicit deny when OPS_ADMIN_KEY is not configured', async () => {
  await withTestConfig({ opsAdminKey: '' }, async () => {
    const res = await request({ method: 'GET', url: '/v1/ops/status' }, VALID_TOKEN, undefined, 'any-key');
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error, 'ops_admin_key_not_configured');
  });
});

test('GET /ops/status returns service health in test mode with valid ops admin key', async () => {
  const res = await request({ method: 'GET', url: '/v1/ops/status' }, VALID_TOKEN, undefined, 'test-ops-admin-key');
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.success, true);
  assert.equal(typeof body.services, 'object');
  assert.equal(typeof body.providers, 'object');
  assert.equal(body.note, 'test_mode');
});

test('error handler returns generic message for 5xx and preserves message for 4xx', async () => {
  const app = buildApp();

  // Register test routes that throw errors to exercise the error handler
  app.get('/test/throw-500', async () => {
    throw new Error('secret internal detail');
  });

  app.get('/test/throw-4xx', async (_req, reply) => {
    const err = new Error('Missing required field: name') as Error & { statusCode: number };
    err.statusCode = 422;
    return reply.code(422).send({
      success: false,
      error: { code: 'validation_error', message: 'Missing required field: name' },
    });
  });

  app.get('/test/throw-4xx-unhandled', async () => {
    const err = new Error('Bad input') as Error & { statusCode: number };
    err.statusCode = 400;
    throw err;
  });

  // 5xx: error handler must hide internal details
  const res500 = await app.inject({ method: 'GET', url: '/test/throw-500' });
  assert.equal(res500.statusCode, 500);
  const body500 = res500.json();
  assert.equal(body500.success, false);
  assert.equal(body500.error.message, 'Internal server error');
  assert.ok(!body500.error.message.includes('secret'), '5xx must not leak internal error details');

  // 4xx thrown: error handler preserves the original message
  const res400 = await app.inject({ method: 'GET', url: '/test/throw-4xx-unhandled' });
  assert.equal(res400.statusCode, 400);
  const body400 = res400.json();
  assert.equal(body400.success, false);
  assert.equal(body400.error.message, 'Bad input');

  await app.close();
});

test('CORS blocks cross-origin requests when CORS_ORIGIN is unset (default)', async () => {
  await withTestConfig({ corsOrigin: false as unknown as string }, async () => {
    const app = buildApp();
    const res = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { origin: 'https://evil.example.com' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['access-control-allow-origin'], undefined, 'must not reflect arbitrary origins');
    assert.equal(
      res.headers['access-control-allow-credentials'],
      undefined,
      'must not send credentials header when origin is blocked',
    );
    await app.close();
  });
});

test('CORS allows configured origin and sends credentials header', async () => {
  await withTestConfig({ corsOrigin: 'https://app.newsintelapi.com' as string | false }, async () => {
    const app = buildApp();

    // Allowed origin
    const allowed = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { origin: 'https://app.newsintelapi.com' },
    });
    assert.equal(allowed.statusCode, 200);
    assert.equal(allowed.headers['access-control-allow-origin'], 'https://app.newsintelapi.com');
    assert.equal(allowed.headers['access-control-allow-credentials'], 'true');

    // Non-matching origin: header is set to the configured value (not reflected),
    // so the browser blocks the cross-origin read for evil.example.com
    const blocked = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { origin: 'https://evil.example.com' },
    });
    assert.equal(blocked.statusCode, 200);
    assert.equal(
      blocked.headers['access-control-allow-origin'],
      'https://app.newsintelapi.com',
      'header must be the configured origin, not the requesting origin',
    );

    await app.close();
  });
});

test('CORS preflight returns correct headers for configured origin', async () => {
  await withTestConfig({ corsOrigin: 'https://app.newsintelapi.com' as string | false }, async () => {
    const app = buildApp();
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/v1/profile',
      headers: {
        origin: 'https://app.newsintelapi.com',
        'access-control-request-method': 'GET',
      },
    });
    assert.equal(preflight.statusCode, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], 'https://app.newsintelapi.com');
    assert.equal(preflight.headers['access-control-allow-credentials'], 'true');
    await app.close();
  });
});

test('rate limiter enforces limit and returns 429 after threshold (fail-closed)', async () => {
  await withTestConfig({ rateLimitMax: 3, rateLimitWindowSec: 60 }, async () => {
    const app = buildApp();

    for (let i = 0; i < 3; i++) {
      const res = await app.inject({ method: 'GET', url: '/healthz' });
      assert.equal(res.statusCode, 200, `request ${i + 1} should succeed`);
    }

    const blocked = await app.inject({ method: 'GET', url: '/healthz' });
    assert.equal(blocked.statusCode, 429, 'request beyond limit must be rejected');

    await app.close();
  });
});

test('DB SSL config defaults to rejectUnauthorized=true and supports explicit override', async () => {
  // Default: rejectUnauthorized is true (secure)
  await withTestConfig({ dbSsl: true }, async () => {
    assert.equal(config.dbSslRejectUnauthorized, true, 'default must validate certificates');
    assert.equal(config.dbSslCa, undefined, 'no CA by default');
  });

  // Explicit insecure override
  await withTestConfig({ dbSsl: true, dbSslRejectUnauthorized: false }, async () => {
    assert.equal(config.dbSslRejectUnauthorized, false, 'explicit override disables validation');
  });

  // CA path
  await withTestConfig({ dbSsl: true, dbSslCa: '/tmp/ca.pem' }, async () => {
    assert.equal(config.dbSslCa, '/tmp/ca.pem', 'CA path passed through');
  });
});
