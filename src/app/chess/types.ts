export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export const PIECE_POINTS: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const PIECE_LABELS: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};
export type ResultReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold'
  | 'fifty-move'
  | 'insufficient'
  | 'timeout'
  | 'timeout-insufficient'
  | 'resigned'
  | 'draw-agreed'
  | 'abandoned'
  | 'left';
export interface GameResult {
  winner: Color | null;
  reason: ResultReason;
}
export interface MoveInput {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}
export function sameMove(a: MoveInput, b: MoveInput): boolean {
  return a.from === b.from && a.to === b.to && a.promotion === b.promotion;
}
/** Minutes per side, or null for untimed. */
export type TimeControl = number | null;
export type Difficulty = 'easy' | 'hard' | 'expert';
