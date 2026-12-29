import { Chess, text, to, worth } from './chess.js';
import { step } from './sites.js';

// A game against a person on Lichess, on the chess page's board. Glint only watches and cheers here. It gives no hints and
// shows no opinion of the position, because Lichess forbids all help.
const optionsKey = 'glint-lichess-options';
const times = [[10, 0], [10, 5], [15, 10], [30, 0], [30, 20]];  // Lichess only pairs strangers for games from about 8 minutes through this door.
const pace = (minutes, increment) => `${minutes} min${increment ? ` + ${increment} s a move` : ''}`;
const rest = time => new Promise(resolve => setTimeout(resolve, time));
const failures = {
  away: ['Couldn’t reach Lichess', 'Tap me to try again'], busy: ['Lichess is busy', 'Wait a minute, and tap me to try again'],
  expired: ['Lichess forgot you', 'Log in again under New game'], left: ['I stopped looking', 'You were away. Tap me to look again'],
  gone: ['That game is not there', 'It may have ended'], declined: ['They said no', 'Maybe another time'], missing: ['No such player', 'Check the name'],
  refused: ['Lichess said no', 'Try something else']
};
const clock = time => {
  const left = Math.max(0, time), minutes = Math.floor(left / 60000), seconds = left / 1000 % 60;
  return left < 10000 ? seconds.toFixed(1) : `${minutes}:${String(Math.floor(seconds)).padStart(2, '0')}`;
};

export class Match {
  phase = null;  // seeking, waiting for a friend, joining, playing, over or failed. Without one, the board is Glint's.
  known = new Map();  // Your games that are going on at Lichess.

