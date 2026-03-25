import assert from 'node:assert/strict';
import test from 'node:test';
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
    (
      (profile.bias_spectrum.left || 0) +
      (profile.bias_spectrum.center || 0) +
      (profile.bias_spectrum.right || 0)
    ).toFixed(3),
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

test('syncProfile x-browser merges explicit topics with free_text inferred topics', async () => {
  const profile = await syncProfile('u_test_x_browser_topics', {
    mode: 'x-browser',
    free_text: 'AI and crypto market analysis',
    topics: ['spfc'],
  });

  const labels = profile.topics.map((t) => t.label);
  assert.equal(profile.profile_provider, 'x-browser');
  // explicit topic must appear
  assert.equal(labels.includes('spfc'), true);
  // at least one inferred topic from free_text must also appear
  assert.equal(labels.includes('ai') || labels.includes('crypto') || labels.includes('markets'), true);
});

test('syncProfile manual explicit topics take priority over free_text topics', async () => {
  // When both topics and free_text are provided, explicit topics win for the topics field
  // while free_text still drives country/language/bias inference.
  const profile = await syncProfile('u_test_manual_topics_priority', {
    mode: 'manual',
    topics: ['spfc', 'football'],
    free_text: 'AI and crypto market analysis in Brazil',
  });

  const labels = profile.topics.map((t) => t.label);
  assert.equal(profile.profile_provider, 'manual');
  // explicit topics must be present
  assert.equal(labels.includes('spfc'), true);
  assert.equal(labels.includes('football'), true);
  // free_text-inferred topics must not override explicit ones
  assert.equal(labels.includes('ai'), false);
});

test('syncProfile x-api merges explicit topics with inferred topics from following graph', async () => {
  const adapter = new MockXGraphAdapter([
    {
      users: [
        {
          id: 'u1',
          username: 'crypto_trader',
          description: 'crypto markets and data',
          location: 'New York',
          lang: 'en',
        },
      ],
      nextCursor: null,
    },
  ]);

  const profile = await syncProfile('u_test_x_api_topics_merge', {
    mode: 'x-api',
    xGraphAdapter: adapter,
    topics: ['spfc'],
  });

  const labels = profile.topics.map((t) => t.label);
  assert.equal(profile.profile_provider, 'x-api');
  // explicit topic must appear in merged result
  assert.equal(labels.includes('spfc'), true);
  // inferred topic from following graph must also appear
  assert.equal(labels.includes('crypto') || labels.includes('markets'), true);
});

test('syncProfile x-api degraded to x-browser preserves explicit topics', async () => {
  // NEWSINTEL_DISABLE_REMOTE_FETCH=true makes XApiGraphAdapter throw, falling back to x-browser.
  // Explicit topics must survive the degradation path.
  const profile = await syncProfile('u_test_x_api_degrade_topics', {
    mode: 'x-api',
    topics: ['macro', 'rates'],
    // intentionally no xGraphAdapter — exercises the default-adapter degraded path
  });

  const labels = profile.topics.map((t) => t.label);
  assert.equal(profile.profile_provider, 'x-browser');
  assert.equal(labels.includes('macro'), true);
  assert.equal(labels.includes('rates'), true);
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
