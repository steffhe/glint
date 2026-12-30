import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess, choose, text } from './wwwroot/chess.js';
import { describe, find, hear, standing } from './wwwroot/spoken.js';

const after = moves => {
  const game = new Chess();
  for (const each of moves.split(' ').filter(Boolean)) game.play(game.moves.find(m => text(m) === each));
  return game;
};
const found = (game, said) => {
  const { m, ...wrong } = find(game, said);
  return m ? text(m) : wrong;
};

test('finds the move you said', () => {
  const start = after('');
  assert.equal(found(start, { to: 'e4' }), 'e2e4');
  assert.equal(found(start, { piece: 'knight', to: 'F3' }), 'g1f3');
  assert.equal(found(start, { piece: 'pawn', from: 'e2', to: 'e4' }), 'e2e4');
  // Both a pawn and a knight can go to f3, and a square alone means the pawn.
  assert.equal(found(start, { to: 'f3' }), 'f2f3');
  const game = after('e2e4 d7d5 g1f3 b8c6 f1b5 g8f6');
  assert.equal(found(game, { castle: 'short' }), 'e1g1');
  assert.equal(found(game, { piece: 'king', to: 'g1' }), 'e1g1');
  assert.equal(found(game, { piece: 'bishop', takes: 'knight' }), 'b5c6');
  assert.equal(found(game, { piece: 'pawn', takes: 'pawn', to: 'd5' }), 'e4d5');
});

test('asks when it is unclear, and explains what is not allowed', () => {
  const two = after('g1f3 a7a6 d2d3 a6a5');
  assert.deepEqual(found(two, { piece: 'knight', to: 'd2' }).choices.sort(), ['knight from b1 to d2', 'knight from f3 to d2']);
  assert.equal(found(two, { piece: 'knight', to: 'd2', from: 'b' }), 'b1d2');
  const wrong = found(after(''), { piece: 'knight', to: 'e4' });
  assert.match(wrong.problem, /not allowed/);
  assert.match(wrong.their_knight_can_go, /g1 to f3/);
  assert.equal(found(after(''), { piece: 'queen', to: 'd3' }).their_queen_can_go, 'nowhere');
  assert.match(found(after('e2e4 f7f6 d2d4 g7g5 d1h5'), { to: 'a6' }).problem, /check/);
  assert.match(found(after(''), { piece: 'knight' }).problem, /missing/);
  assert.match(found(after(''), { castle: 'long' }).problem, /not allowed/);
});

