import { ChessClock } from '../../chess/chess-clock';
import { parseGameResult } from '../../chess/game-rules';
import { LocalGame } from '../../chess/local-game';
import { GameResult, TimeControl } from '../../chess/types';
import { TIME_OPTIONS_TWO_PLAYER } from '../../engine/difficulty';

/** Pure helpers for Pass & play (no Angular). */

export const PASSPLAY_STORAGE_KEY = 'chess.passplay';

export interface SavedPassPlayGame {
  /** Minutes per side; null = free time (no clock). */
  minutes: TimeControl;
  game: ReturnType<LocalGame['toJSON']>;
  /** null for free time. */
  clock: ReturnType<ChessClock['toJSON']> | null;
  /** Set once the game has ended (resign / flag can't be derived from the moves). */
  result?: GameResult | null;
}

export interface RestoredPassPlayGame {
  minutes: TimeControl;
  game: LocalGame;
  /** Paused; null for free time. */
  clock: ChessClock | null;
  result: GameResult | null;
}

/** Reads the saved game in progress; null for none, or for corrupt data (callers start fresh). */
export function parseSaved(
  text: string | null,
  now: () => number = Date.now,
): RestoredPassPlayGame | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Partial<Record<keyof SavedPassPlayGame, unknown>> | null;
    if (!o || typeof o !== 'object') return null;
    const timed = typeof o.minutes === 'number' && TIME_OPTIONS_TWO_PLAYER.includes(o.minutes);
    if (o.minutes !== null && !timed) return null;
    const minutes: TimeControl = timed ? (o.minutes as number) : null;
    const moves = (o.game as { moves?: unknown } | null)?.moves;
    if (!Array.isArray(moves)) return null;
    const game = LocalGame.fromJSON(o.game);
    if (game.history().length !== moves.length) return null; // fromJSON reset an illegal history
    const clock = timed ? ChessClock.fromJSON(o.clock, now) : null;
    if (timed && !clock) return null;
    const result = parseGameResult(o.result);
    if (result === undefined) return null;
    return { minutes, game, clock, result };
  } catch {
    return null;
  }
}
