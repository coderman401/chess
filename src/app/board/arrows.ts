import { Color } from '../chess/types';
import { cellOf } from './geometry';

/** A move to point out. A good one is drawn bolder. */
export interface BoardArrow {
  from: string;
  to: string;
  tone: 'good' | 'bad';
}

export interface ArrowShape {
  tone: BoardArrow['tone'];
  path: string;
  transform: string;
}

const n = (value: number) => Number(value.toFixed(3));

/** An arrow from the middle of one square to that of another, on a board 8 units wide. */
export function arrowShape({ from, to, tone }: BoardArrow, orientation: Color): ArrowShape {
  const a = cellOf(from, orientation);
  const b = cellOf(to, orientation);
  const half = tone === 'good' ? 0.09 : 0.055;
  const head = tone === 'good' ? 0.24 : 0.19;
  const length = Math.hypot(b.col - a.col, b.row - a.row);
  const neck = n(length - head * 1.4);
  const angle = (Math.atan2(b.row - a.row, b.col - a.col) * 180) / Math.PI;
  return {
    tone,
    // Pointing right from the start square, clear of the middle of the piece there.
    path: `M0.2 ${-half}H${neck}V${-head}L${n(length + 0.08)} 0` + `L${neck} ${head}V${half}H0.2Z`,
    transform: `translate(${a.col + 0.5} ${a.row + 0.5}) rotate(${n(angle)})`,
  };
}
