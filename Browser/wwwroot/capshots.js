import { Arena, goal, spot } from './arena.js';
import { BattleView } from './battle-view.js';
import { Hero } from './hero.js';
import { OutbreakView } from './outbreak-view.js';
import { Painter, colors, pick, sides } from './paint.js';

// The Capshots page has three games, after the 3D shooter Capshots. In the Duel, which is in here, you meet Glint on a round
// platform in space. The Arena, in battle-view.js, is a battle between four, and Outbreak, in outbreak-view.js, is you against waves of infected. This also chooses between them.
// arena.js has the rules. This draws them flat, with the drones, caps and Orbit map of the real game.
const key = 'glint-capshots', soundKey = 'glint-capshots-sound', modeKey = 'glint-capshots-mode';
const turn = 2 * Math.PI, slow = .22, encore = 1.8;  // The winner shot plays slower, for this many seconds.
const view = 1.45, flying = 1.1, large = 1.35;  // How far from the middle you can see, how long a cap flies, and how large the drones are.
const streak = .22, freeze = .09, quake = .3, stamped = .85;  // Seconds that a shot shows, the picture holds and shakes, and the stamp stays.
const lines = {
  start: ['Come get my cap!', 'Hold on to your cap!', 'Caps on? Go!'],
  hurt: ['Hey, my cap!', 'Give it back!', 'My favourite cap!', 'Nice capshot!'],
  scored: ['Yoink! Your cap', 'Capshot!', 'It suits me better'],
  loose: ['Whoa, it’s slipping!', 'Not my cap!', 'That was close'],
  loosened: ['Your cap is loose!', 'One more and it’s mine'],
  last: ['Match point!', 'One cap to go!']
};
export class Capshots extends Painter {
  state = 'ready';  // ready, playing, paused, encore or over
  drops = [];
  caps = [];  // Those that are flying.
  bursts = [];
  rain = [];  // Confetti for a round you won.
  stamp = 9;  // Seconds since the last capshot.
  rings = [];
  shots = [];  // The streaks of those just fired.
  hold = 0;
  wobble = { size: 0, speed: 0, angle: 0 };
  zoom = 0;
  time = 0;

