import test from 'node:test';
import assert from 'node:assert/strict';
import { recordFeedQuality, getFeedQuality } from './feedQuality';

test('getFeedQuality returns null for unknown workspace', () => {
  assert.equal(getFeedQuality('nonexistent-ws'), null);
});

test('recordFeedQuality stores and getFeedQuality retrieves a snapshot', () => {
  const snapshot = {
    captured_at: '2026-03-10T12:00:00.000Z',
    workspace_id: 'ws-test-1',
    user_key: 'user-abc',
    page: 1,
    count: 20,
    no_image_rate: 0.15,
    unknown_bias_rate: 0.05,
    duplication_rate: 0.02,
    lang_distribution: { en: 0.7, pt: 0.3 },
  };

  recordFeedQuality(snapshot);
  const result = getFeedQuality('ws-test-1');

  assert.notEqual(result, null);
  assert.equal(result!.workspace_id, 'ws-test-1');
  assert.equal(result!.user_key, 'user-abc');
  assert.equal(result!.no_image_rate, 0.15);
  assert.deepEqual(result!.lang_distribution, { en: 0.7, pt: 0.3 });
});

test('recordFeedQuality overwrites previous snapshot for same workspace', () => {
  recordFeedQuality({
    captured_at: '2026-03-10T10:00:00.000Z',
    workspace_id: 'ws-overwrite',
    user_key: 'user-1',
    page: 1,
    count: 10,
    no_image_rate: 0.5,
    unknown_bias_rate: 0.1,
    duplication_rate: 0.3,
    lang_distribution: { en: 1.0 },
  });

  recordFeedQuality({
    captured_at: '2026-03-10T11:00:00.000Z',
    workspace_id: 'ws-overwrite',
    user_key: 'user-2',
    page: 2,
    count: 30,
    no_image_rate: 0.0,
    unknown_bias_rate: 0.0,
    duplication_rate: 0.0,
    lang_distribution: { pt: 1.0 },
  });

  const result = getFeedQuality('ws-overwrite');
  assert.equal(result!.user_key, 'user-2');
  assert.equal(result!.count, 30);
  assert.equal(result!.no_image_rate, 0.0);
});

test('different workspaces maintain independent snapshots', () => {
  recordFeedQuality({
    captured_at: '2026-03-10T12:00:00.000Z',
    workspace_id: 'ws-a',
    user_key: 'user-a',
    page: 1,
    count: 5,
    no_image_rate: 0.1,
    unknown_bias_rate: 0.2,
    duplication_rate: 0.3,
    lang_distribution: { en: 1.0 },
  });

  recordFeedQuality({
    captured_at: '2026-03-10T12:00:00.000Z',
    workspace_id: 'ws-b',
    user_key: 'user-b',
    page: 1,
    count: 50,
    no_image_rate: 0.9,
    unknown_bias_rate: 0.8,
    duplication_rate: 0.7,
    lang_distribution: { pt: 1.0 },
  });

  assert.equal(getFeedQuality('ws-a')!.count, 5);
  assert.equal(getFeedQuality('ws-b')!.count, 50);
});
