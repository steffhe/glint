import test from 'node:test';
import assert from 'node:assert/strict';
import { Arena, between, goal, reload } from './wwwroot/arena.js';

// The same numbers every time.
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const alone = options => Object.assign(new Arena(options), { think() { } });
const run = (arena, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) arena.step(1 / 60); };

test('one press shoots and turns, and while it reloads it only turns', () => {
  const heard = [], arena = alone({ onEvent: (kind, who) => heard.push([kind, who]) }), [you] = arena.strikers, { way } = you;
  arena.act(0);
  arena.act(0);
  assert.equal(arena.shots.length, 1);
  assert.equal(you.way, way);
  assert.deepEqual(heard, [['shot', 0], ['turn', 0]]);
  run(arena, reload + .05);
  arena.act(0);
  assert.equal(heard.at(-1)[0], 'shot');
});

test('a shot hits the striker who runs into it, and misses one who turns', () => {
  for (const dodge of [false, true]) {
    const arena = alone();
    // Until Glint is about to reach the place across from you.
    arena.strikers[0].way = 1;
    while (Math.abs(arena.miss({ angle: arena.strikers[0].angle, far: 0 }, 1)) > .03) arena.step(.01);
    arena.act(0);
    if (dodge) { run(arena, .15); arena.act(1); }
    run(arena, .5);
    assert.deepEqual(arena.score, [dodge ? 0 : 1, 0]);
  }
});

test('shots that meet in the middle stop each other', () => {
  const heard = [], arena = alone({ onEvent: kind => heard.push(kind) });
  arena.strikers[1].angle = 0;
  arena.act(0);
  arena.act(1);
  run(arena, .6);
  assert.ok(heard.includes('clash'));
  assert.deepEqual(arena.score, [0, 0]);
});

test('strikers bump into each other instead of passing', () => {
  const arena = alone();
  arena.strikers[1].way = 1;
  let least = 9;
  for (let i = 0; i < 1200; i++) {
    arena.step(1 / 60);
    least = Math.min(least, Math.abs(between(arena.strikers[0].angle, arena.strikers[1].angle)));
  }
  assert.ok(least > .15, String(least));
});

// A player who sees when to shoot, with a person's reaction time and mistakes.
function match(skill, random, error) {
  const arena = new Arena({ skill, random });
  let slip = 0, time = 0;
  for (; arena.winner === null && time < 400; time += 1 / 60) {
    const [you, glint] = arena.strikers;
    if (!you.gone && !you.wait && !glint.gone && Math.abs(arena.miss({ angle: you.angle, far: 0 }, 1) - slip) < .05) {
      arena.act(0);
      slip = (random() + random() - 1) * error;
    } else for (const shot of arena.shots) {
      if (shot.who && !shot.tried && shot.far > 1.1 && Math.abs(arena.miss(shot, 0)) < .15) {
        shot.tried = true;
        if (random() < .4) arena.act(0);
      }
    }
    arena.step(1 / 60);
  }
  return { won: arena.winner === 0, time, winner: arena.winner };
}

test('every round ends, and Glint gets harder to beat', () => {
  const random = dice(7), rates = [0, .5, 1].map(skill => {
    const rounds = Array.from({ length: 150 }, () => match(skill, random, .35));
    assert.ok(rounds.every(({ winner }) => winner !== null));
    if (process.env.SHOW) console.log(skill, rounds.filter(r => r.won).length / 150, rounds.reduce((s, r) => s + r.time, 0) / 150);
    return rounds.filter(({ won }) => won).length / 150;
  });
  assert.ok(rates[0] > rates[1] && rates[1] > rates[2], rates.join(' '));
  assert.ok(rates[0] > .6 && rates[2] > .02, rates.join(' '));
});

test('Glint beats someone who does nothing', () => {
  const arena = new Arena({ random: dice(3) });
  run(arena, 120);
  assert.equal(arena.winner, 1);
  assert.deepEqual(arena.score, [0, goal]);
});