  // onFeel tells how Glint takes it, onLook where it looks, and onSound what there is to hear.
  constructor(root, { shown, onFeel, onLook, onSound, onWin, onPlace, onHint }) {
    super();
    Object.assign(this, { root, shown, onFeel, onLook, onSound, onWin, onHint });
    const find = name => root.querySelector(name);
    Object.assign(this, { seat: find('.seat'), button: find('.arena'), canvas: find('.arena canvas'), line: find('p'), more: find('small'), loud: find('.loud'), start: find('.play'), results: find('.tally'), hero: new Hero(find('.hero')), modes: [...root.querySelectorAll('.modes button')] });
    this.pen = this.canvas.getContext('2d');
    try { this.saved = JSON.parse(localStorage.getItem(key)); } catch { /* A first round, then. */ }
    const count = value => Number.isInteger(value) && value > 0 ? value : 0;
    this.saved = { streak: count(this.saved?.streak), best: count(this.saved?.best) };
    this.arena = this.fresh();
    // During a round every press counts at once. Otherwise it is a tap, so that a swipe can begin here.
    this.button.addEventListener('pointerdown', e => {
      this.pressed = this.state === 'playing' || this.state === 'encore';
      if (this.state === 'playing' && e.isPrimary && e.button === 0) this.arena.act(0);
    });
    this.button.onclick = () => {
      if (!this.pressed) this.begin();
      this.pressed = false;
    };
    document.addEventListener('keydown', e => {
      if (e.key !== ' ' && e.key !== 'Enter' || !shown() || this.big?.playing || e.target.closest('input, a, button:not(.arena, #pages button)')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (this.big) this.big.begin();
      else if (this.state === 'playing') this.arena.act(0);
      else this.begin();
    });
    this.loud.onclick = () => {
      localStorage.setItem(soundKey, this.audible ? 'off' : 'on');
      this.tellAll();
    };
    const view = (View, mode) => new View(root, {
      shown: () => this.mode === mode && shown(), seat: this.seat, onFeel, onLook, onWin, onPlace, onState: () => this.views && this.tellAll(),
      onSound: (...what) => { if (this.audible) onSound(...what); }
    });
    this.views = { arena: view(BattleView, 'arena'), outbreak: view(OutbreakView, 'outbreak') };
    this.start.onclick = () => this.big.begin();
    for (const button of this.modes) button.onclick = () => this.choose(button.dataset.mode);
    const last = localStorage.getItem(modeKey);
    this.choose(Object.hasOwn(this.views, last) ? last : 'duel', false);
    new ResizeObserver(() => this.fit()).observe(this.button);
    this.fit();
  }

  // The Arena or Outbreak, if one of them is open. They fill the page.
  get big() { return this.views[this.mode]; }

  // The other games wait where you left them.
  choose(mode, save = true) {
    if (this.mode === mode || this.playing) return;
    this.mode = mode;
    if (save) localStorage.setItem(modeKey, mode);
    const { big } = this;
    this.root.classList.toggle('battle', Boolean(big));
    this.button.hidden = Boolean(big);
    for (const each of Object.values(this.views)) each.zone.hidden = each !== big;
    if (big) big.fit();
    else {
      this.seat.removeAttribute('style');
      this.fit();
    }
    this.views.arena.onPlace();
    this.tellAll();
    this.onHint();
  }

  get playing() { return this.big ? this.big.playing : this.state === 'playing' || this.state === 'encore'; }
  get hint() {
    return {
      duel: 'You have the blue cap · Get ready on cyan, tap on gold', arena: 'Blue is you · Catch any rival’s cap to score · Recover yours to deny',
      outbreak: 'Blue is you · Get off the coloured floor · Dash into a back to snatch a cap'
    }[this.mode];
  }
  get audible() { return localStorage.getItem(soundKey) !== 'off'; }

  // Glint gets better for every round you win in a row.
  fresh() { return new Arena({ skill: 1 - .8 ** this.saved.streak, onEvent: (...event) => this.happen(...event) }); }

  begin() {
    if (this.playing) return;
    if (this.state !== 'paused') {
      this.arena = this.fresh();
      this.drops = [];
      this.rings = [];
      this.shots = [];
      this.caps = [];
      this.bursts = [];
      this.rain = [];
      this.stamp = 9;
      this.quip = pick(lines.start);
      this.onFeel('ready');
    }
    this.go('playing');
  }

  go(state) {
    this.state = state;
    // A press on the platform belongs to the round, not to the pages.
    this.button.classList.toggle('mine', this.playing);
    this.tellAll();
  }

  happen(kind, who, at) {
    const { arena } = this, sound = name => { if (this.audible) this.onSound(name); };
    const drone = arena.drones[who];
    if (kind === 'shot' || kind === 'turn' || kind === 'bump') {
      for (const each of kind === 'bump' ? arena.drones : [drone]) each.squash = 1;
      if (kind === 'shot') this.shots.push({ who, angle: drone.angle, age: 0 });
      sound(kind === 'shot' && who ? 'shotBack' : kind);
    } else if (kind === 'charge') {
      sound(kind);
    } else if (kind === 'return') {
      drone.born = this.time;
    } else if (kind === 'dodge') {
      this.quip = 'Perfect dodge!';
      this.onFeel('shocked');
      this.splash(at, colors.line, 8, true);
      if (!this.still) this.rings.push({ at, color: colors.line, age: 0 });
      sound('dodge');
    } else if (kind === 'graze') {
      const hurt = arena.drones[1 - who];
      hurt.squash = 1;
      this.splash(at, sides[who].main, 6);
      this.quip = pick(who ? lines.loosened : lines.loose);
      sound('graze');
    } else if (kind === 'capshot') {
      const loser = sides[1 - who];
      // The cap flies, with gold stars and confetti in its colours.
      this.splash(at, loser.cap, 8);
      this.splash(at, loser.dark, 5);
      this.splash(at, colors.white, 5);
      this.splash(at, colors.gold, 20, true);
      this.splash(at, colors.white, 6, true);
      this.caps.push({ at: { x: at.x, y: at.y - .2 * large }, who, slot: arena.score[who] - 1, age: 0 });
      if (!this.still) this.bursts.push({ at, spin: Math.random() * turn, age: 0 });
      this.stamp = 0;
      this.hold = this.still ? 0 : freeze;
      navigator.vibrate?.(arena.winner === null ? 45 : [60, 70, 160]);
      arena.drones[1 - who].fell = this.time;
      Object.assign(this.wobble, { speed: this.wobble.speed + .9, angle: Math.atan2(at.y, at.x) });
      this.last = at;
      sound(who ? 'capLost' : 'capshot');
      if (arena.winner !== null) return this.finish(who);
      this.quip = arena.score.every(n => n === goal - 1) ? 'Next cap wins!' :
        pick(arena.score[who] === goal - 1 ? lines.last : who ? lines.scored : lines.hurt);
      this.onFeel(who ? 'pleased' : 'shocked');
    }
    this.tellAll();
  }

  finish(who) {
    const { saved } = this;
    saved.streak = who ? 0 : saved.streak + 1;
    this.record = !who && saved.streak > saved.best;
    saved.best = Math.max(saved.best, saved.streak);
    localStorage.setItem(key, JSON.stringify(saved));
    this.left = encore;
    if (!who && !this.still) this.rain = Array.from({ length: 50 }, (_, i) => ({ x: 2.6 * Math.random() - 1.3, y: -1.5 - 1.6 * Math.random(), fall: .9 + .6 * Math.random(), spin: 3 + 5 * Math.random(), color: [colors.gold, sides[0].main, sides[1].cap, colors.white][i % 4], age: 0 }));
    this.onFeel(who ? 'won' : 'lost');
    this.go('encore');
  }

  splash(at, color, count, star = false) {
    if (this.still) return;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * turn, speed = (star ? 1.1 : .4) + 1.5 * Math.random();
      this.drops.push({ x: at.x, y: at.y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, size: (star ? .05 : .02) + .045 * Math.random(), age: 0, life: .4 + .5 * Math.random(), color, star });
    }
  }

