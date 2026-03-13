import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from './app';

const BOOTSTRAP_TOKEN = 'test-newsintel-key';

test('E2E self-service journey: portal -> generate key -> auth -> sync -> profile -> briefing (+ invalid/revoked)', async () => {
  const app = buildApp();
  const workspaceId = `ws-e2e-self-service-${Date.now()}`;

  const inject = (opts: {
    method: 'GET' | 'POST';
    url: string;
    token?: string;
    payload?: Record<string, unknown>;
  }) => {
    const headers: Record<string, string> = {
      'x-workspace-id': workspaceId,
    };

    if (opts.token) headers.authorization = `Bearer ${opts.token}`;

    return app.inject({
      method: opts.method,
      url: opts.url,
      payload: opts.payload,
      headers,
    });
  };

  try {
    const portal = await app.inject({ method: 'GET', url: '/portal' });
    assert.equal(portal.statusCode, 200);
    assert.match(String(portal.headers['content-type']), /text\/html/);
    assert.match(portal.body, /Connect with X/);

    const created = await inject({
      method: 'POST',
      url: '/v1/keys',
      token: BOOTSTRAP_TOKEN,
      payload: { name: 'self-service-e2e-key' },
    });

    assert.equal(created.statusCode, 201);
    const createdBody = created.json();
    assert.equal(createdBody.success, true);
    assert.equal(typeof createdBody.key, 'string');
    assert.equal(createdBody.key.startsWith('ni_live_'), true);
    assert.equal(typeof createdBody.meta?.id, 'string');
    assert.equal(createdBody.meta?.workspace_id, workspaceId);
    assert.equal(createdBody.meta?.status, 'active');

    const generatedKey = createdBody.key as string;
    const generatedKeyId = createdBody.meta.id as string;

    const withGeneratedKey = await inject({
      method: 'GET',
      url: '/v1/profile',
      token: generatedKey,
    });

    assert.equal(withGeneratedKey.statusCode, 503);
    const protectedBody = withGeneratedKey.json();
    assert.equal(protectedBody.error?.code, 'auth_degraded_fail_safe');

    const sync = await inject({
      method: 'POST',
      url: '/v1/profile/sync',
      token: generatedKey,
      payload: {
        mode: 'manual',
        free_text: 'AI macro crypto product engineering',
      },
    });

    assert.equal(sync.statusCode, 503);
    const syncBody = sync.json();
    assert.equal(syncBody.error?.code, 'auth_degraded_fail_safe');

    const profileAfterSync = await inject({ method: 'GET', url: '/v1/profile', token: generatedKey });
    assert.equal(profileAfterSync.statusCode, 503);
    const profileBody = profileAfterSync.json();
    assert.equal(profileBody.error?.code, 'auth_degraded_fail_safe');

    const briefing = await inject({
      method: 'GET',
      url: '/v1/briefing/agent?limit=6',
      token: generatedKey,
    });

    assert.equal(briefing.statusCode, 503);
    const briefingBody = briefing.json();
    assert.equal(briefingBody.error?.code, 'auth_degraded_fail_safe');

    const invalidKey = await inject({
      method: 'GET',
      url: '/v1/profile',
      token: 'ni_live_deadbeefdeadbeef_invalidsecret',
    });

    assert.equal(invalidKey.statusCode, 401);
    assert.equal(invalidKey.json().error.code, 'unauthorized');

    const revoked = await inject({
      method: 'POST',
      url: `/v1/keys/${generatedKeyId}/revoke`,
      token: BOOTSTRAP_TOKEN,
    });

    assert.equal(revoked.statusCode, 200);
    assert.equal(revoked.json().success, true);
    assert.equal(revoked.json().key?.id, generatedKeyId);
    assert.equal(revoked.json().key?.status, 'revoked');

    const revokedKeyAccess = await inject({
      method: 'GET',
      url: '/v1/profile',
      token: generatedKey,
    });

    assert.equal(revokedKeyAccess.statusCode, 503);
    assert.equal(revokedKeyAccess.json().error.code, 'auth_degraded_fail_safe');
  } finally {
    await app.close();
  }
});
