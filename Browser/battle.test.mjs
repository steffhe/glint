import test from 'node:test';
import assert from 'node:assert/strict';
import { Atlas, Battle, body, bolt, brain, cooling, every, field, full, goal, loading, magazine, protection, spawns, step, styles } from './wwwroot/battle.js';

// The same numbers every time.
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const alone = (options = {}) => {
  const heard = [], battle = new Battle({ random: dice(1), onEvent: (kind, what) => heard.push({ ...what, kind }), ...options });
  battle.drones.slice(1).forEach(each => each.gone = 1e9);
  return { battle, heard, you: battle.drones[0], put: (id, x, y) => Object.assign(battle.drones[id], { x, y, gone: 0, vx: 0, vy: 0 }) };
};
const run = (battle, seconds, each) => { for (let i = 0; i < Math.round(seconds / step); i++) { each?.(); battle.tick(); } };
const inside = ({ x, y }, { walls }, size) => walls.some(wall => Math.hypot(x - Math.max(wall.x, Math.min(wall.x + wall.width, x)), y - Math.max(wall.y, Math.min(wall.y + wall.height, y))) < size - 1e-6);

test('the map is the same from all four corners, and every place can be reached in two ways', () => {
  const { battle } = alone(), key = ({ x, y, width, height }) => [x, y, width, height].map(n => n.toFixed(3)).join(' ');
  const all = new Set(battle.walls.map(key));
  for (const wall of battle.walls) {
    assert.ok(all.has(key({ ...wall, x: field.width - wall.x - wall.width })));
    assert.ok(all.has(key({ ...wall, y: field.height - wall.y - wall.height })));
  }
  assert.equal(battle.walls.filter(({ hits }) => hits === 4).length, 8);
  const atlas = new Atlas(battle), start = atlas.near(spawns[0]);
  atlas.free.forEach((free, index) => {
    if (!free) return;
    const at = { x: index % field.width + .5, y: Math.floor(index / field.width) + .5 };
    if (index !== start) assert.ok(atlas.route(spawns[0], at).length, JSON.stringify(at));
    assert.ok([-1, 1, -field.width, field.width].filter(way => atlas.free[index + way]).length >= 2, JSON.stringify(at));
  });
});

test('drones and dashes stop at walls and edges', () => {
  const random = dice(4), { battle, you } = alone();
  let angle = 0;
  run(battle, 60, () => {
    if (random() < .03) angle = random() * 7;
    battle.steer({ x: Math.cos(angle), y: Math.sin(angle), dash: random() < .05 });
    assert.ok(!inside(you, battle, body), JSON.stringify([you.x, you.y]));
    assert.ok(you.x >= body && you.y >= body && you.x <= field.width - body && you.y <= field.height - body);
  });
  // Straight at a thin part.
  Object.assign(you, { x: 7.2, y: 2.3, cool: 0, vx: 0, vy: 0 });
  battle.steer({ x: 0, y: 1, dash: true });
  run(battle, .3);
  assert.ok(you.y < 2.5);
});

test('a dash is two drones long, and takes its time to return', () => {
  const { battle, you, heard } = alone();
  battle.steer({ x: 1, y: 0, dash: true });
  const { x } = you;
  run(battle, 8 * step);
  assert.ok(Math.abs(you.x - x - 4 * body) < .01, String(you.x - x));
  run(battle, cooling - .2, () => battle.steer({ x: 0, y: 0, dash: true }));
  assert.equal(heard.filter(({ kind }) => kind === 'dash').length, 1);
  run(battle, .2, () => battle.steer({ dash: true }));
  assert.equal(heard.filter(({ kind }) => kind === 'dash').length, 2);
});

test('five shots a second, ten in all, and then a second to load', () => {
  const { battle, you, heard } = alone();
  battle.steer({ angle: 0, fire: true });
  run(battle, 1);
  assert.equal(you.fired, 5);
  run(battle, 1);
  assert.equal(you.fired, magazine);
  run(battle, loading - .2);
  assert.equal(you.fired, magazine);
  run(battle, .3);
  assert.ok(you.fired > magazine);
  assert.ok(heard.some(({ kind }) => kind === 'empty'));
});

test('shots stop at walls, and four of them break a crate', () => {
  const { battle, you, put } = alone();
  // A wall that stands between them.
  Object.assign(you, { x: 9, y: 1.5 });
  const other = put(1, 9, 6);
  battle.steer({ angle: Math.PI / 2, fire: true });
  run(battle, 4);
  assert.equal(other.health, full);
  // Shots in any direction never get inside one, however fast.
  const random = dice(8);
  run(battle, 10, () => {
    battle.steer({ angle: random() * 7 });
    for (const shot of battle.bolts) assert.ok(!inside(shot, battle, .01));
  });
  const next = alone();
  Object.assign(next.you, { x: 12.7, y: 5 });
  next.battle.steer({ angle: Math.PI / 2, fire: true });
  const { length } = next.battle.walls;
  run(next.battle, .65);
  assert.equal(next.battle.walls.length, length);
  run(next.battle, .2);
  assert.equal(next.battle.walls.length, length - 1);
  assert.equal(next.battle.changed, 1);
});

test('three hits knock the cap off, and whoever picks it up gets one point', () => {
  const { battle, you, heard, put } = alone();
  Object.assign(you, { x: 12, y: 11 });
  const other = put(1, 18, 11);
  battle.steer({ angle: 0, fire: true });
  run(battle, 1.1);
  battle.steer({ fire: false });
  assert.equal(other.health, 0);
  assert.equal(you.outs, 1);
  assert.deepEqual([you.score, battle.caps.length], [0, 1]);
  // Someone else is nearer.
  const thief = put(2, 27, 14);
  Object.assign(battle.caps[0], { x: 25, y: 14, dx: 0, dy: 0 });
  run(battle, .6);
  // It slides the last bit by itself.
  assert.deepEqual([you.score, thief.score, battle.caps.length], [0, 1, 0]);
  assert.equal(heard.filter(({ kind }) => kind === 'take').length, 1);
});

