import assert from 'node:assert/strict';
import test from 'node:test';
import { withTestConfig } from '../config';
import type { NewsItem } from '../types/news';
import { applyBriefingGates } from './briefingEngine';

function makeItem(partial: Partial<NewsItem> & Pick<NewsItem, 'id' | 'bias_label'>): NewsItem {
  return {
    id: partial.id,
    title: partial.title || partial.id,
    summary: partial.summary || 'summary',
    url: partial.url || `https://example.com/${partial.id}`,
    source_id: partial.source_id || `src-${partial.id}`,
    source_name: partial.source_name || 'Source',
    country_code: partial.country_code || 'BR',
    bias_label: partial.bias_label,
    reliability_score: partial.reliability_score ?? 0.9,
    topics: partial.topics || ['ai'],
    section: partial.section || 'world',
    published_at: partial.published_at || new Date('2026-01-01T00:00:00.000Z').toISOString(),
    fetched_at: partial.fetched_at || new Date('2026-01-01T00:00:00.000Z').toISOString(),
    relevance_score: partial.relevance_score ?? 0.8,
    image_url: partial.image_url,
    language: partial.language || 'pt',
  };
}

const biasDefaults = {
  briefingBiasStrict: false as boolean,
  briefingBiasTargets: ['left', 'center', 'right'] as Array<'left' | 'center' | 'right'>,
  briefingSourceMinReliability: 0.7,
};

test('applyBriefingGates keeps one item per target bias when available', async () => {
  await withTestConfig(biasDefaults, () => {
    const items: NewsItem[] = [
      makeItem({ id: 'a', bias_label: 'center', relevance_score: 0.95 }),
      makeItem({ id: 'b', bias_label: 'right', relevance_score: 0.9 }),
      makeItem({ id: 'c', bias_label: 'left', relevance_score: 0.89 }),
      makeItem({ id: 'd', bias_label: 'center', relevance_score: 0.7 }),
    ];

    const result = applyBriefingGates(items, 4);
    const labels = new Set(result.items.map((i) => i.bias_label));

    assert.equal(result.strictRejected, false);
    assert.equal(result.diversityPassed, true);
    assert.deepEqual(result.missingBiasLabels, []);
    assert.equal(result.qualityRemovedCount, 0);
    assert.equal(labels.has('left'), true);
    assert.equal(labels.has('center'), true);
    assert.equal(labels.has('right'), true);
  });
});

test('applyBriefingGates removes items below reliability threshold', async () => {
  await withTestConfig(biasDefaults, () => {
    const items: NewsItem[] = [
      makeItem({ id: 'good-left', bias_label: 'left', reliability_score: 0.8 }),
      makeItem({ id: 'bad-center', bias_label: 'center', reliability_score: 0.69 }),
      makeItem({ id: 'good-right', bias_label: 'right', reliability_score: 0.95 }),
    ];

    const result = applyBriefingGates(items, 5);

    assert.equal(result.qualityRemovedCount, 1);
    assert.equal(
      result.items.some((i) => i.id === 'bad-center'),
      false,
    );
  });
});

test('applyBriefingGates rejects in strict mode when diversity targets are missing', async () => {
  await withTestConfig({ ...biasDefaults, briefingBiasStrict: true }, () => {
    const items: NewsItem[] = [
      makeItem({ id: 'center-only-1', bias_label: 'center', relevance_score: 0.95 }),
      makeItem({ id: 'center-only-2', bias_label: 'center', relevance_score: 0.85 }),
    ];

    const result = applyBriefingGates(items, 5);

    assert.equal(result.strictRejected, true);
    assert.equal(result.diversityPassed, false);
    assert.deepEqual(result.items, []);
    assert.deepEqual(result.missingBiasLabels.sort(), ['left', 'right']);
  });
});

test('applyBriefingGates honors configurable diversity targets in strict mode', async () => {
  await withTestConfig(
    {
      ...biasDefaults,
      briefingBiasStrict: true,
      briefingBiasTargets: ['left', 'right'] as Array<'left' | 'center' | 'right'>,
    },
    () => {
      const items: NewsItem[] = [
        makeItem({ id: 'left-1', bias_label: 'left', relevance_score: 0.95 }),
        makeItem({ id: 'right-1', bias_label: 'right', relevance_score: 0.9 }),
        makeItem({ id: 'center-1', bias_label: 'center', relevance_score: 0.85 }),
      ];

      const result = applyBriefingGates(items, 5);

      assert.equal(result.strictRejected, false);
      assert.equal(result.diversityPassed, true);
      assert.deepEqual(result.missingBiasLabels, []);
      assert.equal(result.items.length, 3);
    },
  );
});
