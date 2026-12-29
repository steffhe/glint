// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Notes, moment, following, clock } from './wwwroot/notes.js';

const now = new Date(2026, 11, 23, 14, 15).getTime();  // A Wednesday.
const at = (...parts) => new Date(2026, ...parts).getTime();

test('a time means the next one, and a day is respected', () => {
  assert.equal(moment({ time: '16:00' }, now).at, at(11, 23, 16));
  assert.equal(moment({ time: '08:30' }, now).at, at(11, 24, 8, 30));
  assert.equal(moment({ time: '16:00', date: '2026-12-28' }, now).at, at(11, 28, 16));
  assert.equal(moment({ in_minutes: 20 }, now).at, now + 20 * 60000);
});

test('what makes no sense is explained', () => {
  for (const [ask, problem] of [[{}, /missing/], [{ time: '25:00' }, /missing/], [{ time: '16:00', date: '2026-02-31' }, /no such day/],
    [{ time: '08:00', date: '2026-12-23' }, /has passed. It is 14[:.]15 on Wednesday/], [{ in_minutes: 1e9 }, /too far/]])
    assert.match(moment(ask, now).problem, problem);
});

test('repeating keeps the hour when the clocks change, and skips weekends', () => {
  assert.equal(following(at(2, 28, 8), 'daily'), at(2, 29, 8));
  assert.equal(following(at(11, 25, 8), 'weekdays'), at(11, 28, 8));
  assert.equal(following(at(11, 23, 8), 'weekly'), at(11, 30, 8));
  assert.equal(moment({ time: '08:00', date: '2026-12-21', repeat: 'weekly' }, now).at, at(11, 28, 8));
  assert.equal(moment({ time: '08:00', date: '2026-12-26', repeat: 'weekdays' }, now).at, at(11, 28, 8));
});

test('times can be written in several ways', () => {
  for (const text of ['16:00', '16.00', '1600', ' 16 ']) assert.deepEqual(clock(text), { hours: 16, minutes: 0 });
  assert.deepEqual(clock('930'), { hours: 9, minutes: 30 });
  for (const text of ['', '24:00', '16:60', 'four', undefined]) assert.equal(clock(text), null);
});

test('a day has its own reminders, and those that repeat', () => {
  const open = [
    { text: 'late', at: at(11, 24, 18) }, { text: 'daily', at: at(11, 23, 8), repeat: 'daily' }, { text: 'weekly', at: at(11, 23, 9), repeat: 'weekly' },
    { text: 'put off', at: at(11, 23, 7), again: at(11, 23, 22), repeat: 'daily' }, { text: 'today', at: at(11, 23, 20) }, { text: 'after', at: at(11, 25, 0) }];
  const day = Notes.prototype.between.call({ open, tell: ({ text, at }) => [text, new Date(at).getHours()] }, at(11, 24), at(11, 25));
  assert.deepEqual(day, [['put off', 7], ['daily', 8], ['late', 18]]);
});

// The list without its page.
function pad(t, saved = {}) {
  const kept = new Map(Object.entries(saved).map(([name, value]) => [name, JSON.stringify(value)])), storage = { full: false };
  globalThis.localStorage = {
    getItem: name => kept.get(name) ?? null,
    setItem: (name, value) => { if (storage.full) throw new Error('QuotaExceededError'); kept.set(name, value); }
  };
  t.after(() => { delete globalThis.localStorage; });
  const set = [], done = [], gone = [];
  const notes = Object.assign(Object.create(Notes.prototype), { draw() {}, onSet: each => set.push(each.text), onDone: each => done.push(each.text), onGone: (text, back) => gone.push(back) });
  notes.load();
  return { notes, storage, set, done, gone };
}

test('what can not be saved is said, and nothing seems saved', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const soon = Date.now() + 3600000;
  const { notes, storage, set, done, gone } = pad(t, {
    'glint-reminders': [{ id: 'a', text: 'Ringe mamma', at: soon }, { id: 'b', text: 'Vanne', at: soon, repeat: 'daily' }], 'glint-notes': [{ id: 'c', text: 'Under matta' }]
  });
  const [call, water] = notes.reminders, [slip] = notes.notes, before = JSON.stringify([notes.reminders, notes.notes]);
  storage.full = true;
  for (const attempt of [() => notes.add('Ny', soon), () => notes.change(call, { text: 'Annet', at: soon + 1 }), () => notes.postpone(water, soon + 1), () => notes.tick(call),
    () => notes.tick(water), () => notes.write('Ny'), () => notes.rewrite(slip, 'Annet'), () => notes.remove(call), () => notes.erase(slip)]) {
    assert.match(attempt().problem, /couldn’t save/, String(attempt));
    assert.equal(JSON.stringify([notes.reminders, notes.notes]), before, String(attempt));
  }
  assert.deepEqual([set, done, gone], [[], [], []]);
  // With room again, the same try works.
  storage.full = false;
  assert.deepEqual(notes.rewrite(notes.notes[0], 'Annet'), {});
  assert.deepEqual(notes.tick(notes.reminders.find(({ id }) => id === 'a')), {});
  assert.deepEqual(done, ['Ringe mamma']);
  notes.load();
  assert.equal(notes.notes[0].text, 'Annet');
});

test('what you deleted comes back to its place, once', t => {
  const { notes, gone } = pad(t, { 'glint-notes': ['a', 'b', 'c'].map(id => ({ id, text: id })) }), ids = () => notes.notes.map(({ id }) => id).join('');
  notes.erase(notes.notes[1]);
  assert.equal(ids(), 'ac');
  gone[0]();
  gone[0]();
  notes.load();
  assert.equal(ids(), 'abc');
});

test('a draft waits for you, unless its note was changed elsewhere', t => {
  const { notes } = pad(t, { 'glint-notes': [{ id: 'a', text: 'Under matta' }] }), [note] = notes.notes;
  notes.keep(undefined, 'Ny');
  notes.keep(note, 'Under matta ute');
  assert.deepEqual([notes.draft(), notes.draft(note)], ['Ny', 'Under matta ute']);
  notes.rewrite(note, 'I skuret');
  assert.equal(notes.draft(note), null);
  notes.keep(note, 'I skuret');
  notes.keep(undefined, ' ');
  assert.deepEqual(notes.drafts, {});
});
