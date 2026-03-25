import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFocusScore, withDashboardCardSignals } from '../lib/newsUtils';
import type { NewsItem } from '../types/news';
import { extractImageUrlFromPayload, extractImageUrlFromRssItem } from './newsProviders';

function makeItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    id: overrides.id ?? 'item-1',
    title: overrides.title ?? 'Title',
    summary: overrides.summary ?? 'Summary',
    url: overrides.url ?? 'https://example.com/news',
    source_id: overrides.source_id ?? 'source-1',
    source_name: overrides.source_name ?? 'Source',
    country_code: overrides.country_code ?? 'US',
    bias_label: overrides.bias_label ?? 'center',
    reliability_score: overrides.reliability_score ?? 0.8,
    topics: overrides.topics ?? ['ai'],
    section: overrides.section ?? 'world',
    published_at: overrides.published_at ?? '2026-03-10T00:00:00.000Z',
    fetched_at: overrides.fetched_at ?? '2026-03-10T01:00:00.000Z',
    relevance_score: overrides.relevance_score ?? 0.9,
    image_url: overrides.image_url,
    thumbnail_url: overrides.thumbnail_url,
    focus_score: overrides.focus_score,
    language: overrides.language ?? 'en',
  };
}

test('extractImageUrlFromRssItem resolves media:content, media:thumbnail and enclosure-like payloads', () => {
  const withMediaContent = {
    title: 'A',
    'media:content': [{
      $: {
        url: 'https://cdn.example.com/news/image-a.jpg',
        type: 'image/jpeg',
      },
    }],
  };

  const withMediaThumbnail = {
    title: 'B',
    'media:thumbnail': { $: { url: 'https://cdn.example.com/news/thumb-b.jpg' } },
  };

  const withEnclosure = {
    title: 'C',
    enclosure: { url: 'https://cdn.example.com/news/image-c.webp' },
  };

  assert.equal(extractImageUrlFromRssItem(withMediaContent), 'https://cdn.example.com/news/image-a.jpg');
  assert.equal(extractImageUrlFromRssItem(withMediaThumbnail), 'https://cdn.example.com/news/thumb-b.jpg');
  assert.equal(extractImageUrlFromRssItem(withEnclosure), 'https://cdn.example.com/news/image-c.webp');
});

test('extractImageUrlFromPayload resolves og:image and returns null when absent', () => {
  const withOg = {
    title: 'A',
    openGraph: {
      image: { url: 'https://cdn.example.com/news/image-og.png' },
    },
  };

  const withoutImage = {
    title: 'No image',
    summary: 'Only text',
  };

  assert.equal(extractImageUrlFromPayload(withOg), 'https://cdn.example.com/news/image-og.png');
  assert.equal(extractImageUrlFromPayload(withoutImage), null);
});

test('withDashboardCardSignals keeps focus_score contract and thumbnail alias with explicit null fallback', () => {
  const base = makeItem({
    image_url: 'https://img.example.com/cover.jpg',
    relevance_score: 1.26,
    reliability_score: 0.88,
    published_at: '2026-03-10T00:00:00.000Z',
    fetched_at: '2026-03-10T01:00:00.000Z',
  });

  const withImage = withDashboardCardSignals(base);
  assert.equal(withImage.image_url, 'https://img.example.com/cover.jpg');
  assert.equal(withImage.thumbnail_url, 'https://img.example.com/cover.jpg');
  assert.equal(withImage.focus_score, computeFocusScore(base));

  const withoutImage = withDashboardCardSignals(makeItem({ image_url: undefined }));
  assert.equal(withoutImage.image_url, null);
  assert.equal(withoutImage.thumbnail_url, null);
  assert.equal(withoutImage.focus_score, computeFocusScore(withoutImage));
});
