import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFocusScore, withDashboardCardSignals } from './newsUtils';
import { NewsItem } from '../types/news';

function makeItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    id: 'n1',
    title: 'Title',
    summary: 'Summary',
    url: 'https://example.com/news/1',
    source_id: 'src',
    source_name: 'Source',
    country_code: 'BR',
    bias_label: 'center',
    reliability_score: 0.8,
    topics: ['ai'],
    section: 'world',
    published_at: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    fetched_at: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    relevance_score: 0.9,
    image_url: null,
    ...overrides,
  };
}

test('withDashboardCardSignals sets explicit null fallback and bounded focus_score', () => {
  const out = withDashboardCardSignals(makeItem({ image_url: undefined }));

  assert.equal(out.image_url, null);
  assert.equal(out.thumbnail_url, null);
  assert.equal(typeof out.focus_score, 'number');
  assert.ok((out.focus_score as number) >= 0 && (out.focus_score as number) <= 1);
});

test('withDashboardCardSignals preserves available image as thumbnail alias', () => {
  const out = withDashboardCardSignals(makeItem({ image_url: 'https://cdn.example.com/img.png' }));

  assert.equal(out.image_url, 'https://cdn.example.com/img.png');
  assert.equal(out.thumbnail_url, 'https://cdn.example.com/img.png');
});

test('computeFocusScore is deterministic for the same payload regardless of wall clock', () => {
  const item = makeItem({
    published_at: '2026-01-01T00:00:00.000Z',
    fetched_at: '2026-01-01T03:00:00.000Z',
    relevance_score: 1.1,
    reliability_score: 0.75,
  });

  const originalNow = Date.now;
  try {
    Date.now = () => Date.parse('2030-01-01T00:00:00.000Z');
    const first = computeFocusScore(item);

    Date.now = () => Date.parse('2040-01-01T00:00:00.000Z');
    const second = computeFocusScore(item);

    assert.equal(first, second);
  } finally {
    Date.now = originalNow;
  }
});
