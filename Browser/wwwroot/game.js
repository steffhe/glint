import { spring } from './liquid.js';
import { hear, standing } from './spoken.js';
import { difficulties, games, puzzle, sites } from './sites.js';
import { Chess, becomes, between, castles, from, levels, matching, nameOf, stride, text, to, won, worth } from './chess.js';

// The chess page: you against Glint, on a board where the pieces are drops of liquid.
const key = 'glint-chess', recordKey = 'glint-chess-record', othersKey = 'glint-chess-others', soundKey = 'glint-chess-sound', puzzlesKey = 'glint-chess-puzzles', minedKey = 'glint-chess-mined', namesKey = 'glint-chess-names', difficultyKey = 'glint-chess-difficulty', kept = 40, hour = 3600000, pause = 650;  // Even an easy move takes Glint a moment.
const names = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const shapes = ['',
  '<circle cx="20" cy="13" r="6"/><path d="M16.5 20H23.5Q23 25 26.5 28Q29 30 29 33H11Q11 30 13.5 28Q17 25 16.5 20Z"/>',
  '<path d="M12 33C12 26 18 24 17 19C14.5 20 12.5 23 10 22C7.5 21 8.5 18 10 15.5C12 12 14 9 18 8L19.5 5L22.5 8C29 10 31 18 30 33Z"/><circle class="cut" cx="16.6" cy="13.6" r="1.5"/>',
  '<circle cx="20" cy="7" r="2.4"/><path d="M20 10.5C26.5 14.5 28 19.5 25 24Q25 27 28 28.5Q30 30 30 33H10Q10 30 12 28.5Q15 27 15 24C12 19.5 13.5 14.5 20 10.5Z"/><path class="cut" d="M20 15V21M17 18H23"/>',
  '<path d="M11 8H15.5V11.5H18V8H22V11.5H24.5V8H29V15L26 18.5L27 27Q30 29 30 33H10Q10 29 13 27L14 18.5L11 15Z"/>',
  '<path d="M9 13L15 21L15.8 10L20 20L24.2 10L25 21L31 13L28 27Q30 29 30 33H10Q10 29 12 27Z"/><circle cx="9" cy="11.5" r="2"/><circle cx="15.8" cy="8" r="2"/><circle cx="24.2" cy="8" r="2"/><circle cx="31" cy="11.5" r="2"/>',
  '<path class="line" d="M20 4V12M16.6 7H23.4"/><path d="M20 13C23.5 9 32.5 11 31 18.5C30.3 22 28 24.5 27.5 27Q30 29 30 33H10Q10 29 12.5 27C12 24.5 9.7 22 9 18.5C7.5 11 16.5 9 20 13Z"/><path class="cut" d="M16.5 18V21M23.5 18V21"/>'];
export const drawing = kind => `<svg viewBox="3 2.5 34 34" aria-hidden="true">${shapes[Math.abs(kind)]}</svg>`;
const make = (tag, className = '', content = '') => Object.assign(document.createElement(tag), { className, textContent: content });
const draws = { stalemate: 'No moves left', material: 'Too few pieces left', fifty: '50 quiet moves', repetition: 'Same position three times' };

// What Glint says when something happens. The rest of the time it only tells its move.
const lines = {
  start: ['Good luck!', 'You go first', 'Let’s play!'],
  hurt: ['Ouch, my {piece}!', 'Not my {piece}!', 'I liked that {piece}'],
  checked: ['Hey, that’s my king!', 'Yikes, my king!', 'Oh, sneaky!'],
  took: ['Thanks for the {piece}!', 'Your {piece} is mine!', 'Yum, a {piece}!'],
  checks: ['Watch your king!', 'Check! Got you?', 'Run, little king!'],
  crowned: ['Meet my new {piece}!'],
  worried: ['Hmm, I’m in trouble', 'You’re good at this', 'This looks bad for me'],
  proud: ['I like my chances', 'This is going well'],
  sure: ['I see something…', 'You won’t like this'],
  right: ['Yes! What now?', 'Good! And then?', 'Right! Go on'],
  wrong: ['Not quite', 'Hmm, not that one', 'There’s something better'],
  solved: ['You found it!', 'That’s the one!', 'Brilliant!'],
  helped: ['That’s it!', 'There it is!']
};
const after = { won: ['Well played!', 'I want a rematch!', 'How did you do that?'], lost: ['Good game!', 'That was fun!', 'Another one?'] };

export class Game {
  thinking = false;
  asked = 0;
  men = new Map();  // The piece on each square.
  squares = new Map();
  queue = [];  // Games to look for puzzles in.
  news = {};  // What came of asking each site for your games.

