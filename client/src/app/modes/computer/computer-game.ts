import { ChessClock } from '../../chess/chess-clock';
import { LocalGame } from '../../chess/local-game';
import { Color, Difficulty, GameResult, ResultReason } from '../../chess/types';
import { DIFFICULTIES, TIME_OPTIONS_COMPUTER } from '../../engine/difficulty';
import { SoundCue } from '../../shared/sound.service';

/** Pure helpers for Computer mode (no Angular). */

export const COMPUTER_STORAGE_KEY = 'chess.computer';

/** The sound for a move, from its SAN: check beats capture beats castle. */
export function moveSound(san: string): SoundCue {
  if (/[+#]/.test(san)) return 'check';
  if (san.includes('x')) return 'capture';
  if (san.startsWith('O-O')) return 'castle';
  return 'move';
}

/** Whether `color` still has material that could mate (a pawn, rook, queen, or two minors). */
export function hasMatingMaterial(fen: string, color: Color): boolean {
  const own = color === 'w' ? /[A-Z]/ : /[a-z]/;
  let minors = 0;
  for (const ch of fen.split(' ')[0] ?? '') {
    if (!own.test(ch)) continue;
    const p = ch.toLowerCase();
    if (p === 'p' || p === 'r' || p === 'q') return true;
    if (p === 'b' || p === 'n') minors++;
  }
  return minors >= 2;
}

/** `flagged` ran out of time: the other side wins, unless it has no mating material (draw). */
export function flagResult(fen: string, flagged: Color): GameResult {
  const other: Color = flagged === 'w' ? 'b' : 'w';
  return hasMatingMaterial(fen, other)
    ? { winner: other, reason: 'timeout' }
    : { winner: null, reason: 'timeout-insufficient' };
}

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

const REASONS: ResultReason[] = [
  'checkmate',
  'stalemate',
  'threefold',
  'fifty-move',
  'insufficient',
  'timeout',
  'timeout-insufficient',
  'resigned',
  'draw-agreed',
  'abandoned',
  'left',
];

function parseResult(v: unknown): GameResult | null | undefined {
  if (v === undefined || v === null) return null;
  const o = v as Partial<GameResult>;
  const winnerOk = o.winner === 'w' || o.winner === 'b' || o.winner === null;
  return winnerOk && REASONS.includes(o.reason as ResultReason)
    ? { winner: o.winner as Color | null, reason: o.reason as ResultReason }
    : undefined;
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
    const result = parseResult(o.result);
    if (result === undefined) return null;
    return { difficulty, minutes: minutesFor(difficulty, o.minutes), game, clock, result };
  } catch {
    return null;
  }
}
