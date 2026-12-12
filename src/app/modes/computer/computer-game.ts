import { ChessClock } from '../../chess/chess-clock';
import { parseGameResult } from '../../chess/game-rules';
import { LocalGame } from '../../chess/local-game';
import { Color, Difficulty, GameResult } from '../../chess/types';
import { DIFFICULTIES, TIME_OPTIONS_COMPUTER } from '../../engine/difficulty';

/** Pure helpers for Computer mode (no Angular). */

export const COMPUTER_STORAGE_KEY = 'chess.computer';

/**
 * Plies Undo takes back: your move and the computer's reply (2) on your turn, or just your move
 * (1) while the computer hasn't replied yet. 0 when there is nothing of yours to take back.
 */
export function undoPlies(historyLength: number, turn: Color, human: Color): number {
  if (turn === human) return historyLength >= 2 ? 2 : 0;
  return historyLength >= 1 ? 1 : 0;
}

/** Clock minutes for a difficulty: Easy is fixed; others must be one of the offered options. */
export function minutesFor(difficulty: Difficulty, minutes?: unknown): number {
  const cfg = DIFFICULTIES[difficulty];
  if (!cfg.editable) return cfg.defaultMinutes;
  return typeof minutes === 'number' && TIME_OPTIONS_COMPUTER.includes(minutes)
    ? minutes
    : cfg.defaultMinutes;
}

export interface SavedComputerGame {
  difficulty: Difficulty;
  minutes: number;
  humanColor: 'w';
  game: ReturnType<LocalGame['toJSON']>;
  clock: ReturnType<ChessClock['toJSON']>;
  /** Set once the game has ended (resign / flag can't be derived from the moves). */
  result?: GameResult | null;
}

export interface RestoredComputerGame {
  difficulty: Difficulty;
  minutes: number;
  game: LocalGame;
  /** Paused. */
  clock: ChessClock;
  result: GameResult | null;
}

/** Reads the saved game; null for missing or corrupt data (callers start fresh). */
export function parseSaved(
  text: string | null,
  now: () => number = Date.now,
): RestoredComputerGame | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Partial<Record<keyof SavedComputerGame, unknown>>;
    const difficulty = o.difficulty as Difficulty;
    if (!Object.hasOwn(DIFFICULTIES, String(difficulty)) || o.humanColor !== 'w') return null;
    const moves = (o.game as { moves?: unknown } | null)?.moves;
    if (!Array.isArray(moves)) return null;
    const game = LocalGame.fromJSON(o.game);
    if (game.history().length !== moves.length) return null; // fromJSON reset an illegal history
    const clock = ChessClock.fromJSON(o.clock, now);
    if (!clock) return null;
    const result = parseGameResult(o.result);
    if (result === undefined) return null;
    return { difficulty, minutes: minutesFor(difficulty, o.minutes), game, clock, result };
  } catch {
    return null;
  }
}