  tellAll() {
    for (const button of this.modes) button.setAttribute('aria-pressed', String(button.dataset.mode === this.mode));
    this.loud.setAttribute('aria-pressed', String(this.audible));
    const { big } = this;
    this.start.hidden = !big;
    for (const each of Object.values(this.views)) each.options.hidden = each !== big || !['ready', 'over'].includes(big.state);
    this.results.hidden = big?.state !== 'over';
    this.hero.canvas.hidden = !big || !['ready', 'over'].includes(big.state);
    this.line.classList.toggle('record', Boolean(big?.state === 'over' && big.record));
    if (big) return this.tellBattle(big);
    const { state, arena: { score, winner, stats }, saved: { streak, best } } = this, won = winner === 0;
    const hits = stats.shots ? `${stats.hits}/${stats.shots} hits` : 'No shots';
    const results = `${hits} · ${stats.dodges} dodge${stats.dodges === 1 ? '' : 's'}`;
    const wins = count => count > 1 ? `${count} in a row` : '1 win', row = wins(streak), record = best ? `Best: ${wins(best)}` : `First to ${goal} caps`;
    const [line, more] = {
      ready: ['Capshots', `One tap shoots and turns. First to ${goal} caps`],
      playing: [this.quip, streak ? `${row} · Glint is quicker now` : 'Ready on cyan · Fire on gold · Dodge on red'],
      paused: ['Paused', 'Tap the platform to go on'],
      encore: ['Winner shot!', won ? 'You took the last cap' : 'Glint took the last cap'],
      over: [won ? 'You won!' : 'Glint won', `${results} · ${won ? row + (this.record && streak > 1 ? ' (new best)' : '') : record} · Tap to play`]
    }[state];
    if (this.line.textContent !== line) this.line.textContent = line;
    if (this.more.textContent !== more) this.more.textContent = more;
    this.button.setAttribute('aria-label', state === 'playing' ? `Shoot and turn around. You ${score[0]}, Glint ${score[1]}` : state === 'paused' ? 'Go on' : 'Play');
  }