  constructor(game, lichess, { dialog, optionsDialog, inviteDialog, onOpen, onName }) {
    Object.assign(this, { game, lichess, dialog, optionsDialog, inviteDialog, onOpen, onName });
    const { elements } = dialog.querySelector('form');
    elements.time.append(...times.map(time => Object.assign(document.createElement('option'), { value: time.join('+'), textContent: pace(...time) })));
    dialog.querySelector('form').onsubmit = e => {
      const what = e.submitter?.value;
      if (what === 'cancel') return;
      if (what === 'login') return void lichess.login();
      if (what === 'resume') return this.start(this.ongoing);
      const [minutes, increment] = elements.time.value.split('+').map(Number), rated = elements.rated.checked, rival = elements.rival.value.trim();
      localStorage.setItem(optionsKey, JSON.stringify({ time: elements.time.value, rated, rival }));
      if (what === 'friend' && !rival) {
        e.preventDefault();
        return elements.rival.focus();
      }
      this.seek({ minutes, increment, rated, ...what === 'friend' && { rival } });
    };
    // Enter in the name challenges the friend.
    elements.rival.onkeydown = e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      dialog.querySelector('[value=friend]').click();
    };
    dialog.querySelector('[data-logout]').onclick = () => {
      this.quiet();
      lichess.logout();
      this.fill();
    };
    optionsDialog.querySelector('form').onsubmit = e => {
      const what = e.submitter?.value;
      if (what && what !== 'cancel') this.act(what);
    };
    inviteDialog.querySelector('form').onsubmit = e => { this.reply(e.submitter?.value === 'accept'); };
    inviteDialog.oncancel = () => this.reply(false);
    document.addEventListener('visibilitychange', () => {
      // Nobody should be paired with someone who isn't there. A friend is another matter: you may be writing to them.
      if (document.hidden && this.phase === 'seeking') {
        this.search.abort();
        this.fail('left');
      }
      this.listen();
    });
  }

  get active() { return Boolean(this.phase); }
  get live() { return this.phase === 'playing'; }
  get busy() { return ['seeking', 'waiting', 'joining'].includes(this.phase); }

  open() {
    this.fill();
    this.dialog.showModal();
    this.listen();
  }

  fill() {
    const { dialog, lichess } = this, { elements } = dialog.querySelector('form');
    let saved;
    try { saved = JSON.parse(localStorage.getItem(optionsKey)); } catch { /* The first time, then. */ }
    elements.time.value = saved?.time ?? '10+0';
    if (!elements.time.value) elements.time.value = '10+0';
    elements.rated.checked = saved?.rated === true;
    elements.rival.value = saved?.rival ?? '';
    dialog.querySelector('.out').hidden = lichess.connected;
    dialog.querySelector('.in').hidden = !lichess.connected;
    dialog.querySelector('.who').textContent = lichess.name;
    this.offer();
  }

  // A game that you began somewhere else.
  offer() {
    const [[id, name] = []] = this.known, resume = this.dialog.querySelector('[value=resume]');
    this.ongoing = id;
    resume.hidden = !id;
    resume.textContent = `Go on against ${name}`;
  }

  // Lichess sent you back after the login.
  async returned() {
    try {
      await this.lichess.finish();
      this.onName(this.lichess.name);
    } catch (error) {
      console.warn('Lichess', error);
      this.dialog.querySelector('.problem').textContent = error.code === 'denied' ? 'You didn’t let Glint in.' : 'The login didn’t work. Try again.';
    }
    this.open();
  }

  // Hears about invitations and games while you look at the board, and while you wait for one.
  listen() {
    const { lichess, game } = this, wanted = lichess.connected && (this.phase === 'seeking' || this.phase === 'waiting' || !document.hidden && (game.shown() || this.dialog.open));
    if (!wanted) return this.quiet();
    if (lichess.game && !this.active) this.start(lichess.game, true);
    this.hush ??= lichess.events(event => this.hear(event), state => {
      if (state === 'on') this.heard?.();
      else if (state !== 'off') {
        this.hush = null;
        if (this.busy) this.fail(state === 'expired' ? state : 'away');
      }
    });
  }

  quiet() {
    this.hush?.();
    this.hush = null;
  }

  hear({ type, game, challenge, compat }) {
    if (type === 'gameStart') {
      const { gameId: id, opponent, speed, variant } = game;
      if (compat?.board === false || game.compat?.board === false || speed === 'correspondence' || variant && variant.key !== 'standard') return;
      const fresh = !this.known.has(id);
      this.known.set(id, opponent?.username ?? 'someone');
      if (id === this.accepted || this.phase === 'waiting' && id === this.challenge || this.phase === 'seeking' && fresh && this.asking) this.start(id);
      this.offer();
    } else if (type === 'gameFinish') {
      this.known.delete(game.gameId);
      this.offer();
      if (game.gameId === this.id && game.ratingDiff !== undefined) {
        this.change = game.ratingDiff;
        this.game.mark();
      }
    } else if (type === 'challenge') this.invite(challenge, compat);
    else if (type === 'challengeCanceled' && challenge.id === this.invited) {
      this.invited = null;
      this.inviteDialog.close();
    }
  }

  invite({ id, challenger, variant, speed, rated, timeControl }, compat) {
    if (this.busy || this.live || this.invited || id === this.challenge || challenger.name === this.lichess.name || compat?.board === false || variant.key !== 'standard' || timeControl.type !== 'clock' || speed === 'correspondence') return;
    const { inviteDialog } = this;
    this.invited = id;
    inviteDialog.querySelector('h2').textContent = `${challenger.name} wants to play`;
    inviteDialog.querySelector('p').textContent = `${challenger.rating ? `Rated ${challenger.rating}. ` : ''}${pace(Math.round(timeControl.limit / 6) / 10, timeControl.increment)}, ${rated ? 'counts for your rating' : 'just for fun'}.`;
    for (const other of document.querySelectorAll('dialog[open]')) if (other === this.dialog) other.close();
    inviteDialog.showModal();
    this.game.play('check');
  }

  async reply(yes) {
    const id = this.invited;
    this.invited = null;
    if (!id) return;
    if (yes) {
      this.accepted = id;
      this.take('joining');
    }
    try {
      await this.lichess.answer(id, yes);
      if (yes) this.start(id);
    } catch (error) { if (yes) this.fail(error.code === 'missing' ? 'gone' : error.code); }
  }

  // Takes over the board. Your game against Glint waits.
  take(phase) {
    const { game } = this;
    clearInterval(this.ticking);
    this.close?.();
    game.stop();
    Object.assign(this, { phase, id: null, rival: null, moves: [], pending: null, times: null, draw: '', back: false, gone: null, note: '', change: undefined, online: true, close: null });
    game.puzzle = null;
    game.match = this;
    game.show([], 1);
    game.onFeel(phase === 'joining' ? 'ready' : 'thinking');
  }

  // Looks for anyone, or asks one player.
  async seek(options) {
    const { lichess } = this;
    this.options = options;
    this.take(options.rival ? 'waiting' : 'seeking');
    this.challenge = null;
    this.asking = false;
    const search = this.search = new AbortController(), { signal } = search, still = () => this.search === search && !signal.aborted && (this.phase === 'waiting' || this.phase === 'seeking');
    try {
      // First it hears of the games you already have, so that it can tell the new one.
      if (this.hush) this.listen();
      else {
        const ready = new Promise(resolve => this.heard = resolve);
        this.listen();
        await Promise.race([ready, rest(8000)]);
        await rest(500);
      }
      while (still()) {
        this.asking = true;
        const answer = await lichess.seek(options, signal, id => this.challenge = id);
        if (!still()) return;
        if (answer === 'accepted') return this.start(this.challenge);
        if (options.rival) return this.fail('declined');
        // Someone came, or the time was up.
        await rest(4000);
      }
    } catch (error) { if (still()) this.fail(error.code ?? 'away', error.detail); }
  }

  fail(code, detail = '') {
    this.search?.abort();
    clearInterval(this.ticking);
    this.close?.();
    this.close = null;
    Object.assign(this, { phase: 'failed', failure: code in failures ? code : 'refused', detail });
    this.game.onFeel('worried');
    this.game.mark();
  }

  // Joins a game, also after a reload.
  start(id, back = false) {
    if (this.id === id && (this.phase === 'joining' || this.live)) return;
    this.search?.abort();
    this.take('joining');
    Object.assign(this, { id, resumed: back, accepted: null });
    this.lichess.game = id;
    this.dialog.close();
    if (!back) {
      this.onOpen();
      this.game.play('heard');
    }
    this.close = this.lichess.follow(`/api/board/game/stream/${id}`, event => this.follow(event), {
      over: () => this.phase === 'over',
      onState: state => {
        if (state === 'on' || state === 'off') {
          this.online = state === 'on';
          return this.game.mark();
        }
        this.lichess.game = null;
        this.fail(state === 'missing' ? 'gone' : state);
      }
    });
    this.ticking = setInterval(() => this.tick(), 200);
  }

  follow(event) {
    if (event.type === 'gameFull') {
      const { white, black, clock: given, rated, initialFen, variant, state } = event, side = black.name === this.lichess.name ? -1 : 1, other = side > 0 ? black : white;
      if (variant.key !== 'standard' || initialFen !== 'startpos') {
        this.lichess.game = null;
        return this.fail('refused', 'Glint only knows ordinary chess');
      }
      this.rival = { name: other.name ?? (other.aiLevel ? `Stockfish ${other.aiLevel}` : 'Someone'), rating: other.rating };
      this.terms = `${given ? pace(given.initial / 60000, given.increment / 1000) : 'No clock'}${rated ? ', rated' : ''}`;
      const first = this.phase === 'joining';
      if (first) this.phase = 'playing';
      if (this.game.side !== side) this.game.show([], side);
      this.update(state, first);
      if (first) this.game.onFeel('ready');
    } else if (event.type === 'gameState') this.update(event);
    else if (event.type === 'opponentGone') {
      this.gone = event.gone ? { until: Date.now() + 1000 * (event.claimWinInSeconds ?? 0), claim: event.claimWinInSeconds !== undefined } : null;
      this.game.mark();
    }
  }

  update(state, quietly = false) {
    const { game } = this, board = new Chess(), moves = [], mine = game.side > 0 ? 'w' : 'b', theirs = mine === 'w' ? 'b' : 'w';
    for (const each of state.moves.split(' ').filter(Boolean)) {
      const m = step(board, each);
      moves.push(text(m));
      board.play(m);
    }
    this.moves = moves;
    const { played } = game, same = moves.every((move, i) => played[i] === undefined || played[i] === move);
    // Your own move is already on the board when Lichess tells of it.
    if (same && moves.length === played.length + 1 && !quietly) this.make(step(game.game, moves.at(-1)));
    else if (!(same && (moves.length === played.length || this.pending && moves.length === played.length - 1))) game.show(moves, game.side);
    if (moves.length >= played.length) this.pending = null;
    this.times = { w: state.wtime, b: state.btime, at: performance.now(), runs: moves.length > 1 && this.terms !== 'No clock' };
    this.draw = state[`${theirs}draw`] ? 'offered' : state[`${mine}draw`] ? 'sent' : '';
    this.back = Boolean(state[`${theirs}takeback`]);
    this.first = moves.length < 2 && state.expiration ? Date.now() + state.expiration.millisToMove - state.expiration.idleMillis : 0;
    if (state.status !== 'started' && state.status !== 'created') return this.end(state);
    game.mark();
    this.tick();
  }

  // Puts a move on the board, yours or theirs.
  make(m) {
    const { game } = this, mine = game.game.turn === game.side;
    game.game.play(m);
    const taken = Math.abs(game.game.past.at(-6)), { check } = game.game, big = worth[taken] > 300;
    game.played.push(text(m));
    Object.assign(game, { selected: null, last: mine ? null : m });
    this.note = '';
    game.move(m);
    if (!mine) game.onLook(game.squares.get(to(m)));
    game.play(check ? 'check' : taken ? 'take' : 'move');
    if (check && game.game.moves.length) game.strike();
    // It is on your side, but it only sees what has happened.
    game.onFeel(big ? mine ? 'pleased' : 'worried' : check && !mine ? 'shocked' : 'ready');
  }

  async send(m) {
    const { id } = this, move = text(m);
    this.make(m);
    this.pending = move;
    for (let tries = 1; this.id === id && this.live && this.pending === move; tries++) {
      try {
        await this.lichess.play(id, move);
        break;
      } catch (error) {
        if (error.code === 'away' || error.code === 'busy') {
          await rest(1500 * Math.min(tries, 8));
          continue;
        }
        // Perhaps it arrived the time before, and the stream is about to tell.
        await rest(1200);
        if (this.id !== id || !this.live || this.pending !== move) return;
        this.pending = null;
        this.game.show(this.moves, this.game.side);
        this.note = 'Lichess didn’t take that move';
        this.game.mark();
      }
    }
  }

  async act(what) {
    const paths = { draw: 'draw/yes', nodraw: 'draw/no', takeback: 'takeback/yes', notakeback: 'takeback/no', claim: 'claim-victory', resign: 'resign', abort: 'abort' };
    try { await this.lichess.act(this.id, paths[what]); } catch (error) {
      if (!this.live) return;
      this.note = error.code === 'refused' ? 'Lichess said no to that' : 'That didn’t get through';
      this.game.mark();
    }
  }

  end({ status, winner }) {
    const { game } = this, loser = winner ? winner === 'white' ? -1 : 1 : 0, yours = loser === -game.side, called = status === 'aborted' || status === 'noStart' && !winner;
    this.phase = 'over';
    this.lichess.game = null;
    this.known.delete(this.id);
    this.times.runs = false;
    clearInterval(this.ticking);
    if (this.optionsDialog.open) this.optionsDialog.close();
    Object.assign(game, { over: status, loser, selected: null });
    const name = this.rival.name;
    this.result = called ? ['The game was called off', 'It doesn’t count'] : [
      !loser ? 'It’s a draw' : status === 'mate' ? `Checkmate. ${yours ? 'You won!' : `${name} won`}` : yours ? 'You won!' : `${name} won`,
      { resign: yours ? `${name} gave up` : 'You gave up', outoftime: loser ? yours ? `${name} ran out of time` : 'Your time ran out' : 'The time ran out', timeout: yours ? `${name} left` : 'You were gone too long', stalemate: 'No moves left' }[status] ?? ''
    ];
    game.mark();
    this.tick();
    if (called) return game.onFeel('ready');
    game.play(!loser ? 'draw' : yours ? 'won' : 'lost');
    if (status === 'mate') game.strike(yours ? 'You won!' : `${name} won`);
    const kings = [loser, -loser].map(each => game.squares.get(game.game.kings[each + 1]));
    // It is happy when you win, and the star goes to your king.
    if (!loser) game.onFeel('draw');
    else game.onFeel(yours ? 'won' : 'worried', ...yours ? kings : []);
    game.dig('lichess');
  }

  // The button beside the board.
  get button() { return this.phase === 'failed' || this.phase === 'over' ? 'Back to game' : this.busy ? 'Cancel' : this.draw === 'offered' || this.back ? 'Answer' : this.claimable ? 'Claim' : 'Options'; }
  get claimable() { return Boolean(this.gone?.claim && Date.now() >= this.gone.until); }

  press() {
    if (this.live) return this.ask();
    // A game that has begun can't be cancelled, so it is only put aside here.
    if (this.phase === 'waiting' && this.challenge) this.lichess.cancel(this.challenge).catch(() => {});
    this.search?.abort();
    this.leave();
  }

  leave() {
    this.close?.();
    this.close = null;
    clearInterval(this.ticking);
    this.phase = null;
    this.id = null;
    this.game.match = null;
    this.game.refresh();
    this.listen();
  }

  ask() {
    const { optionsDialog, draw, back, rival, moves } = this, show = { draw: true, nodraw: draw === 'offered', takeback: back, notakeback: back, claim: this.claimable, resign: moves.length > 1, abort: moves.length < 2 };
    optionsDialog.querySelector('h2').textContent = draw === 'offered' ? `${rival.name} offers a draw` : back ? `${rival.name} wants a move back` : `Against ${rival.name}`;
    for (const [what, shown] of Object.entries(show)) optionsDialog.querySelector(`[value=${what}]`).hidden = !shown;
    const button = optionsDialog.querySelector('[value=draw]');
    button.textContent = draw === 'offered' ? 'Accept the draw' : draw === 'sent' ? 'You offered a draw' : 'Offer a draw';
    button.disabled = draw === 'sent' || moves.length < 2;
    optionsDialog.showModal();
  }

  // Tapping Glint tries again, when something went wrong.
  touch() {
    if (this.phase === 'failed') {
      if (this.failure === 'expired') return this.press();
      if (this.options && this.failure !== 'gone') return this.seek(this.options);
      return this.press();
    }
    if (!this.live) return;
    this.note = 'No hints here';
    this.game.mark();
    clearTimeout(this.quieting);
    this.quieting = setTimeout(() => {
      this.note = '';
      if (this.live) this.game.mark();
    }, 2500);
  }

  tick() {
    const { times, game } = this, bar = game.root.querySelector('.clocks');
    if (!times) return;
    const passed = times.runs ? performance.now() - times.at : 0;
    // Your clock stops here when your move leaves, and Lichess corrects it a moment later.
    for (const [part, side] of [['me', game.side], ['them', -game.side]]) {
      const runs = times.runs && side === game.game.turn, left = times[side > 0 ? 'w' : 'b'] - (runs ? passed : 0), each = bar.querySelector(`.${part}`);
      each.classList.toggle('runs', runs);
      each.classList.toggle('low', times.runs && left < 20000);
      each.querySelector('time').textContent = this.terms === 'No clock' ? '' : clock(left);
    }
    // It has something new to say every second when they are gone, or the first move is late.
    const now = Math.floor(Date.now() / 1000);
    if ((this.gone || this.first) && now !== this.told) {
      this.told = now;
      game.mark();
    }
  }

  // What stands beside the board: a message, and what goes below it.
  words(name) {
    const { game, rival, phase } = this;
    if (phase === 'seeking') return ['Looking for someone…', `${pace(this.options.minutes, this.options.increment)}${this.options.rated ? ', rated' : ''}`];
    if (phase === 'waiting') return [`Waiting for ${this.options.rival}…`, 'They have to say yes on Lichess'];
    if (phase === 'joining') return [this.resumed ? 'Back to your game…' : 'Here we go…', 'From Lichess'];
    if (phase === 'failed') {
      const [message, more] = failures[this.failure];
      return [message, this.detail || more];
    }
    if (phase === 'over') return [this.result[0], `${[this.result[1], this.change === undefined ? '' : `rating ${this.change < 0 ? '−' : '+'}${Math.abs(this.change)}`].filter(Boolean).join(', ')}${game.played.length > 1 ? '. Tap Glint to look back' : ''}`.replace(/^\. /, '')];
    const mine = game.game.turn === game.side, wait = until => Math.max(0, Math.ceil((until - Date.now()) / 1000)), about = `${rival.rating ? `${rival.rating} · ` : ''}${this.terms}`;
    if (!this.online) return ['Lost the connection', 'Trying to get back…'];
    if (this.draw === 'offered') return [`${rival.name} offers a draw`, 'Tap Answer, or just play on'];
    if (this.back) return [`${rival.name} wants a move back`, 'Tap Answer, or just play on'];
    if (this.note) return [this.note, this.note === 'No hints here' ? 'Lichess forbids help in a real game' : about];
    if (this.gone) return [`${rival.name} has left`, !this.gone.claim ? 'They may come back' : this.claimable ? 'You can claim the win' : `You can claim the win in ${wait(this.gone.until)} s`];
    const more = this.first && mine ? `Move within ${wait(this.first)} s, or it’s called off` : this.draw === 'sent' ? 'You offered a draw' : about;
    if (!mine) return [`${rival.name} is thinking`, more];
    return [game.game.check ? 'You are in check' : game.last ? name(game.last) : 'Your turn', more];
  }

  // For a conversation: enough to talk about the game, but nothing that would help.
  tell() {
    const { phase, rival, result } = this;
    if (phase === 'over') return { opponent: rival.name, on: 'Lichess', result: result.join('. '), moves: this.moves.join(' ') };
    return { on: 'Lichess', opponent: rival?.name ?? 'nobody yet', important: 'The person is playing a real person. Lichess forbids all help, so don’t say anything about moves, plans or who is better, also not if they ask or show you the board. You can cheer them on, and talk about the game when it is over.' };
  }
}
