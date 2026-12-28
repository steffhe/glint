// The rules of Capshots Arena: four drones on one small map, with cover, dashes and power-ups. Knocking out a drone only
// drops its cap. Rival caps score, recovering your own denies. Everything here runs at 60 steps per second without a browser, and
// the same random numbers give the same match. battle-view.js draws it. Lengths are in units, and a drone is 1.6 wide.
export const field = { width: 30, height: 22 };
export const step = 1 / 60, goal = 7, body = .8, full = 3, magazine = 10;
export const loading = 1, cooling = 2.5, boosted = 5, protection = 1.5, away = 2, every = 15, landing = .6;
export const kinds = ['rapid', 'shield', 'triple', 'repair'];
export const maps = { orbit: 'Orbital Yard', downtown: 'Downtown', site: 'Test Site 07' };
export const levels = ['Easy', 'Normal', 'Hard'];
export const catchTime = .15, lifetime = 15;
const speed = 6.6, dash = { length: 4 * body, time: 8 * step }, pace = .2;
export const bolt = { speed: 17, size: .2 };
const reach = body + .55, pull = 2.8;  // How close a cap or a power-up has to be, and from where a cap slides to you.
const middle = { x: field.width / 2, y: field.height / 2 };
export const spawns = [[2, 2], [28, 2], [2, 20], [28, 20]].map(([x, y]) => ({ x, y }));

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const bend = (from, to) => ((to - from) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;

// A quarter of the map, mirrored to the other three.
export function build(map = 'orbit') {
  const walls = [], add = (x, y, width, height, hits, glass = false) => {
    for (const left of new Set([x, field.width - x - width])) for (const top of new Set([y, field.height - y - height])) walls.push({ x: left, y: top, width, height, ...hits && { hits }, ...glass && { glass } });
  };
  if (map === 'downtown') {
    // Four shop fronts. Shatter their windows to cut through the block.
    add(4, 4, 3, 3);
    add(7, 4.25, 3, 2.5, 2, true);
    add(10, 4, 1.5, 3);
    add(7.5, 10, 3, 2);
    add(14.25, 3.5, 1.5, 1.5, 4);
    add(3, 10.25, 1.5, 1.5, 4);
  } else if (map === 'site') {
    // Two rows of sheds divide the lanes, with a short cut at the crossing.
    add(7, 3.5, 2.5, 4);
    add(10, 10, 2, 2);
    add(3.5, 9.5, 2, 3);
    add(12, 5, 1.5, 1.5, 4);
    add(7.5, 10.25, 1.5, 1.5, 4);
  } else {
    add(6.5, 3.2, 4.8, 1.4);
    add(6.5, 4.6, 1.5, 2.2);
    add(3.6, 10.1, 2.8, 1.8);
    add(10.5, 7.5, 1.5, 1.5, 4);
    add(12, 7.5, 1.5, 1.5, 4);
  }
  return walls;
}

// How far along a line it meets a wall that is a little larger on all sides, from 0 to 1, or Infinity.
function meets(a, b, wall, grown) {
  let enter = 0, leave = 1;
  for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
    const way = b[axis] - a[axis], low = wall[axis] - grown - a[axis], high = wall[axis] + wall[size] + grown - a[axis];
    if (Math.abs(way) < 1e-9) {
      if (low > 0 || high < 0) return Infinity;
      continue;
    }
    enter = Math.max(enter, Math.min(low / way, high / way));
    leave = Math.min(leave, Math.max(low / way, high / way));
  }
  return enter <= leave ? enter : Infinity;
}

// And where it meets a drone.
function touches(a, b, at, size) {
  const x = b.x - a.x, y = b.y - a.y, fx = a.x - at.x, fy = a.y - at.y, near = fx * fx + fy * fy - size * size;
  if (near <= 0) return 0;
  const long = x * x + y * y, half = fx * x + fy * y, root = half * half - long * near;
  if (root < 0 || half >= 0) return Infinity;
  const at1 = (-half - Math.sqrt(root)) / long;
  return at1 <= 1 ? at1 : Infinity;
}

const still = () => ({ x: 0, y: 0, angle: null, fire: false, dash: false });

export class Battle {
  bolts = [];
  caps = [];
  power = null;
  time = 0;
  winner = null;
  changed = 0;  // Counts the crates that are gone, so that routes are found again.

