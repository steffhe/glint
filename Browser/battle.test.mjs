import test from 'node:test';
import assert from 'node:assert/strict';
import { Atlas, Battle, body, bolt, brain, catchTime, cooling, every, field, forms, full, goal, head, landing, levels, lifetime, loading, magazine, maps, opponent, protection, spawns, step, styles } from './wwwroot/battle.js';

// The same numbers every time.
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const alone = (options = {}) => {
  const heard = [], battle = new Battle({ random: dice(1), onEvent: (kind, what) => heard.push({ ...what, kind }), ...options });
  battle.drones.slice(1).forEach(each => each.gone = 1e9);
  return { battle, heard, you: battle.drones[0], put: (id, x, y) => Object.assign(battle.drones[id], { x, y, gone: 0, vx: 0, vy: 0 }) };
};
const run = (battle, seconds, each) => { for (let i = 0; i < Math.round(seconds / step); i++) { each?.(); battle.tick(); } };
const inside = ({ x, y }, { walls }, size) => walls.some(wall => Math.hypot(x - Math.max(wall.x, Math.min(wall.x + wall.width, x)), y - Math.max(wall.y, Math.min(wall.y + wall.height, y))) < size - 1e-6);

for (const [map, name] of Object.entries(maps)) test(name + ' is symmetric, connected and has no dead ends', () => {
  const battle = new Battle({ map }), key = ({ x, y, width, height }) => [x, y, width, height].map(n => n.toFixed(3)).join(' ');
  const all = new Set(battle.walls.map(key));
  for (const wall of battle.walls) {
    assert.ok(all.has(key({ ...wall, x: field.width - wall.x - wall.width })));
    assert.ok(all.has(key({ ...wall, y: field.height - wall.y - wall.height })));
  }
  if (map === 'orbit') assert.equal(battle.walls.filter(({ hits }) => hits === 4).length, 8);
  for (const at of [...spawns, { x: field.width / 2, y: field.height / 2 }]) assert.ok(!inside(at, battle, body));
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

test('three hits through the middle drop a cap, and a third player can steal it', () => {
  const { battle, you, heard, put } = alone();
  Object.assign(you, { x: 12, y: 11 });
  const other = put(1, 18, 11);
  battle.steer({ angle: 0, fire: true });
  run(battle, 1.1);
  battle.steer({ fire: false });
  assert.equal(other.health, 0);
  assert.deepEqual([you.outs, you.capshots], [1, 1]);
  assert.deepEqual([you.score, battle.caps.length], [0, 1]);
  // Someone else is nearer.
  const thief = put(2, 27, 14);
  Object.assign(battle.caps[0], { x: 25, y: 14, dx: 0, dy: 0, age: landing });
  run(battle, .6);
  // It slides the last bit by itself.
  assert.deepEqual([you.score, thief.score, battle.caps.length], [0, 1, 0]);
  assert.equal(heard.filter(({ kind }) => kind === 'take').length, 1);
});

test('only a last shot through the middle is a capshot', () => {
  for (const [away, clean] of [[head - .05, true], [head + .05, false]]) {
    const { battle, you, heard, put } = alone(), other = put(1, 18, 11);
    Object.assign(you, { x: 12, y: 11 });
    const shot = { owner: 0, form: 'pistol', x: 17, y: 11 + away, dx: 17, dy: 0 };
    for (let i = 0; i < full; i++) battle.hurt(other, { ...shot });
    assert.ok(other.gone);
    assert.deepEqual([you.outs, you.capshots, battle.caps.length], [1, Number(clean), Number(clean)]);
    assert.equal(Boolean(heard.find(({ kind }) => kind === 'out').cap), clean);
  }
});

test('a dash into a back snatches the cap, and into a front only pushes', () => {
  for (const angle of [0, Math.PI]) {
    const { battle, you, heard, put } = alone(), other = put(1, 18, 11);
    Object.assign(you, { x: 14, y: 11, angle: Math.PI / 2 });
    Object.assign(other, { angle, order: { x: 0, y: 0, angle, fire: false, dash: false } });
    assert.equal(battle.back(you), undefined);
    battle.steer({ x: 1, y: .2 });
    assert.equal(battle.back(you), angle ? undefined : other);
    battle.steer({ dash: true });
    run(battle, .3);
    assert.equal(battle.caps.length, 0);
    assert.equal(you.score, angle ? 0 : 1);
    assert.equal(heard.filter(({ kind }) => kind === (angle ? 'shove' : 'snatch')).length, 1);
    if (!angle) continue;
    assert.ok(other.x > 18.5 && other.health < full);
  }
  // Nobody is snatched while they are protected, and a shield takes it.
  const { battle, you, put } = alone(), other = put(1, 17, 11);
  Object.assign(you, { x: 14, y: 11 });
  Object.assign(other, { angle: 0, shield: 1 });
  battle.steer({ x: 1, y: 0, dash: true });
  run(battle, .2);
  assert.deepEqual([you.score, other.shield, other.health], [0, 0, full]);
  battle.drones[0].score = goal - 1;
  Object.assign(you, { x: 14, y: 11, cool: 0 });
  Object.assign(other, { x: 17, y: 11, vx: 0 });
  battle.steer({ x: 1, y: 0, dash: true });
  run(battle, .2);
  assert.equal(battle.winner, 0);
});

test('the gun changes its form for one cell', () => {
  const { battle, you, put } = alone(), other = put(1, 18, 11);
  const take = kind => {
    Object.assign(you, { x: 15, y: 11 });
    battle.power = { x: 15, y: 11, kind };
    run(battle, step);
    assert.deepEqual([you.form, you.ammo], [kind, forms[kind].shots]);
  };
  // One shot through the middle.
  take('sniper');
  Object.assign(you, { x: 10, y: 11 });
  battle.steer({ angle: 0, fire: true });
  run(battle, .4);
  assert.deepEqual([you.fired, you.capshots], [1, 1]);
  battle.steer({ fire: false });
  // All of a shotgun, close by, and it doesn't reach far.
  Object.assign(put(1, 18, 11), { health: full });
  take('shotgun');
  Object.assign(you, { wait: 0 });
  battle.steer({ fire: true });
  run(battle, .3);
  assert.deepEqual([you.fired, you.capshots], [2, 2]);
  battle.steer({ fire: false });
  Object.assign(put(1, 27, 11), { health: full });
  take('shotgun');
  battle.steer({ fire: true });
  run(battle, 3);
  assert.equal(other.health, full);
  assert.equal(battle.bolts.filter(({ age }) => age > 1).length, 0);
  run(battle, 2);
  assert.equal(you.form, 'pistol');
  take('machine');
  Object.assign(other, { gone: 1e9 });
  const { fired } = you;
  run(battle, 1);
  assert.ok(you.fired - fired >= 11, String(you.fired - fired));
});

test('catch a rival cap in flight, deny your own and expire an abandoned cap', () => {
  const { battle, you, heard } = alone();
  const cap = { x: you.x, y: you.y, dx: 0, dy: 0, age: 0, owner: 1, shooter: 2 };
  battle.caps.push({ ...cap });
  run(battle, catchTime - step);
  assert.equal(you.score, 0);
  battle.tick();
  assert.equal(you.score, 1);
  assert.ok(heard.find(e => e.kind === 'take').cap.age < landing);
  battle.caps.push({ ...cap, owner: 0, age: landing });
  battle.tick();
  assert.equal(you.score, 1);
  assert.equal(heard.at(-1).kind, 'deny');
  assert.equal(battle.caps.length, 0);
  battle.caps.push({ ...cap, x: 15, y: 11 });
  run(battle, landing + lifetime + step);
  assert.equal(battle.caps.length, 0);
  assert.equal(you.score, 1);
});

test('Downtown glass stops drones and shots until a second hit opens a shortcut', () => {
  const { battle, you } = alone({ map: 'downtown' });
  Object.assign(you, { x: 8.5, y: 3 });
  const beyond = { x: 8.5, y: 8.5 }, atlas = new Atlas(battle), before = atlas.free;
  assert.ok(!battle.clear(you, beyond, body));
  battle.steer({ fire: true, angle: Math.PI / 2 });
  run(battle, .18);
  assert.equal(battle.walls.find(w => w.glass).hits, 1);
  assert.ok(!battle.clear(you, beyond));
  run(battle, .2);
  assert.ok(battle.clear(you, beyond, body));
  assert.notEqual(atlas.free, before);
  assert.equal(battle.changed, 1);
  assert.equal(new Battle({ map: 'downtown' }).walls.find(w => w.glass).hits, 2);
});

test('difficulty changes decisions without changing weapons, and Hard dodges a direct rush', () => {
  for (const style of Object.values(styles)) {
    const [easy, normal, hard] = levels.map(level => opponent(style, level));
    assert.equal(normal, style);
    assert.ok(easy.react > normal.react && normal.react > hard.react);
    assert.ok(easy.slip > normal.slip && normal.slip > hard.slip);
  }
  const { battle, you, put } = alone();
  const bot = put(1, 15, 11);
  Object.assign(you, { x: 12, y: 11, vx: 6 });
  const think = brain(opponent(styles.glint, 'Hard'));
  bot.angle = Math.PI;
  let order;
  for (let i = 0; i < 17; i++) order = think(battle, bot);
  assert.equal(order.dash, true);
  assert.ok(Math.abs(order.y) > .9);
  assert.equal(bot.ammo, magazine);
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
});

test('the last cap ends the match, and nothing happens after it', () => {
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