  tellBattle(battle) {
    const { line, more, start, results } = this, [title, text] = battle.words;
    if (line.textContent !== title) line.textContent = title;
    if (more.textContent !== text) more.textContent = text;
    start.textContent = { ready: 'Play', paused: 'Go on' }[battle.state] ?? 'Play again';
    battle.canvas.setAttribute('aria-label', `${battle.mapName}, ${battle.level}. ${battle.summary}`);
    if (!results.hidden) results.replaceChildren(...battle.results.map(([name, value]) => {
      const row = document.createElement('div'), term = document.createElement('dt'), number = document.createElement('dd');
      term.textContent = name;
      number.textContent = value;
      row.append(term, number);
      return row;
    }));
  }

  // What Glint can tell about the game in a conversation.
  tell() {
    const { arena: { score, winner }, saved: { streak, best } } = this;
    return {
      ...this.views.arena.tell(), ...this.views.outbreak.tell(), open_game: { duel: 'Duel', arena: 'Arena', outbreak: 'Outbreak' }[this.mode],
      rules: `Duel: first to knock off ${goal} caps. The person starts a round by tapping the platform.`, person_wins_in_a_row: streak, person_best_in_a_row: best,
      ...score[0] + score[1] && { person: score[0], you: score[1] }, ...winner !== null && { last_round: winner ? 'you won' : 'the person won', person_stats: { ...this.arena.stats } }
    };
  }

  fit() {
    const size = Math.round(this.button.clientWidth * Math.min(3, devicePixelRatio));
    if (!size || this.canvas.width === size) return;
    this.canvas.width = this.canvas.height = size;
    this.draw();
  }

  step(dt, still) {
    const { big, hero } = this;
    if (big) {
      if (!hero.canvas.hidden && this.root.style.visibility !== 'hidden') hero.draw(Math.min(dt, .05), still, this.mode, big.state === 'over', big.ending);
      return big.step(dt, still);
    }
    this.still = still;
    dt = Math.min(dt, .05);
    const shown = this.shown();
    if (!shown && this.state === 'playing') {
      this.go('paused');
      this.onLook(null);
    }
    if (this.root.style.visibility === 'hidden' || !shown && this.state !== 'encore') return;
    // A capshot stops everything for a moment, so that it lands.
    const held = Math.min(this.hold, dt);
    this.hold -= held;
    const world = (this.state === 'encore' && !still ? slow : 1) * (dt - held), { arena, wobble } = this;
    this.time += world;
    if (this.state === 'playing') {
      arena.step(world);
      this.follow();
    } else if (this.state === 'encore' && (this.left -= dt) <= 0) {
      this.go('over');
      if (this.audible) this.onSound(arena.winner ? 'lost' : 'won');
      this.onLook(null);
      if (arena.winner === 0) this.onWin();
    }
    // Everything soft settles by itself.
    for (let left = dt; left > 0; left -= .005) {
      const h = Math.min(left, .005);
      wobble.speed += (-500 * wobble.size - 9 * wobble.speed) * h;
      wobble.size += wobble.speed * h;
    }
    this.zoom += ((this.state === 'encore' && !still ? 1 : 0) - this.zoom) * (1 - Math.exp(-dt * 7));
    for (const each of arena.drones) {
      each.squash = Math.max(0, (each.squash ?? 0) - 4 * world);
      // The body follows its turns softly.
      each.lean = (each.lean ?? each.way) + (each.way - (each.lean ?? each.way)) * (1 - Math.exp(-14 * world));
    }
    for (const drop of this.drops) {
      drop.age += world;
      drop.x += drop.dx * world;
      drop.y += drop.dy * world;
      drop.dx *= Math.exp(-2 * world);
      drop.dy *= Math.exp(-2 * world);
    }
    for (const each of [...this.rings, ...this.shots]) each.age += world;
    for (const each of this.caps) each.age += still ? 9 : world;
    this.caps = this.caps.filter(({ age }) => age < flying);
    for (const each of this.bursts) each.age += world;
    this.bursts = this.bursts.filter(({ age }) => age < .4);
    for (const each of this.rain) each.age += dt;
    this.rain = this.rain.filter(({ age }) => age < 4);
    this.stamp += dt;
    this.drops = this.drops.filter(({ age, life }) => age < life);
    this.rings = this.rings.filter(({ age }) => age < .5);
    this.shots = this.shots.filter(({ age }) => age < streak);
    this.draw();
  }