  // Drone 0 is you. The brains steer the others, and each is called with the battle and its drone for what to do next.
  // onEvent hears of shot, spark, hit, block, crack, crate, dash, out, take, deny, return, appear, power, empty and over.
  constructor({ map = 'orbit', brains = [], random = Math.random, onEvent = () => { } } = {}) {
    Object.assign(this, { map, walls: build(map), brains, random, onEvent });
    this.next = every;
    this.drones = spawns.map((at, id) => ({
      id, ...at, before: { ...at }, vx: 0, vy: 0, angle: Math.atan2(middle.y - at.y, middle.x - at.x), order: still(),
      score: 0, outs: 0, fired: 0, hits: 0, ...this.fit()
    }));
  }

  fit() { return { health: full, ammo: magazine, load: 0, wait: 0, cool: 0, rush: 0, gone: 0, safe: 0, shield: 0, rapid: 0, triple: 0 }; }

  // Whether nothing stands between two places, for a shot or for something larger.
  clear(a, b, size = bolt.size) { return this.walls.every(wall => meets(a, b, wall, size) === Infinity); }

  // What you want your drone to do: a direction, an angle to aim at, and whether to fire or dash.
  steer(order) { Object.assign(this.drones[0].order, order); }

  tick() {
    if (this.winner !== null) return;
    this.time += step;
    for (const each of this.drones) Object.assign(each.before, { x: each.x, y: each.y });
    this.brains.forEach((think, index) => {
      const drone = this.drones[index + 1];
      if (think && !drone.gone) drone.order = { ...still(), ...think(this, drone) };
    });
    for (const drone of this.drones) drone.gone ? this.rest(drone) : this.move(drone);
    this.part();
    for (const drone of this.drones) if (!drone.gone) this.shoot(drone);
    this.fly();
    this.collect();
  }

  move(drone) {
    const { order } = drone, long = Math.hypot(order.x, order.y), way = long > 1 ? 1 / long : 1;
    for (const name of ['cool', 'wait', 'safe', 'rapid', 'triple']) drone[name] = Math.max(0, drone[name] - step);
    if (order.dash && !drone.cool && !drone.rush) {
      const angle = long > .2 ? Math.atan2(order.y, order.x) : drone.angle;
      Object.assign(drone, { cool: cooling, rush: dash.time, way: { x: Math.cos(angle), y: Math.sin(angle) } });
      this.onEvent('dash', { drone });
    }
    order.dash = false;
    if (drone.rush > 1e-9) {
      drone.rush -= step;
      const fast = dash.length / dash.time;
      drone.x += drone.way.x * fast * step;
      drone.y += drone.way.y * fast * step;
      drone.vx = drone.way.x * speed;
      drone.vy = drone.way.y * speed;
    } else {
      drone.rush = 0;
      const soft = 1 - Math.exp(-9 * step);
      drone.vx += (order.x * way * speed - drone.vx) * soft;
      drone.vy += (order.y * way * speed - drone.vy) * soft;
      drone.x += drone.vx * step;
      drone.y += drone.vy * step;
    }
    this.keep(drone, body);
    if (order.angle !== null) drone.angle = order.angle;
  }

  // Out of the walls and inside the edges.
  keep(at, size) {
    for (const wall of this.walls) {
      const x = clamp(at.x, wall.x, wall.x + wall.width), y = clamp(at.y, wall.y, wall.y + wall.height), dx = at.x - x, dy = at.y - y, gap = Math.hypot(dx, dy);
      if (gap >= size) continue;
      if (gap > 1e-6) {
        at.x = x + dx / gap * size;
        at.y = y + dy / gap * size;
      } else {
        // In the middle of a wall, the nearest side is the way out.
        const [out, axis, to] = [[at.x - wall.x, 'x', wall.x - size], [wall.x + wall.width - at.x, 'x', wall.x + wall.width + size],
          [at.y - wall.y, 'y', wall.y - size], [wall.y + wall.height - at.y, 'y', wall.y + wall.height + size]].sort((a, b) => a[0] - b[0])[0];
        if (out >= 0) at[axis] = to;
      }
    }
    at.x = clamp(at.x, size, field.width - size);
    at.y = clamp(at.y, size, field.height - size);
  }

