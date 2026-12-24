import { PIECE_SVG } from './pieces';

describe('PIECE_SVG', () => {
  const keys = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;

  it('has an svg with a 100x100 viewBox for all 12 pieces', () => {
    expect(Object.keys(PIECE_SVG).sort()).toEqual([...keys].sort());
    for (const k of keys) {
      expect(PIECE_SVG[k]).toMatch(/^<svg [^>]*viewBox="0 0 100 100"/);
      expect(PIECE_SVG[k]).toMatch(/<\/svg>$/);
    }
  });

  it('colours white and black pieces through css variables', () => {
    for (const k of keys) {
      const varName = k.startsWith('w') ? '--piece-white' : '--piece-black';
      expect(PIECE_SVG[k]).toContain(`var(${varName}`);
    }
    expect(PIECE_SVG.wP).toContain('var(--piece-white-line');
    expect(PIECE_SVG.bP).toContain('var(--piece-black-hi');
    expect(PIECE_SVG.bK).toContain('var(--piece-black-dark');
    // black outline can be retuned (dark theme); falls back to the body colour (light theme)
    expect(PIECE_SVG.bK).toContain('var(--piece-black-line,var(--piece-black,#616161))');
  });

  it('contains no shadow and no ids (many copies live in one document)', () => {
    for (const k of keys) {
      expect(PIECE_SVG[k]).not.toContain('--piece-shadow');
      expect(PIECE_SVG[k]).not.toMatch(/\sid=/);
    }
  });
});
