import { Atlas, Battle, bend, body, clamp, far, forms, full, head, spawns, step } from './battle.js';

// The rules of Outbreak, after the co-op mode of the same name in Capshots: you alone against ten waves of infected drones.
// They come in at the edges and find their way to you, and each kind shows what it is about to do. A shot through the middle
// does double damage, and as the last one it is a capshot. Every cap you pick up mends you a little. Patient Zero leads every
// fifth wave. The map, the gun, the dash and the power-ups are those of the Arena.
export const waves = 10, bossEvery = 5, warning = .9, pause = 3.5, slots = 16, mending = .1, relief = .6;
// Speed is a share of yours. Range is from where it attacks, reach how far that goes, tell how long you have to get away, and
// rest how long it stands still afterwards. Cost is what it takes of a wave's budget, and from is its first wave.
export const kinds = {
  standard: { health: 2, speed: .64, size: body, damage: .6, range: 2.2, reach: 2.8, tell: .4, rest: .6, cost: 1, from: 1, often: 6 },
  rusher: { health: 1.5, speed: .84, size: .72, damage: .8, range: 6, reach: 2, tell: .45, rest: .8, cost: 2, from: 3, often: 3 },
  brute: { health: 6, speed: .44, size: 1.15, damage: 1, range: 3.4, reach: 4.4, tell: .85, rest: 1, cost: 4, from: 4, often: 2 },
  overloader: { health: 1.3, speed: .82, size: .75, damage: 1.1, range: 2.3, reach: 3.3, tell: .6, rest: 0, cost: 2, from: 6, often: 2.5 },
  sentinel: { health: 1.8, speed: .36, size: body, damage: .8, range: 14, near: 6, tell: 1, rest: 1.5, cost: 3, from: 7, often: 2 },
  zero: { health: 42, speed: .5, size: 1.6, damage: 1, range: 4.4, reach: 5.6, tell: .9, rest: .9, cost: 0, from: bossEvery, often: 0 }
};
// The scales of the big game's difficulties.
export const scales = {
  Easy: { health: .8, damage: .65, speed: .92, budget: .75, tell: 1.2, most: 9 },
  Normal: { health: 1, damage: 1, speed: 1, budget: 1, tell: 1, most: 12 },
  Hard: { health: 1.15, damage: 1.25, speed: 1.08, budget: 1.25, tell: .85, most: 15 }
};
export const lunge = { time: .28, speed: 2.5 }, turning = 3.6, spared = .5, blast = 3;
const doors = [...spawns, ...[[15, 1.5], [15, 20.5], [1.5, 11], [28.5, 11]].map(([x, y]) => ({ x, y }))];

export const isBoss = wave => wave % bossEvery === 0;

// Who comes in a wave. A new kind always shows up in its first one.
export function compose(wave, scale, random) {
  let left = Math.round((8 + 4 * (wave - 1)) * scale.budget * (isBoss(wave) ? .5 : 1));
  const all = Object.entries(kinds).filter(([, { from, often }]) => often && from <= wave), group = [];
  const add = name => {
    group.push(name);
    left -= kinds[name].cost;
  };
  for (const [name, { from }] of all) if (from === wave && from > 1) add(name);
  while (left > 0) {
    // Not more than two that take long at once.
    const fits = all.filter(([name, { cost }]) => cost <= left && (name !== 'brute' || group.filter(each => each === name).length < 2));
    let roll = random() * fits.reduce((sum, [, { often }]) => sum + often, 0);
    add((fits.find(([, { often }]) => (roll -= often) <= 0) ?? fits[0])[0]);
  }
  for (let i = group.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [group[i], group[j]] = [group[j], group[i]];
  }
  return isBoss(wave) ? ['zero', ...group] : group;
}

export class Outbreak extends Battle {
  wave = 0;
  lull = 1.2;  // Seconds until the next wave, or 0 during one.
  queue = [];  // Those of this wave who are still to come.
  arriving = [];  // Where someone comes in soon.
  until = 0;  // Seconds until the next ones come in.

  // onEvent hears what it hears in the Arena, and also of wave, cleared, warn, arrive, tell, strike, burst and mean.
  constructor({ level = 'Normal', ...options } = {}) {
    super({ ...options, brains: [] });
    this.scale = scales[level];
    this.atlas = new Atlas(this);
    this.fresh = 0;
    const [you] = this.drones;
    you.spared = 0;
    // The infected take turns in the same places. Those who are not here are gone for good.
    this.drones = [you, ...Array.from({ length: slots }, (_, index) => ({ ...you, id: index + 1, before: { ...you.before }, order: { ...you.order }, gone: Infinity }))];
  }

  get crowd() { return this.drones.filter(({ id, gone }) => id && !gone); }
  get left() { return this.queue.length + this.arriving.length + this.crowd.length; }
  get takers() { return [this.drones[0]]; }
  foes(drone, owner) { return !drone.id !== !owner; }
  rest() { }

