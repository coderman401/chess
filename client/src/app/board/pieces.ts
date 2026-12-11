/*
  Original piece set: chunky, rounded "toy" pieces seen in a slight top-down 3/4 view. Every
  piece stands on an elliptical foot whose front underside shows as a darker crescent; rings
  and bands bow downward (the front of a ring seen from above) and open tops (rook, queen) show
  their inside in the darker tone. Drawn on a 100×100 viewBox: bodies fill about 80–85% of the
  square's height (the king's cross and the queen's points reach a little higher, to y≈5) and
  the foot ends at y≈94, so a piece never leaves its square. The oval ground shadow is
  NOT part of the art: the board draws it as a separate, unrotated layer at the piece's base
  (the bottom edge of the square, or the top edge for pieces drawn rotated by rotateTop).

  Every colour comes from a CSS variable (with the light-theme value as fallback) so the dark
  theme can retune the set. Black pieces' outline uses --piece-black-line, which falls back to
  the body colour (light theme: no visible outline; dark theme: a light rim). No ids are used:
  many copies of each piece share a document.

  Drawing order per piece:
    1. outline – every silhouette part, filled + stroked in the line colour (round joins), so
       only the outer contour of the union shows as an outline (no seams between parts);
    2. parts   – in order, each filled with the body colour; "dark" parts (undersides, insides,
       bands) get the darker tone laid over the body colour;
    3. marks   – dark details inside the silhouette (eye, slit), not outlined;
    4. hi      – the one highlight: a dot on ball heads, a short rounded stroke on bodies.
*/
import { Color } from '../chess/types';

