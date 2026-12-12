import { Color } from '../chess/types';

const FILES = 'abcdefgh';

/** Square name of the cell at (row, col) as seen from `orientation`; row 0 is the top. */
export function squareAt(row: number, col: number, orientation: Color): string {
  return orientation === 'w' ? `${FILES[col]}${8 - row}` : `${FILES[7 - col]}${row + 1}`;
}

/** Inverse of `squareAt`. */
export function cellOf(square: string, orientation: Color): { row: number; col: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return orientation === 'w' ? { row: 8 - rank, col: file } : { row: rank - 1, col: 7 - file };
}
