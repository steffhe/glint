// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timer } from './wwwroot/timer.js';
import { Focus } from './wwwroot/focus.js';

const minute = 60000;

// A browser with only what the timer needs. Each page() is a reload, with the same storage.
function browser(t) {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: new Date(2026, 11, 28, 15) });
  const kept = new Map(), rings = [];
  const storage = { getItem: name => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, String(value)), removeItem: name => kept.delete(name) };
  globalThis.localStorage = storage;
  t.after(() => { delete globalThis.localStorage; });
  const part = () => ({ style: {}, setAttribute() {}, querySelector: part, querySelectorAll: () => [part(), part(), part()] });
  const page = () => {
    t.mock.timers.reset();
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: page.now });
    const done = [], timer = new Timer(part(), { onDone: end => done.push(end) });
    timer.prepare = () => {};
    timer.ring = () => rings.push(Date.now());
    return { timer, done };
  };
  page.now = Date.now();
  return { page, kept, rings, storage, later: time => { page.now = Date.now() + time; } };
}

test('a paused timer is still paused after a reload', t => {
  const { page, later, kept } = browser(t), { timer } = page();
  timer.set(10 * minute);
  t.mock.timers.tick(4 * minute);
  timer.pause();
  later(60 * minute);
  const again = page();
  assert.deepEqual([again.timer.state, again.timer.length], [{ timer: 'paused', seconds_left: 360 }, 10 * minute]);
  again.timer.start();
  t.mock.timers.tick(6 * minute);
  assert.equal(again.done.length, 1);
  assert.equal(kept.size, 0);
});

test('a running timer goes on after a reload', t => {
  const { page, later } = browser(t);
  page().timer.set(10 * minute);
  later(3 * minute);
  assert.deepEqual(page().timer.state, { timer: 'running', seconds_left: 420 });
});

test('a timer that ran out while Glint was closed is told once, with its time', t => {
  const { page, later, rings } = browser(t);
  page().timer.set(10 * minute);
  const end = Date.now() + 10 * minute;
  later(25 * minute);
  const { timer, done } = page();
  t.mock.timers.tick(5000);
  assert.deepEqual([done, rings.length, timer.fresh, timer.length], [[end], 1, true, 10 * minute]);
  later(0);
  const again = page();
  t.mock.timers.tick(5000);
  assert.deepEqual(again.done, []);
});

test('one you got a notification about is told without bells', t => {
  const { page, later, rings } = browser(t);
  page().timer.set(10 * minute);
  later(15 * minute);
  const { timer, done } = page();
  timer.told = () => true;
  t.mock.timers.tick(1000);
  assert.deepEqual([done.length, rings.length], [1, 0]);
});

test('hours later it is told without bells', t => {
  const { page, later, rings } = browser(t);
  page().timer.set(10 * minute);
  later(5 * 60 * minute);
  const { done } = page();
  t.mock.timers.tick(1000);
  assert.deepEqual([done.length, rings.length], [1, 0]);
});

test('a Focus that ran out while Glint was closed is still a Focus when it is told', t => {
  const { page, later, storage } = browser(t);
  new Focus(page().timer, storage).start(25);
  later(40 * minute);
  const { timer, done } = page(), focus = new Focus(timer, storage);
  assert.equal(focus.on, true);
  t.mock.timers.tick(1000);
  assert.equal(done.length, 1);
  assert.equal(focus.finish(done[0]), 0);
  assert.deepEqual([focus.on, timer.length], [false, 5 * minute]);
});

test('broken or refused storage leaves a working timer', t => {
  const { page, kept, storage } = browser(t);
  for (const saved of ['{', 'null', '{"left":-1,"length":60000}', '{"left":9,"length":3}', '{"end":5}']) {
    kept.set('glint-timer', saved);
    assert.equal(page().timer.state.timer, 'off', saved);
  }
  const { timer } = page();
  storage.setItem = () => { throw new Error('Full'); };
  timer.set(10 * minute);
  assert.equal(timer.state.timer, 'running');
});
