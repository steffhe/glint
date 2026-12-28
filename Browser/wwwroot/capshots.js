import { Arena, body, ball, goal, reload, spot } from './arena.js';

// The Capshots page: you against Glint on a round platform in space, after the 3D shooter Capshots.
// arena.js has the rules. This draws them flat, as drops of liquid.
const key = 'glint-capshots', soundKey = 'glint-capshots-sound';
const colors = {
  floor: '#e3edf7', track: '#c6d5e4', vent: '#aebfd1', tag: '#ffb347', light: '#4fd2f2', ink: '#0a0d14',
  you: '#ff8a3d', glint: '#14243c', eyes: '#abe0ff'
};
const turn = 2 * Math.PI, slow = .22, encore = 1.5;  // The winner shot plays slower, for this many seconds.
const pick = list => list[Math.floor(Math.random() * list.length)];
const lines = {
  start: ['Catch me if you can!', 'Good luck!', 'Ready? Go!'],
  hurt: ['Ouch!', 'Splash! That’s me', 'Nice shot!', 'Hey!'],
  scored: ['Got you!', 'Splash!', 'Didn’t see that coming?'],
  clash: ['Wow, they met!', 'Bullseye. Sort of'],
  last: ['Next hit wins!']
};

export class Capshots {
  state = 'ready';  // ready, playing, paused, encore or over
  drops = [];
  rings = [];
  wobble = { size: 0, speed: 0, angle: 0 };
  zoom = 0;
  time = 0;