export type PieceKey = `${Color}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;

interface Palette {
  body: string;
  line: string;
  /** Outline style for the foot: black pieces' rim there matches the dark underside. */
  footLine: string;
  /** Body fill with an inner edge line, for parts that stand in front of others. */
  edge: string;
  /** The darker tone, laid over the body colour. */
  dark: string;
  hi: string;
}

const WHITE_LINE = 'var(--piece-white-line,#9bb0bb)';
const WHITE: Palette = {
  body: 'fill:var(--piece-white,#d8e4ec)',
  line: `fill:${WHITE_LINE};stroke:${WHITE_LINE}`,
  footLine: `fill:${WHITE_LINE};stroke:${WHITE_LINE}`,
  edge: `stroke:${WHITE_LINE};stroke-width:3;stroke-linejoin:round`,
  dark: `fill:${WHITE_LINE};fill-opacity:.62`,
  hi: '#fff',
};

const BLACK_LINE = 'var(--piece-black-line,var(--piece-black,#616161))';
const BLACK_FOOT = 'var(--piece-black-line,#464646)';
const BLACK: Palette = {
  body: 'fill:var(--piece-black,#616161)',
  line: `fill:${BLACK_LINE};stroke:${BLACK_LINE}`,
  footLine: `fill:${BLACK_FOOT};stroke:${BLACK_FOOT}`,
  edge: `stroke:${BLACK_FOOT};stroke-width:3;stroke-linejoin:round`,
  dark: 'fill:#000;fill-opacity:.28',
  hi: 'var(--piece-black-hi,#888888)',
};

/**
 * b = body, d = dark (undersides, insides, bands), f = the foot (dark, own outline),
 * e = body with an inner edge (a part standing in front of another, e.g. front merlons).
 */
type Tone = 'b' | 'd' | 'f' | 'e';

interface Art {
  /** Silhouette parts, back to front. All are outlined as one union. */
  parts: [Tone, string][];
  /** Dark details inside the silhouette (not outlined). */
  marks: string[];
  /** The single highlight shape: `dot` is filled, `stroke` is a rounded line. */
  hi: { dot: string } | { stroke: string; width: number };
}

const path = (d: string) => `<path d="${d}"/>`;
const rect = (x: number, y: number, w: number, h: number, r: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const circle = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;

/** The front of a ring around a body: a band between two downward-bowing arcs. */
const band = (cx: number, y: number, rx: number, ry: number, h: number, rx2 = rx) =>
  path(
    `M${cx - rx} ${y} A${rx} ${ry} 0 0 0 ${cx + rx} ${y} ` +
      `L${cx + rx2} ${y + h} A${rx2} ${ry} 0 0 1 ${cx - rx2} ${y + h} Z`,
  );

/**
 * A flared skirt from a waist (half-width w at y0) down to a base (half-width r at y1)
 * whose front edge is an elliptical arc (seen from above).
 */
const skirt = (w: number, y0: number, r: number, y1 = 79, ry = 8) =>
  path(
    `M${50 - w} ${y0} C${50 - w} ${y0 + 9} ${50 - r} ${y1 - 9} ${50 - r} ${y1} ` +
      `A${r} ${ry} 0 0 0 ${50 + r} ${y1} C${50 + r} ${y1 - 9} ${50 + w} ${y0 + 9} ${50 + w} ${y0} Z`,
  );

/** The foot every piece stands on (a little wider than the body's base); its front underside
 *  shows below the body as the dark crescent. */
const foot = (r: number) => ellipse(50, 82.5, r + 1.5, 9);

const ART: Record<'K' | 'Q' | 'R' | 'B' | 'N' | 'P', Art> = {
  P: {
    parts: [
      ['f', foot(24)],
      ['b', skirt(8, 48, 24)],
      ['b', ellipse(50, 51, 13, 4.5)],
      ['d', band(50, 51, 13, 4.5, 3, 11)],
      ['b', circle(50, 35, 13)],
    ],
    marks: [],
    hi: { dot: circle(44.5, 30, 4.4) },
  },
  R: {
    parts: [
      ['f', foot(28)],
      // plinth, then the tower and the shadow under its parapet
      ['b', skirt(22, 66, 28)],
      ['b', path('M33 36 H67 Q65 52 69 68 H31 Q35 52 33 36 Z')],
      ['d', band(50, 39, 17.3, 5, 4, 17)],
      // parapet: back merlons, wall, top face with the inside showing, front merlons
      ['b', rect(30, 11, 12, 13, 3)],
      ['b', rect(58, 11, 12, 13, 3)],
      ['b', path('M24 25 A26 8 0 0 1 76 25 V35 A26 8 0 0 1 24 35 Z')],
      ['d', band(50, 35, 26, 8, 3.5, 24.5)],
      ['b', ellipse(50, 25, 26, 8)],
      ['d', ellipse(50, 25.5, 18.5, 5)],
      ['e', path('M24 21 Q24 18 27 18 H35 Q38 18 38 21 V31.6 Q30 30 24 26.6 Z')],
      ['e', path('M76 21 Q76 18 73 18 H65 Q62 18 62 21 V31.6 Q70 30 76 26.6 Z')],
    ],
    marks: [],
    hi: { stroke: 'M39.5 46 V62', width: 5 },
  },
  N: {
    parts: [
      ['f', foot(28)],
      ['b', path('M25 70 A25 7 0 0 1 75 70 L76 77 A26 8 0 0 1 24 77 Z')],
      // ear (behind the head)
      ['b', path('M51 18 Q53 7 59 6 Q63 12 61 21 Z')],
      // head and arched neck, facing left
      [
        'b',
        path(
          'M33 73 Q33 61 41 53 L45 49 Q38 52.5 30.5 53 Q19.5 54 18.5 45.5 Q18 40 23 35 ' +
            'L36 22.5 Q46 13.5 58 14.5 Q76 17 77 44 Q77.5 60 73 73 Z',
        ),
      ],
      // mane band down the back of the neck
      ['d', path('M58 14.5 Q76 17 77 44 Q77.5 60 73 73 H66.5 Q70 58 69 44 Q68 23 56 17.5 Z')],
    ],
    marks: [circle(41.5, 31.5, 3.6), ellipse(23.5, 42.5, 2, 2.6)],
    hi: { stroke: 'M50 27 Q57.5 36 59 52', width: 5 },
  },
  B: {
    parts: [
      ['f', foot(27)],
      ['b', skirt(10, 60, 27)],
      ['b', ellipse(50, 62, 16, 5)],
      ['d', band(50, 62, 16, 5, 3.5, 14)],
      ['b', path('M50 20 Q71 32 69.5 50 Q68.5 61 50 63 Q31.5 61 30.5 50 Q29 32 50 20 Z')],
      ['b', circle(50, 16, 6.5)],
    ],
    marks: [
      '<path d="M53 33 L64.5 45.5" style="fill:none;stroke:D;stroke-width:4.6;stroke-linecap:round"/>',
    ],
    hi: { stroke: 'M39.5 35.5 Q35.5 41 36 49', width: 5 },
  },
  Q: {
    parts: [
      ['f', foot(28)],
      ['b', skirt(9, 62, 28)],
      ['b', ellipse(50, 63, 15, 4.8)],
      ['d', band(50, 63, 15, 4.8, 3.5, 13)],
      // back crown points (behind the rim)
      ['b', path('M37 30 L35 17 L45 29 Z')],
      ['b', path('M45 28 L50 14 L55 28 Z')],
      ['b', path('M55 29 L65 17 L63 30 Z')],
      ['b', circle(35, 15.5, 4.2)],
      ['b', circle(50, 12, 4.5)],
      ['b', circle(65, 15.5, 4.2)],
      // flared cup: wall from the waist up to an open rim, inside showing
      ['b', path('M42 64 Q40 46 25 30 A25 7.5 0 0 0 75 30 Q60 46 58 64 Z')],
      ['b', ellipse(50, 30, 25, 7.5)],
      ['d', ellipse(50, 30.5, 19, 4.8)],
      // side points (on the rim's left and right ends)
      ['b', path('M23 33 L20 22 L31 29 Z')],
      ['b', path('M77 33 L80 22 L69 29 Z')],
      ['b', circle(20, 20.5, 4.5)],
      ['b', circle(80, 20.5, 4.5)],
    ],
    marks: [],
    hi: { stroke: 'M33 38 Q38.5 43.5 41 52', width: 5 },
  },
  K: {
    parts: [
      ['f', foot(28)],
      ['b', skirt(11, 60, 28)],
      ['b', ellipse(50, 61, 17, 5)],
      ['d', band(50, 61, 17, 5, 3.5, 15)],
      // cross finial
      ['b', rect(46.5, 7.5, 7, 22, 2)],
      ['b', rect(40, 12.5, 20, 7, 2)],
      // dome body with a crown band that stands proud of it
      ['b', path('M31.5 55 Q26 38 37 30.5 Q50 23 63 30.5 Q74 38 68.5 55 A19 6 0 0 1 31.5 55 Z')],
      ['b', ellipse(50, 27.5, 7, 3)],
      ['d', band(50, 43, 24, 6.5, 6.5, 22.5)],
    ],
    marks: [],
    hi: { stroke: 'M37.5 35 Q34.5 38 34 41', width: 5 },
  },
};

function draw(color: Color, type: keyof typeof ART): string {
  const pal = color === 'w' ? WHITE : BLACK;
  const art = ART[type];
  const outline = art.parts
    .map(([tone, s]) => (tone === 'f' ? s.replace(/\/>$/, ` style="${pal.footLine}"/>`) : s))
    .join('');
  const fills = art.parts
    .map(([tone, s]) =>
      tone === 'b'
        ? s
        : tone === 'e'
          ? s.replace(/\/>$/, ` style="${pal.edge}"/>`)
          : s + s.replace(/\/>$/, ` style="${pal.dark}"/>`),
    )
    .join('');
  const darkStroke = color === 'w' ? WHITE_LINE : 'rgba(0,0,0,.34)';
  const marks = art.marks
    .map((m) =>
      m.includes('stroke:D')
        ? m.replace('stroke:D', `stroke:${darkStroke}`)
        : m.replace(/\/>$/, ` style="fill:${darkStroke}"/>`),
    )
    .join('');
  const hi =
    'dot' in art.hi
      ? art.hi.dot.replace(/\/>$/, ` style="fill:${pal.hi}"/>`)
      : `<path d="${art.hi.stroke}" style="fill:none;stroke:${pal.hi};stroke-width:${art.hi.width};stroke-linecap:round"/>`;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" style="display:block" aria-hidden="true" focusable="false">' +
    `<g style="${pal.line};stroke-width:6;stroke-linejoin:round">${outline}</g>` +
    `<g style="${pal.body}">${fills}</g>` +
    marks +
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
