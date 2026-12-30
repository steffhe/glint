import { becomes, castles, from, king, levels, matching, nameOf, pawn, queen, to } from './chess.js';

// Chess by voice: Gemini hears the move and says which piece and square it was, and this finds it on the board, plays it,
// and tells what Glint answered. The words are described to Gemini in Server/worker.js.
const pieces = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const patience = 6500;  // A little less than the conversation has, so that a slow answer can still be explained.
const rest = time => new Promise(resolve => setTimeout(resolve, time));
const kindOf = name => Math.max(0, pieces.indexOf(String(name ?? '').toLowerCase()));

// A pawn that takes in passing lands on an empty square.
const takes = (game, m) => Math.abs(game.board[to(m)]) || (Math.abs(game.board[from(m)]) === pawn && (from(m) & 7) !== (to(m) & 7) ? pawn : 0);

// A move in words, such as "knight from g8 to f6, takes a pawn, check". The move must not have been made yet.
export function describe(game, m) {
  const piece = pieces[Math.abs(game.board[from(m)])], taken = takes(game, m);
  const words = [castles(m) ? `castles ${to(m) > from(m) ? 'short' : 'long'}` : `${piece} from ${nameOf(from(m))} to ${nameOf(to(m))}`];
  if (taken) words.push(`takes a ${pieces[taken]}`);
  if (becomes(m)) words.push(`becomes a ${pieces[becomes(m)]}`);
  game.play(m);
  if (game.over === 'checkmate') words.push('checkmate');
  else if (game.check) words.push('check');
  game.back();
  return words.join(', ');
}

// Where everything stands, for whoever plays without looking.
export function standing(game) {
  const sides = { white: [], black: [] };
  for (let at = 0; at < 120; at++) if (!(at & 0x88) && game.board[at]) sides[game.board[at] > 0 ? 'white' : 'black'].push([Math.abs(game.board[at]), nameOf(at)]);
  return Object.fromEntries(Object.entries(sides).map(([side, all]) => [side, all.sort(([a], [b]) => b - a).map(([kind, at]) => `${pieces[kind]} ${at}`).join(', ')]));
}

// Finds the one move that was meant, or tells what is wrong with it.
export function find(game, { piece, from: start, to: end, takes: prey, castle, promote_to: crown }) {
  const { moves } = game, kind = kindOf(piece), taken = kindOf(prey), clean = text => String(text ?? '').toLowerCase().replace(/[^a-h1-8]/g, '');
  const origin = clean(start), goal = clean(end);
  let fits;
  if (castle) fits = moves.filter(m => castles(m) && (castle === 'long') === to(m) < from(m));
  else {
    if (!/^[a-h][1-8]$/.test(goal) && !taken) return { problem: 'The square to move to is missing. Ask for it.' };
    fits = moves.filter(m => (!goal || nameOf(to(m)) === goal) && (!kind || Math.abs(game.board[from(m)]) === kind)
      && (!taken || takes(game, m) === taken) && nameOf(from(m)).includes(origin));
    // A square alone means a pawn, as chess players say it.
    if (!kind && !origin && fits.length > 1) {
      const pawns = fits.filter(m => Math.abs(game.board[from(m)]) === pawn);
      if (pawns.length) fits = pawns;
    }
    // A pawn that gets across becomes a queen, unless they say something else.
    fits = fits.filter(m => !becomes(m) || becomes(m) === (kindOf(crown) || queen));
  }
  if (fits.length === 1) return { m: fits[0] };
  if (fits.length) return { problem: 'Several moves fit. Ask which one they mean.', choices: fits.map(m => describe(game, m)) };
  const own = kind && !castle ? moves.filter(m => Math.abs(game.board[from(m)]) === kind) : [];
  return {
    problem: `That move is not allowed${game.check ? ', because they are in check' : ''}. Nothing was moved. Say what you heard, in case you heard wrong.`,
    ...kind && !castle && { [`their_${pieces[kind]}_can_go`]: [...new Set(own.map(m => `${nameOf(from(m))} to ${nameOf(to(m))}`))].join(', ') || 'nowhere' }
  };
}

// Waits until it is your turn again, or the game is over.
async function settled(game, time = patience) {
  for (const end = performance.now() + time; performance.now() < end; await rest(50))
    if (!game.thinking && (game.over || game.mine || game.puzzle?.done || game.puzzle?.error)) return true;
  return false;
}

// Glint's last move. It is taken back for a moment, to see what it took.
function answer({ game, last }) {
  if (!last) return {};
  game.back();
  const move = describe(game, last);
  game.play(last);
  return { your_move: move };
}

