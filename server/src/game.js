// Pure, framework-free chess room logic. The server is authoritative:
// every move is validated here (via chess.js), so clients can never cheat.
import { Chess } from 'chess.js';
import { checkFlag, chargeMove, clockRunning, remaining } from './clock.js';
import { awaySince } from './presence.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const MAX_NAME_LENGTH = 24;

export class GameError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

export function generateRoomCode(length = 6) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toUpperCase().replace(/^ROOM-/, '');
}

export function sanitizeName(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
}

const SQUARE = /^[a-h][1-8]$/;
const PROMOTIONS = ['q', 'r', 'b', 'n'];

const makePlayer = (p, now) => ({
  id: p.id,
  name: p.name,
  socketId: p.socketId,
  connected: true,
  lastSeen: now,
  disconnectedAt: null,
  score: 0,
  left: false,
});

export function freshGame() {
  return {
    moves: [],
    status: 'waiting',
    result: null,
    clocks: null,
    turnStartedAt: null,
    drawOffer: null,
    rematch: { w: false, b: false },
  };
}

export function startGame(room, now) {
  room.game = freshGame();
  room.game.status = 'playing';
  room.game.turnStartedAt = now;
  if (room.timeControlMs != null) {
    room.game.clocks = { w: room.timeControlMs, b: room.timeControlMs };
  }
}

export function createRoom(id, host, timeControlMinutes, now) {
  const room = {
    id,
    timeControlMs: timeControlMinutes == null ? null : timeControlMinutes * 60000,
    players: { w: makePlayer(host, now), b: null },
    draws: 0,
    gameNumber: 1,
    closed: false,
    closedReason: null,
    game: null,
  };
  room.game = freshGame();
  return room;
}

export function colorOf(room, playerId) {
  if (room.players.w?.id === playerId) return 'w';
  if (room.players.b?.id === playerId) return 'b';
  return null;
}

/** Seats a player. A player id that is already seated keeps its colour. */
export function joinRoom(room, player, now) {
  if (room.closed) throw new GameError('ROOM_CLOSED', 'This room has been closed.');
  const existing = colorOf(room, player.id);
  if (existing) {
    Object.assign(room.players[existing], {
      connected: true,
      socketId: player.socketId,
      lastSeen: now,
      disconnectedAt: null,
    });
    return existing;
  }
  const free = !room.players.w ? 'w' : !room.players.b ? 'b' : null;
  if (!free) throw new GameError('ROOM_FULL', 'Sorry, this room is full.');
  room.players[free] = makePlayer(player, now);
  if (room.players.w && room.players.b && room.game.status === 'waiting') startGame(room, now);
  return free;
}

/** Replays the move list from the start position (needed for threefold repetition). */
export function loadChess(room) {
  const chess = new Chess();
  for (const m of room.game.moves) {
    chess.move({ from: m.from, to: m.to, promotion: m.promotion });
  }
  return chess;
}

export function finishGame(room, winner, reason) {
  room.game.result = { winner, reason };
  room.game.status = 'finished';
  room.game.drawOffer = null;
  if (winner) room.players[winner].score += 1;
  else room.draws += 1;
}

function parseInput(input) {
  if (!input || typeof input !== 'object') return null;
  const { from, to, promotion } = input;
  if (typeof from !== 'string' || typeof to !== 'string') return null;
  if (!SQUARE.test(from) || !SQUARE.test(to)) return null;
  if (promotion !== undefined && promotion !== null && !PROMOTIONS.includes(promotion)) return null;
  return { from, to, promotion: promotion ?? undefined };
}

export function playMove(room, color, input, now) {
  const g = room.game;
  if (g.status === 'waiting') throw new GameError('WAITING', 'Waiting for your opponent to join.');
  if (g.status === 'finished') throw new GameError('GAME_OVER', 'This game is over.');
  if (checkFlag(room, now)) return { flagged: true };

  const chess = loadChess(room);
  if (chess.turn() !== color) throw new GameError('NOT_YOUR_TURN', "It's not your turn.");

  const parsed = parseInput(input);
  if (!parsed) throw new GameError('ILLEGAL_MOVE', 'Illegal move.');

  let move;
  try {
    move = chess.move({
      from: parsed.from,
      to: parsed.to,
      // chess.js requires a promotion piece for pawn promotions; default to queen.
      promotion: parsed.promotion ?? 'q',
    });
  } catch {
    throw new GameError('ILLEGAL_MOVE', 'Illegal move.');
  }

  const record = { from: move.from, to: move.to, san: move.san };
  if (move.promotion) record.promotion = move.promotion;
  g.moves.push(record);
  g.drawOffer = null;
  chargeMove(room, color, now);

  if (chess.isCheckmate()) finishGame(room, color, 'checkmate');
  else if (chess.isStalemate()) finishGame(room, null, 'stalemate');
  else if (chess.isThreefoldRepetition()) finishGame(room, null, 'threefold');
  else if (chess.isInsufficientMaterial()) finishGame(room, null, 'insufficient');
  // isDraw() here can only mean the fifty-move rule (other draws are handled above).
  else if (chess.isDraw()) finishGame(room, null, 'fifty-move');

  return { flagged: false };
}

/** State sent to clients. Never exposes player ids or socket ids. */
export function publicState(room, now) {
  const g = room.game;
  const chess = loadChess(room);
  const pub = (p) => (p
    ? { name: p.name, connected: p.connected, awaySince: awaySince(p, now), score: p.score }
    : null);
  return {
    id: room.id,
    gameNumber: room.gameNumber,
    timeControlMinutes: room.timeControlMs == null ? null : room.timeControlMs / 60000,
    fen: chess.fen(),
    moves: g.moves.map(({ san, from, to }) => ({ san, from, to })),
    turn: chess.turn(),
    status: g.status,
    result: g.result,
    clocks: g.clocks ? { w: remaining(room, 'w', now), b: remaining(room, 'b', now) } : null,
    clockRunning: clockRunning(room),
    /** Server time the side to move started its turn (null before the game starts). */
    turnStartedAt: g.turnStartedAt,
    serverNow: now,
    players: { w: pub(room.players.w), b: pub(room.players.b) },
    draws: room.draws,
    drawOffer: g.drawOffer,
    rematch: g.rematch,
    closed: room.closed,
    closedReason: room.closedReason,
  };
}
