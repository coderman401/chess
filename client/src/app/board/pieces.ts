/*
  Original piece set: squat, chunky "toy" pieces made of a few big smooth parts, seen in a
  slight top-down 3/4 view. Bases are ellipses seen from above with a darker crescent on the
  underside; open tops (rook, queen) show their inside in the darker tone; top faces catch the
  light (a lighter tone); each main mass has one bold, soft highlight at its top-left.
  Drawn on a 100×100 viewBox: the art spans about y≈8 to y≈93 (pawn from y≈18), so a piece
  fills its square without leaving it. The oval ground shadow is NOT part of the art: the
  board draws it as a separate, unrotated layer at the piece's base (the bottom edge of the
  square, or the top edge for pieces drawn rotated by rotateTop).

  Every colour comes from a CSS variable (with the light-theme value as fallback) so the dark
  theme can retune the set. Black pieces' outline uses --piece-black-line, which falls back to
  the body colour (light theme: no visible outline; dark theme: a light rim). No ids are used:
  many copies of each piece share a document.

  Drawing order per piece:
    1. outline – every silhouette part, filled + stroked in the line colour (round joins), so
       only the outer contour of the union shows as an outline (no seams between parts); the
       undersides ("f" parts) go last with their own outline colour, so on black pieces the
       dark crescent reaches the edge;
    2. parts   – in order, each filled with the body colour; dark ("d", "f") and light ("l")
       parts get their tone laid over it;
    3. marks   – dark details inside the silhouette (eye, nostril, slit, crease), not outlined;
    4. hi      – the highlights: a dot on ball heads, a rounded stroke on bodies.
*/
import { Color } from '../chess/types';

