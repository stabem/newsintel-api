import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp, recencyWeight, signalWeight } from './feedbackModel';

test('clamp returns value when within range', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(10, 0, 10), 10);
});

test('clamp caps value at max', () => {
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(100, -1, 1), 1);
});

test('clamp raises value to min', () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(-100, -1, 1), -1);
});

test('clamp handles negative ranges', () => {
  assert.equal(clamp(0, -10, -5), -5);
  assert.equal(clamp(-7, -10, -5), -7);
  assert.equal(clamp(-15, -10, -5), -10);
});

test('signalWeight has expected signal types', () => {
  assert.equal(typeof signalWeight['like'], 'number');
  assert.equal(typeof signalWeight['save'], 'number');
  assert.equal(typeof signalWeight['skip'], 'number');
  assert.equal(typeof signalWeight['irrelevant'], 'number');
});

test('signalWeight: positive signals have positive weights', () => {
  assert.ok(signalWeight['like'] > 0);
  assert.ok(signalWeight['save'] > 0);
});

test('signalWeight: negative signals have negative weights', () => {
  assert.ok(signalWeight['skip'] < 0);
  assert.ok(signalWeight['irrelevant'] < 0);
});

test('signalWeight: save has higher weight than like', () => {
  assert.ok(signalWeight['save'] > signalWeight['like']);
});

test('recencyWeight returns ~1.0 for timestamps right now', () => {
  const now = new Date().toISOString();
  const w = recencyWeight(now);
  assert.ok(w > 0.99, `Expected ~1.0 but got ${w}`);
  assert.ok(w <= 1.0);
});

test('recencyWeight returns ~0.5 at half-life (96 hours)', () => {
  const halfLifeAgo = new Date(Date.now() - 96 * 60 * 60 * 1000).toISOString();
  const w = recencyWeight(halfLifeAgo);
  assert.ok(w > 0.45 && w < 0.55, `Expected ~0.5 but got ${w}`);
});

test('recencyWeight returns small value for old timestamps', () => {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const w = recencyWeight(weekAgo);
  assert.ok(w < 0.35, `Expected <0.35 for 7-day-old signal but got ${w}`);
});

test('recencyWeight returns 0.5 for invalid date strings', () => {
  assert.equal(recencyWeight('not-a-date'), 0.5);
  assert.equal(recencyWeight(''), 0.5);
});

test('recencyWeight returns value near 1 for future timestamps', () => {
  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const w = recencyWeight(future);
  // Future dates clamp age to 0, so weight should be ~1.0
  assert.ok(w >= 0.99, `Expected ~1.0 for future timestamp but got ${w}`);
});