  // onFeel tells how Glint takes it, onLook where it looks, and onSound what there is to hear.
  constructor(root, { shown, onFeel, onLook, onSound, onWin }) {
    Object.assign(this, { root, shown, onFeel, onLook, onSound, onWin });
    const find = name => root.querySelector(name);
    Object.assign(this, { seat: find('.seat'), button: find('.arena'), canvas: find('canvas'), line: find('p'), more: find('small'), loud: find('.loud') });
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
      if (e.key !== ' ' && e.key !== 'Enter' || !shown() || e.target.closest('input, a, button:not(.arena, #pages button)')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (this.state === 'playing') this.arena.act(0);
      else this.begin();
    });
    this.loud.onclick = () => {
      localStorage.setItem(soundKey, this.audible ? 'off' : 'on');
      this.tellAll();
    };
    new ResizeObserver(() => this.fit()).observe(this.button);
    this.fit();
  }

  get playing() { return this.state === 'playing' || this.state === 'encore'; }
  get audible() { return localStorage.getItem(soundKey) !== 'off'; }

  // Glint gets better for every round you win in a row.
  fresh() { return new Arena({ skill: 1 - .8 ** this.saved.streak, onEvent: (...event) => this.happen(...event) }); }

  begin() {
    if (this.playing) return;
    if (this.state !== 'paused') {
      this.arena = this.fresh();
      this.drops = [];
      this.rings = [];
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
    const striker = arena.strikers[who];
    if (kind === 'shot' || kind === 'turn' || kind === 'bump') {
      for (const each of kind === 'bump' ? arena.strikers : [striker]) each.squash = 1;
      sound(kind === 'shot' && who ? 'shotBack' : kind);
    } else if (kind === 'return') striker.born = this.time;
    else if (kind === 'clash') {
      this.splash(at, colors.you, 5);
      this.splash(at, colors.light, 5);
      this.quip = pick(lines.clash);
      sound('clash');
    } else if (kind === 'hit') {
      this.splash(at, who ? colors.you : colors.glint, 16);
      this.rings.push({ at, color: who ? colors.you : colors.light, age: 0 });
      Object.assign(this.wobble, { speed: this.wobble.speed + .9, angle: Math.atan2(at.y, at.x) });
      this.last = at;
      if (arena.winner !== null) return this.finish(who);
      this.quip = pick(arena.score[who] === goal - 1 ? lines.last : who ? lines.scored : lines.hurt);
      sound(who ? 'hurt' : 'hit');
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
    if (this.audible) this.onSound(who ? 'lost' : 'won');
    this.onFeel(who ? 'won' : 'lost');
    this.go('encore');
  }

  splash(at, color, count) {
    if (this.still) return;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * turn, speed = .4 + 1.5 * Math.random();
      this.drops.push({ x: at.x, y: at.y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, size: .025 + .05 * Math.random(), age: 0, life: .4 + .5 * Math.random(), color });
    }
  }

  tellAll() {
    const { state, arena: { score, winner }, saved: { streak, best } } = this, won = winner === 0;
    const wins = count => count > 1 ? `${count} in a row` : '1 win', row = wins(streak), record = best ? `Best: ${wins(best)}` : `First to ${goal}`;
    const [line, more] = {
      ready: ['Capshots', `Tap to shoot across and turn around. First to ${goal} wins`],
      playing: [this.quip, streak ? `${row} · Glint is quicker now` : record],
      paused: ['Paused', 'Tap the platform to go on'],
      encore: ['Winner shot!', won ? 'Yours' : 'Glint’s'],
      over: [won ? 'You won!' : 'Glint won', won ? `${row}${this.record && streak > 1 ? ', your best yet' : ''}. Glint gets quicker` : `${record}. Tap to try again`]
    }[state];
    if (this.line.textContent !== line) this.line.textContent = line;
    if (this.more.textContent !== more) this.more.textContent = more;
    this.button.setAttribute('aria-label', state === 'playing' ? `Shoot and turn around. You ${score[0]}, Glint ${score[1]}` : state === 'paused' ? 'Go on' : 'Play');
    this.loud.setAttribute('aria-pressed', String(this.audible));
  }

  // What Glint can tell about the game in a conversation.
  tell() {
    const { arena: { score, winner }, saved: { streak, best } } = this;
    return {
      rules: `First to ${goal} hits. The person starts a round by tapping the platform.`, person_wins_in_a_row: streak, person_best_in_a_row: best,
      ...score[0] + score[1] && { person: score[0], you: score[1] }, ...winner !== null && { last_round: winner ? 'you won' : 'the person won' }
    };
  }

  fit() {
    const size = Math.round(this.button.clientWidth * Math.min(3, devicePixelRatio));
    if (!size || this.canvas.width === size) return;
    this.canvas.width = this.canvas.height = size;
    this.draw();
  }

  step(dt, still) {
    this.still = still;
    dt = Math.min(dt, .05);
    const shown = this.shown();
    if (!shown && this.state === 'playing') {
      this.go('paused');
      this.onLook(null);
    }
    if (this.root.style.visibility === 'hidden' || !shown && this.state !== 'encore') return;
    const world = this.state === 'encore' && !still ? dt * slow : dt, { arena, wobble } = this;
    this.time += world;
    if (this.state === 'playing') {
      arena.step(world);
      this.follow();
    } else if (this.state === 'encore' && (this.left -= dt) <= 0) {
      this.go('over');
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
    for (const each of arena.strikers) {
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
    for (const ring of this.rings) ring.age += world;
    this.drops = this.drops.filter(({ age, life }) => age < life);
    this.rings = this.rings.filter(({ age }) => age < .5);
    this.draw();
  }

  // Glint watches the shot that is coming, or else you.
  follow() {
    const { shots, strikers: [you] } = this.arena, shot = shots.find(({ who }) => !who), box = this.button.getBoundingClientRect();
    const { x, y } = spot(shot?.angle ?? you.angle), far = shot ? 1 - shot.far : 1, size = box.width / 2.5;
    this.onLook({ x: box.x + box.width / 2 + x * far * size, y: box.y + box.height / 2 + y * far * size });
  }

  draw() {
    const { pen, canvas, arena, wobble, zoom, last } = this, half = canvas.width / 2, unit = half / 1.25;
    const near = 1 + .75 * zoom, center = last ? { x: last.x * .8 * zoom, y: last.y * .8 * zoom } : { x: 0, y: 0 };
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.setTransform(unit * near, 0, 0, unit * near, half - center.x * unit * near, half - center.y * unit * near);
    pen.lineCap = 'round';
    // The platform is jelly: a hit makes it wobble along the way it came from.
    const disc = (radius, color) => {
      pen.beginPath();
      for (let i = 0; i < 72; i++) {
        const angle = turn * i / 72, r = radius * (1 + (this.still ? 0 : wobble.size) * Math.cos(2 * (angle - wobble.angle)));
        pen.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      pen.closePath();
      pen.fillStyle = color;
      pen.fill();
    };
    disc(1.19, colors.floor);
    disc(1.13, colors.track);
    disc(.87, colors.floor);
    this.trim();
    this.numbers();
    if (!arena.strikers[0].gone) this.mark(arena.strikers[0]);
    for (const shot of arena.shots) this.shot(shot);
    for (const [who, striker] of arena.strikers.entries()) if (!striker.gone) this.striker(who, striker);
    for (const { at, color, age } of this.rings) {
      const part = age / .5;
      pen.lineWidth = .1 * (1 - part);
      pen.strokeStyle = color;
      this.circle(at.x, at.y, .1 + .45 * (1 - (1 - part) ** 3), true);
    }
    for (const { x, y, size, age, life, color } of this.drops) {
      pen.fillStyle = color;
      this.circle(x, y, size * (1 - (age / life) ** 2));
    }
  }

  circle(x, y, radius, line) {
    this.pen.beginPath();
    this.pen.arc(x, y, Math.max(0, radius), 0, turn);
    if (line) this.pen.stroke();
    else this.pen.fill();
  }

  // Lights around the edge, ribbed vents and amber tags, as on the Orbit map.
  trim() {
    const { pen } = this;
    for (let i = 0; i < 24; i++) {
      const { x, y } = spot(turn * (i + .5) / 24);
      pen.fillStyle = colors.light;
      this.circle(x * 1.16, y * 1.16, .017);
    }
    for (let i = 0; i < 4; i++) {
      pen.save();
      pen.rotate(turn * (i + .5) / 4);
      pen.strokeStyle = colors.vent;
      pen.lineWidth = .03;
      for (const x of [.6, .67, .74]) {
        pen.beginPath();
        pen.moveTo(x, -.1);
        pen.lineTo(x, .1);
        pen.stroke();
      }
      pen.fillStyle = colors.tag;
      pen.beginPath();
      pen.roundRect(.58, .16, .11, .045, .02);
      pen.fill();
      pen.restore();
    }
  }

  // The score is painted on the floor.
  numbers() {
    const { pen, state, arena: { score } } = this;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    if (state === 'ready' || state === 'paused') {
      pen.fillStyle = colors.glint;
      pen.font = '700 .3px "Barlow Condensed", Barlow, sans-serif';
      return pen.fillText(state === 'ready' ? 'Tap to play' : 'Tap to go on', 0, .02);
    }
    pen.font = '600 .44px Barlow, sans-serif';
    score.forEach((points, who) => {
      pen.fillStyle = who ? colors.glint : colors.you;
      pen.fillText(points, who ? .24 : -.24, .02);
    });
    pen.fillStyle = colors.vent;
    this.circle(0, 0, .03);
  }

  // Where a shot would land: straight across.
  mark({ angle }) {
    const { x, y } = spot(angle + Math.PI);
    this.pen.strokeStyle = colors.you;
    this.pen.lineWidth = .025;
    this.circle(x, y, .075, true);
  }

  shot({ who, angle, far }) {
    const { x, y } = spot(angle);
    this.pen.fillStyle = who ? colors.glint : colors.you;
    for (let i = 7; i >= 0; i--) {
      const at = 1 - Math.max(.1, far - (this.still ? 0 : .045 * i));
      this.circle(x * at, y * at, ball * (1 - i / 9));
    }
  }

  // A drop with a tail along the track. Its next shot grows in front of it.
  striker(who, { angle, wait, lean = 1, squash = 0, born = -9 }) {
    const { pen, still } = this, since = Math.min(1, (this.time - born) / .35), grown = still ? 1 : since < 1 ? 1 - Math.cos(since * 7) * (1 - since) : 1;
    const wide = still ? 0 : squash * Math.sin(squash * 9) * .25, size = body * Math.max(.05, grown);
    pen.fillStyle = who ? colors.glint : colors.you;
    if (!still) for (let i = 1; i < 8; i++) {
      const { x, y } = spot(angle - lean * i * .032);
      this.circle(x, y, size * (1 - i / 9));
    }
    pen.save();
    pen.rotate(angle);
    pen.translate(1, 0);
    this.circle(-body * 1.35, 0, ball * (1 - wait / reload));
    pen.scale(1 + wide, 1 - wide);
    this.circle(0, 0, size);
    // Both look where they run.
    pen.rotate(-angle);
    const ahead = spot(angle + lean * Math.PI / 2);
    pen.translate(ahead.x * size * .28 * Math.abs(lean), ahead.y * size * .28 * Math.abs(lean));
    pen.fillStyle = who ? colors.eyes : colors.ink;
    for (const side of [-1, 1]) {
      pen.beginPath();
      pen.ellipse(side * size * .32, 0, size * .16, size * .3, 0, 0, turn);
      pen.fill();
    }
    pen.restore();
  }
}
