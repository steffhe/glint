// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Today } from './wwwroot/today.js';

// The to-dos without their page.
function list(t, texts) {
  const kept = new Map([['glint-todo', JSON.stringify(texts.map(text => ({ id: text, text })))]]), storage = { full: false };
  globalThis.localStorage = {
    getItem: name => kept.get(name) ?? null,
    setItem: (name, value) => { if (storage.full) throw new Error('QuotaExceededError'); kept.set(name, value); }
  };
  t.after(() => { delete globalThis.localStorage; });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gone = [], done = [], told = [];
  const today = Object.assign(Object.create(Today.prototype), { draw() {}, todoDialog: { open: false }, onNote: text => told.push(text), onDone: ({ text }) => done.push(text), onGone: (text, back) => gone.push(back) });
  today.restore();
  return { today, storage, gone, done, told, saved: () => JSON.parse(kept.get('glint-todo')).map(({ text }) => text) };
}

test('a to-do can be changed, and a deleted one comes back to its place', t => {
  const { today, gone, saved } = list(t, ['a', 'b', 'c']);
  today.change(today.todos[1], 'bb');
  assert.deepEqual(saved(), ['a', 'bb', 'c']);
  today.remove(today.todos[1]);
  assert.deepEqual(saved(), ['a', 'c']);
  gone[0]();
  gone[0]();
  assert.deepEqual(saved(), ['a', 'bb', 'c']);
});

test('to-dos that can not be saved are said, and nothing seems saved', t => {
  const { today, storage, gone, done, told, saved } = list(t, ['a', 'b']);
  storage.full = true;
  for (const attempt of [() => today.add('c'), () => today.change(today.todos[0], 'x'), () => today.remove(today.todos[0]), () => today.finish('a')]) {
    assert.match(attempt().problem, /couldn’t save/, String(attempt));
    assert.deepEqual(today.open, ['a', 'b'], String(attempt));
  }
  assert.deepEqual([gone.length, done.length, told.length], [0, 0, 1]);
  storage.full = false;
  assert.deepEqual(today.finish('a'), {});
  assert.equal(today.finish('z'), null);
  // One you just ticked off stays ticked if that can't be taken back.
  storage.full = true;
  assert.match(today.tick(today.todos[0]).problem, /couldn’t save/);
  assert.deepEqual([today.todos.map(({ done }) => Boolean(done)), saved()], [[true, false], ['b']]);
});
