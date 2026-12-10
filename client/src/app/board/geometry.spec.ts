import { cellOf, squareAt } from './geometry';

describe('board geometry', () => {
  it('maps the top-left cell to a8 for white and h1 for black', () => {
    expect(squareAt(0, 0, 'w')).toBe('a8');
    expect(squareAt(0, 0, 'b')).toBe('h1');
    expect(squareAt(7, 7, 'w')).toBe('h1');
    expect(squareAt(7, 7, 'b')).toBe('a8');
    expect(squareAt(6, 4, 'w')).toBe('e2');
    expect(squareAt(1, 3, 'b')).toBe('e2');
  });

  it('cellOf inverts squareAt for all 64 cells in both orientations', () => {
    const seen = new Set<string>();
    for (const o of ['w', 'b'] as const) {
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const sq = squareAt(row, col, o);
          expect(sq).toMatch(/^[a-h][1-8]$/);
          expect(cellOf(sq, o)).toEqual({ row, col });
          seen.add(`${o}${sq}`);
        }
      }
    }
    expect(seen.size).toBe(128);
  });
});
