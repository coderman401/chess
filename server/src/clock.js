// Server-side chess clocks. Flags are detected lazily: whenever an action
// arrives, checkFlag decides whether the side to move has already run out.
import { finishGame, loadChess } from './game.js';

/** White's clock does not run until White has made the first move. */
export function clockRunning(room) {
  const g = room.game;
  return g.clocks !== null && g.status === 'playing' && g.moves.length >= 1;
}

const toMove = (room) => (room.game.moves.length % 2 === 0 ? 'w' : 'b');

export function remaining(room, color, now) {
  const g = room.game;
  if (!g.clocks) return null;
  let ms = g.clocks[color];
  if (clockRunning(room) && toMove(room) === color) ms -= now - g.turnStartedAt;
  return Math.max(0, ms);
}

/**
 * True unless `color` has only a king, or a king and a single bishop/knight.
 * Pure function of the FEN's piece placement.
 */
export function hasMatingMaterial(fen, color) {
  const placement = fen.split(' ')[0];
  const own = color === 'w' ? /[A-Z]/ : /[a-z]/;
  let minors = 0;
  for (const ch of placement) {
    if (!own.test(ch)) continue;
    const p = ch.toLowerCase();
    if (p === 'p' || p === 'r' || p === 'q') return true;
    if (p === 'b' || p === 'n') minors++;
  }
  return minors >= 2;
}

/** Ends the game if the side to move has flagged. Returns true if it did. */
export function checkFlag(room, now) {
  if (!clockRunning(room)) return false;
  const loser = toMove(room);
  if (remaining(room, loser, now) > 0) return false;
  const winner = loser === 'w' ? 'b' : 'w';
  room.game.clocks[loser] = 0;
  const fen = loadChess(room).fen();
  if (hasMatingMaterial(fen, winner)) finishGame(room, winner, 'timeout');
  else finishGame(room, null, 'timeout-insufficient');
  return true;
}

/** Deducts the mover's elapsed time after a legal move (called after the move is recorded). */
export function chargeMove(room, color, now) {
  const g = room.game;
  // The first move (White's) is free: the clock only starts once it is made.
  if (g.clocks && g.moves.length > 1) {
    g.clocks[color] = Math.max(0, g.clocks[color] - (now - g.turnStartedAt));
  }
  g.turnStartedAt = now;
}