export type PieceKey = `${Color}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;

interface Palette {
  body: string;
  line: string;
  /** Outline style for undersides: black pieces' rim there matches the dark crescent. */
  footLine: string;
  /** The darker tone (undersides, insides, bands, cross), laid over the body colour. */
  dark: string;
  /** The lighter tone (top faces), laid over the body colour. */
  light: string;
  /** Colour of the dark details (marks). */
  mark: string;
  hi: string;
}

const WHITE_LINE = 'var(--piece-white-line,#9bb0bb)';
const WHITE: Palette = {
  body: 'fill:var(--piece-white,#d8e4ec)',
  line: `fill:${WHITE_LINE};stroke:${WHITE_LINE}`,
  footLine: `fill:${WHITE_LINE};stroke:${WHITE_LINE}`,
  dark: `fill:${WHITE_LINE};fill-opacity:.62`,
  light: 'fill:#fff;fill-opacity:.55',
  mark: WHITE_LINE,
  hi: '#fff',
};

const BLACK_LINE = 'var(--piece-black-line,var(--piece-black,#616161))';
const BLACK_FOOT = 'var(--piece-black-line,#464646)';
const BLACK: Palette = {
  body: 'fill:var(--piece-black,#616161)',
  line: `fill:${BLACK_LINE};stroke:${BLACK_LINE}`,
  footLine: `fill:${BLACK_FOOT};stroke:${BLACK_FOOT}`,
  dark: 'fill:#000;fill-opacity:.28',
  light: 'fill:var(--piece-black-hi,#888888)',
  mark: 'rgba(0,0,0,.4)',
  hi: 'var(--piece-black-hi,#888888)',
};

/**
 * b = body, d = dark (insides, bands, the king's cross), l = light (top faces),
 * f = underside (dark, outlined last in its own colour).
 */
type Tone = 'b' | 'd' | 'l' | 'f';

type Hi = { dot: string } | { stroke: string; width: number };

interface Art {
  /** Silhouette parts, back to front. All are outlined as one union. */
  parts: [Tone, string][];
  /** Dark details inside the silhouette (not outlined): filled shapes or `{ stroke, width }`. */
  marks: (string | { stroke: string; width: number })[];
  /** Highlights, one per main mass. */
  hi: Hi[];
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

const ART: Record<'K' | 'Q' | 'R' | 'B' | 'N' | 'P', Art> = {
  P: {
    parts: [
      ['b', path('M41 49 C35 59 28 66 28 80 A22 7 0 0 0 72 80 C72 66 65 59 59 49 Z')],
      ['f', band(50, 75, 22, 7, 5)],
      ['b', circle(50, 36.5, 14.5)],
    ],
    marks: [{ stroke: 'M40 52.5 Q50 57.5 60 52.5', width: 3.5 }],
    hi: [{ dot: circle(44, 31, 5) }],
  },
  R: {
    parts: [
      // squat body with its underside
      ['b', path('M29 48 V80 A21 7 0 0 0 71 80 V48 Z')],
      ['f', band(50, 75, 21, 7, 5)],
      // parapet: back merlons, wall, top face, inside, side merlons
      ['b', rect(31.5, 14, 13, 16, 5)],
      ['b', rect(55.5, 14, 13, 16, 5)],
      ['b', path('M22 30 V44 A28 8 0 0 0 78 44 V30 Z')],
      ['d', band(50, 44, 28, 8, 4.5, 22)],
      ['l', ellipse(50, 30, 28, 8)],
      ['d', ellipse(50, 31, 19.5, 5)],
      ['b', rect(18, 19, 13, 25, 5)],
      ['b', rect(69, 19, 13, 25, 5)],
      ['l', ellipse(24.5, 21.5, 4.5, 2)],
      ['l', ellipse(75.5, 21.5, 4.5, 2)],
    ],
    marks: [],
    hi: [{ stroke: 'M36 56 V68', width: 6 }],
  },
  N: {
    parts: [
      // ear (behind the head)
      ['b', path('M43 20 Q43 8 47 3 Q55 7 57 17 Z')],
      // head and neck, facing left, the neck standing flat on its base
      [
        'b',
        path(
          'M33 80 C33 71 35 64 40 59 C33 61 25 61 20 59 C13 57 11 48 14 42 C17 36 23 31 29 26 ' +
            'L39 17 C46 11 55 10 63 12 C75 15 79 29 78 44 L78 80 A22.5 7 0 0 1 33 80 Z',
        ),
      ],
      // thick mane band down the back of the neck
      ['d', path('M60 12 C74 14 79 28 78 44 V76 H68.5 V46 C68.5 33 65 23 55.5 16 Z')],
      ['f', band(55.5, 75, 22.5, 7, 5)],
    ],
    marks: [circle(36.5, 31, 4.2), ellipse(19.5, 46.5, 2.3, 2.9)],
    hi: [{ stroke: 'M47 25 Q55.5 33 57.5 47', width: 6 }],
  },
  B: {
    parts: [
      ['f', ellipse(50, 83, 18, 6.5)],
      [
        'b',
        path(
          'M50 20 C67 28 75 44 73 60 C71.5 73 62 81 50 81 C38 81 28.5 73 27 60 C25 44 33 28 50 20 Z',
        ),
      ],
      ['b', circle(50, 15.5, 7.5)],
    ],
    marks: [{ stroke: 'M52.5 33 L66 47.5', width: 6.5 }],
    hi: [{ stroke: 'M39 37 Q34 44 34 53', width: 6 }, { dot: circle(47.3, 12.8, 2.6) }],
  },
  Q: {
    parts: [
      ['f', ellipse(50, 83, 17, 6)],
      // five ball-tipped points fanning out behind the rim
      ['b', path('M43 38 L50 13 L57 38 Z')],
      ['b', path('M32 38 L31 15 L46 35 Z')],
      ['b', path('M68 38 L69 15 L54 35 Z')],
      ['b', path('M23 42 L17 26.5 L36 37 Z')],
      ['b', path('M77 42 L83 26.5 L64 37 Z')],
      ['b', circle(50, 11, 5.5)],
      ['b', circle(31, 14, 4.8)],
      ['b', circle(69, 14, 4.8)],
      ['b', circle(17, 26.5, 4.8)],
      ['b', circle(83, 26.5, 4.8)],
      // wide flared cup, open at the top
      ['b', path('M20 40 C28 55 37 64 37 81 A13 5 0 0 0 63 81 C63 64 72 55 80 40 Z')],
      ['l', ellipse(50, 40, 30, 8.5)],
      ['d', ellipse(50, 41, 23, 5.5)],
    ],
    marks: [],
    hi: [{ stroke: 'M30 52 Q36 59 39 66', width: 6 }],
  },
  K: {
    parts: [
      ['f', ellipse(50, 83, 19, 6.5)],
      // big chunky cross, in the darker tone
      ['d', rect(43, 6, 14, 36, 4)],
      ['d', rect(34, 13, 32, 12.5, 4)],
      // broad crown body: wide at the top, narrowing to the base, with a top face and band
      [
        'b',
        path('M14 38 C14 55 28 70 34 80 A16 6 0 0 0 66 80 C72 70 86 55 86 38 A36 8 0 0 0 14 38 Z'),
      ],
      ['l', ellipse(50, 38, 36, 8)],
      ['d', band(50, 45, 35.5, 8, 7.5, 34)],
      ['l', circle(50, 56.5, 2.7)],
      ['l', circle(33.5, 54.5, 2.4)],
      ['l', circle(66.5, 54.5, 2.4)],
    ],
    marks: [],
    hi: [{ stroke: 'M25 60 Q28.5 67 32.5 72', width: 6 }],
  },
};

function tint(shape: string, style: string): string {
  return shape.replace(/\/>$/, ` style="${style}"/>`);
}

function draw(color: Color, type: keyof typeof ART): string {
  const pal = color === 'w' ? WHITE : BLACK;
  const art = ART[type];
  const outline =
    art.parts
      .filter(([tone]) => tone !== 'f')
      .map(([, s]) => s)
      .join('') +
    art.parts
      .filter(([tone]) => tone === 'f')
      .map(([, s]) => tint(s, pal.footLine))
      .join('');
  const fills = art.parts
    .map(([tone, s]) => (tone === 'b' ? s : s + tint(s, tone === 'l' ? pal.light : pal.dark)))
    .join('');
  const marks = art.marks
    .map((m) =>
      typeof m === 'string'
        ? tint(m, `fill:${pal.mark}`)
        : `<path d="${m.stroke}" style="fill:none;stroke:${pal.mark};stroke-width:${m.width};stroke-linecap:round"/>`,
    )
    .join('');
  const hi = art.hi
    .map((h) =>
      'dot' in h
        ? tint(h.dot, `fill:${pal.hi}`)
        : `<path d="${h.stroke}" style="fill:none;stroke:${pal.hi};stroke-width:${h.width};stroke-linecap:round"/>`,
    )
    .join('');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" style="display:block" aria-hidden="true" focusable="false">' +
    `<g style="${pal.line};stroke-width:8;stroke-linejoin:round">${outline}</g>` +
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
