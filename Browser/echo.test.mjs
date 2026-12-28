// Run with: npm test --prefix Server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Echo, loudness } from './wwwroot/echo.js';

const piece = level => new Int16Array(1024).fill(Math.round(level * 32768)).buffer;
// Speech rises and falls, and comes back three pieces late.
const speech = index => .12 + .1 * Math.sin(index / 2.3) * Math.sin(index / 7);
function talk(echo, count, { back = .5, you = () => 0 } = {}) {
  const passed = [];
  for (let i = 0; i < count; i++) {
    const heard = Math.max(i < 3 ? 0 : back * speech(i - 3), you(i));
    passed.push(...echo.pass(piece(heard), speech(i)).map(loudness));
  }
  return passed;
}

test('Glint’s own voice never gets through, weak or strong', () => {
  for (const back of [.02, .2, .8]) assert.ok(talk(new Echo(), 200, { back }).every(level => level === 0), `${back}`);
});

test('you can interrupt, and your first word comes along', () => {
  const passed = talk(new Echo(), 60, { back: .2, you: i => i >= 30 ? .3 : 0 });
  // Thirty pieces of you, and nothing of them is lost.
  assert.equal(passed.filter(level => level > .25).length, 30);
});

test('everything gets through while Glint is silent', () => {
  const echo = new Echo();
  talk(echo, 40);
  for (let i = 0; i < 10; i++) echo.pass(piece(0), 0);
  assert.deepEqual(echo.pass(piece(.01), 0).map(level => loudness(level) > 0), [true]);
});

test('louder speakers are learned with the next reply', () => {
  const echo = new Echo();
  talk(echo, 40, { back: .1 });
  for (let i = 0; i < 40; i++) echo.pass(piece(0), 0);
  assert.ok(talk(echo, 100, { back: .7 }).every(level => level === 0));
});
