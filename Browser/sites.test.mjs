import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess, text } from './wwwroot/chess.js';
import { follow, games, puzzle } from './wwwroot/sites.js';

// Stands in for the sites, with answers shaped as in their documentation.
const site = answers => {
  const asked = [];
  const ask = async (url, { headers }) => {
    asked.push(url);
    const key = Object.keys(answers).find(each => url.startsWith(each)), answer = answers[key];
    if (typeof answer === 'number') return new Response('', { status: answer });
    if (key.includes('/games/user/')) assert.equal(headers.Accept, 'application/x-ndjson');
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer));
  };
  return { ask, asked };
};
const players = (white, black) => ({ white: { user: { name: white, id: white.toLowerCase() } }, black: black ? { user: { name: black, id: black.toLowerCase() } } : { aiLevel: 3 } });

test('reads games the way people write them', () => {
  assert.deepEqual(follow('1. e4 { [%clk 0:10:00] } 1... e5 2. Nf3 $1 Nc6 (2... d6) 3. Bb5 a6?! 4. O-O Nf6 1/2-1/2'),
    ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'e1g1', 'g8f6']);
  // Which knight, taking in passing, and a pawn that becomes a knight.
  assert.deepEqual(follow('Nf3 d5 d4 a6 Nbd2 a5').at(4), 'b1d2');
  assert.deepEqual(follow('e4 a6 e5 d5 exd6 a5 dxc7 a4 cxb8=N').slice(-5), ['e5d6', 'a6a5', 'd6c7', 'a5a4', 'c7b8n']);
  assert.equal(follow('e4 e5 Ke3'), null);
});

test('fetches your games from Lichess, and only ordinary chess', async () => {
  const game = (createdAt, moves, white, black, variant = 'standard') => JSON.stringify({ id: `g${createdAt}`, variant, createdAt, moves, players: players(white, black) });
  const { ask, asked } = site({ 'https://lichess.org/api/games/user/Some%20one': `${game(3000, 'e4 e5', 'Other', 'some one')}\n${game(2000, 'd4 d5', 'Some one')}\n${game(2500, 'e4', 'Some one', 'x', 'atomic')}\n` });
  assert.deepEqual(await games.lichess('Some one', 1500, ask), [{ played: ['d2d4', 'd7d5'], side: 1, at: 2000 }, { played: ['e2e4', 'e7e5'], side: -1, at: 3000 }]);
  assert.match(asked[0], /max=10&since=1500$/);
  await assert.rejects(games.lichess('nobody', 0, site({ 'https://': 404 }).ask), /unknown/);
  await assert.rejects(games.lichess('someone', 0, site({ 'https://': 429 }).ask), /busy/);
  await assert.rejects(games.lichess('someone', 0, async () => { throw new TypeError(); }), /away/);
});

test('fetches your games from Chess.com, from the newest months', async () => {
  const months = ['10', '11', '12'].map(month => `https://api.chess.com/pub/player/someone/games/2026/${month}`);
  const game = (end_time, black, more) => ({ rules: 'chess', end_time, white: { username: 'x' }, black: { username: black }, pgn: '[Event "Live Chess"]\n[Black "[a]"]\n\n1. e4 {[%clk 0:09:59]} 1... e5 {[%clk 0:09:58]} 0-1\n', ...more });
  const { ask, asked } = site({
    'https://api.chess.com/pub/player/someone/games/archives': { archives: months },
    [months[2]]: { games: [game(1798000000, 'Someone'), game(1798000100, 'Someone', { rules: 'chess960' })] }, [months[1]]: { games: [game(1795000000, 'y')] }
  });
  assert.deepEqual((await games.chesscom('Someone', 0, ask)).map(({ side, at, played }) => [side, at, played.length]), [[1, 1795000000000, 2], [-1, 1798000000000, 2]]);
  assert.equal(asked.length, 3);
  // Later it only asks for the months with something new.
  asked.length = 0;
  assert.equal((await games.chesscom('Someone', 1797999999999, ask)).length, 1);
  assert.equal(asked.length, 2);
});

test('gets a puzzle from Lichess', async () => {
  // The example in Lichess's documentation.
  const pgn = 'd4 Nf6 c4 g6 b3 Bg7 Bb2 O-O Nf3 d6 h3 Nbd7 Nbd2 b6 e3 Bb7 Be2 Rb8 O-O Nh5 d5 Bxb2 Rb1 Bg7 g4 Nhf6 Ng5 h6 Nge4 Nxe4 Nxe4 Nf6 Ng3 e6 e4 exd5 exd5 Re8 h4 c5 g5 hxg5 hxg5 Nd7 f4 Bd4+ Kg2 Kg7 Rh1 Rh8 Nh5+ gxh5 Bxh5 Nf8 Qg4 Ng6 Bxg6 Rxh1 Rxh1 fxg6 Qh3 Qg8';
  const solution = ['h3d7', 'g8f7', 'h1h7', 'g7h7', 'd7f7'];
  const { ask, asked } = site({ 'https://lichess.org/api/puzzle/next': { game: { id: 'Mn1kCgRs', pgn }, puzzle: { id: 'BTkoS', rating: 1716, solution, initialPly: 61 } } });
  const found = await puzzle('easier', ask);
  assert.match(asked[0], /\?difficulty=easier$/);
  assert.deepEqual([found.rating, found.line], [1716, ['d8g8', ...solution]]);
  const game = new Chess(found.fen);
  game.play(game.moves.find(m => text(m) === 'd8g8'));
  assert.equal(game.fen.split(' ').slice(0, 4).join(' '), '1r4q1/pb4k1/1p1p2p1/2pP2P1/2Pb1P2/1P5Q/P5K1/7R w - -');
});