  // Glint watches you.
  follow() {
    const { x, y } = spot(this.arena.drones[0].angle), box = this.button.getBoundingClientRect(), size = box.width / 2 / view;
    this.onLook({ x: box.x + box.width / 2 + x * size, y: box.y + box.height / 2 + y * size });
  }

  draw() {
    const { pen, canvas, arena, zoom, last } = this, half = canvas.width / 2, unit = half / view, { drones } = arena;
    const shake = this.still ? 0 : .035 * Math.max(0, 1 - this.stamp / quake) ** 2, sway = { x: shake * Math.sin(this.stamp * 95), y: shake * Math.cos(this.stamp * 80) };
    const near = 1 + .8 * zoom, center = last ? { x: last.x * .85 * zoom, y: (last.y - .15) * .85 * zoom } : { x: 0, y: 0 };
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    // For the slow motion, the picture closes in to a circle.
    pen.save();
    pen.beginPath();
    pen.arc(half, half, half * (1 + .42 * (1 - Math.min(1, 2.5 * zoom))), 0, turn);
    pen.clip();
    pen.setTransform(unit * near, 0, 0, unit * near, half + (sway.x - center.x * near) * unit, half + (sway.y - center.y * near) * unit);
    pen.lineCap = pen.lineJoin = 'round';
    this.space();
    this.platform();
    this.board();
    for (const shot of this.shots) this.shot(shot);
    // The one in front covers the other.
    const order = drones.map((drone, who) => ({ drone, who, y: Math.sin(drone.angle) })).sort((a, b) => a.y - b.y);
    for (const { at, spin, age } of this.bursts) {
      const part = age / .4, size = .52 * (part < .2 ? .6 + 2 * part : 1 - ((part - .2) / .8) ** 2);
      pen.fillStyle = colors.gold;
      this.burst(at.x, at.y - .05, size, 12, spin);
      pen.fillStyle = colors.white;
      this.burst(at.x, at.y - .05, size * .62 * (1 - part), 10, spin + .3);
    }
    for (const { drone, who } of order) this.drone(who, drone);
    if (!drones[0].gone && this.state === 'playing') this.aim(drones[0]);
    for (const { at, color, age } of this.rings) {
      const part = age / .5;
      pen.globalAlpha = .5 * (1 - part);
      pen.fillStyle = color;
      this.circle(at.x, at.y - .07, .18 + .45 * (1 - (1 - part) ** 3));
      pen.globalAlpha = 1;
    }
    for (const { x, y, dx, size, age, life, color, star } of this.drops) {
      const small = size * (1 - (age / life) ** 2);
      pen.fillStyle = color;
      if (star) this.sparkle(x, y, 1.5 * small, age * 3 * Math.sign(dx));
      else this.circle(x, y, small);
    }
    for (const each of this.caps) this.flyingCap(each);
    pen.restore();
    pen.setTransform(unit, 0, 0, unit, half, half);
    for (const { x, y, fall, spin, color, age } of this.rain) {
      pen.save();
      pen.translate(x + .03 * Math.sin(age * spin), y + fall * age);
      pen.rotate(age * spin);
      this.box(-.022, -.012, .044, .024 * Math.abs(Math.cos(age * spin)) + .002, 0, color);
      pen.restore();
    }
    if (this.stamp < stamped) this.shout();
  }