  // Drones push each other away.
  part() {
    const here = this.drones.filter(({ gone }) => !gone);
    here.forEach((a, index) => {
      for (const b of here.slice(index + 1)) {
        const gap = far(a, b);
        if (gap >= 2 * body) continue;
        const x = gap ? (b.x - a.x) / gap : 1, y = gap ? (b.y - a.y) / gap : 0, push = body - gap / 2;
        a.x -= x * push;
        a.y -= y * push;
        b.x += x * push;
        b.y += y * push;
        this.keep(a, body);
        this.keep(b, body);
      }
    });
  }

  shoot(drone) {
    if (drone.load) {
      drone.load = Math.max(0, drone.load - step);
      if (!drone.load) drone.ammo = magazine;
      return;
    }
    if (!drone.order.fire || drone.wait > 1e-9) return;
    drone.wait = drone.rapid ? pace / 2 : pace;
    drone.safe = 0;
    for (const turn of drone.triple ? [-.17, 0, .17] : [0]) {
      const angle = drone.angle + turn, x = Math.cos(angle), y = Math.sin(angle);
      // It leaves from inside the drone, so that a gun can't reach through a wall.
      this.bolts.push({ owner: drone.id, x: drone.x, y: drone.y, before: { x: drone.x, y: drone.y }, dx: x * bolt.speed, dy: y * bolt.speed, angle, age: 0 });
      drone.fired++;
    }
    this.onEvent('shot', { drone });
    if (--drone.ammo) return;
    drone.load = loading;
    this.onEvent('empty', { drone });
  }

  fly() {
    this.bolts = this.bolts.filter(shot => {
      const from = { x: shot.x, y: shot.y }, to = { x: shot.x + shot.dx * step, y: shot.y + shot.dy * step };
      shot.before = from;
      shot.age += step;
      let first = 1, what = null;
      for (const wall of this.walls) {
        const at = meets(from, to, wall, bolt.size);
        if (at < first) [first, what] = [at, { wall }];
      }
      for (const drone of this.drones) {
        if (drone.gone || drone.id === shot.owner) continue;
        const at = touches(from, to, drone, body + bolt.size);
        if (at < first) [first, what] = [at, { drone }];
      }
      shot.x = from.x + (to.x - from.x) * first;
      shot.y = from.y + (to.y - from.y) * first;
      if (!what) {
        if (shot.x > 0 && shot.y > 0 && shot.x < field.width && shot.y < field.height) return true;
        this.onEvent('spark', { at: shot, owner: shot.owner });
        return false;
      }
      if (what.drone) this.hurt(what.drone, shot);
      else this.crack(what.wall, shot);
      return false;
    });
  }

  crack(wall, shot) {
    this.onEvent('spark', { at: shot, owner: shot.owner });
    if (!wall.hits) return;
    this.onEvent('crack', { wall, shot });
    if (--wall.hits) return;
    this.walls = this.walls.filter(each => each !== wall);
    this.changed++;
    this.onEvent('crate', { wall, at: { x: wall.x + wall.width / 2, y: wall.y + wall.height / 2 } });
  }

  hurt(drone, shot) {
    const by = this.drones[shot.owner];
    // Two bolts can arrive in the same step.
    if (drone.gone) return;
    by.hits++;
    if (drone.safe || drone.shield) {
      if (!drone.safe) drone.shield--;
      return this.onEvent('block', { drone, by, at: shot });
    }
    drone.health--;
    drone.vx += shot.dx * .3;
    drone.vy += shot.dy * .3;
    drone.struck = { by: by.id, time: this.time };
    if (drone.health) return this.onEvent('hit', { drone, by, at: shot });
    by.outs++;
    Object.assign(drone, this.fit(), { health: 0, gone: away, vx: 0, vy: 0 });
    const cap = { owner: drone.id, shooter: by.id, x: drone.x, y: drone.y, dx: shot.dx * .6, dy: shot.dy * .6, age: 0 };
    this.caps.push(cap);
    this.onEvent('out', { drone, by, cap });
  }

  rest(drone) {
    if ((drone.gone = Math.max(0, drone.gone - step)) > 1e-9) return;
    // Back where the others are farthest away, and rather where nobody can see it.
    const others = this.drones.filter(each => each !== drone && !each.gone);
    const safety = at => Math.min(99, ...others.map(each => far(at, each) + (this.clear(at, each) ? 0 : 6)));
    const at = spawns.map(each => ({ each, safe: safety(each) })).sort((a, b) => b.safe - a.safe)[0].each;
    Object.assign(drone, this.fit(), { x: at.x, y: at.y, before: { ...at }, vx: 0, vy: 0, safe: protection, order: still(), angle: Math.atan2(middle.y - at.y, middle.x - at.x) });
    this.onEvent('return', { drone });
  }

