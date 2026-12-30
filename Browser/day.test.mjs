// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Day } from './wwwroot/day.js';
import { glimpses } from './wwwroot/desk.js';
import { keep } from './wwwroot/offline.js';

const at = (...parts) => new Date(2026, 11, ...parts).getTime(), hour = 3600000;
function store() {
  const kept = new Map();
  return { getItem: name => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, value) };
}

test('Glint greets you in the morning and after a long while, but not every time', () => {
  const day = new Day(store());
  assert.equal(day.greet(at(27, 22)), null, 'the very first time');
  assert.equal(day.greet(at(28, 7)), 'morning');
  assert.equal(day.greet(at(28, 7, 1)), null);
  assert.equal(day.greet(at(28, 9, 30)), null);
  assert.equal(day.greet(at(28, 13)), 'back');
  assert.equal(day.greet(at(28, 13, 20)), null);
  // Up late: nothing at three, and the morning still comes.
  assert.equal(day.greet(at(29, 3)), null);
  assert.equal(day.greet(at(29, 8)), 'morning');
  // The clock was turned back.
  assert.equal(day.greet(at(29, 7)), null);
  assert.equal(day.greet(at(29, 11)), 'back');
});

test('Glint knows when it is late, and is proud once a day', () => {
  const day = new Day(store());
  assert.deepEqual([22, 23, 0, 5, 6, 12].map(hour => day.late(at(28, hour))), [false, true, true, true, false, false]);
  assert.deepEqual([at(28, 10), at(28, 11), at(29, 9)].map(now => day.finish(now)), [true, false, true]);
});

test('desk view shows only what there is, and what is soon counts down', () => {
  const now = at(28, 16), minutes = 60000, short = found => found.map(({ title, text, soon }) => [title.replace('.', ':'), text, Boolean(soon)]);
  assert.deepEqual(glimpses({ todos: [] }, now), []);
  const going = { at: at(28, 16, 45), walk: 10, line: 'L2', to: 'Ski' }, event = { when: '17:00', title: 'Trening', start: at(28, 17) };
  assert.deepEqual(short(glimpses({ going, event, reminder: null, todos: ['Melk', 'Brød'], weather: { degrees: '4°', text: 'Rain' } }, now)), [
    ['Leave at 16:35', 'L2 to Ski', false], ['17:00', 'Trening', false], ['2 to-dos', 'Melk', false], ['4°', 'Rain · MET Norway', false]]);
  assert.deepEqual(short(glimpses({ going, event, todos: [] }, now + 32.5 * minutes)), [['Leave in 2 min', 'L2 to Ski', true], ['In 27 min', 'Trening', true]]);
  assert.deepEqual(short(glimpses({ going, event, todos: [] }, now + 34.5 * minutes))[0], ['Leave now', 'L2 to Ski', true]);
  assert.deepEqual(short(glimpses({ event: { when: 'Now', title: 'Trening', start: at(28, 17) }, todos: [] }, now + 65 * minutes)), [['Now', 'Trening', false]]);
  assert.deepEqual(short(glimpses({ timer: ['4:59', 'Focus'], todos: [] }, now)), [['4:59', 'Focus', true]]);
});

// A site whose files can change, and the copies a browser keeps of it.
function site(files) {
  const caches = new Map(), asked = [], path = key => new URL(key, 'https://a.example/').pathname;
  const sum = text => createHash('sha256').update(text).digest('hex');
  return {
    files, asked, caches,
    list: version => ({ version, files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, sum(text)])) }),
    tools: {
      ask: async name => { asked.push(name); return new Response(files[name.slice(2)], { headers: { 'Content-Type': 'text/plain' } }); },
      store: {
        keys: async () => [...caches.keys()], delete: async name => caches.delete(name),
        open: async name => {
          if (!caches.has(name)) caches.set(name, new Map());
          const kept = caches.get(name);
          return { match: async key => kept.get(path(key))?.clone(), put: async (key, response) => void kept.set(path(key), response) };
        }
      }
    }
  };
}

test('the copy is whole or does not count, and only what is new is fetched', async () => {
  const web = site({ 'index.html': 'one', 'main.js': 'a', 'big.wasm': 'w' });
  await keep(web.list('1'), web.tools);
  assert.deepEqual([[...web.caches.keys()], web.asked.length], [['glint-1'], 3]);
  await keep(web.list('1'), web.tools);
  assert.equal(web.asked.length, 3);

  // An update that is itself replaced halfway leaves the old copy in place.
  web.files['main.js'] = 'b';
  const second = web.list('2');
  web.files['main.js'] = 'c';
  await assert.rejects(keep(second, web.tools), /another version/);
  assert.ok(web.caches.get('glint-1').has('/kept'));
  assert.ok(!web.caches.get('glint-2').has('/kept'));

  web.asked.length = 0;
  await keep(web.list('3'), web.tools);
  assert.deepEqual([[...web.caches.keys()], web.asked], [['glint-3'], ['./main.js']]);
  assert.equal(await web.caches.get('glint-3').get('/main.js').clone().text(), 'c');
  assert.equal(await web.caches.get('glint-3').get('/big.wasm').clone().text(), 'w');
});
