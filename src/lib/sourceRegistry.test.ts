import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSourceRegistry, SourceEntry } from './sourceRegistry';

test('loadSourceRegistry returns an array of sources', async () => {
  const sources = await loadSourceRegistry();
  assert.ok(Array.isArray(sources));
  assert.ok(sources.length > 0, 'Expected at least one source');
});

test('loadSourceRegistry sources have required fields', async () => {
  const sources = await loadSourceRegistry();

  for (const source of sources) {
    assert.ok(typeof source.id === 'string' && source.id.length > 0, `Source missing id`);
    assert.ok(typeof source.name === 'string' && source.name.length > 0, `Source ${source.id} missing name`);
    assert.ok(
      ['left', 'center', 'right', 'unknown'].includes(source.bias_label),
      `Source ${source.id} has invalid bias_label: ${source.bias_label}`,
    );
    assert.ok(
      typeof source.reliability_score === 'number' && source.reliability_score >= 0 && source.reliability_score <= 1,
      `Source ${source.id} has invalid reliability_score: ${source.reliability_score}`,
    );
    assert.ok(typeof source.enabled === 'boolean', `Source ${source.id} missing enabled flag`);
    assert.ok(Array.isArray(source.tags), `Source ${source.id} missing tags array`);
  }
});

test('loadSourceRegistry includes known sources (reuters, folha)', async () => {
  const sources = await loadSourceRegistry();
  const ids = sources.map((s) => s.id);

  assert.ok(ids.includes('reuters-world'), 'Expected reuters-world in sources');
  assert.ok(ids.includes('folha-brasil'), 'Expected folha-brasil in sources');
});

test('loadSourceRegistry sources have unique ids', async () => {
  const sources = await loadSourceRegistry();
  const ids = sources.map((s) => s.id);
  const uniqueIds = new Set(ids);
  assert.equal(ids.length, uniqueIds.size, 'Source IDs are not unique');
});

test('loadSourceRegistry returns sources with valid bias distribution', async () => {
  const sources = await loadSourceRegistry();
  const biasLabels = new Set(sources.map((s) => s.bias_label));

  // A healthy registry should have at least 2 bias perspectives
  assert.ok(biasLabels.size >= 2, `Expected multiple bias labels, got: ${[...biasLabels].join(', ')}`);
});
