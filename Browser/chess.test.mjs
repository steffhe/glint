import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess, between, choose, judge, levels, puzzles, review, stride, text, won } from './wwwroot/chess.js';

const play = (game, ...moves) => {
  for (const each of moves) assert.ok(game.play(game.moves.find(m => text(m) === each)), each);
  return game;
};
const count = (game, depth) => {
  let sum = 0;
  for (const m of game.loose()) {
    if (!game.play(m)) continue;
    sum += depth > 1 ? count(game, depth - 1) : 1;
    game.back();
  }
  return sum;
};

// Well-known positions, and how many ways the game can go from there. Any mistake in a rule changes the number.
for (const [name, fen, depth, ways] of [
  ['the start', undefined, 4, 197281],
  ['castling', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['taking in passing', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238],
  ['new queens', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
  ['checks', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379]
]) test(`knows every move: ${name}`, () => {
  const game = new Chess(fen), { low, high } = game, board = [...game.board];
  assert.equal(count(game, depth), ways);
  assert.deepEqual([game.low, game.high, [...game.board]], [low, high, board]);
});

test('knows when a game is over', () => {
  assert.equal(new Chess().over, null);
  assert.equal(play(new Chess(), 'f2f3', 'e7e5', 'g2g4', 'd8h4').over, 'checkmate');
  assert.equal(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').over, 'stalemate');
  assert.equal(new Chess('7k/8/6K1/8/8/8/8/6N1 b - - 0 1').over, 'material');
  assert.equal(new Chess('7k/8/6K1/8/8/8/8/6R1 b - - 100 90').over, 'fifty');
  const round = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  assert.equal(play(new Chess(), ...round).over, null);
  assert.equal(play(new Chess(), ...round, ...round).over, 'repetition');
});

test('a position has the same key however it came about', () => {
  const a = play(new Chess(), 'g1f3', 'g8f6', 'b1c3'), b = play(new Chess(), 'b1c3', 'g8f6', 'g1f3');
  assert.deepEqual([a.low, a.high], [b.low, b.high]);
  const read = new Chess('rnbqkb1r/pppppppp/5n2/8/8/2N2N2/PPPPPPPP/R1BQKB1R b KQkq - 3 2');
  assert.deepEqual([a.low, a.high], [read.low, read.high]);
});

test('judges both sides alike', () => {
  assert.equal(judge(new Chess()), 0);
  assert.equal(judge(new Chess('4k3/8/8/3P4/8/8/8/4K3 w - - 0 1')), judge(new Chess('4k3/8/8/8/3p4/8/8/4K3 b - - 0 1')));
});

test('finds checkmates and hanging pieces on the highest level, and with more time', () => {
  for (const level of [levels.length - 1, { depth: 40, time: 1800 }]) {
    const mate = choose(new Chess('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'), level);
    assert.equal(text(mate.move), 'd1d8');
    assert.ok(mate.score > won - 200);
    assert.equal(text(choose(new Chess('k7/8/8/3q4/4P3/8/8/K7 w - - 0 1'), level).move), 'e4d5');
    // Two moves: the queen gives herself up first.
    assert.equal(text(choose(new Chess('r1b2k1r/ppp1bppp/8/1B1Q4/5q2/2P5/PPP2PPP/R3R1K1 w - - 1 0'), level).move), 'd5d8');
  }
});

test('answers with a legal move on every level, and leaves the game as it was', () => {
  for (const level of levels.keys()) {
    const game = play(new Chess(), 'e2e4', 'a7a5', 'd2d4'), { low } = game;
    assert.ok(game.moves.includes(choose(game, level).move));
    assert.equal(game.low, low);
  }
});

test('begins in more than one way', () => {
  const first = new Set(Array.from({ length: 12 }, (_, i) => text(choose(new Chess(), 4, () => i / 12, []).move)));
  assert.ok(first.size > 2, [...first]);
});

test('overlooks what a person would on the lower levels, but not what just moved', () => {
  // The queen on d5 can be taken by the pawn. She came there just now, or long ago.
  const tries = (level, ...moves) => {
    let taken = 0;
    for (let i = 0; i < 200; i++) {
      const game = play(new Chess('4k3/8/8/8/3qP3/2P5/8/4K2R b - - 0 1'), ...moves);
      taken += ['e4d5', 'c3d4'].includes(text(choose(game, level).move));
    }
    return taken / 200;
  };
  const away = tries(0, 'e8e7'), near = tries(0, 'd4d5');
  assert.ok(away > .3 && away < .9, away);
  assert.ok(near > away, [near, away]);
  assert.ok(tries(3, 'e8e7') > .85);
});

test('gets better in small steps when it follows you', () => {
  assert.equal(between(0), levels[0]);
  assert.equal(between(levels.length - 1), levels.at(-1));
  const steps = Array.from({ length: (levels.length - 1) / stride }, (_, i) => between(i * stride));
  steps.slice(1).forEach(({ depth, sight, whim }, i) => assert.ok(depth >= steps[i].depth && sight > steps[i].sight && whim < steps[i].whim, i));
});

test('looks back at the mistakes in a game', () => {
  const lost = review(['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], -1, -1);
  assert.equal(lost.scores.length, 8);
  assert.equal(lost.scores.at(-1), 1000);
  assert.equal(lost.mistakes.at(-1).index, 5);
  assert.notEqual(lost.mistakes.at(-1).better, 'g8f6');
  assert.ok(lost.mistakes.every(({ side }) => side === -1));
  // After a victory, also at what Glint did wrong.
  assert.deepEqual(review(['f2f3', 'e7e5', 'g2g4', 'd8h4'], -1, 1).mistakes.map(({ index, side }) => [index, side]), [[2, 1]]);
  assert.deepEqual(review(['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'], 1, 0).mistakes, []);
});

test('writes a position the way it reads it', () => {
  const start = new Chess(), game = play(new Chess(), 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'e1e2');
  assert.equal(start.fen, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(play(new Chess(), 'e2e4', 'a7a6', 'e4e5', 'd7d5').fen, 'rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 1');
  const read = new Chess(game.fen);
  assert.deepEqual([read.low, read.high, read.fen], [game.low, game.high, game.fen]);
});

test('makes puzzles of the chances you missed', () => {
  // The queen walks into the knight, who doesn't see her.
  const played = ['e2e4', 'e7e5', 'g1f3', 'd8g5', 'b1c3', 'g5d8', 'a2a3', 'a7a6'], [puzzle, ...rest] = puzzles(played, 1);
  assert.deepEqual(rest, []);
  assert.deepEqual([puzzle.line.slice(0, 2), puzzle.missed], [['d8g5', 'f3g5'], 'b1c3']);
  assert.equal(puzzle.line.length % 2, 0);
  const game = play(new Chess(puzzle.fen), ...puzzle.line);
  assert.equal(game.turn, -1);
  // It is the same puzzle every time, so two devices don't keep it twice.
  assert.equal(puzzles(played, 1)[0].id, puzzle.id);
  // Nothing was missed when you took her, and Glint's chances are not yours.
  assert.deepEqual(puzzles(['e2e4', 'e7e5', 'g1f3', 'd8g5', 'f3g5', 'a7a6'], 1), []);
  assert.deepEqual(puzzles(played, -1), []);
});
