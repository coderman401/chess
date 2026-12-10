/*
  Original piece set: chunky, rounded, flat "toy" pieces, mostly front-on, each standing on a
  small rounded pedestal with one highlight shape. Drawn on a 100×100 viewBox with the art
  between y≈10 and y≈88 so a piece fits inside its square. The oval ground shadow is NOT part
  of the art: the board draws it as a separate, unrotated layer at the piece's base (the bottom
  edge of the square, or the top edge for pieces drawn rotated by rotateTop).

  Every colour comes from a CSS variable (with the light-theme value as fallback) so the
  dark theme can retune the set. Black pieces' outline uses --piece-black-line, which falls back
  to the body colour (light theme: no visible outline; dark theme: a light rim). No ids are
  used: many copies of each piece share a document.

  Drawing order per piece:
    1. outline – every silhouette shape, filled + stroked in the line colour (round joins), so
       only the outer contour of the union shows as an outline (no seams between parts);
    2. body    – the same shapes filled with the body colour;
    3. shade   – the pedestal (and a few bands) in a slightly darker tone for a little volume;
    4. marks   – details (rook rim, bishop slit, crown band, knight eye);
    5. hi      – the one highlight shape.
*/
import { Color } from '../chess/types';

export type PieceKey = `${Color}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;

interface Palette {
  body: string;
  line: string;
  shade: string;
  mark: string;
  hi: string;
}

const WHITE: Palette = {
  body: 'fill:var(--piece-white,#d8e4ec)',
  line: 'fill:var(--piece-white-line,#9bb0bb);stroke:var(--piece-white-line,#9bb0bb)',
  shade: 'fill:var(--piece-white-line,#9bb0bb);fill-opacity:.42',
  mark: 'var(--piece-white-line,#9bb0bb)',
  hi: 'fill:#fff;fill-opacity:.9',
};

const BLACK: Palette = {
  body: 'fill:var(--piece-black,#616161)',
  line:
    'fill:var(--piece-black-line,var(--piece-black,#616161));' +
    'stroke:var(--piece-black-line,var(--piece-black,#616161))',
  shade: 'fill:#000;fill-opacity:.16',
  mark: 'rgba(0,0,0,.32)',
  hi: 'fill:var(--piece-black-hi,#888888)',
};

interface Art {
  /** Silhouette parts (outlined as one union). */
  parts: string[];
  /** Darker regions inside the silhouette. */
  shade: string[];
  /** Detail strokes / dots, drawn with the mark colour (`M` is replaced by it). */
  marks: string;
  /** The single highlight shape. */
  hi: string;
}

const path = (d: string) => `<path d="${d}"/>`;
const rect = (x: number, y: number, w: number, h: number, r: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const circle = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;

const ART: Record<'K' | 'Q' | 'R' | 'B' | 'N' | 'P', Art> = {
  P: {
    parts: [
      path('M41 44 H59 Q60 57 68 65 Q75 71 75 77 H25 Q25 71 32 65 Q40 57 41 44 Z'),
      rect(23, 70, 54, 15, 7.5),
      circle(50, 36, 14),
    ],
    shade: [rect(23, 75, 54, 10, 5)],
    marks: '',
    hi: '<ellipse cx="44" cy="30" rx="5.4" ry="4.4" transform="rotate(-32 44 30)"/>',
  },
  R: {
    parts: [
      path(
        'M23 20 Q23 14 29 14 H36 Q40 14 40 18 V22 H45 V18 Q45 14 50 14 Q55 14 55 18 V22 H60 V18 ' +
          'Q60 14 64 14 H71 Q77 14 77 20 V35 Q77 41 71 42 H29 Q23 41 23 35 Z',
      ),
      path('M31 40 H69 Q67 56 70 72 H30 Q33 56 31 40 Z'),
      rect(21, 70, 58, 15, 7.5),
    ],
    shade: [rect(21, 75, 58, 10, 5)],
    marks:
      '<path d="M30 43.5 H70" style="fill:none;stroke:M;stroke-width:3;stroke-linecap:round"/>',
    hi: rect(36, 48, 7, 18, 3.5),
  },
  N: {
    parts: [
      path(
        'M53 13 Q75 14 77 38 L77 73 H31 Q31 63 39 57 L45 52.5 Q38 55 30 55 Q19 55 18 46 ' +
          'Q17.5 39.5 23.5 34.5 L37 22 Q44 14 53 13 Z',
      ),
      path('M55 20 Q54 11 63 12.5 Q67 18 62 25 Z'),
      rect(22, 70, 58, 15, 7.5),
    ],
    shade: [rect(22, 75, 58, 10, 5)],
    marks: '<circle cx="44" cy="32.5" r="3.8" style="fill:M"/>',
    hi: '<path d="M66 26 Q71.5 39 69.5 60" style="fill:none;stroke-width:6;stroke-linecap:round;stroke:HI"/>',
  },
  B: {
    parts: [
      circle(50, 18, 6),
      path('M50 22.5 Q70 33 70 50 Q70 62 59 65 H41 Q30 62 30 50 Q30 33 50 22.5 Z'),
      rect(36, 59, 28, 8.5, 4.25),
      path('M41 65 H59 Q61 69.5 68 72 H32 Q39 69.5 41 65 Z'),
      rect(23, 70, 54, 15, 7.5),
    ],
    shade: [rect(23, 75, 54, 10, 5), rect(36, 59, 28, 8.5, 4.25)],
    marks:
      '<path d="M54 35.5 L63 45" style="fill:none;stroke:M;stroke-width:4.2;stroke-linecap:round"/>',
    hi: '<ellipse cx="41" cy="44" rx="3.6" ry="8.5" transform="rotate(22 41 44)"/>',
  },
  Q: {
    parts: [
      path('M21 30 L34 46 L36.5 24 L46 43 L50 20 L54 43 L63.5 24 L66 46 L79 30 L69 61 H31 Z'),
      circle(21, 28.5, 5),
      circle(36.5, 22.5, 4.6),
      circle(50, 18.5, 5),
      circle(63.5, 22.5, 4.6),
      circle(79, 28.5, 5),
      path('M32 58 H68 Q63 65 66 72 H34 Q37 65 32 58 Z'),
      rect(21, 70, 58, 15, 7.5),
    ],
    shade: [rect(21, 75, 58, 10, 5), rect(32, 57, 36, 6.5, 3.25)],
    marks: '',
    hi: '<ellipse cx="41" cy="47.5" rx="3.4" ry="6.4" transform="rotate(14 41 47.5)"/>',
  },
  K: {
    parts: [
      rect(45.5, 13.5, 9, 18, 3.5),
      rect(40, 18, 20, 8, 3.5),
      path('M31 35 Q50 25 69 35 Q79 41 75 52.5 L66 63 H34 L25 52.5 Q21 41 31 35 Z'),
      rect(34, 59, 32, 8.5, 4.25),
      path('M38 65 H62 Q63 69.5 68 72 H32 Q37 69.5 38 65 Z'),
      rect(21, 70, 58, 15, 7.5),
    ],
    shade: [rect(21, 75, 58, 10, 5), rect(34, 59, 32, 8.5, 4.25)],
    marks: '',
    hi: '<ellipse cx="39.5" cy="43" rx="3.6" ry="6.2" transform="rotate(24 39.5 43)"/>',
  },
};

function draw(color: Color, type: keyof typeof ART): string {
  const pal = color === 'w' ? WHITE : BLACK;
  const art = ART[type];
  const hiFill = color === 'w' ? '#fff' : 'var(--piece-black-hi,#888888)';
  const hi = art.hi.includes('stroke:HI')
    ? art.hi.replace('stroke:HI', `stroke:${hiFill}`)
    : art.hi.replace(/\/>$/, ` style="${pal.hi}"/>`);
  const shapes = art.parts.join('');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" style="display:block" aria-hidden="true" focusable="false">' +
    `<g style="${pal.line};stroke-width:7;stroke-linejoin:round">${shapes}</g>` +
    `<g style="${pal.body}">${shapes}</g>` +
    `<g style="${pal.shade}">${art.shade.join('')}</g>` +
    art.marks.replace(/:M([;"])/g, `:${pal.mark}$1`) +
    hi +
    '</svg>'
  );
}

const TYPES = ['K', 'Q', 'R', 'B', 'N', 'P'] as const;

export const PIECE_SVG = Object.fromEntries(
  (['w', 'b'] as const).flatMap((c) => TYPES.map((t) => [`${c}${t}`, draw(c, t)])),
) as Record<PieceKey, string>;

export const PIECE_NAMES: Record<string, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};
