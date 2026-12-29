import assert from 'node:assert/strict';
import { test } from 'node:test';
import { body, full, step } from './wwwroot/battle.js';
import { Outbreak, compose, isBoss, kinds, mending, scales, warning, waves } from './wwwroot/outbreak.js';

// A round where the chances are always the same.
function setup(options) {
  let seed = 7;
  const events = [], round = new Outbreak({ random: () => (seed = seed * 16807 % 2147483647) / 2147483647, onEvent: (kind, event) => events.push({ ...event, kind }), ...options });
  return { round, events, you: round.drones[0] };
}
const run = (round, seconds) => { for (let i = 0; i < seconds / step; i++) round.tick(); };
// One of a kind at a place, looking to the left, and nobody else to come.
function place(kind, x, y, options) {
  const all = setup(options), { round, you } = all;
  Object.assign(round, { lull: 0, wave: 1, queue: ['standard'], until: 999 });
  Object.assign(you, { x: 15, y: 4, angle: 0, safe: 0 });
  round.arrive({ x, y, kind });
  return { ...all, it: round.crowd[0] };
}
const shoot = (round, it, off = 0) => round.hurt(it, { owner: 0, form: 'pistol', x: it.x - 1, y: it.y + off, dx: 25, dy: 0 });

test('a wave costs what it may, and new kinds come in their first one', () => {
  for (const level of Object.values(scales)) for (let wave = 1; wave <= waves; wave++) {
    const group = compose(wave, level, Math.random);
    assert.equal(group.includes('zero'), isBoss(wave));
    for (const [name, { from }] of Object.entries(kinds)) {
      if (from > wave) assert.ok(!group.includes(name));
      if (from === wave) assert.ok(group.includes(name));
    }
  }
  assert.ok(compose(9, scales.Hard, Math.random).length > compose(2, scales.Hard, Math.random).length);
});

test('they come in away from you, after a warning, and never too many at once', () => {
  const { round, events, you } = setup({ level: 'Hard' });
  round.wound = () => {};
  round.wave = 8;
  for (let i = 0; i < 30 / step; i++) {
    round.tick();
    assert.ok(round.crowd.length <= scales.Hard.most);
  }
  const warned = events.filter(({ kind }) => kind === 'warn'), arrived = events.filter(({ kind }) => kind === 'arrive');
  assert.ok(warned.length >= arrived.length && arrived.length > 5);
  assert.ok(warning > .5 && you.health === full);
});

test('they find their way around the walls to you', () => {
  for (const map of ['orbit', 'downtown', 'site']) {
    const { round, you, it } = place('standard', 27, 19.5, { map });
    Object.assign(you, { x: 2.5, y: 2.5 });
    run(round, 14);
    assert.ok(you.health < full, map);
  }
});

test('the last shot through the middle is a capshot, and its cap mends you', () => {
  const { round, events, you, it } = place('standard', 20, 4);
  shoot(round, it);
  const [cap] = round.caps;
  assert.ok(it.gone && cap.kind === 'standard');
  assert.equal(you.capshots, 1);
  you.health = 1;
  Object.assign(cap, { x: you.x, y: you.y, dx: 0, dy: 0, age: 2 });
  round.collect();
  assert.ok(Math.abs(you.health - 1 - mending) < 1e-9 && you.score === 1);
  assert.equal(round.winner, null);
  assert.ok(events.some(({ kind }) => kind === 'take'));
});

test('a shot at the edge takes longer and leaves no cap', () => {
  const { round, it } = place('standard', 20, 4);
  shoot(round, it, body * .9);
  assert.ok(!it.gone);
  shoot(round, it, body * .9);
  assert.ok(it.gone && !round.caps.length);
});

test('you can get out of the way of a blow', () => {
  for (const flee of [false, true]) {
    const { round, you, it, events } = place('brute', 18, 4);
    while (!it.tell) round.tick();
    if (flee) Object.assign(you, { x: it.x < 15 ? 27 : 3, y: 19 });
    run(round, kinds.brute.tell + .1);
    assert.ok(events.some(({ kind }) => kind === 'strike'));
    assert.equal(you.health < full, !flee);
  }
});

test('an Overloader that is shot takes the others with it, but not you', () => {
  const { round, you, it, events } = place('overloader', 17, 4);
  round.arrive({ x: 15.5, y: 6, kind: 'standard' });
  shoot(round, it);
  assert.ok(events.some(({ kind }) => kind === 'burst'));
  assert.equal(round.crowd.length, 0);
  assert.equal(you.health, full);
});

test('you snatch a cap from behind, but not from Patient Zero', () => {
  for (const [kind, gone] of [['standard', true], ['zero', false]]) {
    const { round, you, it } = place(kind, 17, 4);
    it.angle = 0;
    round.think = () => {};
    round.steer({ x: 1, y: 0, dash: true });
    run(round, .3);
    assert.equal(Boolean(it.gone), gone, kind);
    assert.equal(you.score, gone ? 1 : 0);
  }
});

test('clearing the last wave wins, and an earlier one heals and brings the next', () => {
  for (const wave of [3, waves]) {
    const { round, you, it, events } = place('standard', 20, 4);
    Object.assign(round, { wave, queue: [] });
    you.health = 1;
    shoot(round, it);
    round.tick();
    assert.ok(events.some(({ kind }) => kind === 'cleared'));
    assert.equal(round.winner, wave === waves ? 0 : null);
    if (wave === waves) continue;
    assert.ok(you.health > 1);
    run(round, 5);
    assert.equal(round.wave, wave + 1);
  }
});

test('without a fight you are overrun, and there is no way back', () => {
  const { round, you, events } = setup();
  run(round, 60);
  assert.ok(round.winner > 0 && you.gone);
  assert.equal(events.filter(({ kind }) => kind === 'over').length, 1);
});
