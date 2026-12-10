export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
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
/** Minutes per side, or null for untimed. */
export type TimeControl = number | null;
export type Difficulty = 'easy' | 'hard' | 'expert';
