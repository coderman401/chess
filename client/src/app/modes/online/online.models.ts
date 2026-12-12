import { Color, GameResult } from '../../chess/types';

/** Mirrors `publicState` in the chess-socket server's src/game.js exactly. */
export interface PublicPlayer {
  name: string;
  connected: boolean;
  /** Server timestamp (ms) of the disconnect, or null while connected. */
  awaySince: number | null;
  score: number;
}

export interface PublicRoomState {
  id: string;
  gameNumber: number;
  /** Minutes per side, or null for untimed. */
  timeControlMinutes: number | null;
  fen: string;
  moves: { san: string; from: string; to: string }[];
  turn: Color;
  status: 'waiting' | 'playing' | 'finished';
  result: GameResult | null;
  /** Remaining ms per colour as of `serverNow`, or null when untimed. */
  clocks: { w: number; b: number } | null;
  clockRunning: boolean;
  /** Server time (ms) the side to move started its turn; null before the game starts. */
  turnStartedAt: number | null;
  /** Server clock (ms since epoch) when this state was produced. */
  serverNow: number;
  players: { w: PublicPlayer | null; b: PublicPlayer | null };
  draws: number;
  drawOffer: Color | null;
  rematch: { w: boolean; b: boolean };
  closed: boolean;
  closedReason: string | null;
}

export type Connection = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'offline';

export type Ack<T> =
  ({ ok: true } & T) | { ok: false; code: string; error: string; retryInMs?: number | null };
