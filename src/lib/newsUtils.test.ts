import test from 'node:test';
import assert from 'node:assert/strict';
import type { NewsItem } from '../types/news';
import { dedupNewsItems, stableSortByRelevance } from './newsUtils';

function makeItem(overrides: Partial<NewsItem>): NewsItem {
  return {
    id: overrides.id ?? 'id-1',
    title: overrides.title ?? 'Default Title',
    summary: overrides.summary ?? 'Summary',
    url: overrides.url ?? 'https://example.com/article',
    source_id: overrides.source_id ?? 'source-1',
    source_name: overrides.source_name ?? 'Source 1',
    country_code: overrides.country_code ?? 'US',
    bias_label: overrides.bias_label ?? 'center',
    reliability_score: overrides.reliability_score ?? 0.9,
    topics: overrides.topics ?? ['ai'],
    section: overrides.section ?? 'world',
    published_at: overrides.published_at ?? '2026-03-10T00:00:00.000Z',
    fetched_at: overrides.fetched_at ?? '2026-03-10T00:05:00.000Z',
    relevance_score: overrides.relevance_score ?? 0.8,
    image_url: overrides.image_url,
    language: overrides.language ?? 'en',
  };
}

test('dedupNewsItems removes duplicates by canonical URL and preserves first occurrence order', () => {
  const items: NewsItem[] = [
    makeItem({
      id: '1',
      title: 'A',
      url: 'https://example.com/news?id=1&utm_source=x',
    }),
    makeItem({
      id: '2',
      title: 'B',
      url: 'https://example.com/news?id=1',
    }),
    makeItem({
      id: '3',
      title: 'C',
      url: 'https://example.com/news?id=2',
    }),
  ];

  const deduped = dedupNewsItems(items);
  assert.deepEqual(
    deduped.map((i) => i.id),
    ['1', '3'],
  );
});

test('dedupNewsItems removes duplicates by normalized title when URL is absent', () => {
  const items: NewsItem[] = [
    makeItem({
      id: '1',
      url: '',
      title: 'Mercado de IA dispara após novo chip da Nvidia em 2026',
    }),
    makeItem({
      id: '2',
      url: '',
      title: 'Mercado de IA DISPARA apos novo chip da NVIDIA em 2026!!!',
    }),
    makeItem({
      id: '3',
      url: '',
      title: 'Outro título longo completamente diferente para manter item',
    }),
  ];

  const deduped = dedupNewsItems(items);
  assert.deepEqual(
    deduped.map((i) => i.id),
    ['1', '3'],
  );
});

test('dedupNewsItems collapses visual duplicate headlines across different URLs (encoding-insensitive)', () => {
  const items: NewsItem[] = [
    makeItem({
      id: '1',
      url: 'https://source-a.com/story/abc',
      title: 'João analisa inflação e mercado global nesta terça',
    }),
    makeItem({
      id: '2',
      url: 'https://source-b.com/news/xyz',
      title: 'Jo�o analisa infla��o e mercado global nesta ter�a!!!',
    }),
    makeItem({
      id: '3',
      url: 'https://source-c.com/another',
      title: 'Outro assunto diferente e suficientemente longo para não colapsar',
    }),
  ];

  const deduped = dedupNewsItems(items);
  assert.deepEqual(
    deduped.map((i) => i.id),
    ['1', '3'],
  );
});

test('stableSortByRelevance is deterministic on ties (relevance -> published_at -> id)', () => {
  const items: NewsItem[] = [
    makeItem({ id: 'b', relevance_score: 0.9, published_at: '2026-03-10T09:00:00.000Z' }),
    makeItem({ id: 'a', relevance_score: 0.9, published_at: '2026-03-10T09:00:00.000Z' }),
    makeItem({ id: 'c', relevance_score: 1.0, published_at: '2026-03-10T08:00:00.000Z' }),
  ];

  const sorted = stableSortByRelevance(items);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['c', 'a', 'b'],
  );
});
