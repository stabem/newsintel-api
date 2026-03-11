import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTopicOnlyBoost } from './newsRanking';

test('applyTopicOnlyBoost boosts items that match selected topics', () => {
  const items = [
    { title: 'AI market rally', summary: 'macro and ai momentum', relevance_score: 0.5, topics: ['ai', 'markets'] },
    { title: 'Football match report', summary: 'sports only', relevance_score: 0.5, topics: ['sports'] },
  ];

  const out = applyTopicOnlyBoost(items, ['ai', 'crypto']);
  assert.ok(out[0].relevance_score > out[1].relevance_score);
  assert.ok(out[0].relevance_score > 0.5);
  assert.equal(out[1].relevance_score, 0.5);
});