  // What you see from Orbit: stars, the Earth, and its solar panels on their arms.
  space() {
    const { pen } = this;
    pen.fillStyle = colors.star;
    for (let i = 1; i < 90; i++) this.circle(2.8 * (i * .618 % 1) - 1.4, 2.8 * (i * .7549 % 1) - 1.4, .004 + .005 * (i * .37 % 1));
    pen.fillStyle = colors.earth;
    this.circle(-1.07, -1.07, .31);
    pen.fillStyle = colors.land;
    for (const [x, y, width, height, angle] of [[-1.2, -1.17, .1, .055, -.6], [-1.03, -1.27, .07, .03, .2], [-1.25, -1.0, .035, .07, .3], [-1.0, -1.13, .06, .035, .5]]) {
      pen.beginPath();
      pen.ellipse(x, y, width, height, angle, 0, turn);
      pen.fill();
    }
    for (const way of [-1, 1]) {
      pen.save();
      pen.rotate(-.76);
      pen.scale(way, 1);
      this.box(1.1, -.025, .4, .05, .01, colors.gap);
      this.box(1.24, -.36, .3, .32, .015, colors.hull);
      this.box(1.24, .04, .3, .32, .015, colors.hull);
      for (let column = 0; column < 2; column++) for (const row of [-.345, -.245, -.145, .055, .155, .255])
        this.box(1.253 + .095 * column, row, .085, .09, .006, (column + Math.round(row * 10)) % 2 ? colors.solar : '#2a5a9e');
      pen.restore();
    }
  }

