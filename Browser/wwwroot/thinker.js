import { Chess, choose, puzzles, review, text } from './chess.js';

// Glint thinks about chess here, so the page keeps moving meanwhile: its next move, a hint for you, or a game that is over and the puzzles in it.
onmessage = ({ data: { id, what, played, level, side, loser } }) => {
  if (what === 'review') return postMessage({ id, what, found: review(played, side, loser) });
  if (what === 'puzzles') return postMessage({ id, found: puzzles(played, side) });
  const game = new Chess();
  for (const each of played) game.play(game.moves.find(m => text(m) === each));
  const { move, score } = choose(game, level, Math.random, what === 'move' ? played : null);
  postMessage({ id, what, move: text(move), score });
};