// Looks at the board as it was some moves ago.
function earlier(game, back, look) {
  const undone = [];
  for (let i = 0; i < back; i++) {
    undone.unshift(game.past.at(-8));
    game.back();
  }
  const seen = look(game);
  for (const m of undone) game.play(m);
  return seen;
}

// Whether what was said is the move that was made so many moves ago.
const meant = (game, back, said) => game.past.length >= 8 * back && earlier(game, back - 1, () => game.past.at(-8)) === earlier(game, back, () => find(game, said).m);

// What came of a move.
const outcome = (game, move, ready = true) => ({ played: true, their_move: move, ...ready ? answer(game) : { note: slow }, ...game.over && { result: game.tell().result } });

const slow = 'You are still thinking about your own move. Say so. It will be on the board soon, and open_view with chess tells what it was.';
const against = 'This is a game against a person on Lichess, where moves are made by touch only. You may not help with it.';

// Gemini may send a move twice, for instance when a sound cuts it off before it got the answer. So they are taken one at a
// time, and each knows whether it came right on the heels of another.
export async function hear(game, said) {
  const { hearing } = game, close = Boolean(hearing) && (!hearing.at || performance.now() - hearing.at < 2500), mine = game.hearing = {};
  mine.done = (async () => {
    await hearing?.done.catch(() => {});
    return await act(game, said, close);
  })();
  try { return await mine.done; }
  finally { mine.at = performance.now(); }
}

async function act(game, { action, level, person_plays: colour, sure, ...said }, close) {
  if (game.match) return { problem: against };
  for (const dialog of [game.newDialog, game.puzzleDialog, game.crownDialog]) if (dialog.open) dialog.close();
  if (action === 'new_game') {
    if (game.puzzle) game.leave();
    if (game.played.length > 1 && !game.over && sure !== true) return { problem: 'A game is going on. Ask whether they want to give it up, and call this again with sure if they do.' };
    const name = String(level ?? '').toLowerCase(), found = name === 'match me' ? matching : levels.findIndex(each => each.name.toLowerCase() === name);
    game.begin(found < 0 ? game.level : found, colour === 'white' ? 1 : colour === 'black' ? -1 : game.side);
    const ready = await settled(game);
    return { started: true, ...game.tell(), ...ready ? answer(game) : { note: slow } };
  }
  if (action === 'take_back') {
    if (game.puzzle) return { problem: 'They are solving a puzzle, where nothing can be taken back.' };
    if (game.undo.disabled) return { problem: 'There is no move to take back.' };
    game.takeBack();
    return { taken_back: true, ...game.tell() };
  }
  if (action !== 'move' && action !== 'hint') return { problem: 'There is no such action.' };
  if (!await settled(game, 5000)) return { problem: 'It is your own turn, and you are still thinking. Ask them to say it again in a moment.' };
  if (action === 'move') {
    // Your last move is the one before Glint's answer, or the last of all if that ended it.
    const now = find(game.game, said), back = game.game.turn === game.side ? 2 : 1;
    if ((close || !now.m && !now.choices) && meant(game.game, back, said)) {
      const move = earlier(game.game, back, () => describe(game.game, find(game.game, said).m));
      return { ...outcome(game, move), note: 'You already played this move for them, and it was fine. Say your own move, unless you have said it already.' };
    }
    if (!now.m && !now.choices && back === 2 && meant(game.game, 1, said))
      return { ...answer(game), note: 'This is your own last move, and it is already on the board. It is the person’s turn. Don’t say that anything was wrong.' };
  }
  if (game.over || game.puzzle?.done || game.puzzle?.error) return { problem: game.puzzle ? 'This puzzle is over. Tapping your face brings the next one.' : 'The game is over. Ask whether they want a new one.' };
  if (action === 'hint') {
    if (game.puzzle) game.nudge();
    else game.wonder('hint');
    await settled(game);
    return game.hint ? { hint: describe(game.game, game.hint.m) } : game.puzzle ? { hint: game.quip } : { problem: 'You could not think of anything.' };
  }
  const { m, ...wrong } = find(game.game, said);
  if (!m) return wrong;
  const move = describe(game.game, m), { puzzle } = game, step = puzzle?.step;
  game.go(m);
  const right = puzzle?.step > step, ready = await settled(game);
  if (puzzle) return { their_move: move, right, ...right && (puzzle.done ? { solved: true } : answer(game)) };
  return outcome(game, move, ready);
}