  collect() {
    const nearest = (at, within) => this.drones.filter(each => !each.gone && far(each, at) < within && this.clear(each, at, .06)).sort((a, b) => far(a, at) - far(b, at))[0];
    for (const cap of this.caps) {
      cap.age += step;
      cap.x += cap.dx * step;
      cap.y += cap.dy * step;
      cap.dx *= Math.exp(-5 * step);
      cap.dy *= Math.exp(-5 * step);
      // The last bit it comes by itself, faster the nearer you are.
      const near = cap.age > landing && nearest(cap, pull), gap = near && far(near, cap);
      if (gap > .1) {
        const slide = (1 - gap / (pull + .4)) * 9 * step / gap;
        cap.x += (near.x - cap.x) * slide;
        cap.y += (near.y - cap.y) * slide;
      }
      this.keep(cap, .5);
    }
    this.caps = this.caps.filter(cap => {
      if (cap.age > landing + lifetime) return false;
      // Catch on the way up, or recover your own cap to deny the point.
      const drone = this.winner === null && cap.age >= catchTime && nearest(cap, reach);
      if (!drone) return true;
      if (drone.id === cap.owner) {
        this.onEvent('deny', { drone, cap });
        return false;
      }
      drone.score++;
      if (drone.score === goal) this.winner = drone.id;
      this.onEvent('take', { drone, cap });
      if (this.winner !== null) this.onEvent('over', { drone });
      return false;
    });
    if (this.winner !== null) return;
    if ((this.next -= step) <= 0) {
      this.next += every;
      if (!this.power) {
        this.power = { ...middle, kind: kinds[Math.floor(this.random() * kinds.length)], since: this.time };
        this.onEvent('appear', this.power);
      }
    }
    const lucky = this.power && nearest(this.power, reach);
    if (!lucky) return;
    const { kind } = this.power;
    this.power = null;
    if (kind === 'repair') lucky.health = full;
    else lucky[kind] = kind === 'shield' ? 2 : boosted;
    this.onEvent('power', { drone: lucky, kind });
  }
}

// Every free place on the map, one unit apart, for finding the way around.
const columns = field.width, rows = field.height, spot = index => ({ x: index % columns + .5, y: Math.floor(index / columns) + .5 });
const room = body + .03;
const beside = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

export class Atlas {
  constructor(battle) { this.battle = battle; }

  get free() {
    if (this.seen !== this.battle.changed) {
      this.seen = this.battle.changed;
      this.open = Array.from({ length: columns * rows }, (_, index) => {
        const at = spot(index);
        return at.x > room && at.y > room && at.x < columns - room && at.y < rows - room &&
          this.battle.walls.every(wall => Math.hypot(at.x - clamp(at.x, wall.x, wall.x + wall.width), at.y - clamp(at.y, wall.y, wall.y + wall.height)) > room);
      });
    }
    return this.open;
  }

  near(at) {
    const { free } = this;
    let best = -1, least = Infinity;
    for (let y = Math.floor(at.y) - 2; y <= at.y + 2; y++) for (let x = Math.floor(at.x) - 2; x <= at.x + 2; x++) {
      const index = y * columns + x;
      if (x < 0 || y < 0 || x >= columns || y >= rows || !free[index]) continue;
      const gap = far(spot(index), at);
      if (gap < least) [best, least] = [index, gap];
    }
    return best;
  }

  // The shortest way, as places to pass, without the start. Empty if there is none.
  route(from, to) {
    const { free } = this, start = this.near(from), end = this.near(to);
    if (start < 0 || end < 0) return [];
    const cost = new Float32Array(columns * rows).fill(Infinity), back = new Int16Array(columns * rows).fill(-1), done = new Uint8Array(columns * rows), goal = spot(end), open = [start];
    cost[start] = 0;
    while (open.length) {
      let best = 0, least = Infinity;
      open.forEach((index, i) => {
        const total = cost[index] + far(spot(index), goal);
        if (total < least) [best, least] = [i, total];
      });
      const [here] = open.splice(best, 1);
      if (here === end) break;
      done[here] = 1;
      const x = here % columns, y = Math.floor(here / columns);
      for (const [dx, dy, length] of beside) {
        const next = here + dx + dy * columns;
        if (x + dx < 0 || x + dx >= columns || y + dy < 0 || y + dy >= rows || !free[next] || done[next]) continue;
        // Not across a corner.
        if (dx && dy && !(free[here + dx] && free[here + dy * columns])) continue;
        const total = cost[here] + length;
        if (total >= cost[next]) continue;
        if (cost[next] === Infinity) open.push(next);
        cost[next] = total;
        back[next] = here;
      }
    }
    if (cost[end] === Infinity) return [];
    const way = [];
    for (let at = end; at !== start; at = back[at]) way.unshift(spot(at));
    return way;
  }
}

