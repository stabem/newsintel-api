import test from 'node:test';
import assert from 'node:assert/strict';
import { metricsToPrometheusText, resetMetricsForTests, incBriefingGenerated } from './metrics';

test('metrics workspace label cardinality is bounded with overflow bucket', () => {
  resetMetricsForTests();

  for (let i = 0; i < 101; i += 1) {
    incBriefingGenerated(`workspace-${i}`, 'ok');
  }

  const output = metricsToPrometheusText();
  assert.match(output, /briefing_generated_total\{status="ok",workspace="workspace-0"\} 1/);
  assert.match(output, /briefing_generated_total\{status="ok",workspace="workspace-99"\} 1/);
  assert.match(output, /briefing_generated_total\{status="ok",workspace="__overflow"\} 1/);
});
