// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openMic, Silence, tidy, trouble, troubles } from './wwwroot/mic.js';

const stream = { getAudioTracks: () => [{ label: 'Default - Headset (Jabra) (0b0e:0412)' }] };
const sound = (...samples) => new Int16Array(samples).buffer;

test('a microphone without sound is named once, and heard again once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const told = [], silence = new Silence(stream, problem => told.push(problem), 30);
  silence.hear(sound(0, 0, 29, -29));
  t.mock.timers.tick(5000);
  assert.deepEqual(told, ['No sound from Headset (Jabra). Is it muted? You can choose another in Settings.']);
  silence.hear(sound(0, -30));
  silence.hear(sound(500));
  assert.deepEqual(told.slice(1), [undefined]);
});

test('nothing is said when there is sound in time, or listening has ended', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const told = [], tell = problem => told.push(problem), heard = new Silence(stream, tell), over = new Silence(stream, tell);
  heard.hear(sound(0, 1));
  over.end();
  t.mock.timers.tick(60000);
  over.hear(sound(500));
  assert.deepEqual(told, []);
});

test('names and problems are told the way people know them', () => {
  assert.equal(tidy('Microphone Array (Realtek(R) Audio)'), 'Microphone Array (Realtek(R) Audio)');
  assert.match(troubles[trouble({ name: 'NotAllowedError', message: 'Permission denied by system' })], /^Your computer blocks/);
  assert.match(troubles[trouble({ name: 'NotAllowedError', message: 'Permission denied' })], /browser’s site settings/);
});

test('the microphone you chose is insisted on, and the usual one is used when it is gone', async t => {
  const asked = [], names = { exact: 'OverconstrainedError' };
  const before = Object.fromEntries(['localStorage', 'navigator'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => { for (const [name, how] of Object.entries(before)) how ? Object.defineProperty(globalThis, name, how) : delete globalThis[name]; });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => 'headset' } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async ({ audio }) => {
    asked.push(audio.deviceId?.exact);
    if (audio.deviceId && names.exact) throw new DOMException('', names.exact);
    return 'stream';
  } } } });
  assert.equal(await openMic({}), 'stream');
  assert.deepEqual(asked.splice(0), ['headset', undefined]);
  // Another app has it. The usual one would only hide that.
  names.exact = 'NotReadableError';
  await assert.rejects(openMic({}), { name: 'NotReadableError' });
  names.exact = null;
  await openMic({});
  assert.deepEqual(asked, ['headset', 'headset']);
});