  // The platform is jelly: a capshot makes it wobble along the way it came from.
  platform() {
    const { pen, wobble } = this;
    const disc = (radius, start = 0, sweep = turn) => {
      pen.beginPath();
      for (let i = 0; i <= 72; i++) {
        const angle = start + sweep * i / 72, r = radius * (1 + (this.still ? 0 : wobble.size) * Math.cos(2 * (angle - wobble.angle)));
        pen.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      if (sweep === turn) pen.closePath();
    };
    const fill = (radius, color) => {
      disc(radius);
      pen.fillStyle = color;
      pen.fill();
    };
    // A white hull in sections, around an empty deck.
    fill(1.21, colors.hull);
    pen.strokeStyle = colors.gap;
    pen.lineWidth = .012;
    for (let i = 0; i < 28; i++) {
      const { x, y } = spot(turn * i / 28);
      pen.beginPath();
      pen.moveTo(x * 1.14, y * 1.14);
      pen.lineTo(x * 1.19, y * 1.19);
      pen.stroke();
    }
    fill(1.13, colors.floor);
    // Leave a little space around the sight so its marks stay distinct from the orbit.
    pen.strokeStyle = colors.line;
    pen.lineWidth = .014;
    const you = this.arena.drones[0];
    const gap = this.state === 'playing' && !you.gone ? .16 : 0;
    disc(1, gap ? you.angle + Math.PI + gap : 0, turn - 2 * gap);
    pen.stroke();
  }

  // The score is the caps you have taken, laid on the deck.
  board() {
    const { pen, state, arena: { score } } = this, ready = state === 'ready' || state === 'paused';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    if (ready) {
      // The cap hops, to say that it is ready.
      const hop = this.still ? 0 : Math.max(0, Math.sin(this.time * 3.2)) ** 2;
      this.cap(0, -.075 - .05 * hop, .27, sides[0], -1, -.12 * hop);
      pen.fillStyle = colors.gold;
      this.sparkle(.11, -.15 - .05 * hop, .07 + .02 * hop, this.time * (this.still ? 0 : .8));
      pen.fillStyle = colors.text;
      pen.font = '700 .17px "Barlow Condensed", Barlow, sans-serif';
      return pen.fillText(state === 'ready' ? 'Tap to play' : 'Tap to go on', 0, .13);
    }
    sides.slice(0, 2).forEach(({ main, name }, who) => {
      const y = who ? .14 : -.14;
      pen.fillStyle = main;
      pen.textAlign = 'right';
      pen.font = '600 .1px Barlow, sans-serif';
      pen.fillText(name, -.13, y + .005);
      const taken = score[who] - this.caps.filter(each => each.who === who).length;
      for (let slot = 0; slot < goal; slot++) {
        const at = this.slot(who, slot);
        if (slot < taken) this.cap(at.x, at.y, .21, sides[1 - who]);
        else {
          pen.fillStyle = colors.slot;
          this.circle(at.x, at.y, .035);
        }
      }
    });
  }

  slot(who, index) { return { x: .04 + .22 * index, y: who ? .14 : -.14 }; }

  // It pops up, spins, and drops into its place in the score.
  flyingCap({ at, who, slot, age }) {
    const to = this.slot(who, slot), up = Math.min(1, age / .5), rise = 1 - (1 - up) ** 2, part = Math.max(0, (age - .5) / (flying - .5)), over = part * part * (3 - 2 * part);
    const x = at.x * (1 - .1 * rise), y = at.y - .3 * rise, spin = (who ? -1 : 1) * turn * 1.5 * Math.min(1, age / flying);
    this.cap(x + (to.x - x) * over, y + (to.y - y) * over, .32 + .14 * Math.sin(Math.PI * up) * (1 - part) - .11 * over, sides[1 - who], -1, spin * 2 / 1.5);
  }

  // Opposite you, the sight closes from cyan to gold. A ring fills while a tap can only turn.
  aim({ angle, wait, load }) {
    const { pen, arena: { sight, danger } } = this, { x, y } = spot(angle + Math.PI);
    if (danger) {
      // Bracket your own drone, so the warning never hides the target.
      const at = spot(angle), urgent = danger === 'dodge';
      pen.strokeStyle = urgent ? colors.danger : sides[1].main;
      pen.lineWidth = urgent ? .035 : .024;
      pen.beginPath();
      for (const side of [-1, 1]) {
        pen.moveTo(at.x + side * .28, at.y - .14);
        pen.lineTo(at.x + side * .215, at.y - .07);
        pen.lineTo(at.x + side * .28, at.y);
      }
      pen.stroke();
    }
    if (sight === 'loading') {
      const start = -turn / 4;
      pen.lineWidth = .024;
      pen.strokeStyle = colors.gap;
      this.circle(x, y, .098, true);
      pen.strokeStyle = sides[0].main;
      pen.beginPath();
      pen.arc(x, y, .098, start, start + turn * (1 - wait / load));
      pen.stroke();
      return;
    }
    // Four rounded marks spread on approach and tighten around a hit.
    const on = sight === 'gold', soon = sight === 'closing';
    const gap = on ? .045 : soon ? .078 : .06, length = on ? .06 : .045;
    pen.strokeStyle = pen.fillStyle = on ? colors.gold : soon ? colors.line : colors.white;
    pen.lineWidth = on ? .034 : soon ? .03 : .022;
    this.circle(x, y, pen.lineWidth * .6);
    pen.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      pen.moveTo(x + dx * gap, y + dy * gap);
      pen.lineTo(x + dx * (gap + length), y + dy * (gap + length));
    }
    pen.stroke();
  }