  tick() {
    if (this.winner !== null) return;
    this.pace();
    // The way to you, for all of them.
    if ((this.fresh -= step) <= 0) {
      this.fresh = .2;
      this.high = this.atlas.tide(this.drones[0]);
    }
    this.drones[0].spared = Math.max(0, this.drones[0].spared - step);
    for (const drone of this.crowd) if (this.winner === null) this.think(drone);
    super.tick();
  }

  // Waves come and go.
  pace() {
    if (this.lull) {
      if ((this.lull = Math.max(0, this.lull - step))) return;
      this.wave++;
      this.queue = compose(this.wave, this.scale, this.random);
      this.until = 0;
      this.onEvent('wave', { wave: this.wave, boss: isBoss(this.wave) });
    }
    for (const each of this.arriving) if ((each.left -= step) <= 0) this.arrive(each);
    this.arriving = this.arriving.filter(({ left }) => left > 0);
    if ((this.until -= step) <= 0 && this.queue.length && this.crowd.length + this.arriving.length < this.scale.most) {
      this.until = Math.max(.35, .9 - .06 * this.wave);
      this.warn(this.queue.shift());
    }
    if (this.left) return;
    const [you] = this.drones;
    this.onEvent('cleared', { wave: this.wave });
    if (this.wave === waves) {
      this.winner = 0;
      return this.onEvent('over', { drone: you });
    }
    you.health = Math.min(full, you.health + relief);
    this.lull = pause;
  }

  // Somewhere at the edge that is not near you, and where nobody else is about to come in.
  warn(kind) {
    const [you] = this.drones, open = doors.filter(at => !this.arriving.some(each => far(each, at) < 1)), away = open.filter(at => far(at, you) > 9);
    const from = away.length ? away : open.sort((a, b) => far(b, you) - far(a, you)).slice(0, 1), at = from[Math.floor(this.random() * from.length)];
    this.arriving.push({ x: at.x, y: at.y, kind, left: warning });
    this.onEvent('warn', { at, kind });
  }

  arrive({ x, y, kind }) {
    const drone = this.drones.find(({ id, gone }) => id && gone), { health, size, speed } = kinds[kind], [you] = this.drones, big = health > 5;
    const strong = health * (kind === 'zero' ? this.scale.health * (this.wave > bossEvery ? 1.6 : 1) : big ? this.scale.health : Math.min(1, this.scale.health));
    Object.assign(drone, this.fit(), {
      kind, x, y, before: { x, y }, vx: 0, vy: 0, angle: Math.atan2(you.y - y, you.x - x), order: { x: 0, y: 0, angle: null, fire: false, dash: false }, health: strong, whole: strong,
      size, swift: speed * this.scale.speed, tell: 0, still: 0, leap: 0, weave: 6.28 * this.random(), mean: false
    });
    this.onEvent('arrive', { drone });
  }

  // What one of them does next: come closer, show what it is about to do, do it, and stand still for a moment.
  think(drone) {
    const [you] = this.drones, kind = kinds[drone.kind], gap = far(drone, you), to = Math.atan2(you.y - drone.y, you.x - drone.x), { order } = drone;
    // Below half its health, Patient Zero is faster and also shoots.
    if (drone.kind === 'zero' && !drone.mean && drone.health < drone.whole / 2) {
      drone.mean = true;
      drone.swift *= 1.35;
      this.onEvent('mean', { drone });
    }
    Object.assign(order, { x: 0, y: 0 });
    if (drone.leap > 0) {
      drone.leap = Math.max(0, drone.leap - step);
      Object.assign(order, { x: drone.aim.x, y: drone.aim.y });
      if (gap < drone.size + you.size + .3) {
        this.wound(drone, kind.damage);
        drone.leap = 0;
      }
      if (!drone.leap) Object.assign(drone, { still: kind.rest, swift: drone.swift / lunge.speed });
      return;
    }
    if (drone.tell > 0) {
      if ((drone.tell = Math.max(0, drone.tell - step)) < 1e-9) this.strike(drone);
      return;
    }
    if (drone.still > 0) {
      drone.still = Math.max(0, drone.still - step);
      return;
    }
    // It turns only so fast, which leaves its back open for a moment.
    const off = bend(drone.angle, to);
    order.angle = drone.angle + Math.max(-turning * step, Math.min(turning * step, off));
    const sees = this.clear(drone, you), spits = kind.near || drone.mean && gap > kind.range + 1;
    if (sees && gap < (spits ? 14 : kind.range) && gap > (kind.near ?? 0) * .7 && Math.abs(off) < .5) {
      Object.assign(drone, { tell: kind.tell * this.scale.tell, long: kind.tell * this.scale.tell, spits, aim: { x: Math.cos(to), y: Math.sin(to) } });
      return this.onEvent('tell', { drone });
    }
    let way = null;
    if (sees && this.clear(drone, you, body)) {
      // Straight at you, but not quite. The one that shoots keeps away.
      const back = kind.near && gap < kind.near ? -1 : 1, side = gap > 4 ? .4 * Math.sin(this.time * 3 + drone.weave) : 0;
      way = { x: back * Math.cos(to) - side * Math.sin(to), y: back * Math.sin(to) + side * Math.cos(to) };
    } else {
      const next = this.atlas.down(drone, this.high), length = next && far(drone, next);
      if (length > .05) way = { x: (next.x - drone.x) / length, y: (next.y - drone.y) / length };
    }
    if (way) Object.assign(order, way);
  }

