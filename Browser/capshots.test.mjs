import test from 'node:test';
import assert from 'node:assert/strict';
import { Arena, between, empty, goal } from './wwwroot/arena.js';

// The same numbers every time.
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const alone = options => Object.assign(new Arena(options), { think() { } });
const run = (arena, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) arena.step(1 / 60); };

test('one press shoots and turns, and while it reloads it only turns', () => {
  const heard = [], arena = alone({ onEvent: (kind, who) => heard.push([kind, who]) }), [you, glint] = arena.drones, { way } = you;
  glint.angle = 0;
  arena.act(0);
  arena.act(0);
  assert.equal(you.way, way);
  assert.deepEqual(heard, [['shot', 0], ['turn', 0]]);
  run(arena, empty + .05);
  arena.act(0);
  assert.equal(heard.at(-1)[0], 'shot');
});

test('what is in the crosshair is hit, a graze loosens the cap and the next hit takes it', () => {
  const heard = [], arena = alone({ onEvent: kind => heard.push(kind) }), [you, glint] = arena.drones;
  const shoot = beside => {
    Object.assign(you, { angle: 0, wait: 0 });
    glint.angle = Math.PI + beside;
    arena.act(0);
    return heard.at(-1);
  };
  assert.equal(shoot(.3), 'shot');
  assert.equal(shoot(-.17), 'graze');
  assert.deepEqual(arena.score, [0, 0]);
  assert.equal(shoot(.17), 'capshot');
  assert.deepEqual(arena.score, [1, 0]);
  run(arena, 1);
  assert.equal(glint.loose, false);
  assert.equal(shoot(.05), 'capshot');
});

test('a drone without its cap can neither shoot nor be hit', () => {
  const arena = alone(), [you, glint] = arena.drones;
  Object.assign(you, { angle: 0 });
  glint.angle = Math.PI;
  arena.act(0);
  arena.act(1);
  you.wait = 0;
  arena.act(0);
  assert.deepEqual(arena.score, [1, 0]);
});

test('drones bump into each other instead of passing', () => {
  const arena = alone();
  arena.drones[1].way = 1;
  let least = 9;
  for (let i = 0; i < 1200; i++) {
    arena.step(1 / 60);
    least = Math.min(least, Math.abs(between(arena.drones[0].angle, arena.drones[1].angle)));
  }
  assert.ok(least > .25, String(least));
});

test('Glint always charges its gun before it shoots', () => {
  let charged = -9, time = 0, shots = 0;
  const arena = new Arena({ skill: 1, random: dice(5), onEvent: (kind, who) => {
    if (kind === 'charge') charged = time;
    if (kind === 'shot' && who) {
      shots++;
      assert.ok(time - charged > .35, String(time - charged));
    }
  } });
  for (; arena.winner === null && time < 100; time += 1 / 60) arena.step(1 / 60);
  assert.equal(arena.winner, 1);
  assert.ok(shots >= goal);
});

// A player who taps when Glint is in the crosshair, a little early or late, and who often sees a shot coming.
function match(skill, random, late = .06) {
  const count = {}, arena = new Arena({ skill, random, onEvent: (kind, who) => count[kind + who] = (count[kind + who] ?? 0) + 1 });
  const error = () => (random() + random() + random() - 1.5) * 2 * late * 2.6;
  let slip = error(), time = 0, same = 0, seen = false;
  for (; arena.winner === null && time < 400; time += 1 / 60) {
    const [you, glint] = arena.drones;
    if (you.way === glint.way) same += 1 / 60;
    if (!glint.charge) seen = false;
    if (!you.gone && !you.wait && !glint.gone && Math.abs(arena.miss(0) - slip) < .04) {
      arena.act(0);
      slip = error();
    } else if (glint.charge && glint.charge < .2 && !seen) {
      seen = true;
      if (random() < .6 && Math.abs(arena.miss(1, glint.charge)) < .25) arena.act(0);
    }
    arena.step(1 / 60);
  }
  return { won: arena.winner === 0, time, same, count, winner: arena.winner };
}

