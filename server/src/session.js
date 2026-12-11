// Draws, resignation, rematch, leaving, abandonment and presence for a room.
// Pure functions over the room object; the store persists after a mutator returns.
import { GameError, finishGame, colorOf, startGame } from './game.js';
import { checkFlag, clockRunning, remaining } from './clock.js';
import { awaySince } from './presence.js';

export { awaySince, HEARTBEAT_STALE_MS } from './presence.js';

export const ABANDON_MS = 60000;

const other = (color) => (color === 'w' ? 'b' : 'w');
const toMove = (room) => (room.game.moves.length % 2 === 0 ? 'w' : 'b');

/** Shared prologue for game actions. Returns true if the clock ended the game. */
function flaggedFirst(room, now) {
  return room.game.status === 'playing' && checkFlag(room, now);
}

function requireActive(room) {
  if (room.game.status === 'waiting') {
    throw new GameError('WAITING', 'Waiting for your opponent to join.');
  }
  if (room.game.status === 'finished') throw new GameError('GAME_OVER', 'This game is over.');
}

export function offerDraw(room, color, now) {
  requireActive(room);
  if (flaggedFirst(room, now)) return { flagged: true };
  if (room.game.drawOffer) throw new GameError('DRAW_PENDING', 'A draw offer is already open.');
  room.game.drawOffer = color;
  return { flagged: false };
}

export function respondDraw(room, color, accept, now) {
  requireActive(room);
  if (flaggedFirst(room, now)) return { flagged: true };
  if (room.game.drawOffer !== other(color)) {
    throw new GameError('NO_OFFER', 'There is no draw offer to answer.');
  }
  if (accept) finishGame(room, null, 'draw-agreed');
  else room.game.drawOffer = null;
  return { flagged: false };
}

export function resign(room, color, now) {
  requireActive(room);
  if (flaggedFirst(room, now)) return { flagged: true };
  finishGame(room, other(color), 'resigned');
  return { flagged: false };
}

export function requestRematch(room, color, now) {
  if (room.closed) throw new GameError('ROOM_CLOSED', 'This room has been closed.');
  if (room.game.status !== 'finished') {
    throw new GameError('NOT_FINISHED', 'The game is not finished yet.');
  }
  room.game.rematch[color] = true;
  if (!(room.game.rematch.w && room.game.rematch.b)) return;
  [room.players.w, room.players.b] = [room.players.b, room.players.w];
  room.gameNumber += 1;
  startGame(room, now);
}

/** Returns { remove }: true once nobody seated is left in the room. */
export function leaveRoom(room, color, now) {
  if (room.game.status === 'playing' && !checkFlag(room, now)) {
    finishGame(room, other(color), 'left');
  }
  room.players[color].left = true;
  room.closed = true;
  room.closedReason = 'left';
  const remove = ['w', 'b'].every((c) => !room.players[c] || room.players[c].left);
  return { remove };
}

/** Records a heartbeat. Returns true if the player had been announced as away (broadcast). */
export function markSeen(room, color, now) {
  const p = room.players[color];
  if (!p) return false;
  p.lastSeen = now;
  const wasAnnounced = p.staleAnnounced === true;
  p.staleAnnounced = false;
  return wasAnnounced;
}

/**
 * True once when the opponent of `color` is still marked connected but its heartbeat has gone
 * stale, so the caller broadcasts the new away state (a disconnect broadcasts by itself).
 */
export function staleOpponent(room, color, now) {
  const p = room.players[color === 'w' ? 'b' : 'w'];
  if (!p || !p.connected || p.staleAnnounced || awaySince(p, now) === null) return false;
  p.staleAnnounced = true;
  return true;
}

export function markDisconnected(room, color, now) {
  const p = room.players[color];
  if (!p) return;
  if (p.connected) p.disconnectedAt = now;
  p.connected = false;
}

/** Reconnects a seated player. Works on closed rooms; a player who left stays out. */
export function markConnected(room, color, socketId, now) {
  const p = room.players[color];
  if (!p || p.left) return false;
  Object.assign(p, {
    connected: true,
    socketId,
    lastSeen: now,
    disconnectedAt: null,
    staleAnnounced: false,
  });
  return true;
}

/** Colour a player may reconnect to, or null if not seated or has left. */
export function canRejoin(room, playerId) {
  const color = colorOf(room, playerId);
  return color && !room.players[color].left ? color : null;
}

export function claimAbandon(room, claimerColor, now) {
  requireActive(room);
  if (flaggedFirst(room, now)) return { flagged: true };
  const opp = other(claimerColor);
  const away = room.players[opp] ? awaySince(room.players[opp], now) : null;
  if (away === null || toMove(room) !== opp) {
    throw new GameError('NOT_YET', 'Your opponent has not been away long enough.', { retryInMs: null });
  }
  const since = Math.max(away, room.game.turnStartedAt ?? 0);
  const waited = now - since;
  if (waited < ABANDON_MS) {
    throw new GameError('NOT_YET', 'Your opponent has not been away long enough.', {
      retryInMs: ABANDON_MS - waited,
    });
  }
  finishGame(room, claimerColor, 'abandoned');
  return { flagged: false };
}

export function claimTimeout(room, now) {
  requireActive(room);
  if (checkFlag(room, now)) return { flagged: true };
  throw new GameError('NOT_YET', 'Nobody has run out of time.', {
    retryInMs: clockRunning(room) ? remaining(room, toMove(room), now) : null,
  });
}
