// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Talk } from './wwwroot/talk.js';

const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

// A written conversation with stand-ins for the voice server and Gemini.
function begin(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  t.mock.method(console, 'warn', () => {});
  const all = { asked: [], sent: [], events: [], found: [], refuse: 0 };
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    all.asked.push(JSON.parse(body));
    return all.refuse-- > 0 ? Response.json({ error: 'quota' }, { status: 503 }) : Response.json({ token: 't', model: 'm' });
  });
  const original = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = original; });
  globalThis.WebSocket = class {
    constructor() { all.socket = this; queueMicrotask(() => this.onopen()); }
    send(text) {
      const message = JSON.parse(text);
      if (message.setup && all.full-- > 0) this.onclose({ code: 1011, reason: 'You exceeded your current quota' });
      else if (message.setup && all.deny-- > 0) this.onclose({ code: 1007, reason: 'Invalid argument' });
      else if (message.setup) this.say({ setupComplete: {}, sessionResumptionUpdate: { resumable: true, newHandle: 'h' } });
      else all.sent.push(message.realtimeInput?.text ?? 'answer');
    }
    say(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
    close() {}
  };
  all.talk = new Talk('https://voice.test/', 'sparkle', {
    voice: false, onWords() {}, onHeard() {}, onFound: found => all.found.push(found), onFeeling() {}, onAction: async () => ({ done: true }),
    onPause: (...how) => all.events.push(how), onEnd: reason => all.events.push(reason),
  });
  all.limit = () => all.socket.onclose({ code: 1011, reason: 'You exceeded your current quota' });
  // Real time passes for fetch's answers, which take more than one turn of the event loop.
  all.wait = async ms => { t.mock.timers.tick(ms); for (let i = 0; i < 5; i++) { await new Promise(setImmediate); await settle(); } };
  return all;
}

test('the free limit gives a break, and what was written is asked again', async t => {
  const all = begin(t);
  await all.talk.start();
  assert.equal(all.asked[0].careful, false);
  all.socket.say({ sessionResumptionUpdate: { resumable: true, newHandle: 'h' } });
  all.talk.write('Hei');
  // Once without search, and once after the first break.
  all.refuse = 2;
  all.limit();
  await all.wait(0);
  assert.deepEqual(all.events, [[true]]);
  await all.wait(20000);
  assert.deepEqual(all.events, [[true]], 'Still refused');
  await all.wait(20000);
  assert.deepEqual(all.events, [[true], [false, true]]);
  assert.deepEqual(all.sent, ['Hei', 'Hei']);
  assert.deepEqual(all.asked.at(-1), { passcode: 'sparkle', handle: 'h', careful: true, plain: true });
  all.talk.stop();
});

test('an action is not carried out twice after a break', async t => {
  const all = begin(t);
  await all.talk.start();
  all.talk.write('Add milk');
  all.socket.say({ toolCall: { functionCalls: [{ id: '1', name: 'change_todo', args: {} }] } });
  await all.wait(0);
  all.limit();
  await all.wait(20000);
  await all.wait(2500);
  assert.deepEqual(all.sent.slice(0, 2), ['Add milk', 'answer']);
  assert.match(all.sent[2], /^\(A note from the page/);
  all.talk.stop();
});

test('a limit that stays ends the conversation', async t => {
  const all = begin(t);
  await all.talk.start();
  all.refuse = 9;
  all.limit();
  for (const wait of [20000, 20000, 25000]) await all.wait(wait);
  assert.deepEqual(all.events, [[true], 'quota']);
  assert.equal(all.asked.length, 4);
});

test('ending the conversation during a break asks for nothing more', async t => {
  const all = begin(t);
  await all.talk.start();
  all.limit();
  all.talk.stop();
  await all.wait(65000);
  assert.deepEqual(all.events, [[true], undefined]);
  assert.equal(all.asked.length, 1);
});

test('a limit already at the start is waited out too', async t => {
  const all = begin(t);
  all.refuse = 1;
  all.talk.write('Hei');
  const started = all.talk.start();
  await all.wait(0);
  assert.deepEqual(all.events, [[true]]);
  await all.wait(20000);
  await started;
  assert.deepEqual(all.sent, ['Hei']);
  all.talk.stop();
});

test('what a search found is shown once the answer has words, and only with that answer', async t => {
  const all = begin(t);
  await all.talk.start();
  const say = serverContent => all.socket.say({ serverContent });
  const a = { uri: 'https://a.example', title: 'a' }, b = { uri: 'https://b.example', title: 'b' };
  all.talk.write('Who won?');
  say({ groundingMetadata: { searchEntryPoint: { renderedContent: '<b>who won</b>' }, groundingChunks: [{ web: a }] } });
  assert.deepEqual(all.found, []);
  say({ outputTranscription: { text: 'Norway won.' } });
  assert.deepEqual(all.found, [{ suggestions: '<b>who won</b>', sources: [a] }]);
  say({ turnComplete: true });
  // The rest can come late.
  say({ groundingMetadata: { groundingChunks: [{ web: a }, { web: b }, {}] } });
  assert.deepEqual(all.found[1], { suggestions: '<b>who won</b>', sources: [a, b] });
  all.talk.write('Thanks');
  say({ outputTranscription: { text: 'You are welcome.' }, turnComplete: true });
  say({ groundingMetadata: {} });
  assert.equal(all.found.length, 2);
  all.talk.stop();
});

// Last, because the page stays without search for a while.
test('Glint still talks when Google turns the search down', async t => {
  const all = begin(t);
  t.mock.timers.setTime(2e12);
  all.deny = 1;
  await all.talk.start();
  assert.deepEqual(all.asked.map(({ plain }) => plain), [undefined, true]);
  assert.deepEqual(all.events, []);
  all.talk.stop();
  all.deny = 9;
  t.mock.timers.setTime(3e12);
  await assert.rejects(new Talk('https://voice.test/', 'sparkle', { voice: false }).start(), { code: 'connection' });
  assert.equal(all.asked.length, 4);
});

// Google calls it a limit, whether it comes while connecting or right after.
for (const [when, start] of [['while connecting', 5e12], ['right after', 6e12]])
  test(`a search that is not free is left out at once, for a day: ${when}`, async t => {
    const kept = new Map(), original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) } });
    t.after(() => { delete globalThis.localStorage; if (original) Object.defineProperty(globalThis, 'localStorage', original); });
    const all = begin(t);
    t.mock.timers.setTime(start);
    if (when === 'while connecting') all.full = 1;
    await all.talk.start();
    all.talk.write('Hei');
    if (when === 'right after') all.limit();
    await all.wait(0);
    assert.deepEqual(all.asked.map(({ plain }) => plain), [undefined, true]);
    assert.deepEqual(all.events, [], 'No break');
    assert.equal(all.sent.at(-1), 'Hei');
    assert.equal(kept.get('glint-no-search'), String(start + 86400000));
    all.talk.stop();
  });

test('the limit for a minute leaves search out for ten minutes only', async t => {
  const all = begin(t);
  t.mock.timers.setTime(7e12);
  await all.talk.start();
  await all.wait(70000);
  all.limit();
  await all.wait(0);
  assert.equal(all.asked.at(-1).plain, true);
  // Without search it is refused as well, so now it takes a break.
  all.limit();
  assert.deepEqual(all.events, [[true]]);
  await all.wait(20000);
  assert.equal(all.asked.at(-1).careful, true);
  all.talk.stop();
  await all.wait(700000);
  await new Talk('https://voice.test/', 'sparkle', { voice: false }).start();
  assert.equal(all.asked.at(-1).plain, undefined);
});
