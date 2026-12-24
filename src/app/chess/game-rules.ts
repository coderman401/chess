import type { SoundCue } from '../shared/sound.service';
import { HistoryEntry } from './local-game';
import { Color, GameResult, ResultReason } from './types';

/** Mode-agnostic chess helpers shared by the local modes (no Angular). */

/** The sound for a move: taking a piece beats check beats castling; each side has its own move. */
export function moveSound(m: Pick<HistoryEntry, 'san' | 'color' | 'captured'>): SoundCue {
  if (m.captured) return m.captured === 'q' ? 'capture-queen' : 'capture';
  if (/[+#]/.test(m.san)) return 'check';
  if (m.san.startsWith('O-O')) return 'castle';
  return m.color === 'w' ? 'move-white' : 'move-black';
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

/** A saved game result: null when there is none, undefined when it is corrupt. */
export function parseGameResult(v: unknown): GameResult | null | undefined {
  if (v === undefined || v === null) return null;
  const o = v as Partial<GameResult>;
  const winnerOk = o.winner === 'w' || o.winner === 'b' || o.winner === null;
  return winnerOk && REASONS.includes(o.reason as ResultReason)
    ? { winner: o.winner as Color | null, reason: o.reason as ResultReason }
    : undefined;
}