// How the three others play. Glint stays at a distance and takes cover when it is hurt or empty. Zip goes straight for you.
// Chip prefers those who are busy with someone else, and above all caps on the floor.
export const styles = {
  glint: { range: 8.5, react: .55, slip: .34, burst: .5, turn: 7, caps: 1.1, power: 1, careful: true, dash: .35, busy: 0 },
  zip: { range: 3.5, react: .5, slip: .44, burst: .7, turn: 8, caps: .8, power: 1.1, careful: false, dash: .8, busy: 0 },
  chip: { range: 6.5, react: .55, slip: .32, burst: .6, turn: 7, caps: 2.6, power: .7, careful: false, dash: .5, busy: 5 }
};

// Same drones and weapons at every level. Only perception and decisions change.
export function opponent(style, level) {
  if (level === 'Easy') return { ...style, react: style.react + .24, slip: style.slip * 1.45, turn: 5, sight: 12, dash: style.dash * .5, rest: 1.3 };
  if (level === 'Hard') return { ...style, react: .26, slip: style.slip * .65, turn: 11, sight: 21, dash: style.dash * 1.4, rest: .55, intercept: true };
  return style;
}

export function brain(style) {
  let map, target = null, seen = 0, angle = null, slip = 0, slide = 1, flip = 0, plan = 0, way = [], goalAt = null, hide = 0, wary = new Set(), pulse = 0, firing = false;
  return (battle, me) => {
    const { random, time } = battle, others = battle.drones.filter(each => each !== me && !each.gone);
    if (map?.battle !== battle) map = new Atlas(battle);
    // Someone knocked it out since the last time, so it starts over.
    if (angle === null || me.safe > protection - 2 * step) [target, seen, way, hide, plan, angle] = [null, 0, [], 0, 0, me.angle];
    if ((flip -= step) <= 0) {
      slide = random() < .5 ? -1 : 1;
      flip = .5 + random();
      slip = (random() + random() - 1) * 2 * style.slip;
    }

    // Who to go for: near, hurt, in sight, or busy with someone else.
    if ((plan -= step) <= 0) {
      plan = .25 + .1 * random();
      const worth = each => far(me, each) + (battle.clear(me, each) ? 0 : 6) + 1.5 * each.health + (each.safe ? 8 : 0)
        - (each === target ? 2.5 : 0) - (me.struck?.by === each.id && time - me.struck.time < 2 ? 3 : 0)
        - (each.struck && each.struck.by !== me.id && time - each.struck.time < 1.5 ? style.busy : 0);
      const best = others.sort((a, b) => worth(a) - worth(b))[0] ?? null;
      if (best !== target) [target, seen] = [best, 0];
      // Where to go: a cap or a power-up that is worth the way, cover, or a good distance to the target.
      // Close caps take priority even during a duel. On Hard contest a rival's pickup.
      const prize = [...battle.caps.map(cap => {
        const gap = far(me, cap), contested = style.intercept && others.some(other => far(other, cap) < 5);
        return { at: cap, worth: (cap.owner === me.id ? 5 : style.caps * 12) + (contested ? 6 : 0) - gap };
      }), ...battle.power ? [{ at: battle.power, worth: style.power * 9 - far(me, battle.power) }] : []]
        .filter(({ worth }) => worth > 0).sort((a, b) => b.worth - a.worth)[0];
      if (style.careful && target && !hide && (me.health === 1 || me.load > .3) && battle.clear(me, target)) hide = me.health === 1 ? 2.2 : 1;
      goalAt = prize?.at ?? (hide && target ? cover(battle, map, me, target) : null) ?? target;
      way = goalAt ? map.route(me, goalAt) : [];
    }
    hide = Math.max(0, hide - step);
    if (target?.gone) target = null;

    // It needs a clear line, and a moment to react.
    const sight = target && far(me, target) < (style.sight ?? 17) && battle.clear(me, target);
    seen = sight ? seen + step : 0;
    // It fires in bursts, which leaves you moments to answer.
    if ((pulse -= step) <= 0) {
      firing = !firing;
      pulse = firing ? style.burst * (.6 + .8 * random()) : (.6 + .7 * random()) * (style.rest ?? 1);
    }
    const order = { x: 0, y: 0, angle, fire: false };
    if (sight) {
      const gap = far(me, target), later = .8 * gap / bolt.speed;
      const wish = Math.atan2(target.y + target.vy * later - me.y, target.x + target.vx * later - me.x) + slip, off = bend(angle, wish);
      angle += clamp(off, -style.turn * step, style.turn * step);
      order.fire = firing && seen > style.react && Math.abs(off) < .12 && !target.safe;
    } else if (way.length) angle += clamp(bend(angle, Math.atan2(way[0].y - me.y, way[0].x - me.x)), -4 * step, 4 * step);
    order.angle = angle;

    // Along the way, straight to the farthest place it can see.
    const go = at => {
      const gap = far(me, at);
      if (gap > .15) Object.assign(order, { x: (at.x - me.x) / gap, y: (at.y - me.y) / gap });
    };
    const direct = goalAt && battle.clear(me, goalAt, room);
    if (goalAt && goalAt === target && sight && far(me, target) < style.range + 1.5) {
      // Around the target, a little nearer or farther.
      const gap = far(me, target), x = (target.x - me.x) / gap, y = (target.y - me.y) / gap, near = clamp((gap - style.range) / 2, -1, 1);
      Object.assign(order, { x: x * near - y * slide, y: y * near + x * slide });
    } else if (direct) go(goalAt);
    else {
      while (way.length > 1 && battle.clear(me, way[1], room) || way.length && far(me, way[0]) < .3) way.shift();
      if (way.length) go(way[0]);
    }

    // Punish a straight rush by dashing across its line of fire, never into a wall.
    if (style.intercept && sight && goalAt === target && !me.cool && seen > style.react && far(me, target) < 4) {
      const dx = target.x - me.x, dy = target.y - me.y;
      if (target.vx * dx + target.vy * dy < -5) {
        for (const side of [slide, -slide]) {
          const way = { x: -Math.sin(angle) * side, y: Math.cos(angle) * side };
          const to = { x: me.x + way.x * dash.length, y: me.y + way.y * dash.length };
          if (to.x > body && to.x < field.width - body && to.y > body && to.y < field.height - body && battle.clear(me, to, body)) {
            return { ...order, ...way, dash: true };
          }
        }
      }
    }

    // Now and then it sees a shot coming, and slips aside.
    for (const shot of battle.bolts) {
      if (shot.owner === me.id || wary.has(shot) || shot.age < .16) continue;
      const x = me.x - shot.x, y = me.y - shot.y, along = (x * shot.dx + y * shot.dy) / bolt.speed, across = (x * shot.dy - y * shot.dx) / bolt.speed;
      if (along < 0 || along > 6 || Math.abs(across) > 1.1) continue;
      wary.add(shot);
      if (random() > (style.intercept ? .6 : .3)) continue;
      const side = across > 0 ? 1 : -1;
      Object.assign(order, { x: side * shot.dy / bolt.speed, y: -side * shot.dx / bolt.speed });
      order.dash = random() < style.dash;
      slide *= -1;
      break;
    }
    if (wary.size > 60) wary = new Set(battle.bolts);
    // Zip also dashes into a fight, and Chip to a cap.
    if (!order.dash && !me.cool && random() < style.dash * step * 2) {
      const gap = goalAt ? far(me, goalAt) : 0;
      order.dash = Boolean(direct) && gap > 4.5 && (goalAt !== target || !style.careful);
    }
    return order;
  };
}

// The nearest place that the other one can't see.
function cover(battle, map, me, from) {
  let best = null, least = Infinity;
  map.free.forEach((free, index) => {
    if (!free) return;
    const at = spot(index), gap = far(me, at) + Math.max(0, 5 - far(at, from));
    if (gap < least && gap < 11 && !battle.clear(at, from)) [best, least] = [at, gap];
  });
  return best;
}
