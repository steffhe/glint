// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Wheel } from './wwwroot/wheel.js';

// Feeds [time, delta] pairs, and returns the swipes with their times.
const run = (events, mode) => {
  const wheel = new Wheel();
  return events.map(([time, delta]) => [time, wheel.feed(delta, time, mode)]).filter(([, way]) => way);
};
// A push on a touchpad: it grows for a moment, and then fades for more than a second.
const push = (start, way = 1, top = 60) => Array.from({ length: 90 }, (_, i) =>
  [start + i * 16, way * Math.max(1, Math.round(i < 6 ? top * (i + 1) / 6 : top * Math.exp(-(i - 6) / 18)))]);

test('one notch of a wheel is one swipe, either way', () => {
  assert.deepEqual(run([[0, 100], [300, 100], [600, -100]]), [[0, 1], [300, 1], [600, -1]]);
  assert.deepEqual(run([[0, 3], [300, -3]], 1), [[0, 1], [300, -1]]);
});

test('a quick turn of the wheel is one swipe, and one that keeps turning goes on calmly', () => {
  assert.equal(run([0, 60, 120, 180].map(time => [time, 120])).length, 1);
  assert.deepEqual(run(Array.from({ length: 16 }, (_, i) => [i * 80, 120])), [[0, 1], [480, 1], [960, 1]]);
});

test('one push on a touchpad is one swipe, however long it fades', () => {
  for (const top of [12, 60, 300]) assert.equal(run(push(0, 1, top)).length, 1, String(top));
  // Also one that starts slowly.
  assert.equal(run(push(0).map(([time, delta]) => [time * 3, delta])).length, 1);
});

test('a new push counts while the last one still fades, and so does turning back', () => {
  const next = [...push(0).filter(([time]) => time < 700), ...push(700)];
  assert.equal(run(next).length, 2);
  const back = [...push(0).filter(([time]) => time < 300), ...push(300, -1)];
  assert.deepEqual(run(back).map(([, way]) => way), [1, -1]);
});

test('a touch that barely moves does nothing, but slow scrolling adds up', () => {
  assert.deepEqual(run([[0, 4], [16, 6], [32, 3]]), []);
  assert.equal(run(Array.from({ length: 10 }, (_, i) => [i * 200, 4])).length, 1);
});