  // A shot is there at once. Its streak runs after it and gets thinner.
  shot({ who, angle, age }) {
    const { pen } = this, part = age / streak, back = .85 - 1.85 * (this.still ? 0 : part * part), { x, y } = spot(angle);
    for (const [width, color] of [[.05, sides[who].main], [.022, colors.white]]) {
      const wide = width * (1 - part);
      pen.fillStyle = color;
      pen.beginPath();
      pen.moveTo(x * back, y * back);
      pen.lineTo(-x - y * wide, -y + x * wide);
      pen.arc(-x, -y, wide, angle + Math.PI / 2, angle + 3 * Math.PI / 2);
      pen.closePath();
      pen.fill();
    }
  }

  // A hover drone as in Capshots: a white shell with a band in its colour, a dark screen for a face, and a cap.
  drone(who, { angle, way, wait, load, charge, gone, loose, lean = way, squash = 0, born = -9, fell = -9 }) {
    const { pen, still, time } = this, side = sides[who], down = gone ? (time - fell) / .55 : 0;
    if (gone && (still || down > 1)) return;
    const since = Math.min(1, (time - born) / .4), grown = still || since === 1 ? 1 : 1 - Math.cos(since * 7) * (1 - since);
    const { x, y } = spot(angle), wide = still ? 0 : squash * Math.sin(squash * 9) * .2, hover = still ? 0 : .012 * Math.sin(time * 5 + 2 * who);
    const move = -Math.sin(angle) * lean, look = Math.max(-1, Math.min(1, move * 2.5));
    pen.save();
    pen.translate(x, y);
    // Without its cap it tumbles off.
    if (gone) pen.rotate(down * down * 2.4 * way);
    const size = large * Math.max(.02, grown) * (gone ? 1 - down ** 3 : 1);
    pen.scale(size * (1 + wide), size * (1 - wide));
    pen.translate(0, hover);
    if (!gone) pen.rotate(.16 * move);
    this.body(side, { look, move, blink: (time + 1.7 * who) % 3.1 < .12, eyes: gone ? 'tiny' : loose ? 'wide' : '', flicker: still ? 0 : Math.sin(time * 40), cap: !gone, lift: loose ? .03 : 0,
      tilt: loose ? .55 * (look < 0 ? -1 : 1) + (still ? 0 : .08 * Math.sin(time * 9)) : 0 });
    pen.restore();
    if (gone) return;
    // The gun points across the platform. Its core fills while it reloads.
    const kick = wait > load - .12 && this.playing && !still ? .03 : 0, full = 1 - wait / load;
    pen.save();
    // Beside the body, so that it never covers the face.
    pen.translate(x + .14 * large * look * Math.abs(Math.sin(angle)), y + .04 + hover);
    pen.rotate(angle + Math.PI);
    pen.scale(1.3 * large * grown, 1.3 * large * grown);
    pen.translate(.075 - kick, 0);
    this.gun(full);
    if (kick) {
      pen.fillStyle = side.main;
      this.burst(.13, 0, .085, 7, time * 20);
      pen.fillStyle = colors.white;
      this.burst(.13, 0, .05, 6, 1);
    }
    // Before Glint fires, light gathers in front of its gun.
    if (charge) {
      const near = Math.max(0, 1 - charge / .55), size = .02 + .05 * near + (still ? 0 : .006 * Math.sin(time * 60));
      pen.fillStyle = side.main;
      this.circle(.13, 0, size);
      pen.fillStyle = colors.white;
      this.circle(.13, 0, size * .55);
    }
    pen.restore();
  }

  // The gold stamp of a capshot.
  shout() {
    const { pen, stamp, still } = this, grow = still ? 1 : stamp < .45 ? 1 - Math.cos(stamp * 16) * (1 - stamp / .45) ** 2 : 1, leave = still ? 1 : 1 - Math.max(0, (stamp - stamped + .2) / .2) ** 2;
    const size = Math.max(0, grow * leave);
    pen.save();
    pen.translate(0, -.47);
    pen.scale(size, size);
    pen.font = '700 .27px "Barlow Condensed", Barlow, sans-serif';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillStyle = colors.gold;
    pen.fillText('CAPSHOT!', 0, 0);
    pen.restore();
  }
}