  strike(drone) {
    const [you] = this.drones, kind = kinds[drone.kind];
    drone.still = kind.rest;
    if (drone.spits) {
      const angle = Math.atan2(drone.aim.y, drone.aim.x);
      for (const turn of drone.kind === 'zero' ? [-.4, -.2, 0, .2, .4] : [0]) {
        const x = Math.cos(angle + turn), y = Math.sin(angle + turn), { speed } = forms.spit;
        this.bolts.push({ owner: drone.id, form: 'spit', x: drone.x, y: drone.y, before: { x: drone.x, y: drone.y }, dx: x * speed, dy: y * speed, angle: angle + turn, age: 0 });
      }
      return this.onEvent('strike', { drone, spits: true });
    }
    if (drone.kind === 'rusher') {
      Object.assign(drone, { still: 0, leap: lunge.time, swift: drone.swift * lunge.speed });
      return this.onEvent('strike', { drone, leaps: true });
    }
    if (drone.kind === 'overloader') return this.burst(drone, null);
    this.onEvent('strike', { drone, reach: kind.reach });
    if (far(drone, you) < kind.reach && this.clear(drone, you)) this.wound(drone, kind.damage);
  }

  // An Overloader goes off, also when it is shot. That takes the others with it, and you only if it got to do it itself.
  burst(drone, by) {
    const { reach, damage } = kinds.overloader, [you] = this.drones;
    if (!drone.gone) drone.gone = Infinity;
    this.onEvent('burst', { drone, by, reach });
    for (const other of this.crowd) if (far(other, drone) < reach + other.size - body && this.clear(drone, other)) this.harm(other, blast, by, null);
    if (!by && far(you, drone) < reach && this.clear(drone, you)) this.wound(drone, damage);
  }

  // You are hurt, but not twice in the same moment.
  wound(by, damage, at = by) {
    const [you] = this.drones;
    if (you.gone || you.spared || this.winner !== null || this.blocked(you, by, at)) return;
    you.health -= damage * this.scale.damage;
    you.spared = spared;
    you.struck = { by: by.id, time: this.time };
    if (you.health > 1e-6) return this.onEvent('hit', { drone: you, by, at: you, clean: false });
    Object.assign(you, { health: 0, gone: Infinity, vx: 0, vy: 0 });
    this.winner = by.id;
    this.onEvent('out', { drone: you, by, cap: null });
    this.onEvent('over', { drone: by });
  }

  hurt(drone, shot) {
    const by = this.drones[shot.owner];
    if (drone.gone) return;
    const { damage, head: more } = forms[shot.form], long = Math.hypot(shot.dx, shot.dy);
    if (!drone.id) return this.wound(by, damage, shot);
    if (!shot.blast?.hit) by.hits++;
    if (shot.blast) shot.blast.hit = true;
    // The middle grows with them.
    const clean = Math.abs((drone.x - shot.x) * shot.dy - (drone.y - shot.y) * shot.dx) < head * drone.size / body * long;
    const push = 6.5 * damage * (body / drone.size) ** 3;
    drone.vx += shot.dx / long * push;
    drone.vy += shot.dy / long * push;
    this.harm(drone, damage * (clean ? Math.max(2, more) : 1), by, clean ? shot : null);
  }

  // With a shot through the middle, the last hit is a capshot.
  harm(drone, damage, by, shot) {
    drone.health -= damage;
    if (drone.health > 1e-6) return this.onEvent('hit', { drone, by, at: shot ?? drone, clean: Boolean(shot) });
    this.fall(drone, by);
    let cap = null;
    if (shot && by) {
      const long = Math.hypot(shot.dx, shot.dy);
      by.capshots++;
      cap = { owner: drone.id, kind: drone.kind, shooter: by.id, x: drone.x, y: drone.y, dx: shot.dx / long * 7, dy: shot.dy / long * 7, age: 0 };
      this.caps.push(cap);
    }
    this.onEvent('out', { drone, by, cap });
    if (drone.kind === 'overloader') this.burst(drone, by ?? this.drones[0]);
  }

  fall(drone, by) {
    if (by) by.outs++;
    Object.assign(drone, { health: 0, gone: Infinity, vx: 0, vy: 0, tell: 0, leap: 0 });
  }

  // Nobody gets behind Patient Zero. The others lose what they were about to do when you push them.
  behind(drone, other) { return other.kind !== 'zero' && super.behind(drone, other); }
  grab(drone) {
    const before = this.drones.map(({ health }) => health);
    super.grab(drone);
    for (const each of this.crowd) if (each.kind !== 'zero' && each.health < before[each.id]) Object.assign(each, { tell: 0, still: .7 });
  }

  // Every cap mends you a little.
  crown(drone) { drone.health = Math.min(full, drone.health + mending); }
}
