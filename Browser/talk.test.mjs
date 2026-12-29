// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Talk } from './wwwroot/talk.js';

const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

let clock = 1e12;

// A written conversation with stand-ins for the voice server and Gemini.
function begin(t) {
  // The limits outlive a conversation, so each test starts an hour later.
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: clock += 3600000 });
  t.mock.method(console, 'warn', () => {});
  const all = { asked: [], sent: [], events: [], refuse: 0, backup: true };
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    all.asked.push(JSON.parse(body));
    if (all.asked.at(-1).backup && !all.backup) return Response.json({ error: 'missing' }, { status: 404 });
    return all.refuse-- > 0 ? Response.json({ error: 'quota' }, { status: 503 }) : Response.json({ token: 't', model: 'm' });
  });
  const original = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = original; });
  globalThis.WebSocket = class {
    constructor() { all.socket = this; queueMicrotask(() => this.onopen()); }
    send(text) {
      const message = JSON.parse(text);
      if (message.setup) this.say({ setupComplete: {}, sessionResumptionUpdate: { resumable: true, newHandle: 'h' } });
      else all.sent.push(message.realtimeInput?.text ?? 'answer');
    }
    say(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
    close() {}
  };
  all.talk = new Talk('https://voice.test/', 'sparkle', {
    voice: false, onWords() {}, onHeard() {}, onFeeling() {}, onAction: async () => ({ done: true }),
    onPause: (...how) => all.events.push(how), onEnd: reason => all.events.push(reason),
  });
  all.limit = () => all.socket.onclose({ code: 1011, reason: 'You exceeded your current quota' });
  // Real time passes for fetch's answers, which take more than one turn of the event loop.
  all.wait = async ms => { t.mock.timers.tick(ms); for (let i = 0; i < 5; i++) { await new Promise(setImmediate); await settle(); } };
  return all;
}

test('without a backup, the free limit gives a break, and what was written is asked again', async t => {
  const all = begin(t);
  all.backup = false;
  await all.talk.start();
  assert.equal(all.asked[0].careful, false);
  all.socket.say({ sessionResumptionUpdate: { resumable: true, newHandle: 'h' } });
  all.talk.write('Hei');
  all.refuse = 1;
  all.limit();
  await all.wait(0);
  assert.deepEqual(all.events, [[true]]);
  await all.wait(20000);
  assert.deepEqual(all.events, [[true]], 'Still refused');
  await all.wait(20000);
  assert.deepEqual(all.events, [[true], [false, true]]);
  assert.deepEqual(all.sent, ['Hei', 'Hei']);
  assert.deepEqual(all.asked.at(-1), { passcode: 'sparkle', handle: 'h', careful: true });
  all.talk.stop();
});

test('an action is not carried out twice after a break', async t => {
  const all = begin(t);
  all.backup = false;
  await all.talk.start();
  all.talk.write('Add milk');
  all.socket.say({ toolCall: { functionCalls: [{ id: '1', name: 'change_todo', args: {} }] } });
  await all.wait(0);
  all.limit();
  await all.wait(0);
  await all.wait(20000);
  await all.wait(2500);
  assert.deepEqual(all.sent.slice(0, 2), ['Add milk', 'answer']);
  assert.match(all.sent[2], /^\(A note from the page/);
  all.talk.stop();
});

test('a limit that stays ends the conversation', async t => {
  const all = begin(t);
  all.backup = false;
  await all.talk.start();
  all.refuse = 9;
  all.limit();
  await all.wait(0);
  for (const wait of [20000, 20000, 25000]) await all.wait(wait);
  assert.deepEqual(all.events, [[true], 'quota']);
  assert.equal(all.asked.length, 5);
});

test('ending the conversation during a break asks for nothing more', async t => {
  const all = begin(t);
  all.backup = false;
  await all.talk.start();
  all.limit();
  await all.wait(0);
  all.talk.stop();
  await all.wait(65000);
  assert.deepEqual(all.events, [[true], undefined]);
  assert.equal(all.asked.length, 2);
});

test('a limit already at the start is waited out too', async t => {
  const all = begin(t);
  all.backup = false;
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

const calls = ({ asked }) => asked.map(({ backup, handle }) => [backup ? 'backup' : 'usual', handle]);

test('the backup takes over at once, and the usual model comes back', async t => {
  const all = begin(t);
  await all.talk.start();
  all.socket.say({ sessionResumptionUpdate: { resumable: true, newHandle: 'h' } });
  all.talk.write('Hei');
  all.socket.say({ serverContent: { outputTranscription: { text: 'Hei på ' } } });
  all.socket.say({ serverContent: { outputTranscription: { text: 'deg!' }, turnComplete: true } });
  all.talk.write('Når går toget?');
  all.limit();
  await all.wait(0);
  assert.deepEqual(all.events, [], 'No break');
  assert.deepEqual(calls(all), [['usual', undefined], ['backup', undefined]]);
  assert.deepEqual(all.asked[1].recent, [{ who: 'you', text: 'Hei' }, { who: 'glint', text: 'Hei på deg!' }]);
  assert.deepEqual(all.sent, ['Hei', 'Når går toget?', 'Når går toget?']);
  all.socket.say({ sessionResumptionUpdate: { resumable: true, newHandle: 'b' }, serverContent: { outputTranscription: { text: 'Nå.' }, turnComplete: true } });
  // The next conversation goes on with the model that has the handle, as long as the other one rests.
  assert.equal(all.talk.handle.id, 'b');
  await all.wait(61000);
  all.talk.write('Takk');
  all.limit();
  await all.wait(0);
  assert.deepEqual(calls(all).at(-1), ['usual', undefined]);
  assert.equal(all.asked.at(-1).recent.at(-1).text, 'Nå.');
  assert.equal(all.sent.at(-1), 'Takk');
  all.talk.stop();
});

test('the backup knows what is already done', async t => {
  const all = begin(t);
  await all.talk.start();
  all.talk.write('Add milk');
  all.socket.say({ toolCall: { functionCalls: [{ id: '1', name: 'change_todo', args: { text: 'milk' } }] } });
  await all.wait(0);
  all.limit();
  await all.wait(0);
  await all.wait(1);
  assert.deepEqual(all.asked[1].recent, [{ who: 'you', text: 'Add milk' }, { who: 'glint', text: '[change_todo {"text":"milk"}]' }]);
  assert.match(all.sent.at(-1), /^\(A note from the page/);
  assert.equal(all.sent.filter(text => text === 'Add milk').length, 1);
  all.talk.stop();
});

test('a backup that does not work is left alone, and the break comes instead', async t => {
  const all = begin(t);
  await all.talk.start();
  all.talk.write('Hei');
  all.limit();
  await all.wait(0);
  all.socket.onclose({ code: 1007, reason: 'Unknown field' });
  await all.wait(0);
  assert.deepEqual(all.events, [[true]]);
  await all.wait(20000);
  assert.deepEqual(all.events, [[true], [false, true]]);
  assert.deepEqual(calls(all).map(([model]) => model), ['usual', 'backup', 'usual']);
  assert.equal(all.sent.at(-1), 'Hei');
  all.talk.stop();
});

test('what was forgotten is not told to the backup', async t => {
  const all = begin(t);
  await all.talk.start();
  all.talk.write('Forget that I like coffee');
  all.socket.say({ toolCall: { functionCalls: [{ id: '1', name: 'forget', args: { numbers: [1] } }] } });
  await all.wait(0);
  all.limit();
  await all.wait(0);
  assert.doesNotMatch(JSON.stringify(all.asked[1].recent), /coffee/);
  all.talk.stop();
});