test('every round ends, and Glint gets harder to beat', () => {
  const random = dice(7), rates = [0, .5, 1].map(skill => {
    const rounds = Array.from({ length: 200 }, () => match(skill, random));
    assert.ok(rounds.every(({ winner }) => winner !== null));
    const mean = pick => rounds.reduce((sum, each) => sum + pick(each), 0) / rounds.length;
    if (process.env.SHOW) console.log(skill, 'won', mean(r => +r.won), 'seconds', mean(r => r.time).toFixed(1), 'same way', (mean(r => r.same) / mean(r => r.time)).toFixed(2),
      'shots', mean(r => r.count.shot0 ?? 0), 'caps', mean(r => r.count.capshot0 ?? 0), 'grazes', mean(r => r.count.graze0 ?? 0), 'bumps', mean(r => r.count.bump0 ?? 0), 'Glint shots', mean(r => r.count.shot1 ?? 0));
    return mean(({ won }) => Number(won));
  });
  assert.ok(rates[0] > rates[1] && rates[1] > rates[2], rates.join(' '));
  assert.ok(rates[0] > .6 && rates[2] > .05, rates.join(' '));
});

test('tapping wildly pays much less than aiming', () => {
  const random = dice(11), wild = [0, .5].map(skill => {
    let won = 0;
    for (let i = 0; i < 200; i++) {
      const arena = new Arena({ skill, random });
      for (let time = 0; arena.winner === null && time < 200; time += 1 / 60) {
        if (random() < 1 / 15) arena.act(0);
        arena.step(1 / 60);
      }
      won += arena.winner === 0;
    }
    return won / 200;
  });
  if (process.env.SHOW) console.log('wild', wild);
  assert.ok(wild[0] < .2 && wild[1] < .2, wild.join(' '));
});

test('Glint beats someone who does nothing', () => {
  const arena = new Arena({ random: dice(3) });
  run(arena, 120);
  assert.equal(arena.winner, 1);
  assert.deepEqual(arena.score, [0, goal]);
});

test('the sight warns on approach, goes gold in range and stays quiet on departure', () => {
  for (const way of [-1, 1]) {
    const arena = alone(), [you, glint] = arena.drones;
    Object.assign(you, { angle: Math.PI, way });
    Object.assign(glint, { angle: .6 * way, way: -way, drift: way });
    assert.equal(arena.sight, 'idle');
    run(arena, .08);
    assert.equal(arena.sight, 'closing');
    run(arena, .15);
    assert.equal(arena.sight, 'gold');
    run(arena, .15);
    assert.equal(arena.sight, 'idle');
    glint.angle = you.angle + Math.PI + way * .35;
    glint.way = you.way;
    assert.equal(arena.sight, 'idle');
    glint.way *= -1;
    glint.gone = .3;
    assert.equal(arena.sight, 'idle');
    you.wait = .1;
    assert.equal(arena.sight, 'loading');
  }
});

function incoming(seconds, error = 0) {
  const arena = new Arena({ random: dice(5) }), [you, glint] = arena.drones;
  Object.assign(you, { angle: Math.PI, way: 1, wait: .5 });
  Object.assign(glint, { angle: 2.6 * seconds + error, way: -1, charge: seconds });
  return arena;
}

test('a last-moment dodge reloads on the actual miss, even if the turn fired a shot', () => {
  for (const wait of [0, .5]) {
    const arena = incoming(.35), you = arena.drones[0], events = [];
    arena.onEvent = kind => events.push(kind);
    assert.equal(arena.danger, 'incoming');
    run(arena, .18);
    assert.equal(arena.danger, 'dodge');
    you.wait = wait;
    arena.act(0);
    assert.equal(arena.danger, null);
    assert.ok(you.wait > 0);
    run(arena, .2);
    assert.deepEqual(events, [wait ? 'turn' : 'shot', 'shot', 'dodge']);
    assert.equal(you.wait, 0);
    assert.deepEqual(arena.stats, { shots: wait ? 0 : 1, hits: 0, dodges: 1 });
  }
});

test('an early turn, a shot already going wide or turning back into a hit earns no dodge', () => {
  for (const [delay, error, twice] of [[.32, 0, false], [.16, .35, false], [.16, 0, true]]) {
    const arena = incoming(delay, error);
    arena.act(0);
    if (twice) arena.act(0);
    run(arena, delay + .03);
    assert.equal(arena.stats.dodges, 0);
    assert.ok(arena.drones[0].wait > 0);
    assert.equal(arena.score[1], +twice);
  }
});

test('accuracy counts grazes and capshots, but not empty turns', () => {
  const arena = alone(), [you, glint] = arena.drones;
  for (const offset of [.5, .16, .1]) {
    you.wait = 0;
    glint.angle = you.angle + Math.PI + offset;
    arena.act(0);
    arena.act(0);
  }
  assert.deepEqual(arena.stats, { hits: 2, shots: 3, dodges: 0 });
  assert.deepEqual(new Arena().stats, { hits: 0, shots: 0, dodges: 0 });
});
