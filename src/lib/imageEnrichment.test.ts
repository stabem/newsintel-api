import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichNewsItemsImageUrls } from './imageEnrichment';
import { NewsItem } from '../types/news';
import { config } from '../config';

function makeItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    id: overrides.id || 'i-1',
    title: overrides.title || 'T�tulo quebrado',
    summary: overrides.summary || 'Resumo',
    url: overrides.url || 'https://news.example.com/post-1',
    source_id: overrides.source_id || 'source-1',
    source_name: overrides.source_name || 'Source',
    country_code: overrides.country_code || 'BR',
    bias_label: overrides.bias_label || 'center',
    reliability_score: overrides.reliability_score || 0.9,
    topics: overrides.topics || ['ai'],
    section: overrides.section || 'world',
    published_at: overrides.published_at || new Date().toISOString(),
    fetched_at: overrides.fetched_at || new Date().toISOString(),
    relevance_score: overrides.relevance_score || 1,
    image_url: overrides.image_url ?? null,
    thumbnail_url: overrides.thumbnail_url ?? null,
    language: overrides.language || 'pt',
  };
}

test('enrichNewsItemsImageUrls extrai og:image e og:title com fetch mockado', async () => {
  const originalFetch = globalThis.fetch;
  const prevDisableRemoteFetch = config.disableRemoteFetch;
  (config as { disableRemoteFetch: boolean }).disableRemoteFetch = false;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(
      `
      <html><head>
      <meta property="og:image" content="https://cdn.example.com/cover.jpg" />
      <meta property="og:title" content="S�o Paulo amplia inova��o" />
      </head></html>
      `,
      { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
    );
  }) as typeof fetch;

  try {
    const enriched = await enrichNewsItemsImageUrls([makeItem()]);
    assert.equal(enriched[0].image_url, 'https://cdn.example.com/cover.jpg');
    assert.equal(enriched[0].thumbnail_url, 'https://cdn.example.com/cover.jpg');
    assert.equal(enriched[0].title, 'São Paulo amplia inovação');
    assert.equal(calls, 1);

    const enrichedAgain = await enrichNewsItemsImageUrls([makeItem()]);
    assert.equal(enrichedAgain[0].image_url, 'https://cdn.example.com/cover.jpg');
    assert.equal(calls, 1, 'segunda chamada deveria usar cache em memória');
  } finally {
    (config as { disableRemoteFetch: boolean }).disableRemoteFetch = prevDisableRemoteFetch;
    globalThis.fetch = originalFetch;
  }
});

test('enrichNewsItemsImageUrls ignora URL insegura (localhost) sem fetch', async () => {
  const originalFetch = globalThis.fetch;
  const prevDisableRemoteFetch = config.disableRemoteFetch;
  (config as { disableRemoteFetch: boolean }).disableRemoteFetch = false;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error('should not be called');
  }) as typeof fetch;

  try {
    const enriched = await enrichNewsItemsImageUrls([
      makeItem({ id: 'i-local', url: 'http://127.0.0.1/internal', image_url: null }),
    ]);
    assert.equal(enriched[0].image_url, null);
    assert.equal(calls, 0);
  } finally {
    (config as { disableRemoteFetch: boolean }).disableRemoteFetch = prevDisableRemoteFetch;
    globalThis.fetch = originalFetch;
  }
});