  // onFeel tells how Glint takes it, onLook where it looks, and onSound what there is to hear.
  constructor(root, { newDialog, puzzleDialog, crownDialog, onFeel, onLook, onSound, onPerson, shown }) {
    const find = name => root.querySelector(name);
    Object.assign(this, { root, newDialog, puzzleDialog, crownDialog, onFeel, onLook, onSound, onPerson, shown, seat: find('.seat'), board: find('.squares'), line: find('p'), more: find('small'), undo: find('.undo'), past: find('.past') });
    for (let row = 0; row < 8; row++) for (let column = 0; column < 8; column++) {
      const at = 16 * row + column, button = make('button', (row + column) % 2 ? 'dark' : '');
      button.onclick = () => this.tap(at);
      button.at = at;
      button.append(make('i'));
      this.squares.set(at, button);
      this.board.append(button);
    }
    // Rings spread under the pieces, and a word can stand on top of them.
    this.rings = make('div', 'rings');
    this.shout = make('div', 'shout');
    this.shout.append(make('b'), make('span'));
    this.arrow = make('div', 'arrow');
    this.board.append(this.rings, this.arrow, this.shout);
    this.follow();
    this.leaf();
    this.undo.onclick = () => this.takeBack();
    this.seat.onclick = () => this.poke();
    find('.new').onclick = () => this.match ? this.match.press() : this.puzzle ? this.leave() : this.ask();
    this.train = find('.train');
    this.train.onclick = () => this.askPuzzles();
    newDialog.querySelector('[name=level]').append(...[[matching, 'Match me (follows how you play)'], ...levels.map(({ name }, value) => [value, name])].map(([value, name]) => Object.assign(make('option', '', name), { value })));
    newDialog.querySelector('[name=level]').onchange = () => this.tellRecord();
    newDialog.querySelector('[name=sound]').onchange = e => localStorage.setItem(soundKey, e.target.checked ? 'on' : 'off');
    newDialog.querySelector('form').onsubmit = e => {
      if (e.submitter?.value === 'cancel') return;
      if (e.submitter?.value === 'puzzles') return this.askPuzzles();
      if (e.submitter?.value === 'person') return this.onPerson();
      const { level, side } = e.target.elements;
      this.begin(Number(level.value), Number(side.value));
    };
    const { elements } = puzzleDialog.querySelector('form');
    elements.difficulty.append(...Object.entries(difficulties).map(([value, rating]) => Object.assign(make('option', '', `${value[0].toUpperCase()}${value.slice(1)}, ${rating}`), { value })));
    elements.difficulty.onchange = e => localStorage.setItem(difficultyKey, e.target.value);
    for (const site of Object.keys(sites)) {
      elements[site].onchange = e => this.rename(site, e.target.value.trim());
      // Enter would press the first button.
      elements[site].onkeydown = e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.target.blur();
      };
    }
    puzzleDialog.querySelector('form').onsubmit = e => {
      if (e.submitter?.value === 'own') this.pose();
      if (e.submitter?.value === 'lichess') this.borrow();
    };
    crownDialog.querySelector('form').onsubmit = e => {
      const move = this.crowns?.find(m => becomes(m) === Number(e.submitter?.value));
      if (move) this.go(move);
    };
    crownDialog.onclose = () => { if (this.selected !== null) this.select(null); };
    this.load();
    this.lay();
    // The last game may have ended without anyone looking for puzzles in it.
    if (this.over) setTimeout(() => { if (this.over && !this.puzzle && !this.match) this.dig(); }, 4000);
    // Another tab may have played on.
    addEventListener('storage', e => {
      if (e.key === key) this.refresh();
    });
  }

  // The game went on in another tab or on another device.
  refresh() {
    if (this.puzzle || this.match) return;  // It will be there when you are done.
    this.stop();
    this.crowns = null;
    if (this.crownDialog.open) this.crownDialog.close();
    this.load();
    this.lay();
    this.onFeel('ready');
    this.look();
  }

  load() {
    this.selected = this.last = this.hint = this.quip = this.tour = null;
    this.adapted = false;
    this.mined = 0;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* A new game, then. */ }
    this.level = levels[saved?.level] || saved?.level === matching ? saved.level : 1;
    this.skill = saved?.skill >= 0 && saved.skill <= levels.length - 1 ? saved.skill : undefined;
    this.side = saved?.side === -1 ? -1 : 1;
    this.game = new Chess();
    this.played = [];
    for (const each of Array.isArray(saved?.played) ? saved.played : []) {
      const move = this.game.moves.find(m => text(m) === each);
      if (!move) break;
      this.game.play(move);
      this.played.push(each);
    }
    this.finish();
  }

  // Whether the game is over, and who lost it.
  finish() {
    this.over = this.game.over;
    this.loser = this.over === 'checkmate' ? this.game.turn : 0;
  }

  // It says when Glint has yet to answer, because only this device should do that.
  save() { if (!this.puzzle && !this.match) localStorage.setItem(key, JSON.stringify({ level: this.level, skill: this.skill, side: this.side, played: this.played, ...!this.mine && !this.over && { wait: true } })); }

  // How well Glint plays when it follows you. It begins at the level you played last.
  get near() { return this.skill ?? (this.level === matching ? 1 : this.level); }
  get name() { return this.level === matching ? `Match me, near ${levels[Math.round(this.near)].name}` : levels[this.level].name; }

  // Moves that level after a game, or back again.
  adapt(by) {
    if (this.level !== matching || !this.loser) return;
    const { near } = this;
    this.skill = Math.max(0, Math.min(levels.length - 1, near + (this.loser === this.side ? -stride : stride) * by));
    this.adapted = by > 0 && this.skill !== near;
    this.save();
  }

  get other() { return this.match?.rival?.name ?? 'Glint'; }
  get mine() { return (!this.match || this.match.live) && this.game.turn === this.side && !this.over && !this.puzzle?.busy; }
  get going() { return this.played.length > 0 && !this.over || Boolean(this.puzzle) || Boolean(this.match && this.match.phase !== 'over'); }

  // Whether it is Glint's turn while you look at the board.
  look() {
    if (this.shown()) this.gather();
    this.onShown?.();
    if (!this.puzzle && !this.match && this.shown() && !this.mine && !this.over && !this.thinking) this.think();
  }

  ask() {
    const { level, side } = this.newDialog.querySelector('form').elements;
    level.value = this.level;
    side.value = this.side;
    this.newDialog.querySelector('[name=sound]').checked = localStorage.getItem(soundKey) !== 'off';
    this.tellRecord();
    const { length } = this.unsolved;
    this.newDialog.querySelector('.train').textContent = `Puzzles${length ? ` · ${length}` : ''}`;
    this.newDialog.showModal();
  }

  get record() {
    try { return JSON.parse(localStorage.getItem(recordKey)) ?? {}; } catch { return {}; }
  }

  // Your games on every device. One can have less than none, if you took back a game that ended on another.
  total(level) {
    let others;
    try { others = JSON.parse(localStorage.getItem(othersKey)); } catch { /* Only this device, then. */ }
    return [this.record, ...Object.values(others ?? {})].reduce((sum, record) => sum.map((count, i) => count + (record[level]?.[i] ?? 0)), [0, 0, 0]).map(count => Math.max(0, count));
  }

  // Adds the game that just ended to this device's record, or takes it out again.
  count(by) {
    const { record, level } = this, sum = record[level] ??= [0, 0, 0], kind = !this.loser ? 2 : this.loser === this.side ? 1 : 0;
    sum[kind] += by;
    localStorage.setItem(recordKey, JSON.stringify(record));
  }

  tellRecord() {
    const level = Number(this.newDialog.querySelector('[name=level]').value), [won, lost, drawn] = this.total(level);
    const told = won + lost + drawn
      ? `You have won ${won} and lost ${lost}${drawn ? `, with ${drawn} ${drawn > 1 ? 'draws' : 'draw'}` : ''}` : 'No finished games here yet';
    this.newDialog.querySelector('.record').textContent = level === matching ? `Now near ${levels[Math.round(this.near)].name}. ${told}` : told;
  }

  // Something Glint says, now and then in other words.
  speak(kind, piece) {
    const choices = lines[kind].filter(each => each !== this.spoken);
    this.spoken = (choices.length ? choices : lines[kind])[Math.floor(Math.random() * Math.max(1, choices.length))];
    this.quip = this.spoken.replace('{piece}', names[Math.abs(piece ?? 0)]);
  }

  // Tapping Glint gives you a hint. After the game, it takes you from mistake to mistake, and back to the end.
  poke() {
    if (this.match && !this.over) return this.match.touch();
    if (this.puzzle) return this.nudge();
    if (this.thinking) return;
    if (this.tour) {
      const { at, mistakes } = this.tour, end = this.played.length, next = mistakes.find(({ index }) => index + 1 > (at === end ? 0 : at));
      return this.visit(next ? next.index + 1 : end);
    }
    if (this.over ? !this.played.length : !this.mine) return;
    if (this.hint) this.hint = null;
    this.quip = null;
    this.wonder(this.over ? 'review' : 'hint');
  }

  begin(level, side) {
    // A game you gave up can have chances in it too.
    if (!this.over && this.played.length > 20) this.dig();
    if (level === matching) this.skill = this.near;
    Object.assign(this, { level, side, game: new Chess(), played: [], over: null, loser: 0, last: null, selected: null, hint: null, tour: null, quip: null, adapted: false, mined: 0 });
    if (side > 0) this.speak('start');
    this.stop();
    this.save();
    this.lay();
    this.onFeel('ready');
    this.look();
  }

  // Back to your last turn.
  takeBack() {
    this.stop();
    if (this.tour) this.visit(this.played.length);
    if (this.over) {
      this.count(-1);
      this.adapt(-1);
    }
    do {
      this.game.back();
      this.played.pop();
    } while (this.played.length && this.game.turn !== this.side);
    this.over = this.last = this.selected = this.hint = this.tour = this.quip = null;
    this.adapted = false;
    this.loser = this.mined = 0;
    this.save();
    this.lay();
    this.onFeel('ready');
  }

  stop() {
    this.outlook = '';
    this.asked++;
    this.thinking = false;
    clearTimeout(this.musing);
    clearTimeout(this.waiting);
    clearTimeout(this.coming);
    // It can't hear that you changed your mind while it thinks.
    this.worker?.terminate();
    this.worker = null;
  }

  // Tap a piece and then its square.
  tap(at) {
    if (!this.mine) return;
    const moves = this.selected === null ? [] : this.game.moves.filter(m => from(m) === this.selected && to(m) === at);
    if (moves.length) this.choose(moves);
    else this.select(this.game.board[at] * this.side > 0 && at !== this.selected ? at : null);
  }

  choose(moves) {
    if (moves.length === 1) return this.go(moves[0]);
    this.crowns = moves;
    for (const button of this.crownDialog.querySelectorAll('[data-kind]')) button.innerHTML = drawing(button.dataset.kind);
    this.crownDialog.dataset.side = this.side > 0 ? 'white' : 'black';
    this.crownDialog.returnValue = '';
    this.crownDialog.showModal();
  }

  select(at) {
    this.selected = at;
    this.mark();
    if (at !== null) this.onLook(this.squares.get(at));
  }

  // Drag a piece, or tap. Swipes that begin anywhere else still belong to the pages.
  follow() {
    const { board } = this;
    let held;
    const end = (e, dropped) => {
      if (e.pointerId !== held?.id) return;
      const { at, man, moving } = held;
      held = null;
      if (!moving) return;
      man.classList.remove('held');
      const under = dropped && document.elementFromPoint(e.clientX, e.clientY)?.closest('button')?.at;
      const moves = this.mine ? this.game.moves.filter(m => from(m) === at && to(m) === under) : [];
      if (moves.length === 1) return this.go(moves[0]);
      this.place(man, at);
      if (moves.length) this.choose(moves);
      else this.select(null);
    };
    board.addEventListener('pointerdown', e => {
      const at = e.target.closest('.mine')?.at;
      if (at === undefined || !e.isPrimary || e.button !== 0) return;
      held = { id: e.pointerId, at, man: this.men.get(at), x: e.clientX, y: e.clientY };
    });
    board.addEventListener('pointermove', e => {
      if (e.pointerId !== held?.id) return;
      if (!held.moving) {
        if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 10) return;
        held.moving = true;
        board.setPointerCapture(e.pointerId);
        this.select(held.at);
        held.man.classList.add('held');
      }
      const box = board.getBoundingClientRect(), size = box.width / 8;
      held.man.style.translate = `${e.clientX - box.x - size / 2}px ${e.clientY - box.y - size / 2}px`;
    });
    board.addEventListener('pointerup', e => end(e, true));
    board.addEventListener('pointercancel', e => end(e, false));
    // The arrow keys walk over the board while a square has the focus.
    board.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -16, ArrowDown: 16 }[e.key], { at } = e.target;
      if (!step || at === undefined || !e.target.matches(':focus-visible')) return;
      e.preventDefault();
      e.stopPropagation();
      const next = this.squares.get(at + step * this.side);
      if (!next) return;
      e.target.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
  }

  go(m) {
    if (this.match) return void this.match.send(m);
    if (this.puzzle) return this.attempt(m);
    const { game } = this, mine = game.turn === this.side;
    game.play(m);
    const taken = Math.abs(game.past.at(-6)), { check } = game, big = worth[taken] > 300;
    this.played.push(text(m));
    this.selected = this.hint = this.quip = null;
    this.last = mine ? null : m;
    this.finish();
    this.save();
    if (!this.over) {
      if (mine) {
        if (big) this.speak('hurt', taken);
        else if (check) this.speak('checked');
      } else if (becomes(m)) this.speak('crowned', becomes(m));
      else if (check) this.speak('checks');
      else if (big) this.speak('took', taken);
    }
    this.move(m);
    if (!mine) this.onLook(this.squares.get(to(m)));
    if (this.over) return this.end();
    this.play(check ? 'check' : taken ? 'take' : 'move');
    if (check) this.strike();
    if (!mine) return;
    // Losing a big piece takes a moment to get over, and so does a check.
    if (big || check) this.onFeel('shocked');
    this.think(big || check ? 900 : 150);
  }

  play(name) { if (localStorage.getItem(soundKey) !== 'off') this.onSound(name); }

  end() {
    const { game, side, loser } = this, yours = loser === -side, result = !loser ? 'draw' : yours ? 'won' : 'lost';
    this.count(1);
    this.adapt(1);
    this.dig();
    this.mark();
    this.play(result);
    if (loser) this.strike(yours ? 'You won!' : 'Glint won');
    // The star strikes the king that lost, and then honours the one that won.
    this.onFeel(!loser ? 'draw' : yours ? 'lost' : 'won', ...[game.turn, -game.turn].map(each => this.squares.get(game.kings[each + 1])));
  }

  // Check hits the board where the king stands. Checkmate goes through all of it, and the king falls over.
  strike(result = '') {
    const { game, squares, men, rings, shout } = this, at = game.kings[game.turn + 1], [column, row] = this.spot(at), landing = 230;
    navigator.vibrate?.(result ? [60, 70, 60, 70, 160] : 45);
    if (this.still) return;
    for (const [square, button] of squares) {
      const [x, y] = this.spot(square), far = Math.hypot(x - column, y - row), delay = landing + 55 * far;
      if (!result && far > 2.3) continue;
      const deep = result ? .7 : .6 + .12 * far;
      button.animate([{ scale: '1' }, { scale: deep, offset: .3 }, { scale: 1.1, offset: .6 }, { scale: '1' }], { duration: 520, delay, easing: 'ease-in-out' });
      if (result && square !== at) men.get(square)?.firstChild.animate(
        [{ transform: 'none' }, { transform: 'translateY(8%) scale(1.15,.8)', offset: .2 }, { transform: 'translateY(-34%) scale(.9,1.14)', offset: .5 }, { transform: 'translateY(4%) scale(1.12,.86)', offset: .8 }, { transform: 'none' }],
        { duration: 620, delay, easing: 'ease-in-out' });
    }
    if (!result) men.get(at).firstChild.animate([0, -16, 14, -10, 7, -3, 0].map((angle, i) => ({ transform: `rotate(${angle}deg) scale(${[1, 1.25, 1.2, 1.15, 1.1, 1.05, 1][i]})` })), { duration: 720, delay: landing });
    for (let i = 0; i < (result ? 4 : 2); i++) {
      const ring = make('i');
      ring.style.cssText = `left:${12.5 * column + 6.25}%;top:${12.5 * row + 6.25}%`;
      ring.classList.toggle('gold', Boolean(result) && i % 2 > 0);
      rings.append(ring);
      // It gets thinner as it grows, like a ring in water.
      ring.animate([{ width: '0', height: '0', borderWidth: '0' }, { borderWidth: result ? '16px' : '11px', offset: .25 }, { width: result ? '230%' : '62%', height: result ? '230%' : '62%', borderWidth: '0' }],
        { duration: result ? 1300 : 750, delay: landing + (result ? 230 : 150) * i, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'backwards' }).onfinish = () => ring.remove();
    }
    // The word grows out of the king, on the side of the board where it hides the least.
    shout.classList.toggle('mate', Boolean(result));
    shout.firstChild.textContent = result ? 'Checkmate!' : 'Check!';
    shout.lastChild.textContent = result;
    const height = row < 4 ? 64 : 36, from = `translate(${12.5 * column + 6.25 - 50}cqw,${12.5 * row + 6.25 - height}cqw) scale(0)`;
    shout.style.top = `${height}%`;
    const time = result ? 2900 : 1150, easing = spring(), grown = result ? .28 : .5;
    this.shouting?.cancel();
    this.shouting = shout.animate([
      { transform: from, visibility: 'visible', easing }, { transform: 'none', offset: grown }, { transform: 'none', offset: 1 - 230 / time, easing: 'ease-in' },
      { transform: `translate(0,${100 - height}cqw) scale(0)`, visibility: 'visible' }
    ], { duration: time, delay: landing + (result ? 350 : 60) });
  }

  // A new message swells into place.
  say(message, more) {
    this.more.textContent = more;
    if (this.tour) this.past.querySelector('input').setAttribute('aria-valuetext', `${message}. ${more}`);
    if (this.line.textContent === message) return;
    this.line.textContent = message;
    if (!this.still) this.line.animate([{ transform: 'scale(.7,.5)' }, { transform: 'none' }], { duration: 600, easing: spring() });
  }

  think(wait = 0) {
    this.wonder('move', wait);
  }

  // Asks the worker for Glint's move, a hint, or a look at the whole game.
  wonder(what, wait = 0) {
    const id = ++this.asked;
    clearTimeout(this.musing);
    clearTimeout(this.waiting);
    this.ready = performance.now() + wait + pause;
    this.thinking = what;
    this.mark();
    this.musing = setTimeout(() => this.onFeel('thinking'), wait);
    if (!this.worker) {
      this.worker = new Worker(new URL('./thinker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }) => {
        if (data.id !== this.asked) return;
        this.waiting = setTimeout(() => this.answer(data), Math.max(0, this.ready - performance.now()));
      };
      this.worker.onerror = () => {
        this.stop();
        this.say('Glint lost its thread', 'Take back your move');
      };
    }
    // A hint always comes from its best level.
    this.worker.postMessage({ id, what, played: this.played, level: what === 'hint' ? levels.length - 1 : this.level === matching ? between(this.near) : this.level, side: this.side, loser: this.loser });
  }

  answer({ what, move, score, found }) {
    this.thinking = false;
    if (what === 'review') {
      this.tour = { ...found, at: this.played.length };
      this.onFeel('ready');
      this.draw();
      return found.mistakes.length ? this.poke() : this.mark();
    }
    const m = this.game.moves.find(each => text(each) === move);
    if (what === 'hint') {
      this.hint = { m, since: performance.now() };
      this.onFeel('ready');
      this.select(from(m));
      return this.onLook(this.squares.get(to(m)));
    }
    const took = this.game.board[to(m)];
    this.go(m);
    if (this.over) return;
    // It tells once when the game tips over, unless there was something else to say.
    const outlook = score > won - 200 ? 'sure' : score < -250 ? 'worried' : score > 350 ? 'proud' : '';
    if (outlook !== this.outlook && outlook && !this.quip) {
      this.speak(outlook);
      this.mark();
    }
    this.outlook = outlook;
    this.onFeel(outlook === 'worried' ? 'worried' : took || this.game.check || outlook === 'sure' ? 'pleased' : 'ready');
  }

  get puzzles() {
    try { return JSON.parse(localStorage.getItem(puzzlesKey)).filter(({ fen, line }) => fen && line.length); } catch { return []; }
  }

  set puzzles(all) { localStorage.setItem(puzzlesKey, JSON.stringify(all)); }

  // The puzzles you have yet to solve: first the new ones, and then those you needed help with.
  get unsolved() { return this.puzzles.filter(({ solved }) => !solved).sort((a, b) => (a.tried ?? 0) - (b.tried ?? 0) || b.at - a.at); }

  // Looks for puzzles in the game on the board, while you go on with something else.
  dig(from) {
    const { played, side } = this, game = played.join(' ');
    if (played.length < 8 || localStorage.getItem(minedKey) === game || this.queue.some(each => each.game === game)) return;
    this.queue.unshift({ played: [...played], side, at: Date.now(), game, from });
    this.sift();
  }

  // Goes through the games one at a time.
  sift() {
    if (this.miner) return;
    const next = this.queue[0];
    if (!next) return;
    const { played, side, at, from, name, game } = next, miner = this.miner = new Worker(new URL('./thinker.js', import.meta.url), { type: 'module' });
    const done = found => {
      miner.terminate();
      this.miner = null;
      this.queue = this.queue.filter(each => each !== next);
      const all = this.puzzles, fresh = found.filter(({ id }) => !all.some(each => each.id === id)).map(each => ({ ...each, at, ...from && { from } }));
      if (fresh.length) {
        // The ones you solved longest ago make room.
        const spare = all.sort((a, b) => (a.solved ?? Infinity) - (b.solved ?? Infinity) || a.at - b.at).slice(Math.max(0, all.length + fresh.length - kept));
        this.puzzles = [...spare, ...fresh];
      }
      if (from && name && name === this.names[from]?.name) {
        // So it goes on from here if you close the page.
        this.setName(from, { seen: at + 1 });
        this.news[from].found += fresh.length;
        this.news[from].left--;
      } else if (game) {
        localStorage.setItem(minedKey, game);
        if (this.over && this.played.join(' ') === game) this.mined = fresh.length;
      }
      if (fresh.length) this.mark();
      this.tellPuzzles();
      this.sift();
    };
    miner.onmessage = ({ data: { found } }) => done(found);
    miner.onerror = () => done([]);
    miner.postMessage({ what: 'puzzles', played, side });
  }

  // Your names on the sites, how far Glint has come through your games there, and when it last asked.
  get names() {
    try { return JSON.parse(localStorage.getItem(namesKey)) ?? {}; } catch { return {}; }
  }

  setName(site, more) { localStorage.setItem(namesKey, JSON.stringify({ ...this.names, [site]: { ...this.names[site], ...more } })); }

  // You typed a name, or took it away.
  rename(site, name) {
    if (name === (this.names[site]?.name ?? '')) return;
    this.queue = this.queue.filter(each => each.from !== site);
    this.setName(site, { name, seen: 0, asked: 0 });
    delete this.news[site];
    this.tellPuzzles();
    this.gather();
  }

  // Asks the sites for games you have finished since the last time.
  async gather() {
    for (const site of Object.keys(sites)) {
      const { name, seen = 0, asked = 0 } = this.names[site] ?? {};
      if (!name || Date.now() - asked < hour || this.queue.some(({ from }) => from === site)) continue;
      this.setName(site, { asked: Date.now() });
      this.news[site] = { asking: true };
      this.tellPuzzles();
      const news = { found: 0, left: 0, games: 0 };
      let fresh = [];
      try { fresh = await games[site](name, seen); } catch (error) {
        news.error = error.message;
        // Try again the next time you come by.
        if (this.names[site]?.name === name) this.setName(site, { asked: 0 });
      }
      if (this.names[site]?.name !== name) continue;
      news.left = news.games = fresh.length;
      this.news[site] = news;
      this.queue.push(...fresh.map(each => ({ ...each, from: site, name })));
      this.tellPuzzles();
      this.sift();
    }
  }

  askPuzzles() {
    const { puzzleDialog } = this, { elements } = puzzleDialog.querySelector('form');
    for (const site of Object.keys(sites)) elements[site].value = this.names[site]?.name ?? '';
    elements.difficulty.value = this.difficulty;
    this.tellPuzzles();
    puzzleDialog.showModal();
    this.gather();
  }

  get difficulty() {
    const kept = localStorage.getItem(difficultyKey);
    return kept in difficulties ? kept : 'easiest';
  }

  tellPuzzles() {
    const { puzzleDialog, puzzles, unsolved, news } = this, own = puzzleDialog.querySelector('[value=own]');
    own.disabled = !puzzles.length;
    own.textContent = `From your games${unsolved.length ? ` · ${unsolved.length}` : ''}`;
    puzzleDialog.querySelector('.about').textContent = !puzzles.length ? 'Finish a game, and the chances you missed become puzzles here.' : unsolved.length ? 'Chances you missed in your own games.' : 'You have solved them all. You can solve them again, or get new ones.';
    puzzleDialog.querySelector('.found').textContent = Object.entries(news).map(([site, { asking, error, left, games, found }]) => {
      const { name } = this.names[site], label = sites[site], many = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
      if (asking) return `Asking ${label}…`;
      if (error) return error === 'unknown' ? `${label} knows no one called ${name}.` : error === 'busy' ? `${label} is busy. Try again in a few minutes.` : `Couldn’t reach ${label}.`;
      if (left) return `Looking through ${many(left, 'game')} from ${label}…`;
      return games ? `${label}: ${found ? many(found, 'new puzzle') : 'no new puzzles'} in ${many(games, 'game')}.` : `No new games on ${label}.`;
    }).join(' ');
  }

  // Puts a puzzle on the board. The game stays where you left it.
  pose(saved) {
    saved ??= this.unsolved[0] ?? this.puzzles.sort((a, b) => (a.solved ?? 0) - (b.solved ?? 0))[0];
    if (!saved) return this.puzzle && this.leave();
    this.stop();
    const game = new Chess(saved.fen);
    Object.assign(this, { game, side: -game.turn, played: [], over: null, loser: 0, last: null, selected: null, hint: null, tour: null, quip: 'Watch my move…' });
    this.puzzle = { ...saved, step: 0, helped: false, nudges: 0, busy: true };
    this.lay();
    this.onFeel('ready');
    this.later(900, () => this.reply());
  }

  // Gets one from Lichess. The board stays as it is until then.
  async borrow() {
    this.stop();
    const waiting = this.puzzle = { borrowed: true, busy: true, asking: true, line: [] };
    Object.assign(this, { selected: null, hint: null, quip: null });
    this.mark();
    this.onFeel('thinking');
    try {
      const found = await puzzle(this.difficulty);
      if (this.puzzle === waiting) this.pose({ ...found, borrowed: true });
    } catch (error) {
      if (this.puzzle !== waiting) return;
      Object.assign(waiting, { asking: false, error: error.message });
      this.mark();
      this.onFeel('worried');
    }
  }

  // Puts these moves on the board, seen from one side.
  show(played, side) {
    const game = new Chess(), moves = played.map(each => {
      const m = game.moves.find(one => text(one) === each);
      game.play(m);
      return m;
    });
    Object.assign(this, { game, side, played: [...played], over: null, loser: 0, last: game.turn === side ? moves.at(-1) ?? null : null, selected: null, hint: null, tour: null, quip: null, mined: 0, adapted: false });
    if (this.crownDialog.open) this.crownDialog.close();
    this.lay();
  }

  // Back to the game.
  leave() {
    this.puzzle = null;
    this.refresh();
  }

  // What happens next in the puzzle, unless you left it.
  later(wait, next) {
    clearTimeout(this.coming);
    this.coming = setTimeout(next, wait);
  }

  // Glint's move in a puzzle.
  reply() {
    const { puzzle, game } = this, m = game.moves.find(each => text(each) === puzzle.line[puzzle.step]);
    if (!m) return this.leave();
    const taken = game.board[to(m)];
    game.play(m);
    puzzle.step++;
    puzzle.nudges = 0;
    puzzle.busy = false;
    this.last = m;
    this.quip = null;
    this.move(m);
    this.onLook(this.squares.get(to(m)));
    this.play(game.check ? 'check' : taken ? 'take' : 'move');
  }

  // Your move in a puzzle. Any checkmate is right, and otherwise only the one it asks for.
  attempt(m) {
    const { puzzle, game, last } = this, { step, line, missed } = puzzle, taken = game.board[to(m)];
    game.play(m);
    const mate = game.over === 'checkmate', right = mate || text(m) === line[step];
    Object.assign(this, { selected: null, hint: null, last: null });
    puzzle.busy = true;
    if (!right) {
      puzzle.helped = true;
      this.speak('wrong');
      if (step === 1 && text(m) === missed) this.quip = 'You played that back then';
      this.move(m);
      this.play('bump');
      this.onFeel('shocked');
      return this.later(1300, () => {
        game.back();
        this.last = last;
        puzzle.busy = false;
        this.quip = 'Try another move';
        this.lay();
        this.onFeel('ready');
      });
    }
    puzzle.step++;
    puzzle.done = mate || puzzle.step >= line.length;
    this.speak(!puzzle.done ? 'right' : puzzle.helped ? 'helped' : 'solved');
    if (puzzle.done) this.settle();
    this.move(m);
    if (!puzzle.done) {
      this.play(game.check ? 'check' : taken ? 'take' : 'move');
      if (game.check) this.strike();
      return this.later(game.check ? 1500 : 1000, () => this.reply());
    }
    this.play('won');
    if (mate) {
      this.loser = game.turn;
      this.mark();
      this.strike('Solved!');
    }
    this.onFeel('solved', this.squares.get(to(m)));
  }

  // One you solved by yourself is done. The others come back later.
  settle() {
    const { id, helped } = this.puzzle, now = Date.now();
    this.puzzles = this.puzzles.map(each => each.id !== id ? each : { ...each, tried: now, ...!helped && { solved: now } });
  }

  // Glint first tells which piece to look at, and then where it goes. Once the puzzle is solved, it brings the next one.
  nudge() {
    const { puzzle, game } = this;
    if (puzzle.error || puzzle.done && (puzzle.borrowed || !this.unsolved.some(({ id }) => id !== puzzle.id))) return this.borrow();
    if (puzzle.done) return this.pose();
    if (puzzle.busy) return;
    const m = game.moves.find(each => text(each) === puzzle.line[puzzle.step]);
    this.quip = `Look at your ${names[Math.abs(game.board[from(m)])]}`;
    if (puzzle.nudges++) {
      puzzle.helped = true;
      this.hint = { m, since: performance.now() };
      this.onLook(this.squares.get(to(m)));
      return this.select(from(m));
    }
    this.mark();
    this.onLook(this.squares.get(from(m)));
  }

  // Shows the board as it was after so many moves.
  visit(at) {
    const { tour, played, side } = this, game = new Chess(), find = each => game.moves.find(m => text(m) === each);
    const name = m => castles(m) ? 'castle' : `${names[Math.abs(game.board[from(m)])]} to ${nameOf(to(m))}`, slip = tour.mistakes.find(({ index }) => index + 1 === at);
    let last = null;
    for (const each of played.slice(0, Math.max(0, at - 1))) game.play(find(each));
    if (at) {
      last = find(played[at - 1]);
      const better = slip && find(slip.better);
      Object.assign(tour, { told: `${game.turn === side ? 'You' : this.other}: ${name(last)}`, better: better && `Better: ${name(better)}` });
      this.point(better);
      game.play(last);
    } else this.point();
    Object.assign(tour, { at, slip });
    Object.assign(this, { game, last });
    this.lay();
    if (last) this.onLook(this.squares.get(to(last)));
  }

  // An arrow grows from the piece that should have moved.
  point(m) {
    this.arrow.replaceChildren();
    if (!m) return;
    const [[a, b], [c, d]] = [from(m), to(m)].map(at => this.spot(at)), length = Math.hypot(c - a, d - b);
    this.arrow.innerHTML = `<svg viewBox="0 0 8 8" aria-hidden="true"><g transform="translate(${a + .5} ${b + .5}) rotate(${Math.atan2(d - b, c - a) * 180 / Math.PI})"><path d="M.06 -.07H${length - .3}V-.24L${length + .12} 0L${length - .3} .24V.07H.06Z"/></g></svg>`;
    if (!this.still) this.arrow.querySelector('path').animate([{ transform: 'scale(0,.4)' }, { transform: 'none' }], { duration: 650, delay: 250, easing: spring(), fill: 'backwards' });
  }

  // Leafing through the game: a swipe over the board is one move, and a long one is more. The line below goes anywhere.
  leaf() {
    const { board, past } = this, range = past.querySelector('input');
    const go = at => {
      at = Math.max(0, Math.min(this.played.length, at));
      if (at !== this.tour.at) this.visit(at);
    };
    let swipe, held = false;
    board.addEventListener('pointerdown', e => { if (this.tour && e.isPrimary && e.button === 0) swipe = { id: e.pointerId, x: e.clientX, gone: 0 }; });
    board.addEventListener('pointermove', e => {
      if (e.pointerId !== swipe?.id || !this.tour) return;
      const way = swipe.x - e.clientX, gone = Math.sign(way) * Math.max(0, Math.ceil((Math.abs(way) - 24) / (board.clientWidth / 4)));
      if (gone === swipe.gone) return;
      board.setPointerCapture(e.pointerId);
      go(this.tour.at + gone - swipe.gone);
      swipe.gone = gone;
    });
    for (const kind of ['pointerup', 'pointercancel']) board.addEventListener(kind, () => swipe = null);
    range.addEventListener('pointerdown', () => held = true);
    for (const kind of ['pointerup', 'pointercancel']) range.addEventListener(kind, () => held = false);
    range.oninput = () => {
      // A finger is too wide to hit one move, so it is drawn to the mistakes.
      const at = Number(range.value), reach = held ? 9 * this.played.length / range.clientWidth : 0;
      const near = this.tour.mistakes.map(({ index }) => index + 1).filter(each => Math.abs(each - at) <= reach).sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
      go(near[0] ?? at);
    };
  }

  // The line shows who was ahead: the more of your colour, the better it was for you.
  draw() {
    const { past, played, side, tour } = this, end = played.length;
    const points = tour.scores.map((score, at) => [100 * at / end, 50 - 46 * Math.tanh(score * side / 450)]);
    const path = points.slice(1).reduce((sum, [x, y], i) => {
      const [was, high] = points[i], middle = (was + x) / 2;
      return `${sum}C${middle} ${high} ${middle} ${y} ${x} ${y}`;
    }, `M-20 100V${points[0][1]}H0`);
    past.dataset.side = side > 0 ? 'white' : 'black';
    past.querySelector('path').setAttribute('d', `${path}H120V100Z`);
    past.querySelector('div').replaceChildren(...tour.mistakes.map(({ index, side: whose }) => {
      const dot = make('i', whose === side ? '' : 'theirs'), [x, y] = points[index + 1];
      dot.style.cssText = `left:${x}%;top:${Math.max(20, Math.min(80, y))}%`;
      return dot;
    }));
    past.querySelector('input').max = end;
  }

  // Where a square is, seen from your side.
  spot(at) {
    const row = at >> 4, column = at & 7;
    return this.side > 0 ? [column, row] : [7 - column, 7 - row];
  }

  place(man, at) {
    const [column, row] = this.spot(at);
    man.style.translate = `${100 * column}% ${100 * row}%`;
  }

  // The piece slides, and what it takes gives way.
  move(m) {
    const man = this.men.get(from(m)), kind = this.game.board[to(m)], taken = this.men.get(to(m));
    if (taken) this.remove(taken, to(m), 130);
    this.men.delete(from(m));
    this.men.set(to(m), man);
    if (man.kind !== kind) this.shape(man, kind);
    this.lay();
    if (!this.still) man.animate([{ scale: '1' }, { scale: '.86 1.12', offset: .25 }, { scale: '1.16 .84', offset: .5 }, { scale: '.96 1.05', offset: .75 }, { scale: '1' }], 480);
  }

  get still() { return document.body.classList.contains('still'); }

  shape(man, kind) {
    man.kind = kind;
    man.className = `man ${kind > 0 ? 'white' : 'black'}`;
    man.innerHTML = drawing(kind);
  }

  remove(man, at, delay = 0) {
    if (this.men.get(at) === man) this.men.delete(at);
    if (this.still) return man.remove();
    man.animate([{ scale: '1' }, { scale: '1.25 .7', offset: .35 }, { scale: '0' }], { duration: 260, delay, easing: 'ease-in', fill: 'forwards' }).onfinish = () => man.remove();
  }

  // Brings every piece to where it belongs. One that is out of place goes to the nearest square that misses one like it.
  lay() {
    const { men, game } = this, missing = [];
    for (const at of this.squares.keys()) if (game.board[at] && men.get(at)?.kind !== game.board[at]) missing.push(at);
    const astray = [...men].filter(([at, man]) => man.kind !== game.board[at]);
    for (const [at] of astray) men.delete(at);
    const far = (a, b) => Math.hypot((a >> 4) - (b >> 4), (a & 7) - (b & 7));
    for (const at of missing) {
      const [near] = astray.filter(([, man]) => man.kind === game.board[at]).sort(([a], [b]) => far(a, at) - far(b, at));
      if (near) {
        astray.splice(astray.indexOf(near), 1);
        men.set(at, near[1]);
        continue;
      }
      const man = make('div');
      this.shape(man, game.board[at]);
      this.board.append(man);
      men.set(at, man);
      if (!this.still) man.animate([{ scale: '0' }, { scale: '1.15', offset: .6 }, { scale: '1' }], { duration: 420, delay: 12 * (at & 7) + 20 * (at >> 4), fill: 'backwards' });
    }
    for (const [at, man] of astray) this.remove(man, at);
    for (const [at, man] of men) this.place(man, at);
    this.mark();
  }

  // Shows where the chosen piece can go, the last move, and a king in danger.
  mark() {
    const { game, selected, last, side, over } = this, yours = this.loser === -side, mine = this.mine, check = game.check;
    const moves = mine ? game.moves : [], targets = new Set(moves.filter(m => from(m) === selected).map(to)), movable = new Set(moves.map(from));
    for (const [at, button] of this.squares) {
      const piece = game.board[at], [column, row] = this.spot(at), { classList } = button;
      button.style.gridArea = `${row + 1}/${column + 1}`;
      classList.toggle('mine', movable.has(at));
      classList.toggle('chosen', at === selected);
      classList.toggle('target', targets.has(at));
      classList.toggle('prey', targets.has(at) && Boolean(piece));
      classList.toggle('left', Boolean(last) && at === from(last));
      classList.toggle('advised', at === (this.hint && to(this.hint.m)));
      classList.toggle('danger', check && at === game.kings[game.turn + 1]);
      button.firstChild.textContent = row === 7 ? nameOf(at)[0] : '';
      button.dataset.rank = column === 0 ? nameOf(at)[1] : '';
      button.setAttribute('aria-label', nameOf(at) + (piece ? `, ${piece > 0 ? 'white' : 'black'} ${names[Math.abs(piece)]}` : '') + (targets.has(at) ? ', can move here' : ''));
      button.setAttribute('aria-pressed', String(at === selected));
      button.tabIndex = -1;
    }
    const focus = [...this.squares.values()].find(button => button === document.activeElement) ?? this.squares.get(selected ?? 100);
    focus.tabIndex = 0;
    for (const [at, man] of this.men) {
      man.classList.toggle('up', at === selected);
      man.classList.toggle('fallen', Boolean(this.loser) && (!this.tour || this.tour.at === this.played.length) && at === game.kings[game.turn + 1]);
    }
    this.root.classList.toggle('over', Boolean(over));
    this.undo.disabled = this.played.length < (side > 0 ? 1 : 2);
    // Before the first move there is nothing to take back, so puzzles can have that place.
    const { puzzle } = this;
    const { match } = this;
    this.train.hidden = Boolean(puzzle) || Boolean(match) || !this.undo.disabled;
    this.undo.hidden = Boolean(puzzle) || Boolean(match) || !this.train.hidden;
    this.root.querySelector('.new').textContent = match ? match.button : puzzle ? 'Back to game' : 'New game';
    this.root.classList.toggle('timed', Boolean(match?.times));
    this.root.querySelector('.them b').textContent = this.other;
    this.root.classList.toggle('solved', Boolean(puzzle?.done));
    const lead = [...game.board].reduce((sum, piece) => sum + Math.sign(piece) * side * [0, 1, 3, 3, 5, 9, 0][Math.abs(piece)], 0);
    const { thinking, hint, quip, tour } = this, end = this.played.length, name = m => `${names[Math.abs(game.board[to(m)])]} to ${nameOf(to(m))}`, big = each => each[0].toUpperCase() + each.slice(1);
    const standing = this.name + (lead ? ` · ${lead > 0 ? 'You lead' : 'Glint leads'} by ${Math.abs(lead)}` : '');
    this.seat.setAttribute('aria-label', puzzle?.error ? 'Try again' : puzzle?.done ? 'Next puzzle' : over ? tour ? 'Next mistake, or the end of the game' : 'Look back at the game' : match ? 'Glint' : 'Ask Glint for a hint');
    this.root.classList.toggle('touring', Boolean(tour));
    this.board.classList.toggle('leafing', Boolean(tour));
    if (tour) {
      this.past.querySelector('input').value = tour.at;
      [...this.past.querySelectorAll('i')].forEach((dot, i) => dot.classList.toggle('here', tour.mistakes[i] === tour.slip));
    } else this.point();
    if (puzzle && !puzzle.fen) this.say(puzzle.asking ? 'Finding a puzzle…' : 'No puzzle came', puzzle.asking ? 'From Lichess' : `${puzzle.error === 'busy' ? 'Lichess is busy.' : 'Couldn’t reach Lichess.'} Tap me to try again`);
    else if (puzzle) {
      const more = this.unsolved.filter(({ id }) => id !== puzzle.id).length, day = new Date(puzzle.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
      const next = puzzle.borrowed ? 'Tap me for the next one' : more ? `Tap me for the next one, ${more} left` : 'Tap me for one from Lichess';
      this.say(hint ? `Try ${names[Math.abs(game.board[from(hint.m)])]} to ${nameOf(to(hint.m))}` : quip ?? (puzzle.step > 1 ? 'Find the next move' : 'Find the best move'),
        puzzle.done ? `${puzzle.helped && !puzzle.borrowed ? 'I’ll ask you again later. ' : ''}${next}` : puzzle.borrowed ? `From Lichess, rated ${puzzle.rating}` : `You missed this on ${puzzle.from ? `${sites[puzzle.from]}, ` : ''}${day}`);
    } else if (thinking === 'review') this.say('Thinking back…', match ? 'From Lichess' : this.name);
    else if (tour && (tour.at < end || tour.slip)) {
      const { at, slip } = tour, score = tour.scores[at] * side, ahead = score > 0 ? 'You are' : `${this.other} is`, yours = tour.mistakes.filter(each => each.side === side);
      const whose = slip?.side === side ? yours.length > 1 ? `Your mistake ${yours.indexOf(slip) + 1} of ${yours.length}` : 'Your mistake' : `${this.other}’s mistake`;
      this.say(at ? tour.told : 'The start', slip ? `${whose} · ${tour.better}` : `Move ${Math.ceil(at / 2)} · ${Math.abs(score) < 80 ? 'Even' : `${ahead} ${Math.abs(score) < 250 ? 'a little ' : ''}ahead`}`);
    } else if (tour && !tour.mistakes.length) this.say('No big mistakes!', 'Swipe the board to go through the game');
    else if (match) this.say(...match.words(m => `${this.other}: ${name(m)}`));
    else if (over) this.say(over !== 'checkmate' ? 'It’s a draw' : yours ? 'Checkmate. You won!' : 'Checkmate. Glint won', draws[over] ? `${draws[over]} · Tap Glint to look back` : `${this.mined ? `${this.mined > 1 ? 'New puzzles' : 'A new puzzle'} in New game.` : this.adapted ? yours ? 'I’ll try harder next time.' : 'I’ll go easier next time.' : after[yours ? 'won' : 'lost'][end % 3]} Tap me to look back`);
    else if (hint) this.say(`Try ${names[Math.abs(game.board[from(hint.m)])]} to ${nameOf(to(hint.m))}`, standing);
    else if (thinking || !mine) this.say(quip ?? 'Glint is thinking…', standing);
    else if (last) this.say(quip ?? (check ? 'You are in check' : `Glint: ${name(last)}`), quip ? `${check ? 'Check · ' : ''}${big(name(last))}` : standing);
    else this.say(quip ?? (check ? 'You are in check' : 'Your turn'), standing);
  }

  // Where the star sits: at the corner of the square that Glint moved to.
  get star() {
    const { hint, last } = this;
    if (this.thinking || !hint && !last) return null;
    // For a hint, it hops between the piece and where to put it.
    const at = !hint ? to(last) : Math.floor((performance.now() - hint.since) / 1100) % 2 ? to(hint.m) : from(hint.m), box = this.squares.get(at).getBoundingClientRect();
    if (hint) return { x: box.x + box.width / 2, y: box.y + box.height / 2, size: .3 * box.width };
    return { x: box.right - .14 * box.width, y: box.y + .14 * box.height, size: Math.max(6, .19 * box.width) };
  }

  // A move, or something else you said about the game.
  hear(said) { return hear(this, said); }

  // What Glint can tell about the game in a conversation.
  tell() {
    const { over, side } = this;
    if (this.match) return this.match.tell();
    if (this.puzzle) return { puzzle: 'The person is solving a chess puzzle. Don’t give the answer away. Tapping your face gives a hint.', solved: Boolean(this.puzzle.done) };
    return {
      level: this.name, person_plays: side > 0 ? 'white' : 'black', moves_so_far: this.played.join(' ') || 'none', board: standing(this.game),
      ...over ? { result: over !== 'checkmate' ? `draw, ${draws[over].toLowerCase()}` : this.loser === side ? 'you won' : 'the person won' } : { turn: this.mine ? 'the person' : 'you' }
    };
  }
}
