import test from 'node:test';
import assert from 'node:assert/strict';
import { syncProfile } from './profileProvider';
import { MockXGraphAdapter } from './xGraphAdapter';

test('syncProfile x-api builds normalized profile from mocked following graph', async () => {
  const adapter = new MockXGraphAdapter([
    {
      users: [
        {
          id: 'u1',
          username: 'macro_ai',
          description: 'AI markets crypto analysis and data',
          location: 'Sao Paulo, Brazil',
          lang: 'pt',
        },
        {
          id: 'u2',
          username: 'devnews',
          description: 'software api backend research',
          location: 'New York, USA',
          lang: 'en',
        },
      ],
      nextCursor: null,
    },
  ]);

  const profile = await syncProfile('u_test_x_api', {
    mode: 'x-api',
    xGraphAdapter: adapter,
  });

  assert.equal(profile.profile_provider, 'x-api');
  assert.equal(profile.following_count, 2);
  assert.equal(typeof profile.last_synced_at, 'string');

  assert.equal(profile.normalized?.country, profile.country_code);
  assert.deepEqual(profile.normalized?.languages, profile.languages);
  assert.ok(Array.isArray(profile.normalized?.topics));
  assert.ok(profile.topics.length > 0);

  const topicLabels = profile.topics.map((t) => t.label);
  assert.equal(topicLabels.includes('ai') || topicLabels.includes('markets') || topicLabels.includes('crypto'), true);

  const sum = Number(
    ((profile.bias_spectrum.left || 0) +
      (profile.bias_spectrum.center || 0) +
      (profile.bias_spectrum.right || 0))
      .toFixed(3),
  );
  assert.equal(sum, 1);
});

test('syncProfile x-api respects configured pagination limits', async () => {
  const calls: Array<{ cursor?: string; limit?: number }> = [];
  const adapter = {
    async listFollowing(_userKey: string, input?: { cursor?: string; limit?: number }) {
      calls.push({ cursor: input?.cursor, limit: input?.limit });
      if (!input?.cursor) {
        return {
          users: [
            { id: 'u1', description: 'ai crypto' },
            { id: 'u2', description: 'markets' },
          ],
          nextCursor: 'next',
        };
      }
      return {
        users: [
          { id: 'u3', description: 'dev' },
          { id: 'u4', description: 'sports' },
        ],
        nextCursor: null,
      };
    },
  };

  const profile = await syncProfile('u_test_x_api_limits', {
    mode: 'x-api',
    xGraphAdapter: adapter,
    pagination: { pageSize: 2, maxPages: 2, maxUsers: 3 },
  });

  assert.equal(calls.length, 2);
  assert.deepEqual(calls, [
    { cursor: undefined, limit: 2 },
    { cursor: 'next', limit: 1 },
  ]);
  assert.equal(profile.following_count, 3);
});

test('syncProfile x-api propagates adapter failures', async () => {
  const adapter = {
    async listFollowing() {
      throw new Error('forced_provider_failure');
    },
  };

  await assert.rejects(
    () =>
      syncProfile('u_test_x_api_fail', {
        mode: 'x-api',
        xGraphAdapter: adapter,
      }),
    /forced_provider_failure/,
  );
});

test('syncProfile manual accepts explicit topics without free_text', async () => {
  const profile = await syncProfile('u_test_manual_topics', {
    mode: 'manual',
    topics: ['spfc', 'crypto', 'macro'],
  });

  const labels = profile.topics.map((t) => t.label);
  assert.equal(profile.profile_provider, 'manual');
  assert.equal(labels.includes('spfc'), true);
  assert.equal(labels.includes('crypto'), true);
  assert.equal(labels.includes('macro'), true);
});

test('syncProfile x-api degrades to x-browser when default adapter fails', async () => {
  // NEWSINTEL_DISABLE_REMOTE_FETCH=true (set in npm test script) makes XApiGraphAdapter throw
  // x_api_disabled_remote_fetch. The default-adapter path must fall through to x-browser mode
  // without throwing.
  const profile = await syncProfile('u_test_x_api_degrade', {
    mode: 'x-api',
    // intentionally no xGraphAdapter — exercises the default-adapter fallback path
  });

  assert.equal(profile.profile_provider, 'x-browser');
  assert.equal(typeof profile.last_synced_at, 'string');
  assert.ok(Array.isArray(profile.topics));
  assert.ok(profile.normalized?.country !== undefined);
});