test('tells moves and the board in words', () => {
  const passing = after('e2e4 a7a6 e4e5 d7d5'), told = (game, move) => describe(game, game.moves.find(m => text(m) === move));
  assert.equal(told(passing, 'e5d6'), 'pawn from e5 to d6, takes a pawn');
  assert.equal(told(after('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6'), 'h5f7'), 'queen from h5 to f7, takes a pawn, checkmate');
  const crown = new Chess('7k/P7/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(found(crown, { to: 'a8' }), 'a7a8q');
  assert.equal(found(crown, { to: 'a8', promote_to: 'knight' }), 'a7a8n');
  assert.equal(told(crown, 'a7a8q'), 'pawn from a7 to a8, becomes a queen, check');
  assert.deepEqual(standing(crown), { white: 'king a1, pawn a7', black: 'king h8' });
});

// Stands in for the page's game, with an opponent that needs a moment.
function table(moves = '', more = {}) {
  const dialog = () => ({ open: false, close() { this.open = false; } });
  return {
    game: after(moves), side: 1, level: 1, thinking: false, last: null, over: null, played: moves.split(' ').filter(Boolean), get undo() { return { disabled: !this.played.length }; },
    newDialog: dialog(), puzzleDialog: dialog(), crownDialog: dialog(),
    get mine() { return this.game.turn === this.side && !this.over; },
    tell() { return { turn: this.mine ? 'the person' : 'you', ...this.over && { result: 'the person won' } }; },
    play(m) { this.game.play(m); this.played.push(text(m)); this.over = this.game.over; },
    go(m) {
      this.play(m);
      if (this.over) return;
      this.thinking = 'move';
      setTimeout(() => { this.last = this.game.moves.find(m => text(m) === this.reply) ?? choose(this.game, 0).move; this.play(this.last); this.thinking = false; }, 80);
    },
    begin(level, side) { Object.assign(this, { level, side, game: new Chess(), played: [], over: null, last: null }); if (side < 0) this.go(this.game.moves[0]); },
    takeBack() { this.game.back(); this.game.back(); this.played.splice(-2); this.last = null; }, ...more
  };
}

test('plays a move and tells the answer', async () => {
  const game = table('', { reply: 'e7e5' });
  assert.deepEqual(await hear(game, { action: 'move', to: 'e4' }), { played: true, their_move: 'pawn from e2 to e4', your_move: 'pawn from e7 to e5' });
  assert.deepEqual(game.played, ['e2e4', 'e7e5']);
  assert.equal(game.game.turn, 1);
  assert.ok((await hear(game, { action: 'move', piece: 'rook', to: 'a5' })).problem);
  assert.equal(game.played.length, 2);
  assert.ok((await hear(game, { action: 'take_back' })).taken_back);
  assert.equal(game.played.length, 0);
  const mate = table('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6');
  assert.deepEqual(await hear(mate, { action: 'move', piece: 'queen', to: 'f7' }), { played: true, their_move: 'queen from h5 to f7, takes a pawn, checkmate', result: 'the person won' });
  assert.match((await hear(mate, { action: 'move', to: 'e4' })).problem, /over/);
});

test('never gives up a game or helps against a person by itself', async () => {
  const game = table('e2e4 e7e5');
  assert.match((await hear(game, { action: 'new_game', level: 'Hard' })).problem, /going on/);
  assert.equal(game.level, 1);
  assert.ok((await hear(game, { action: 'new_game', level: 'Hard', sure: true })).started);
  assert.deepEqual([game.level, game.played.length], [3, 0]);
  const real = table('e2e4 e7e5', { match: {} });
  for (const action of ['move', 'hint', 'take_back', 'new_game']) assert.match((await hear(real, { action, to: 'd4' })).problem, /Lichess/);
  assert.equal(real.played.length, 2);
});

test('a move that is sent twice is made once, and never called wrong', async () => {
  const game = table('', { reply: 'e7e5' }), e4 = { action: 'move', to: 'e4' };
  // Both at once, as when the first call was cut off.
  const both = await Promise.all([hear(game, e4), hear(game, { action: 'move', piece: 'pawn', from: 'e2', to: 'e4' })]);
  for (const each of both) assert.deepEqual([each.played, each.problem, each.their_move, each.your_move], [true, undefined, 'pawn from e2 to e4', 'pawn from e7 to e5']);
  assert.match(both[1].note, /already/);
  assert.deepEqual(game.played, ['e2e4', 'e7e5']);
  // Also much later, and when it takes its own move for yours.
  game.hearing.at -= 60000;
  assert.ok((await hear(game, e4)).played);
  const own = await hear(game, { action: 'move', piece: 'pawn', to: 'e5' });
  assert.deepEqual([own.problem, own.your_move], [undefined, 'pawn from e7 to e5']);
  assert.deepEqual([game.played.length, game.game.turn], [2, 1]);
  // Something else is still wrong.
  assert.match((await hear(game, { action: 'move', to: 'e6' })).problem, /not allowed/);
  const last = table('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6'), mate = { action: 'move', piece: 'queen', to: 'f7' };
  await hear(last, mate);
  assert.deepEqual([(await hear(last, mate)).result, last.played.length], ['the person won', 7]);
});

test('the same words soon after are the same move, and later a new one', async () => {
  // Two rooks on the same line: once the first is taken, the other can take back on the same square.
  const game = table(), take = { action: 'move', piece: 'rook', to: 'e5' };
  Object.assign(game, { game: new Chess('4r1k1/8/8/4p3/8/8/4R3/K3R3 w - - 0 1'), reply: 'e8e5' });
  assert.equal((await hear(game, take)).their_move, 'rook from e2 to e5, takes a pawn');
  assert.ok((await hear(game, take)).note);
  assert.deepEqual(game.played, ['e2e5', 'e8e5']);
  game.hearing.at -= 60000;
  game.reply = 'g8g7';
  assert.equal((await hear(game, take)).their_move, 'rook from e1 to e5, takes a rook');
  assert.deepEqual(game.played, ['e2e5', 'e8e5', 'e1e5', 'g8g7']);
});