test('a drone returns where the others are far away, and is protected until it fires', () => {
  const { battle, you, put } = alone();
  Object.assign(you, { x: 4, y: 4 });
  const other = put(1, 26, 18);
  Object.assign(other, { gone: .1 });
  run(battle, .15);
  assert.deepEqual([other.x, other.y], [28, 20]);
  battle.hurt(other, { owner: 0, dx: 0, dy: 0 });
  assert.equal(other.health, full);
  other.order.fire = true;
  run(battle, step);
  battle.hurt(other, { owner: 0, dx: 0, dy: 0 });
  assert.equal(other.health, full - 1);
  assert.ok(protection > 1);
});

test('a power-up comes every 15 seconds and does what it says', () => {
  const { battle, you, heard } = alone();
  run(battle, every - .1);
  assert.equal(battle.power, null);
  run(battle, .2);
  assert.ok(battle.power);
  run(battle, every);
  assert.equal(heard.filter(({ kind }) => kind === 'appear').length, 1);
  const take = kind => {
    battle.power = { x: you.x, y: you.y, kind };
    run(battle, step);
  };
  you.health = 1;
  take('repair');
  assert.equal(you.health, full);
  take('shield');
  for (let i = 0; i < 3; i++) battle.hurt(you, { owner: 1, dx: 0, dy: 0 });
  assert.equal(you.health, full - 1);
  take('triple');
  battle.steer({ angle: 0, fire: true });
  run(battle, step);
  assert.equal(battle.bolts.length, 3);
  assert.equal(you.ammo, magazine - 1);
  run(battle, 5);
  Object.assign(you, { ammo: magazine, load: 0, wait: 0, fired: 0 });
  take('rapid');
  run(battle, .5);
  assert.ok(you.fired >= 5, String(you.fired));
});

test('the seventh cap ends the match, and nothing happens after it', () => {
  const { battle, you, heard } = alone();
  for (let i = 0; i < goal + 2; i++) battle.caps.push({ owner: 1, x: you.x, y: you.y, dx: 0, dy: 0, age: 1 });
  run(battle, 1);
  assert.equal(battle.winner, 0);
  assert.equal(you.score, goal);
  assert.equal(heard.filter(({ kind }) => kind === 'over').length, 1);
  const { time } = battle;
  run(battle, 1);
  assert.equal(battle.time, time);
});

// Someone who plays like the others, but thinks for themself. All four are the same kind of player here.
const match = (random, you, onEvent) => {
  const battle = new Battle({ random, brains: [styles.glint, styles.zip, styles.chip].map(brain), onEvent });
  const think = brain(you);
  while (battle.winner === null && battle.time < 400) {
    if (!battle.drones[0].gone) battle.steer({ dash: false, ...think(battle, battle.drones[0]) });
    battle.tick();
  }
  return battle;
};

test('the others fight each other, find their way and collect caps, in one to two minutes', () => {
  const random = dice(21), wins = [0, 0, 0, 0], times = [], pairs = new Set(), stolen = [0, 0, 0, 0], sum = [0, 0, 0, 0];
  const count = Number(process.env.ROUNDS ?? 24);
  for (let i = 0; i < count; i++) {
    const last = new Map(), battle = match(random, { ...styles.zip, range: 7, caps: 1.5, react: .4, slip: .3 }, (kind, { drone, by, cap }) => {
      if (kind === 'out') { pairs.add(`${by.id}${drone.id}`); last.set(cap, by.id); }
      if (kind === 'take' && last.get(cap) !== drone.id) stolen[drone.id]++;
    });
    assert.notEqual(battle.winner, null);
    wins[battle.winner]++;
    times.push(battle.time);
    battle.drones.forEach((each, id) => sum[id] += each.score);
  }
  times.sort((a, b) => a - b);
  if (process.env.SHOW) console.log('wins', wins, 'caps', sum, 'stolen', stolen, 'seconds', times[0].toFixed(0), times[count >> 1].toFixed(0), times.at(-1).toFixed(0));
  assert.equal(pairs.size, 12);
  assert.ok(times[count >> 1] > 45 && times[count >> 1] < 130, String(times[count >> 1]));
  assert.ok(stolen[3] > 0);
  assert.ok(wins.filter(Boolean).length >= 3, wins.join(' '));
});

test('the same numbers give the same match', () => {
  const [a, b] = [5, 5].map(seed => match(dice(seed), styles.zip));
  assert.equal(a.time, b.time);
  assert.deepEqual(a.drones.map(({ score, x }) => [score, x]), b.drones.map(({ score, x }) => [score, x]));
});

test('nobody gets stuck', () => {
  const random = dice(77), battle = new Battle({ random, brains: [styles.glint, styles.zip, styles.chip].map(brain) });
  const moved = [0, 0, 0, 0], last = battle.drones.map(({ x, y }) => ({ x, y }));
  // You stay in your corner, so they have to come.
  for (let i = 0; i < 40 * 60 && battle.winner === null; i++) {
    battle.tick();
    battle.drones.forEach((each, id) => { moved[id] += each.gone ? 0 : Math.hypot(each.x - last[id].x, each.y - last[id].y); Object.assign(last[id], { x: each.x, y: each.y }); });
  }
  assert.ok(moved.slice(1).every(length => length > 60), moved.join(' '));
  assert.ok(bolt.speed * step < 1);
});
