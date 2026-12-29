// Draws and steers Capshots Arena, whose rules are in battle.js. The whole map is always in sight: on an upright phone it
// lies on its side, so that it gets as large as it can. Flat colours only, as everywhere in Glint.
import { preview, scenery, terrain } from './battle-maps.js';
import { Battle, bend, bolt, brain, catchTime, cooling, every, field, forms, full, goal, landing, levels, lifetime, loading, maps, opponent, protection, step, styles } from './battle.js';
import { Painter, colors, sides } from './paint.js';

const turn = 2 * Math.PI;
const names = ['You', 'Glint', 'Zip', 'Chip'];
const labels = { shotgun: 'Shotgun', machine: 'Machine gun', sniper: 'Sniper', shield: 'Shield', repair: 'Repair' };
const deck = { shade: '#334057', front: '#56657d', crate: '#c08b4a', lid: '#dba860', board: '#8d6130', bolts: { shotgun: '#c79bff', machine: '#c79bff', sniper: '#c79bff', shield: '#5fe3e0', repair: '#ff7c98' } };
const rim = .8, size = 6.2, freeze = .06, quake = .25, encore = 2.2;
const lead = .6, slow = .3, linger = .3, finale = .3;  // Seconds for each number at the start, and how slow a capshot of yours is, for how long, and the last cap.
const ribbon = 1.35, chain = 4;  // Seconds that a ribbon crosses the map, and in which another capshot counts as one in a row.
const wide = 48;  // How far a thumb goes on a stick, in pixels.
// What a power-up looks like, about one wide.
const marks = {
  shotgun: new Path2D('M-.46-.18H.46V-.02H.34V.1H-.04V.02H-.16L-.26.3H-.46L-.38-.02H-.46Z'),
  machine: new Path2D('M-.46-.2H.2V-.13H.48V-.03H.2V.04H.12L.16.34H-.04L-.08.04H-.18L-.26.28H-.44L-.36.02H-.46Z'),
  sniper: new Path2D('M-.2-.3H.14V-.18H.02V-.12H.52V-.03H.02V.05H-.14L-.22.28H-.38L-.32.05H-.5V-.12H-.08V-.18H-.2Z'),
  shield: new Path2D('M0-.48L.4-.32V.02C.4.28.2.42 0 .5C-.2.42-.4.28-.4.02V-.32Z'),
  repair: new Path2D('M0 .42C-.62.02-.5-.4-.22-.4C-.08-.4 0-.3 0-.2C0-.3.08-.4.22-.4C.5-.4.62.02 0 .42Z')
};
const directions = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
export const count = value => Number.isInteger(value) && value > 0 ? value : 0;
const secondsPlayed = time => Math.max(1, Math.round(time));
export const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export class BattleView extends Painter {
  // Where it is saved.
  get key() { return 'glint-arena'; }
  state = 'ready';  // ready, playing, paused, encore or over
  time = 0;
  extra = 0;  // Time that is less than one step.
  hold = 0;
  shake = 9;
  keys = new Set();
  sticks = {};
  pointer = null;
  touch = matchMedia('(pointer: coarse)').matches;

  // onState hears when something changes that the texts and buttons show, and onPlace when Glint's face has a new seat.
  // Game is the part of the page that is its own.
  constructor(root, { game = 'arena', shown, seat, onFeel, onLook, onSound, onWin, onState, onPlace }) {
    super();
    const find = name => root.querySelector(`[data-game=${game}]${name}`);
    Object.assign(this, { root, shown, seat, onFeel, onLook, onSound, onWin, onState, onPlace, zone: find('.field'), canvas: find('.field canvas'), stop: find(' .hold'), jump: find(' .dash') });
    this.canvas.tabIndex = -1;
    this.pen = this.canvas.getContext('2d');
    this.floor = document.createElement('canvas');
    let saved;
    try { saved = JSON.parse(localStorage.getItem(this.key)); } catch { /* A first match, then. */ }
    this.saved = this.records(saved);
    let choice;
    try { choice = JSON.parse(localStorage.getItem(this.key + '-options')); } catch { /* Use the defaults. */ }
    this.map = Object.keys(maps).includes(choice?.map) ? choice.map : 'orbit';
    this.level = levels.includes(choice?.level) ? choice.level : 'Normal';
    this.options = find('.arena-options');
    this.picker(this.options.querySelector('.locations'), 'map', Object.entries(maps));
    this.picker(this.options.querySelector('.bots'), 'level', levels.map(level => [level, level]));
    this.fresh();
    this.listen();
    new ResizeObserver(() => this.fit()).observe(this.zone);
  }

  records(saved) {
    return {
      played: count(saved?.played), wins: count(saved?.wins), outs: count(saved?.outs), losses: count(saved?.losses), goal,
      // A fastest win to another number of caps can't be compared.
      fastest: saved?.goal === goal ? count(saved.fastest) : 0
    };
  }

  // The colours of one of them, or of its cap.
  side({ id }) { return sides[id]; }
  owner({ owner }) { return sides[owner]; }

  get playing() { return this.state === 'playing' || this.state === 'encore'; }

  get mapName() { return maps[this.map]; }

  picker(group, property, choices) {
    for (const [value, name] of choices) {
      const button = document.createElement('button');
      if (property === 'map') {
        const canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 176;
        canvas.setAttribute('aria-hidden', 'true');
        preview(canvas, value);
        button.append(canvas);
      }
      button.append(name);
      button.dataset[property] = value;
      button.setAttribute('aria-pressed', String(this[property] === value));
      button.onclick = () => {
        if (this[property] === value || !['ready', 'over'].includes(this.state)) return;
        this[property] = value;
        for (const other of group.children) other.setAttribute('aria-pressed', String(other === button));
        localStorage.setItem(this.key + '-options', JSON.stringify({ map: this.map, level: this.level }));
        this.fresh();
        this.go('ready');
      };
      group.append(button);
    }
  }

  create() {
    return new Battle({ map: this.map, brains: [styles.glint, styles.zip, styles.chip].map(style => brain(opponent(style, this.level))), onEvent: (...event) => this.happen(...event) });
  }

  fresh() {
    this.battle = this.create();
    // Nobody is hit before they have seen where they are.
    for (const drone of this.battle.drones) drone.safe = protection;
    this.looks = this.battle.drones.map(() => ({ squash: 0, born: -9, fell: -9, look: 1, recoil: 9, flash: 9, lean: 0 }));
    this.jolts = new WeakMap();
    this.dusty = new WeakSet();
    Object.assign(this, { drawn: false, comment: null, callout: null, banner: null, chained: 0, chainedAt: -9, called: false, drops: [], rings: [], bursts: [], beams: [], rain: [], notes: [], flights: [], ghosts: [], alarms: [], extra: 0, hold: 0, shake: 9, slowed: 0, landed: 9, clean: false, row: 0, count: 0, zoom: 0, last: null });
  }

  begin() {
    if (this.playing) return;
    if (this.state !== 'paused') {
      this.fresh();
      this.onFeel('ready');
      this.count = 3 * lead;
      this.said = 4;
    }
    this.go('playing');
    this.canvas.focus({ preventScroll: true });
  }

  pause() {
    if (this.state !== 'playing') return;
    this.go('paused');
    this.onLook(null);
  }

  go(state) {
    this.state = state;
    this.release();
    // During a match, a finger belongs to the game and not to the pages, and the game has the whole window.
    this.zone.classList.toggle('mine', this.playing);
    document.body.classList.toggle('battling', this.playing);
    this.stop.hidden = state !== 'playing';
    this.jump.hidden = state !== 'playing' || !this.touch;
    this.onState();
    this.fit();
  }

  // Lets go of every key and finger.
  release() {
    this.keys.clear();
    this.sticks = {};
    if (this.pointer) this.pointer.down = false;
    this.wish = false;
    Object.assign(this.battle.drones[0].order, { x: 0, y: 0, fire: false, dash: false });
  }

  listen() {
    const { zone } = this;
    zone.addEventListener('pointerdown', e => {
      if (this.state !== 'playing' || e.target.closest('button')) return;
      e.preventDefault();
      if (e.pointerType !== 'mouse') {
        this.finger(true);
        const box = zone.getBoundingClientRect(), side = e.clientX < box.x + box.width / 2 ? 'move' : 'aim';
        if (this.sticks[side]) return;
        this.sticks[side] = { id: e.pointerId, from: { x: e.clientX - box.x, y: e.clientY - box.y }, x: 0, y: 0 };
        zone.setPointerCapture(e.pointerId);
      } else if (e.button === 0) {
        this.finger(false);
        this.pointer = { ...this.at(e), down: true };
        zone.setPointerCapture(e.pointerId);
      }
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') {
        this.pointer = { ...this.at(e), down: this.pointer?.down ?? false };
        return;
      }
      const stick = Object.values(this.sticks).find(({ id }) => id === e.pointerId);
      if (!stick) return;
      const { x, y } = this.at(e), dx = x - stick.from.x, dy = y - stick.from.y, long = Math.hypot(dx, dy);
      // A stick follows a thumb that goes too far.
      if (long > wide) Object.assign(stick.from, { x: x - dx / long * wide, y: y - dy / long * wide });
      const part = Math.min(1, long / wide);
      Object.assign(stick, long ? { x: dx / long * part, y: dy / long * part } : { x: 0, y: 0 });
    });
    const up = e => {
      if (e.pointerType === 'mouse') {
        if (this.pointer) this.pointer.down = false;
        return;
      }
      for (const [side, { id }] of Object.entries(this.sticks)) if (id === e.pointerId) delete this.sticks[side];
    };
    for (const kind of ['pointerup', 'pointercancel']) zone.addEventListener(kind, up);
    zone.addEventListener('contextmenu', e => { if (this.playing) e.preventDefault(); });
    this.stop.onclick = () => this.pause();
    this.jump.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.wish = true;
    });
    // Before anyone else hears of it, so that no key does something else during a match.
    addEventListener('keydown', e => {
      if (!this.playing || !this.shown() || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || /^F\d/.test(e.key)) return;
      // WASD are also app shortcuts. Keep them here until the result is visible.
      if (this.state === 'encore') {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (e.target.closest?.('button') && (e.key === 'Enter' || e.key === ' ') && e.target !== this.jump && e.target.matches(':focus-visible')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (directions[e.code]) this.keys.add(e.code);
      else if (e.repeat) return;
      else if (e.key === 'Escape') this.pause();
      else if (e.code === 'Space') this.wish = true;
    }, true);
    addEventListener('keyup', e => this.keys.delete(e.code), true);
    addEventListener('blur', () => this.pause());
  }

  at(e) {
    const box = this.zone.getBoundingClientRect();
    return { x: e.clientX - box.x, y: e.clientY - box.y };
  }

  finger(touch) {
    if (this.touch === touch) return;
    this.touch = touch;
    this.jump.hidden = !touch;
    this.fit();
  }

  // From the map to the picture and back, which is the same: on its side, across and down change places.
  flip({ x, y }) { return this.turned ? { x: y, y: x } : { x, y }; }
  point(at) {
    const { x, y } = this.flip(at);
    return { x: this.left + x * this.scale, y: this.top + y * this.scale };
  }

  // What your keys, mouse and thumbs ask for.
  steer() {
    const { battle, keys, sticks: { move, aim }, pointer } = this, you = battle.drones[0];
    let x = move?.x ?? 0, y = move?.y ?? 0, angle = null, fire = false;
    for (const code of keys) {
      x += directions[code][0];
      y += directions[code][1];
    }
    if (Math.hypot(x, y) < .16) x = y = 0;
    const way = this.flip({ x, y });
    if (this.touch) {
      const part = aim ? Math.hypot(aim.x, aim.y) : 0;
      if (part > .25) {
        const to = this.flip(aim);
        angle = this.help(you, Math.atan2(to.y, to.x));
        fire = part > .6;
      } else if (way.x || way.y) angle = you.angle + bend(you.angle, Math.atan2(way.y, way.x)) * .15;
    } else if (pointer) {
      const from = this.point(you), to = this.flip({ x: pointer.x - from.x, y: pointer.y - from.y + .35 * this.scale });
      angle = Math.atan2(to.y, to.x);
      fire = pointer.down;
    }
    battle.steer({ x: way.x, y: way.y, angle, fire, ...this.wish && { dash: true } });
    this.wish = false;
  }

  // A thumb is not as exact as a mouse, so it is pulled a little towards someone it nearly points at.
  help(you, angle) {
    const near = this.battle.drones.filter(each => each !== you && !each.gone && this.battle.clear(you, each))
      .map(each => bend(angle, Math.atan2(each.y - you.y, each.x - you.x))).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    return Math.abs(near) < .24 ? angle + near * .75 : angle;
  }

  // One short call beside the scores, never a stack of labels over a fight.
  announce(text, color, priority = 1) {
    if (this.callout?.until > this.time && this.callout.priority > priority) return;
    this.callout = { text, color, priority, until: this.time + 1.2 };
  }

  react(text, feeling) {
    this.comment = { text, until: this.time + 2 };
    this.onFeel(feeling);
  }

  happen(kind, { drone, by, at, cap, wall, shot, clean, kind: what }) {
    const { looks, battle } = this, yours = drone?.id === 0 || by?.id === 0, sound = (...how) => this.onSound(...how);
    const look = drone && looks[drone.id];
    if (by?.id === 0) Object.assign(this, { landed: 0, clean: clean || Boolean(cap) || kind === 'snatch' });
    if (kind === 'shot') {
      look.recoil = 0;
      sound(!yours ? 'boltFar' : { shotgun: 'blast', sniper: 'rail' }[drone.form] ?? 'bolt');
    } else if (kind === 'spark') this.splash(at, colors.white, 3, .5);
    else if (kind === 'hit') {
      Object.assign(look, { squash: 1, flash: 0 });
      this.splash(at, sides[drone.id].main, 6);
      if (yours) sound(!drone.id ? 'graze' : clean ? 'clean' : 'tick');
      if (!drone.id) this.alarm(by);
    } else if (kind === 'shove') {
      Object.assign(look, { squash: 1, flash: 0 });
      this.splash(at, colors.white, 7, .8);
      if (yours) {
        this.shake = Math.min(this.shake, .1);
        sound('bump');
      }
      if (!drone.id) this.alarm(by);
    } else if (kind === 'block') {
      this.rings.push({ at: drone, color: colors.line, age: 0, wide: 1.2 });
      if (yours) sound('block');
    } else if (kind === 'crack') {
      this.jolts.set(wall, { x: Math.sign(Math.round(shot.dx)) * .16, y: Math.sign(Math.round(shot.dy)) * .16, at: this.time });
      this.splash(shot, wall.glass ? colors.core : deck.lid, 3, .6);
    } else if (kind === 'crate') {
      this.splash(at, wall.glass ? colors.core : deck.lid, 9);
      this.splash(at, wall.glass ? colors.white : deck.board, 6);
      sound(wall.glass ? 'glass' : 'crate');
    } else if (kind === 'dash') {
      look.dashed = this.time;
      this.splash(drone, sides[drone.id].main, 5, .5);
      if (yours) sound('dash');
    } else if (kind === 'out' || kind === 'snatch') {
      const side = sides[drone.id], snatched = kind === 'snatch';
      Object.assign(look, { fell: this.time, capped: kind === 'out' && !cap });
      if (snatched) this.flights.push({ side: this.side(drone), who: by.id, from: { x: drone.x, y: drone.y }, age: 0 });
      if (!cap && !snatched) {
        // Only a knockout. It keeps its cap.
        this.splash(drone, side.main, 9);
        this.splash(drone, colors.white, 5);
        if (by.id === 0) this.announce('Body shot, no cap', colors.text, 2);
      } else {
        if (!this.still) {
          // A short spray of cap-coloured confetti along the last bolt.
          for (let i = 0; i < 10; i++) {
            this.drops.push({ x: drone.x, y: drone.y, dx: (cap?.dx ?? 0) + Math.random() * 15 - 7.5, dy: (cap?.dy ?? 0) + Math.random() * 15 - 7.5,
              age: 0, life: .35 + .22 * Math.random(), size: .13, color: i % 2 ? side.main : side.cap, confetti: true });
          }
          this.stars(drone, by.id === 0 ? 26 : yours ? 14 : 8);
          this.boom(drone, by.id === 0 ? 4.2 : 3);
        }
        // The stamp is where the cap comes off.
        if (by.id === 0) this.note(this.praise(snatched), drone, colors.gold, 2.2, 1);
      }
      if (!drone.id) this.announce(names[by.id] + (snatched ? ' snatched it!' : ' got you'), sides[by.id].main, 3);
      if (yours) {
        if (!this.still && (cap || snatched)) {
          this.hold = freeze;
          if (drone.id) this.slowed = linger;
        }
        if (!drone.id) {
          this.row = 0;
          this.alarm(by);
        }
        this.shake = 0;
        navigator.vibrate?.(drone.id ? 45 : [70, 50, 70]);
        sound(cap || snatched ? drone.id ? 'capshot' : 'capLost' : 'crash', by.id ? 1 : this.chained);
      } else sound('crash');
      if (snatched) {
        if (!by.id) sound('grab', this.row++);
        this.pressure(by);
        this.onState();
      }
      if (drone.id === 1) this.onFeel('shocked');
    } else if (kind === 'return') {
      look.born = this.time;
      this.beams.push({ x: drone.x, y: drone.y, color: this.side(drone).main, age: 0, size: 1 });
      if (yours) sound('turn');
    } else if (kind === 'deny') {
      this.splash(cap, sides[drone.id].main, 6, 1, true);
      if (!drone.id || cap.shooter === 0) {
        this.announce(!drone.id ? 'Cap saved!' : 'Denied!', sides[drone.id].main, 3);
        sound('block');
      }
    } else if (kind === 'take') {
      this.flights.push({ side: this.owner(cap), who: drone.id, from: { x: cap.x, y: cap.y }, age: 0 });
      const stolen = cap.shooter !== drone.id, caught = cap.age < landing;
      this.splash(cap, colors.gold, 5, 1.2, true);
      if (yours) {
        this.announce(stolen ? 'Steal +1' : caught ? 'Catch +1' : 'Cap +1', colors.gold, 3);
        sound('grab', this.row++);
      } else {
        if (cap.shooter === 0) this.announce(names[drone.id] + ' stole it!', sides[drone.id].main, 3);
        sound('grabFar');
      }
      if (stolen && cap.shooter === 1) this.react(yours ? 'Hey, I got that!' : names[drone.id] + ', really?', 'shocked');
      else if (stolen && drone.id === 1) this.react('Too slow!', 'pleased');
      else if (stolen && cap.shooter === 0) this.react('Sneaky ' + names[drone.id] + '!', 'draw');
      else if (drone.id === 1) this.onFeel('pleased');
      this.pressure(drone);
      this.onState();
    } else if (kind === 'appear') sound('appear');
    else if (kind === 'power') {
      if (yours) this.announce(labels[what], deck.bolts[what], 2);
      this.splash(drone, deck.bolts[what], 8, 1, true);
      if (yours) sound('power');
    } else if (kind === 'over') this.finish(battle);
  }

  finish({ winner, time, drones: [you] }) {
    const { saved } = this, won = winner === 0, seconds = secondsPlayed(time);
    this.record = won && saved.wins > 0 && seconds < saved.fastest;
    const close = this.battle.drones.some(d => d.score === goal - 1 && (won || d.id === 0));
    saved.losses = won ? 0 : saved.losses + 1;
    saved.played++;
    saved.outs += you.capshots;
    if (won) {
      saved.wins++;
      saved.fastest = saved.fastest ? Math.min(saved.fastest, seconds) : seconds;
    }
    localStorage.setItem(this.key, JSON.stringify(saved));
    this.remains = encore;
    this.last = { x: this.battle.drones[winner].x, y: this.battle.drones[winner].y };
    // Only the winner from here on.
    Object.assign(this, { notes: [], rings: [], drops: [], alarms: [], bursts: [] });
    this.stars(this.last, 44, 2);
    this.end(won ? 'You won!' : `${names[winner]} won!`, sides[winner].main, won);
    if (won) navigator.vibrate?.([60, 70, 160]);
    this.callout = null;
    if (close) this.react(won ? 'By one cap!' : 'So close!', won ? 'shocked' : 'worried');
    else if (saved.losses >= 2) this.react(saved.losses % 2 ? 'Dash for it!' : 'Try a steal!', 'draw');
    else this.react(winner === 1 ? 'Got you!' : won ? 'Nice grabs!' : names[winner] + ' wins!', winner === 1 ? 'won' : won ? 'lost' : 'shocked');
    this.go('encore');
  }

  // The texts beside the map.
  get words() {
    const { state, battle: { winner, time }, saved: { played, wins, fastest } } = this;
    const record = played ? `${wins} of ${played} won${fastest ? ` · Fastest ${clock(fastest)}` : ''}` : '';
    const how = this.touch ? 'Left thumb moves, right thumb aims and shoots' : 'WASD to move, mouse to aim and shoot, Space to dash';
    return {
      ready: ['Arena', `Shoot rivals through the middle to knock their caps off, and grab ${goal}. ${how}.`], playing: ['Arena', ''], paused: ['Paused', how], encore: [winner === 0 ? 'You won!' : `${names[winner]} won`, ''],
      over: [winner === 0 ? 'You won!' : `${names[winner]} won`, `${clock(secondsPlayed(time))}${this.record ? ', your fastest win' : ''} · ${record}`]
    }[state];
  }

  // What the scene above the results shows.
  get ending() { return { winner: this.battle.winner, scores: this.battle.drones.map(({ score }) => score) }; }

  // Your match in numbers, once it is over.
  get results() {
    const { score, capshots, fired, hits } = this.battle.drones[0];
    return [['Caps', score], ['Capshots', capshots], ['Accuracy', `${fired ? Math.round(100 * Math.min(1, hits / fired)) : 0}%`]];
  }

  // The score, for a screen reader.
  get summary() { return this.battle.drones.map(({ id, score }) => `${sides[id].name} ${score}`).join(', '); }

  tell() {
    const { battle: { drones, winner }, saved: { played, wins, fastest }, state } = this;
    return {
      arena_map: this.mapName, arena_difficulty: this.level, arena_rules: `Four drones, the person against you, Zip and Chip. First to ${goal} enemy caps. A last shot through a drone's middle, a capshot, knocks its cap off for anyone to grab. Dashing into someone's back snatches the cap at once. Recovering your own denies the point.`, arena_matches: played, arena_wins: wins, ...fastest && { arena_fastest_win: clock(fastest) },
      ...state !== 'ready' && { arena_caps: Object.fromEntries(drones.map(({ score, id }) => [['person', 'you', 'Zip', 'Chip'][id], score])) },
      ...winner !== null && { arena_last_winner: ['the person', 'you', 'Zip', 'Chip'][winner] }
    };
  }

  splash(at, color, amount, fast = 1, star = false) {
    if (this.still) return;
    for (let i = 0; i < amount; i++) {
      const angle = Math.random() * turn, speed = (2 + 6 * Math.random()) * fast;
      this.drops.push({ x: at.x, y: at.y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, size: .1 + .16 * Math.random(), age: 0, life: .25 + .4 * Math.random(), color, star });
    }
  }

  // A capshot throws gold and white stars far around, and some of them stay a moment.
  stars(at, amount, away = .3) {
    if (this.still) return;
    for (let i = 0; i < amount; i++) {
      const angle = turn * (i + Math.random()) / amount, speed = 4 + 15 * Math.random() ** 1.5;
      this.drops.push({ x: at.x + Math.cos(angle) * away, y: at.y - .4 + Math.sin(angle) * away, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, size: .12 + .24 * Math.random() ** 2, age: 0, life: .5 + .7 * Math.random(), color: i % 4 ? colors.gold : colors.white, star: true });
    }
  }

  // The words for a capshot of yours. More of them soon after each other count up, as in the big game.
  praise(snatched) {
    this.chained = this.time - this.chainedAt < chain ? this.chained + 1 : 1;
    this.chainedAt = this.time;
    return this.chained > 2 ? this.chained > 3 ? `${this.chained} CAPSHOTS!` : 'TRIPLE CAPSHOT!' : this.chained > 1 ? 'DOUBLE CAPSHOT!' : snatched ? 'SNATCHED!' : 'CAPSHOT!';
  }

  boom(at, large) { if (!this.still) this.bursts.push({ x: at.x, y: at.y, large, spin: Math.random() * turn, age: 0, life: .42 }); }

  // The first time that someone needs only one more.
  pressure({ id, score }) {
    if (score !== goal - 1 || this.called) return;
    this.called = true;
    this.cross('Match point', id ? `${names[id]} needs 1 more cap` : 'You need 1 more cap', sides[id].main);
  }

  // A ribbon across the map, on the half where you aren't. You can see through it, since the match goes on.
  cross(text, more, color, life = ribbon) {
    this.banner = { text, more, color, life, age: 0, low: this.upper(this.battle.drones[0]) };
    this.onSound('ribbon');
  }

  upper(at) { return this.flip(at).y < .5 * this.flip({ x: field.width, y: field.height }).y; }

  // It stays until the results come. If you made it, caps rain down.
  end(text, color, won) {
    this.banner = { text, more: '', color, life: 9, age: 0, low: this.upper(this.last), solid: true };
    this.rain = won && !this.still ? Array.from({ length: 46 }, (_, i) => ({ x: Math.random(), y: -.1 - .9 * Math.random(), fall: .45 + .35 * Math.random(), spin: 3 + 5 * Math.random(), size: 12 + 14 * Math.random(), side: sides[i % 4], age: 0, life: 9, cap: i % 3 === 0 })) : [];
  }

  // The edge of the map lights up on the side where it came from.
  alarm(by) {
    navigator.vibrate?.(25);
    const you = this.battle.drones[0], x = by.x - you.x, y = by.y - you.y;
    const reach = Math.min(x ? ((x > 0 ? field.width : 0) - you.x) / x : Infinity, y ? ((y > 0 ? field.height : 0) - you.y) / y : Infinity);
    if (Number.isFinite(reach)) this.alarms.push({ at: { x: you.x + x * reach, y: you.y + y * reach }, age: 0, life: .6 });
  }

  note(text, at, color, large, life, higher = 0) { this.notes.push({ text, at: { x: at.x, y: at.y }, color, large, life, higher, age: 0 }); }

  // Where the map, the scores, the sticks and Glint's face go.
  fit() {
    const { clientWidth: width, clientHeight: height } = this.zone;
    if (!width || !height) return;
    const sharp = Math.min(3, devicePixelRatio), upright = height > width, thumbs = this.touch && this.playing;
    let room;
    if (upright) {
      const head = Math.min(height * .17, 130), foot = thumbs ? Math.min(150, height * .2) : 6;
      Object.assign(this, { face: { x: width / 2 - 90, y: 4, width: 180, height: Math.max(16, head - (this.playing ? 58 : 34)) }, board: { x: 6, y: head - 28, width: width - 12, height: 28, columns: 4 } });
      room = { x: 4, y: head + 4, width: width - 8, height: height - head - foot - 8 };
      this.rest = { move: { x: Math.max(74, width * .2), y: height - 76 }, aim: { x: width - Math.max(74, width * .2), y: height - 76 } };
    } else {
      const side = Math.max(thumbs ? 150 : 128, Math.min(width * .12, 230)), scores = Math.min(130, Math.max(96, height * .34));
      Object.assign(this, { face: { x: 6, y: 6, width: side - 12, height: Math.min(side * .6, height * .3) }, board: { x: width - Math.min(side, 160) + 10, y: 58, width: Math.min(side, 160) - 20, height: scores, columns: 1 } });
      room = { x: side, y: 5, width: width - 2 * side, height: height - 10 };
      this.rest = { move: { x: side / 2, y: height - 74 }, aim: { x: width - side / 2, y: height - 74 } };
    }
    this.turned = upright;
    const across = (upright ? field.height : field.width) + 2 * rim, down = (upright ? field.width : field.height) + 2 * rim + 1.1;
    this.scale = Math.max(1, Math.min(room.width / across, room.height / down));
    this.left = room.x + (room.width - across * this.scale) / 2 + rim * this.scale;
    this.top = room.y + (room.height - down * this.scale) / 2 + (rim + 1.1) * this.scale;
    Object.assign(this, { width, height, sharp });
    for (const canvas of [this.canvas, this.floor]) Object.assign(canvas, { width: Math.round(width * sharp), height: Math.round(height * sharp) });
    for (const [name, value] of Object.entries(this.face)) this.seat.style[{ x: 'left', y: 'top' }[name] ?? name] = `${value}px`;
    // The dash button is between the sticks, or above the right one.
    this.jump.style.left = `${upright ? width / 2 : this.rest.aim.x}px`;
    this.jump.style.top = `${upright ? height - 76 : height - 172}px`;
    this.drawn = false;
    this.onPlace();
    this.draw();
  }

  step(dt, still) {
    this.still = still;
    dt = Math.min(dt, .05);
    const shown = this.shown();
    if (!shown) this.pause();
    if (this.root.style.visibility === 'hidden' || !shown && this.state !== 'encore') return;
    const held = Math.min(this.hold, dt);
    this.hold -= held;
    this.slowed = Math.max(0, this.slowed - dt);
    const world = (dt - held) * (still ? 1 : this.state === 'encore' ? finale : this.slowed ? slow : 1);
    this.time += world;
    if (this.state === 'playing' && this.count > 0) this.ready(dt);
    else if (this.state === 'playing') {
      for (this.extra += world; this.extra >= step && this.state === 'playing'; this.extra -= step) {
        this.steer();
        this.battle.tick();
      }
      this.watch();
    } else if (this.state === 'encore' && (this.remains -= dt) <= 0) {
      const { winner } = this.battle;
      this.notes = [];
      this.banner = null;
      this.go('over');
      this.onSound(winner ? 'lost' : 'won');
      this.onLook(null);
      if (!winner) this.onWin();
    }
    this.shake += dt;
    this.landed += dt;
    this.zoom += ((this.state === 'encore' && !still ? 1 : 0) - this.zoom) * (1 - Math.exp(-dt * 6));
    this.looks.forEach((each, id) => {
      const drone = this.battle.drones[id], way = this.flip({ x: drone.vx, y: drone.vy });
      each.lean += (way.x - each.lean) * (1 - Math.exp(-11 * world));
      // A dash leaves its colour behind.
      if (drone.rush && !still && world) this.ghosts.push({ x: drone.x, y: drone.y, color: this.side(drone).main, age: 0, life: .3 });
      each.squash = Math.max(0, each.squash - 4 * world);
      each.recoil += world;
      each.flash += world;
    });
    for (const drop of this.drops) {
      drop.x += drop.dx * world;
      drop.y += drop.dy * world;
      drop.dx *= Math.exp(-3 * world);
      drop.dy *= Math.exp(-3 * world);
      if (drop.confetti) {
        if (this.turned) drop.dx += 23 * world;
        else drop.dy += 23 * world;
      }
    }
    this.trails(world);
    if (this.banner && (this.banner.age += dt) > this.banner.life) this.banner = null;
    for (const list of ['drops', 'rings', 'notes', 'flights', 'ghosts', 'alarms', 'bursts', 'beams', 'rain']) {
      for (const each of this[list]) each.age += list === 'flights' || list === 'rain' ? dt : world;
      this[list] = this[list].filter(({ age, life = .5 }) => age < life);
    }
    this.draw();
  }

  // Caps in the air leave stars behind and land in a puff of dust, and whoever has little health left smokes.
  trails(world) {
    if (this.still || !world || this.state !== 'playing') return;
    for (const cap of this.battle.caps) {
      const up = cap.age / landing;
      if (up < 1 && Math.random() < 30 * world) this.drops.push({ ...this.lift(cap, 3.4 * Math.sin(Math.PI * up ** .7)), dx: 0, dy: 0, size: .13 + .1 * Math.random(), age: 0, life: .45, color: colors.gold, star: true });
      else if (up >= 1 && !this.dusty.has(cap)) {
        this.dusty.add(cap);
        for (let i = 0; i < 9; i++) this.puff(cap.x + .4 * Math.cos(i * .7), cap.y + .4 * Math.sin(i * .7), 3 * Math.cos(i * .7), 3 * Math.sin(i * .7), .22, colors.hull, .4);
      }
    }
    for (const drone of this.battle.drones) if (!drone.gone && drone.health < (drone.whole ? drone.whole / 3 : 1.01) && Math.random() < 9 * world) {
      const { x, y } = this.lift(drone, 1);
      this.puff(x + Math.random() * .6 - .3, y, 0, 0, .3, colors.gap, .7, 2);
    }
  }

  puff(x, y, dx, dy, size, color, life, rise = 0) {
    const up = this.flip({ x: 0, y: -rise });
    this.drops.push({ x, y, dx: dx + up.x, dy: dy + up.y, size, age: 0, life, color, puff: true });
  }

  // A place on the map that looks this much higher up in the picture.
  lift(at, high) {
    const { x, y } = this.flip(at);
    return this.flip({ x, y: y - high });
  }

  // Three, two, one. Nobody moves yet, so that you can find your drone.
  ready(dt) {
    this.count = Math.max(0, this.count - dt);
    const left = Math.ceil(this.count / lead), middle = { x: field.width / 2, y: field.height / 2 + (this.turned ? 0 : 3) };
    if (left < this.said) {
      this.said = left;
      this.notes = [];
      this.note(left ? String(left) : 'Go!', this.turned ? { x: middle.x + 3, y: middle.y } : middle, left ? colors.text : colors.gold, 5, left ? lead : .5);
      this.onSound(left ? 'count' : 'go');
    }
    if (!this.count) this.wish = false;
  }

  // Glint follows its own drone, and now and then yours.
  watch() {
    const { drones } = this.battle, who = drones[1].gone || Math.sin(this.time * .9) > .3 ? 0 : 1, { x, y } = this.point(drones[who]), box = this.zone.getBoundingClientRect();
    this.onLook({ x: box.x + x, y: box.y + y });
  }

  draw() {
    const { pen, sharp, battle, scale, still } = this;
    if (!scale) return;
    const shake = still ? 0 : .22 * scale * Math.max(0, 1 - this.shake / quake) ** 2;
    // For the last cap, the map comes closer around the winner, inside its own frame.
    const home = { left: this.left, top: this.top, scale }, close = this.last && this.zoom > .002 ? 1 + .7 * this.zoom : 1;
    if (close > 1) {
      const at = this.point(this.last), end = this.flip({ x: field.width, y: field.height });
      const place = (middle, from, long) => Math.max(from + long * (1 - close), Math.min(from, from + long / 2 - (middle - from) * close));
      Object.assign(this, { scale: scale * close, left: place(at.x, home.left, end.x * scale), top: place(at.y, home.top, end.y * scale), drawn: false });
    }
    this.stage(home);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const x = shake * Math.sin(this.shake * 95), y = shake * Math.cos(this.shake * 80);
    pen.drawImage(this.floor, x * sharp, y * sharp);
    pen.save();
    if (close > 1) this.frame(home);
    pen.setTransform(sharp * this.scale, 0, 0, sharp * this.scale, (this.left + x) * sharp, (this.top + y) * sharp);
    pen.lineCap = pen.lineJoin = 'round';
    this.pad();
    for (const wall of battle.walls) if (wall.hits) this.crate(wall);
    for (const each of this.alarms) this.warn(each);
    for (const { x, y, color, age, life } of this.ghosts) {
      const at = this.flip({ x, y });
      this.tint(at.x, at.y - .35, .85 * (1 - age / life), color, .5);
    }
    // A little between two steps, so that everything glides on fast screens too.
    const part = this.state === 'playing' ? this.extra / step : 1, between = each => this.flip({ x: each.before.x + (each.x - each.before.x) * part, y: each.before.y + (each.y - each.before.y) * part });
    for (const each of this.beams) this.arrival(each);
    for (const cap of battle.caps) this.floorCap(cap);
    for (const each of this.bursts) this.blast(each);
    const order = battle.drones.map(drone => ({ drone, at: between(drone) })).sort((a, b) => a.at.y - b.at.y);
    const you = this.battle.drones[0];
    this.back = Boolean(!you.gone && !you.cool && this.battle.back(you));
    this.jump.classList.toggle('open', this.back);
    for (const { drone, at } of order) if (!drone.gone) this.under(drone, at);
    for (const shot of battle.bolts) this.shot(shot, between(shot));
    for (const { drone, at } of order) this.drone(drone, at);
    for (const { at, color, age, wide: far } of this.rings) {
      const { x, y } = this.flip(at), grown = age / .5;
      // A wave in the floor that fades, without a line around it.
      this.tint(x, y, .7 + far * (1 - (1 - grown) ** 3), color, .5 * (1 - grown) ** 1.5);
    }
    for (const drop of this.drops) {
      const { x, y } = this.flip(drop), small = drop.size * (1 - (drop.age / drop.life) ** 2);
      pen.fillStyle = drop.color;
      if (drop.star) this.sparkle(x, y, 2.2 * small, drop.age * 4);
      else if (drop.puff) this.tint(x, y, drop.size * (1 + 1.4 * drop.age / drop.life), drop.color, .5 * (1 - drop.age / drop.life));
      else if (drop.confetti) {
        pen.save();
        pen.translate(x, y);
        pen.rotate(drop.age * 16 + drop.dx);
        pen.fillRect(-small, -small / 2, small * 2, small);
        pen.restore();
      } else this.circle(x, y, small);
    }
    if (this.state === 'encore' && !still) this.spot();
    this.sight(order.find(({ drone }) => !drone.id));
    for (const each of this.notes) this.say(each);
    pen.restore();
    if (close > 1) Object.assign(this, home, { drawn: false });
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    if (this.banner) this.sash(this.banner);
    for (const each of this.rain) this.pour(each);
    this.scores();
    if (this.playing) this.messages();
    for (const each of this.flights) this.flight(each);
    if (this.touch && this.state === 'playing') for (const side of ['move', 'aim']) this.stick(side);
  }

  // Behind whoever lost its cap: gold with white inside, there at once and gone soon.
  blast({ x: a, y: b, large, spin, age, life }) {
    const { pen } = this, { x, y } = this.flip({ x: a, y: b }), part = age / life, size = large * (part < .2 ? .6 + 2 * part : 1 - ((part - .2) / .8) ** 2);
    pen.fillStyle = colors.gold;
    this.burst(x, y - .4, size, 12, spin);
    pen.fillStyle = colors.white;
    this.burst(x, y - .4, size * .62 * (1 - part), 10, spin + .3);
  }

  // Whoever comes in does so in a column of light.
  arrival({ x: a, y: b, color, age, size }) {
    const { pen } = this, { x, y } = this.flip({ x: a, y: b }), part = age / .5, wide = 1.1 * size * (1 - part) ** 2;
    if (this.still) return;
    pen.globalAlpha = .55;
    this.box(x - wide, y - 7 * size, 2 * wide, 7.6 * size, wide * .5, color);
    this.box(x - wide * .5, y - 7 * size, wide, 7.6 * size, wide * .4, colors.white);
    pen.globalAlpha = 1;
  }

  // At the end the light is on the winner.
  spot() {
    const { pen } = this, { x, y } = this.flip(this.last), end = this.flip({ x: field.width, y: field.height });
    pen.globalAlpha = .55 * this.zoom;
    pen.fillStyle = colors.screen;
    pen.beginPath();
    pen.rect(-rim, -rim, end.x + 2 * rim, end.y + 2 * rim);
    pen.arc(x, y - .4, 3.4 + 5 * (1 - this.zoom), 0, turn, true);
    pen.fill();
    pen.globalAlpha = 1;
  }

  // Big words on a slanted ribbon. It comes in from the left and leaves to the right.
  sash({ text, more, color, life, age, low, solid }) {
    const { pen, scale, still } = this, end = this.flip({ x: field.width, y: field.height }), wide = (end.x + .84) * scale, high = Math.min(3.4 * scale, wide * .17) * (solid ? 1 : .8), left = this.left - .42 * scale;
    const come = still ? 1 : 1 - (1 - Math.min(1, age / .28)) ** 3, go = still ? 0 : Math.max(0, (age - life + .25) / .25) ** 2, y = this.top + end.y * scale * (solid ? low ? .84 : .16 : low ? .75 : .25) - high / 2;
    pen.save();
    pen.beginPath();
    pen.roundRect(left, this.top - .42 * scale, wide, (end.y + .84) * scale, 1.35 * scale);
    pen.clip();
    const lean = high * .35, from = left - lean + (wide + 2 * lean) * go, to = left - lean + (wide + 2 * lean) * come;
    for (const [grow, paint] of [[high * .14, color], [0, colors.screen]]) {
      pen.fillStyle = paint;
      pen.globalAlpha = solid ? 1 : .55;
      pen.beginPath();
      pen.moveTo(from + lean, y - grow);
      pen.lineTo(to + lean, y - grow);
      pen.lineTo(to - lean, y + high + grow);
      pen.lineTo(from - lean, y + high + grow);
      pen.fill();
    }
    pen.globalAlpha = 1;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    // The words come a little later, and drift slowly while they stay.
    const middle = left + wide / 2 + (still ? 0 : -wide * .5 * (1 - Math.min(1, age / .4)) ** 3 + wide * .02 * Math.min(age, 2) + wide * go);
    pen.fillStyle = color;
    pen.font = `700 ${high * (more ? .56 : .76)}px "Barlow Condensed", Barlow, sans-serif`;
    pen.fillText(text, middle, y + high * (more ? .36 : .53), wide * .9);
    if (more) {
      pen.fillStyle = colors.text;
      pen.font = `600 ${high * .23}px Barlow, sans-serif`;
      pen.fillText(more, middle, y + high * .78, wide * .9);
    }
    pen.restore();
  }

  // Caps and confetti over the whole window.
  pour({ x, y, fall, spin, size, side, age, cap }) {
    const { pen, width, height } = this, down = (y + fall * age) * height, across = x * width + 14 * Math.sin(age * spin * .6);
    if (down < -size || down > height + size) return;
    if (cap) return this.cap(across, down, size * 1.3, side, -1, age * spin * .5);
    pen.save();
    pen.translate(across, down);
    pen.rotate(age * spin);
    this.box(-size * .3, -size * .16 * Math.cos(age * spin), size * .6, size * .32 * Math.cos(age * spin) || .1, 0, side.main);
    pen.restore();
  }

  // Nothing outside the deck's place, for when it comes closer.
  frame({ left, top, scale }) {
    const { pen, sharp } = this, { x, y } = this.flip({ x: field.width, y: field.height });
    pen.setTransform(sharp * scale, 0, 0, sharp * scale, left * sharp, top * sharp);
    pen.beginPath();
    pen.roundRect(-.22, -.22, x + .44, y + .44, 1.2);
    pen.clip();
  }

  // The part of the edge that a hit came from.
  warn({ at, age, life }) {
    const { pen } = this, { x, y } = this.flip(at), { x: across, y: down } = this.flip({ x: field.width, y: field.height }), left = 1 - (age / life) ** 2;
    pen.save();
    pen.beginPath();
    pen.arc(x, y, 5.5 * left, 0, turn);
    pen.clip();
    pen.beginPath();
    pen.roundRect(-rim, -rim, across + 2 * rim, down + 2 * rim, 1.7);
    pen.roundRect(-.12, -.12, across + .24, down + .24, 1.1);
    pen.fillStyle = colors.danger;
    pen.fill('evenodd');
    pen.restore();
  }

  // It jumps a little away from every shot, and cracks more.
  crate(wall) {
    const { pen } = this, jolt = this.jolts.get(wall), age = jolt ? (this.time - jolt.at) / .2 : 1, part = age < 1 && !this.still ? Math.sin(Math.PI * age) : 0;
    const { x, y } = this.flip({ x: wall.x + (jolt?.x ?? 0) * part, y: wall.y + (jolt?.y ?? 0) * part }), { x: width, y: height } = this.flip({ x: wall.width, y: wall.height });
    this.box(x + .22, y + .3, width, height, .3, deck.shade);
    if (wall.glass) {
      this.box(x, y, width, height, .1, '#b8d3e0');
      this.box(x + .1, y + .1, width - .2, height - .24, .07, '#6594ac');
      pen.save();
      pen.translate(x + width / 2, y + height / 2);
      pen.lineWidth = .09;
      pen.strokeStyle = colors.white;
      pen.stroke(new Path2D('M-.4.34L.05-.4M-.12.34L.33-.4'));
      if (wall.hits === 1) {
        pen.strokeStyle = deck.shade;
        pen.stroke(new Path2D('M-.6-.52L0 .1L.6-.5M0 .1L-.24.66'));
      }
      pen.restore();
      return;
    }
    this.box(x + .05, y + .05, width - .1, height - .1, .22, deck.board);
    this.box(x + .05, y + .05, width - .1, height - .42, .22, deck.crate);
    this.box(x + .22, y + .2, width - .44, height - .74, .12, deck.lid);
    pen.strokeStyle = deck.board;
    pen.lineWidth = .1;
    for (const [a, b, c, d] of [[.3, .25, .7, .75], [1.2, .2, .8, .6], [.35, 1.05, .8, .7]].slice(0, 4 - wall.hits)) {
      pen.beginPath();
      pen.moveTo(x + a, y + b);
      pen.lineTo(x + (a + c) / 2 + .1, y + (b + d) / 2 - .06);
      pen.lineTo(x + c, y + d);
      pen.stroke();
    }
  }

  // A spot of colour on the floor.
  tint(x, y, radius, color, share) {
    const { pen } = this;
    pen.globalAlpha = share;
    pen.fillStyle = color;
    this.circle(x, y, radius);
    pen.globalAlpha = 1;
  }

  // What stays: space, the deck and its containers. They are drawn only once.
  stage(home) {
    if (this.drawn) return;
    this.drawn = true;
    const { sharp, scale } = this, front = this.pen, pen = this.floor.getContext('2d');
    this.pen = pen;
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.clearRect(0, 0, this.width, this.height);
    pen.fillStyle = colors.star;
    const { face } = this;
    for (let i = 1; i < 90; i++) {
      const x = this.width * (i * .618 % 1), y = this.height * (i * .7549 % 1);
      // Not in Glint's face.
      if (x < face.x || y < face.y || x > face.x + face.width || y > face.y + face.height) this.circle(x, y, .5 + .8 * (i * .37 % 1));
    }
    pen.save();
    pen.setTransform(sharp * home.scale, 0, 0, sharp * home.scale, home.left * sharp, home.top * sharp);
    const { x: across, y: down } = this.flip({ x: field.width, y: field.height });
    // Shared boundary field around each arena.
    this.box(-rim, -rim, across + 2 * rim, down + 2 * rim, 1.7, colors.hull);
    this.box(-.42, -.42, across + .84, down + .84, 1.35, scenery[this.map].edge);
    if (home.scale !== scale) this.frame(home);
    pen.setTransform(sharp * scale, 0, 0, sharp * scale, this.left * sharp, this.top * sharp);
    terrain(this, this.map, this.turned);
    pen.restore();
    this.pen = front;
  }

  // The middle, where the power-ups come. The ring fills until the next one.
  pad() {
    const { pen, battle: { power, next } } = this, { x, y } = this.flip({ x: field.width / 2, y: field.height / 2 });
    pen.lineWidth = .14;
    pen.strokeStyle = deck.shade;
    this.circle(x, y, 1.15, true);
    if (!power) {
      pen.strokeStyle = colors.line;
      pen.beginPath();
      pen.arc(x, y, 1.15, -turn / 4, -turn / 4 + turn * Math.max(0, 1 - next / every));
      pen.stroke();
      return;
    }
    const age = this.battle.time - power.since, grown = this.still || age > .5 ? 1 : 1 - Math.cos(age * 14) * (1 - age / .5), bob = this.still ? 0 : .1 * Math.sin(this.time * 4);
    pen.fillStyle = deck.shade;
    this.circle(x, y, .8);
    this.badge(power.kind, x, y - .15 + bob, .9 * Math.max(0, grown));
  }

  badge(kind, x, y, radius) {
    const { pen } = this;
    pen.fillStyle = deck.bolts[kind];
    this.circle(x, y, radius);
    pen.save();
    pen.translate(x, y);
    pen.scale(radius * 1.15, radius * 1.15);
    pen.fillStyle = colors.screen;
    pen.fill(marks[kind]);
    pen.restore();
  }

  // Gold for a point, blue for a denial. The last three seconds count down.
  floorCap(cap) {
    const { pen, still, time } = this, { x, y } = this.flip(cap), up = Math.max(0, 1 - cap.age / landing), high = still ? 0 : 3.4 * Math.sin(Math.PI * Math.min(1, cap.age / landing) ** .7) + (up ? 0 : .1 * Math.sin(time * 5));
    pen.fillStyle = deck.shade;
    pen.beginPath();
    pen.ellipse(x, y + .3, .75, .35, 0, 0, turn);
    pen.fill();
    const color = cap.owner === 0 ? sides[0].main : colors.gold;
    if (cap.age >= catchTime) {
      this.tint(x, y, 1.15 + (still ? 0 : .1 * Math.sin(time * 5)), color, .38);
      const left = lifetime + landing - cap.age;
      if (left < 3) {
        pen.strokeStyle = color;
        pen.lineWidth = .12;
        pen.beginPath();
        pen.arc(x, y, 1.18, -turn / 4, (left / 3 - .25) * turn);
        pen.stroke();
      }
      if (!still && cap.age < catchTime + .3) {
        pen.fillStyle = color;
        this.sparkle(x + .6, y - high - .45, .55);
      }
    }
    this.cap(x, y - high, 1.55, this.owner(cap), -1, still ? 0 : up * up * 13);
  }

  // On the floor under a drone: its shadow, and around yours the shots you have left and your dash.
  under(drone, { x, y }) {
    const { pen } = this;
    pen.fillStyle = deck.shade;
    pen.beginPath();
    pen.ellipse(x + .1, y + .75, .8, .38, 0, 0, turn);
    pen.fill();
    // It stands in a spot of light while nothing can hurt it, and in a cyan one with a shield.
    if (drone.shield) this.tint(x, y - .5, 1.25 + .2 * drone.shield, colors.line, .45);
    if (drone.safe && (this.still || Math.sin(this.time * 18) > -.3 || drone.safe > .6)) this.tint(x, y - .5, 1.5, colors.white, .32);
    if (drone.id) return;
    // At the start, this is the one to look for.
    if (this.count > 0) this.tint(x, y - .3, 2.3 + (this.still ? 0 : .35 * Math.sin(this.time * 9)), sides[0].main, .4);
    const magazine = forms[drone.form].shots, share = drone.load ? 1 - drone.load / loading : 1, left = drone.load ? magazine * share : drone.ammo, piece = turn / magazine, gap = Math.min(.1, piece / 6);
    pen.lineWidth = .17;
    for (let i = 0; i < magazine; i++) {
      pen.strokeStyle = i < left ? drone.load ? colors.gap : sides[0].main : deck.shade;
      pen.beginPath();
      pen.arc(x, y, 1.5, -turn / 4 + piece * i + gap, -turn / 4 + piece * (i + 1) - gap);
      pen.stroke();
    }
    // Gold when a dash would snatch a cap.
    const back = this.back;
    pen.lineWidth = back ? .2 : .1;
    pen.strokeStyle = back ? colors.gold : drone.cool ? colors.gap : colors.line;
    pen.beginPath();
    pen.arc(x, y, 1.78, turn / 4, turn / 4 + turn * (1 - drone.cool / cooling));
    pen.stroke();
  }

  // A bolt with a tail, in the colour of who fired it.
  shot(shot, { x, y }) {
    const { pen } = this, way = this.flip({ x: shot.dx, y: shot.dy }), { speed, damage } = forms[shot.form], long = Math.min(damage < 1 ? .9 : damage > 1 ? 4 : 1.5, shot.age * speed) / speed;
    for (const [width, color, tail] of [[damage < 1 ? .3 : .42, this.side(this.battle.drones[shot.owner]).main, 1], [.17, colors.white, .6]]) {
      pen.strokeStyle = color;
      pen.lineWidth = width;
      pen.beginPath();
      pen.moveTo(x - way.x * long * tail, y - way.y * long * tail - .35);
      pen.lineTo(x, y - .35);
      pen.stroke();
    }
  }

  drone(drone, { x, y }) {
    const { pen, still, time } = this, { id, gone } = drone, side = this.side(drone), look = this.looks[id], down = gone ? (time - look.fell) / .5 : 0;
    if (gone && (still || down > 1)) return;
    const since = Math.min(1, (time - look.born) / .4), grown = still || since === 1 ? 1 : Math.max(.02, 1 - Math.cos(since * 7) * (1 - since));
    const toward = this.flip({ x: Math.cos(drone.angle), y: Math.sin(drone.angle) }), way = this.flip({ x: drone.vx, y: drone.vy }), wide = still ? 0 : look.squash * Math.sin(look.squash * 9) * .2;
    // The eyes follow the gun softly.
    look.look += (Math.max(-1, Math.min(1, toward.x * 1.6)) - look.look) * (still ? 1 : .2);
    const angle = Math.atan2(toward.y, toward.x), kick = look.recoil < .1 && !still ? .12 : 0, high = y - .35 + (still ? 0 : .07 * Math.sin(time * 5 + 2 * id));
    const gun = () => {
      pen.save();
      pen.translate(x + toward.x * (.75 - kick), high + .3 + toward.y * (.6 - kick));
      pen.rotate(angle);
      // Never upside down.
      pen.scale(size * 1.25 * grown, size * 1.25 * grown * (toward.x < 0 ? -1 : 1));
      this.gun(drone.load ? 1 - drone.load / loading : drone.ammo / forms[drone.form].shots, drone.form);
      if (look.recoil < .06) {
        const far = { shotgun: .15, sniper: .29, machine: .19 }[drone.form] ?? .13;
        pen.fillStyle = side.main;
        this.burst(far, 0, .085, 7, id + look.recoil * 20);
        pen.fillStyle = colors.white;
        this.burst(far, 0, .05, 6, id);
      }
      pen.restore();
    };
    // Behind the drone when it points away from you.
    if (!gone && toward.y < -.2) gun();
    pen.save();
    pen.translate(x, high);
    if (gone) pen.rotate(down * down * 2.4);
    const large = size * grown * (gone ? 1 - down ** 3 : 1);
    pen.scale(large * (1 + wide), large * (1 - wide));
    if (!gone) pen.rotate(.045 * look.lean);
    // Long along the dash.
    const rush = still || gone ? 0 : Math.max(0, 1 - (time - (look.dashed ?? -9)) / .24);
    if (rush && (way.x || way.y)) {
      const along = Math.atan2(way.y, way.x);
      pen.rotate(along);
      pen.scale(1 + .4 * rush, 1 - .25 * rush);
      pen.rotate(-along);
    }
    this.body(look.flash < .07 ? { ...side, main: colors.white, cap: colors.white, dark: colors.hull } : side, {
      look: look.look, move: Math.max(-1, Math.min(1, way.x / 7.5)), blink: !still && (time + 1.7 * id) % 3.1 < .12, eyes: gone ? 'tiny' : drone.health <= 1 ? 'wide' : '', flicker: still ? 0 : Math.sin(time * 40 + id), cap: !gone || look.capped
    });
    pen.restore();
    if (gone) return;
    if (toward.y >= -.2) gun();
    // Its health, and what it has picked up.
    const top = high - 2.35;
    for (let i = 0; i < full; i++) {
      const part = Math.max(0, Math.min(1, drone.health - i));
      this.box(x - .98 + i * .68, top, .6, .26, .13, deck.shade);
      if (part > .05) this.box(x - .98 + i * .68, top, Math.max(.26, .6 * part), .26, .13, side.main);
    }
    const boosts = [drone.form, drone.shield && 'shield'].filter(name => marks[name]);
    boosts.forEach((name, i) => this.badge(name, x + (i - (boosts.length - 1) / 2) * 1, top - .55, .42));
  }

  // Where you aim: a crosshair at the mouse, or dots ahead of you for a thumb.
  sight({ drone, at }) {
    if (this.state !== 'playing' || drone.gone) return;
    // It snaps together when a shot of yours lands, in gold when it went through the middle.
    const { pen } = this, hit = this.landed < .16, near = hit ? .24 : .42;
    pen.strokeStyle = pen.fillStyle = hit && this.clean ? colors.gold : colors.white;
    if (this.touch) {
      if (!this.sticks.aim) return;
      const way = this.flip({ x: Math.cos(drone.angle), y: Math.sin(drone.angle) });
      for (let i = 0; i < 4; i++) this.circle(at.x + way.x * (2.4 + i * .9), at.y - .35 + way.y * (2.4 + i * .9), .13 - .015 * i + (hit ? .06 : 0));
      return;
    }
    if (!this.pointer) return;
    const x = (this.pointer.x - this.left) / this.scale, y = (this.pointer.y - this.top) / this.scale;
    pen.lineWidth = hit ? .2 : .15;
    this.circle(x, y, .11);
    pen.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      pen.moveTo(x + dx * near, y + dy * near);
      pen.lineTo(x + dx * (near + .4), y + dy * (near + .4));
    }
    pen.stroke();
  }

  // Words that pop up on the map and stay inside it.
  say({ text, at, color, large, life, higher, age }) {
    const { pen, still } = this, place = this.flip(at), end = this.flip({ x: field.width, y: field.height }), grow = still ? 1 : age < .35 ? 1 - Math.cos(age * 20) * (1 - age / .35) ** 2 : 1, leave = still ? 1 : 1 - Math.max(0, (age - life + .18) / .18) ** 2;
    pen.save();
    pen.font = `700 ${large}px "Barlow Condensed", Barlow, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    // Above the drone, or below it at the top of the map.
    const half = pen.measureText(text).width / 2, over = place.y - 2.9 - higher, high = over < large * .6 ? place.y + 2.2 + higher + large / 2 : over;
    pen.translate(Math.max(half + .3, Math.min(end.x - half - .3, place.x)), high - .6 * Math.min(1, age * 3));
    pen.scale(Math.max(0, grow * leave), Math.max(0, grow * leave));
    pen.fillStyle = color;
    pen.fillText(text, 0, 0);
    pen.restore();
  }

  // It stays for as long as somebody needs only one more.
  get matchPoint() {
    const close = this.state === 'playing' ? this.battle.drones.filter(({ score }) => score === goal - 1) : [];
    if (!close.length) return null;
    const [{ id }] = close;
    return close.length > 1 ? { text: 'Match point', color: colors.text } : { text: id ? `${names[id]} needs 1 more cap` : 'You need 1 more cap', color: sides[id].main };
  }

  messages() {
    const { pen, board, face, turned, comment } = this, callout = this.callout?.until > this.time ? this.callout : this.matchPoint;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    const middle = this.width / 2;
    if (comment?.until > this.time) {
      pen.font = '600 15px Barlow, sans-serif';
      pen.fillStyle = colors.text;
      pen.fillText(comment.text, turned ? middle / 2 : face.x + face.width / 2,
        turned ? board.y - 14 : face.height + 25, turned ? middle - 8 : face.width);
    }
    if (callout) {
      pen.font = '700 19px "Barlow Condensed", Barlow, sans-serif';
      pen.fillStyle = callout.color;
      // The dash button sits just below the scores on a landscape phone.
      if (turned) pen.fillText(callout.text, middle * 1.5, board.y - 14, middle - 8);
      else if (this.touch) pen.fillText(callout.text, face.x + face.width / 2, face.height + 48, face.width);
      else pen.fillText(callout.text, board.x + board.width / 2, board.y + board.height + 15, board.width);
    }
  }

  cell(id) {
    const { x, y, width, height, columns } = this.board, rows = 4 / columns;
    return { x: x + width / columns * (id % columns), y: y + height / rows * (Math.floor(id / columns) + .5), width: width / columns };
  }

  scores() {
    const { pen, battle: { drones } } = this, most = Math.max(...drones.map(({ score }) => score));
    pen.textBaseline = 'middle';
    for (const { id, score } of drones) {
      const { x, y, width } = this.cell(id), coming = this.flights.filter(({ who }) => who === id).length, narrow = width < 84;
      this.cap(x + 14, y + 1, 25, sides[id]);
      pen.fillStyle = sides[id].main;
      pen.textAlign = 'left';
      pen.font = `600 ${narrow ? 12 : 14}px Barlow, sans-serif`;
      pen.fillText(names[id], x + 30, y + 1);
      pen.fillStyle = score && score === most ? colors.gold : colors.text;
      pen.textAlign = 'right';
      pen.font = '700 21px "Barlow Condensed", Barlow, sans-serif';
      pen.fillText(score - coming, x + width - (narrow ? 6 : 10), y + 1);
    }
  }

  // A cap you have picked up flies to the score.
  flight({ side, who, from, age }) {
    const part = this.still ? 1 : Math.min(1, age / .5), over = part * part * (3 - 2 * part), a = this.point(from), b = this.cell(who);
    this.cap(a.x + (b.x + 14 - a.x) * over, a.y + (b.y - a.y) * over - 40 * Math.sin(Math.PI * part), 1.55 * this.scale + (25 - 1.55 * this.scale) * over, side, -1, turn * part);
  }

  stick(side) {
    const { pen } = this, held = this.sticks[side], from = held?.from ?? this.rest[side], x = from.x + (held?.x ?? 0) * wide, y = from.y + (held?.y ?? 0) * wide, firing = side === 'aim' && held && Math.hypot(held.x, held.y) > .6;
    pen.fillStyle = '#18212f';
    this.circle(from.x, from.y, wide + 6);
    pen.fillStyle = firing ? colors.gold : held ? sides[0].main : deck.front;
    this.circle(x, y, 23);
    pen.fillStyle = pen.strokeStyle = held ? colors.screen : colors.hull;
    if (side === 'move') for (let i = 0; i < 4; i++) {
      pen.save();
      pen.translate(x, y);
      pen.rotate(turn * i / 4);
      pen.beginPath();
      pen.moveTo(15, 0);
      pen.lineTo(9, -5);
      pen.lineTo(9, 5);
      pen.fill();
      pen.restore();
    } else {
      pen.lineWidth = 2.5;
      this.circle(x, y, 7, true);
      this.circle(x, y, 2);
    }
  }
}
