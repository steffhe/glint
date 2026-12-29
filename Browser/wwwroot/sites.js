// Your finished games on Lichess and Chess.com, and puzzles from Lichess. Both sites give these to anyone who asks, so
// there is no account to connect. Nothing here touches the page.
import { Chess, read, text } from './chess.js';

export const sites = { lichess: 'Lichess', chesscom: 'Chess.com' };
export const difficulties = { easiest: 900, easier: 1200, normal: 1500, harder: 1800, hardest: 2100 };  // About how hard Lichess's own puzzles then are.
export const some = 10;  // How many games Glint looks through at a time.
const patience = 15000;

async function get(url, { ask, accept = 'application/json', missing }) {
  let response;
  try { response = await ask(url, { headers: { Accept: accept }, signal: AbortSignal.timeout(patience) }); } catch { throw new Error('away'); }
  if (response.status === 404 && missing) throw new Error('unknown');
  if (!response.ok) throw new Error(response.status === 429 ? 'busy' : 'away');
  return response;
}

// The moves of a game, written the way people do: "1. e4 { [%clk 0:10:00] } e5 2. Nf3". It is null if one can't be made.
export function follow(moves) {
  const game = new Chess(), played = [];
  for (const word of moves.replace(/\{[^}]*\}|\([^)]*\)|\$\d+/g, ' ').split(/\s+/)) {
    const san = word.replace(/^\d+\.+/, '');
    if (!san || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(san)) continue;
    const m = read(game, san);
    if (!m) return null;
    played.push(text(m));
    game.play(m);
  }
  return played;
}

// Finds a move by its squares. Castling can also be written as the king taking its own rook.
export const step = (game, each) => game.moves.find(one => text(one) === each) ?? read(game, { h: 'O-O', a: 'O-O-O' }[each[2]] ?? '');

const same = (a, b) => a?.toLowerCase() === b.toLowerCase();

// Your newest games that began after since, with the oldest first.
export const games = {
  async lichess(name, since, ask = fetch) {
    const query = new URLSearchParams({ max: some, ...since && { since } });
    const answer = await (await get(`https://lichess.org/api/games/user/${encodeURIComponent(name)}?${query}`, { ask, accept: 'application/x-ndjson', missing: true })).text();
    return answer.split('\n').filter(line => line.trim()).map(line => JSON.parse(line))
      .filter(({ variant, moves, createdAt }) => variant === 'standard' && moves && createdAt >= since)
      .map(({ moves, players, createdAt }) => ({ played: follow(moves), side: same(players.black.user?.name, name) ? -1 : 1, at: createdAt }))
      .filter(({ played }) => played).sort((a, b) => a.at - b.at);
  },

  // Chess.com keeps them month by month.
  async chesscom(name, since, ask = fetch) {
    const { archives } = await (await get(`https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}/games/archives`, { ask, missing: true })).json();
    const found = [];
    for (const month of archives.slice(-2).reverse()) {
      const [year, number] = month.split('/').slice(-2).map(Number);
      if (found.length >= some || Date.UTC(year, number, 2) < since) break;
      const { games } = await (await get(month, { ask })).json();
      found.push(...games.filter(({ rules, pgn, end_time }) => rules === 'chess' && pgn && !pgn.includes('[FEN ') && end_time * 1000 >= since));
    }
    return found.sort((a, b) => b.end_time - a.end_time).slice(0, some).reverse()
      .map(({ pgn, black, end_time }) => ({ played: follow(pgn.replace(/^\[.*\]$/gm, '')), side: same(black.username, name) ? -1 : 1, at: end_time * 1000 }))
      .filter(({ played }) => played);
  }
};

// A puzzle from Lichess, in the same shape as those from your own games.
export async function puzzle(difficulty, ask = fetch) {
  const { game: { pgn }, puzzle: { id, rating, solution } } = await (await get(`https://lichess.org/api/puzzle/next?${new URLSearchParams({ difficulty })}`, { ask })).json();
  const played = follow(pgn), game = new Chess();
  const go = each => game.play(game.moves.find(m => text(m) === each));
  const last = played.pop();
  played.forEach(go);
  const { fen } = game, line = [last];
  go(last);
  for (const each of solution) {
    const m = step(game, each);
    line.push(text(m));
    game.play(m);
  }
  return { id, fen, line, rating };
}
