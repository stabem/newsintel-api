import test from 'node:test';
import assert from 'node:assert/strict';
import { inferTopics, scoreFromMetrics } from './xSignals';

// --- inferTopics ---

test('inferTopics detects AI-related keywords', () => {
  const topics = inferTopics('OpenAI announces new LLM capabilities');
  assert.ok(topics.includes('ai'), `Expected 'ai' in ${JSON.stringify(topics)}`);
});

test('inferTopics detects crypto keywords', () => {
  const topics = inferTopics('Bitcoin hits new all-time high amid blockchain adoption');
  assert.ok(topics.includes('crypto'));
});

test('inferTopics detects macro/economy keywords', () => {
  const topics = inferTopics('Fed raises interest rates amid inflation concerns');
  assert.ok(topics.includes('macro'));
});

test('inferTopics detects politics keywords', () => {
  const topics = inferTopics('Congress passes new policy on government spending');
  assert.ok(topics.includes('politics'));
});

test('inferTopics detects sports keywords', () => {
  const topics = inferTopics('NBA finals set to begin with football highlights');
  assert.ok(topics.includes('sports'));
});

test('inferTopics detects Portuguese keywords', () => {
  const topics = inferTopics('governo anuncia juros e futebol no Brasil');
  assert.ok(topics.includes('politics'), 'Expected governo to trigger politics');
  assert.ok(topics.includes('macro'), 'Expected juros to trigger macro');
  assert.ok(topics.includes('sports'), 'Expected futebol to trigger sports');
});

test('inferTopics returns multiple topics for mixed content', () => {
  const topics = inferTopics('AI and crypto market analysis with government regulation');
  assert.ok(topics.includes('ai'));
  assert.ok(topics.includes('crypto'));
  assert.ok(topics.includes('politics'));
});

test('inferTopics defaults to ["world"] when no keywords match', () => {
  const topics = inferTopics('A quiet day with nothing noteworthy happening');
  assert.deepEqual(topics, ['world']);
});

test('inferTopics is case insensitive', () => {
  assert.ok(inferTopics('OPENAI and BITCOIN').includes('ai'));
  assert.ok(inferTopics('OPENAI and BITCOIN').includes('crypto'));
});

// --- scoreFromMetrics ---

test('scoreFromMetrics returns minimum 0.45 for zero engagement', () => {
  const score = scoreFromMetrics({});
  assert.ok(score >= 0.45, `Expected >= 0.45 but got ${score}`);
});

test('scoreFromMetrics returns minimum 0.45 for null/undefined metrics', () => {
  assert.ok(scoreFromMetrics(null as unknown as undefined) >= 0.45);
  assert.ok(scoreFromMetrics(undefined) >= 0.45);
});

test('scoreFromMetrics increases with likes', () => {
  const noLikes = scoreFromMetrics({ like_count: 0 });
  const someLikes = scoreFromMetrics({ like_count: 100 });

  assert.ok(someLikes > noLikes, `Expected ${someLikes} > ${noLikes}`);
});

test('scoreFromMetrics increases with retweets and quotes', () => {
  const base = scoreFromMetrics({});
  const withRetweets = scoreFromMetrics({ retweet_count: 50, quote_count: 20 });

  assert.ok(withRetweets > base);
});

test('scoreFromMetrics caps at 1.5 for extremely viral tweets', () => {
  const score = scoreFromMetrics({
    like_count: 999999,
    retweet_count: 999999,
    quote_count: 999999,
    reply_count: 999999,
  });

  assert.equal(score, 1.5);
});

test('scoreFromMetrics baseline is 0.55 for zero engagement', () => {
  const score = scoreFromMetrics({ like_count: 0, retweet_count: 0, quote_count: 0, reply_count: 0 });
  assert.equal(score, 0.55);
});

test('scoreFromMetrics weights retweets higher than likes', () => {
  const likesOnly = scoreFromMetrics({ like_count: 100 });
  const retweetsOnly = scoreFromMetrics({ retweet_count: 100 });

  // retweet weight (0.01) > like weight (0.004)
  assert.ok(retweetsOnly > likesOnly, `Retweets (${retweetsOnly}) should score higher than likes (${likesOnly})`);
});
