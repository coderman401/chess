/*
  Original piece set: chunky flat "toy" pieces built from a few big shapes in three tones.
  Light comes from the top left: top faces and edges take the light tone, openings and the
  undersides of the narrow-footed pieces take the dark one. Drawn on a 100×100 viewBox; the art
  spans about y≈5 to y≈90 (pawn from y≈15), so a piece fills its square without leaving it. The
  round ground shadow is NOT part of the art: the board draws it as a separate, unrotated layer.

  Every colour comes from a CSS variable (with the light-theme value as fallback) so the dark
  theme can retune the set. Black pieces' outline uses --piece-black-line, which falls back to
  each part's own tone (light theme: no visible outline; dark theme: a light rim). No ids are
  used: many copies of each piece share a document.

  A piece is a stack of layers, back to front. Each layer draws:
    1. an outline around the union of its silhouette parts (so parts of one layer have no seam);
    2. the parts themselves, in order;
    3. details on top (not outlined): filled shapes, or round-ended strokes when they have a width.
*/
import { Color } from '../chess/types';

export type PieceKey = `${Color}${'K' | 'Q' | 'R' | 'B' | 'N' | 'P'}`;

/**
 * b = body, l = light (lit faces, highlights), d = dark (openings, undersides, creases),
 * x = the king's cross: dark on black, body-coloured (so its outline reads) on white.
 */
type Tone = 'b' | 'l' | 'd' | 'x';

interface Palette {
  tone: Record<Tone, string>;
  /** Outline colour of a silhouette part, by its tone. */
  line: Record<Tone, string>;
  /** Outline stroke width; half of it shows outside the shape. */
  width: string;
}

const WHITE_LINE = 'var(--piece-white-line,#9bb0bb)';
const WHITE_BODY = 'var(--piece-white,#d8e4ec)';
const WHITE: Palette = {
  tone: { b: WHITE_BODY, l: 'var(--piece-white-hi,#ffffff)', d: WHITE_LINE, x: WHITE_BODY },
  line: { b: WHITE_LINE, l: WHITE_LINE, d: WHITE_LINE, x: WHITE_LINE },
  width: '7',
};

const BLACK_DARK = 'var(--piece-black-dark,#3f3f3f)';
const BLACK_DARK_LINE = `var(--piece-black-line,${BLACK_DARK})`;
const BLACK: Palette = {
  tone: {
    b: 'var(--piece-black,#616161)',
    l: 'var(--piece-black-hi,#888888)',
    d: BLACK_DARK,
    x: BLACK_DARK,
  },
  line: {
    b: 'var(--piece-black-line,var(--piece-black,#616161))',
    l: 'var(--piece-black-line,var(--piece-black-hi,#888888))',
    d: BLACK_DARK_LINE,
    x: BLACK_DARK_LINE,
  },
  // light theme: just enough to round the corners; dark theme: a visible rim
  width: 'var(--piece-black-outline,3)',
};

type Shape = [Tone, string];
/** A filled shape, or a path stroked at the given width. */
type Detail = Shape | [Tone, string, number];

interface Layer {
  shape: Shape[];
  on?: Detail[];
}

const path = (d: string) => `<path d="${d}"/>`;
const rect = (x: number, y: number, w: number, h: number, r: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const circle = (cx: number, cy: number, r: number) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;

/** The dark underside that narrow-footed pieces (king, queen, bishop) stand on. */
const foot = (rx: number): Layer => ({
  shape: [['d', path(`M${50 - rx} 70 V79.5 A${rx} 9.5 0 0 0 ${50 + rx} 79.5 V70 Z`)]],
});

const ART: Record<'K' | 'Q' | 'R' | 'B' | 'N' | 'P', Layer[]> = {
  // a ball on a cone
  P: [
    {
      shape: [
        ['b', path('M42 44 L30 64 C24 75 33 86.5 50 86.5 C67 86.5 76 75 70 64 L58 44 Z')],
        ['b', circle(50, 34, 16.5)],
      ],
      on: [
        ['d', path('M41 51.5 Q50 56.5 59 51.5'), 4],
        ['l', circle(44, 28.5, 5.5)],
      ],
    },
  ],
  // a heavy battlement around a deep opening, on a short round tower
  R: [
    { shape: [['b', path('M31 60 V77 C31 83 39.5 87 50 87 C60.5 87 69 83 69 77 V60 Z')]] },
    {
      shape: [
        // back merlon and side merlons, lit from above
        ['l', path('M41 26 V13 Q41 10 44 10 H56 Q59 10 59 13 V26 Z')],
        ['l', path('M21 33 V22 Q21 14 28 13 Q32 12.5 32 17 V30 Z')],
        ['l', path('M79 33 V22 Q79 14 72 13 Q68 12.5 68 17 V30 Z')],
        [
          'b',
          path(
            'M21 34 C26 24 38 21 50 21 C62 21 74 24 79 34 V52 C79 62 66 68 50 68 C34 68 21 62 21 52 Z',
          ),
        ],
      ],
      on: [
        ['d', ellipse(50, 36, 18, 8.5)],
        // front merlon, closing the opening towards the viewer
        ['l', path('M38 43 Q50 47.5 62 43 L65 52 Q50 58 35 52 Z')],
      ],
    },
  ],
  // blocky head facing left; the lit mane runs over the top and down the back
  N: [
    {
      shape: [
        [
          'l',
          path(
            'M32 77 V68 C32 62 35 59 39 55 C32 60 24 62 19 58 C11 53 10 45 15 39 L33 24 L31 11 Q31.5 6 36 8 L46 15 H62 C73 15 79 22 79 33 V77 C79 83 68 87.5 55.5 87.5 C42 87.5 32 83 32 77 Z',
          ),
        ],

        [
          'b',
          path(
            'M32 77 V68 C32 62 35 59 39 55 C32 60 24 62 19 58 C13 54 13 47 17 44 L38 29 L37 17 L47 24 H56 C60 24 64 26 66 30 Q72 34 68 41 Q75 46 69 53 Q76 58 70 65 V85 C66 87 61 87.5 55.5 87.5 C42 87.5 32 83 32 77 Z',
          ),
        ],
      ],
      on: [
        ['d', ellipse(42.5, 38.5, 3.3, 4.4)],
        ['d', path('M39 55 Q49 58 56 50'), 4],
        ['d', circle(20.5, 50, 1.9)],
      ],
    },
  ],
  // a round body with an open cut
  B: [
    foot(16),
    {
      shape: [
        [
          'b',
          path(
            'M50 20 C54 20 57 22 60 26 L66.5 35 L56 54 L74.5 43.5 C80 51 80.5 60 77 67 ' +
              'C72 77 62 80 50 80 C33 80 21 71 21 57 C21 46 29 38 38 27 C42 22 46 20 50 20 Z',
          ),
        ],
      ],
      on: [['l', path('M45.5 32 L33.5 47.5'), 7.5]],
    },
    { shape: [['b', circle(50, 15, 6.8)]], on: [['l', circle(48, 13, 2.4)]] },
  ],
  // a flared cup with a solid zigzag crown and a gem
  Q: [
    foot(15),
    {
      shape: [
        ['l', path('M13 28 L26 32 L27 14 L39 23 L50 9 L61 23 L73 14 L74 32 L87 28 L70 52 H30 Z')],
        [
          'b',
          path(
            'M13 28 C24 40 38 47 50 47 C62 47 76 40 87 28 C80 44 67 54 66 72 ' +
              'C65.5 78 59 80 50 80 C41 80 34.5 78 34 72 C33 54 20 44 13 28 Z',
          ),
        ],
      ],
      on: [
        [
          'd',
          path(
            'M27 38 C34 30.5 42 29 50 29 C58 29 66 30.5 73 38 C66 44 58 47 50 47 C42 47 34 44 27 38 Z',
          ),
        ],
        ['l', path('M50 56.5 L57 64 L50 71.5 L43 64 Z')],
      ],
    },
  ],
  // a broad heart-shaped body and a crisp cross
  K: [
    foot(17),
    {
      shape: [
        [
          'b',
          path(
            'M50 80 C44 80 39.5 77.5 36 73.5 L18 53 C8 41 14 25 30 25 C38 25 45 27 50 31 ' +
              'C55 27 62 25 70 25 C86 25 92 41 82 53 L64 73.5 C60.5 77.5 56 80 50 80 Z',
          ),
        ],
      ],
      on: [
        // lit trim following the lower edge
        [
          'l',
          path(
            'M23 59 L36 73.5 C39.5 77.5 44 80 50 80 C56 80 60.5 77.5 64 73.5 L77 59 ' +
              'Q69 66 61 61.5 Q55.5 68 50 61.5 Q44.5 68 39 61.5 Q31 66 23 59 Z',
          ),
        ],
        ['l', path('M21.5 42 Q20.5 34.5 28 32.5'), 6.5],
      ],
    },
    {
      shape: [
        ['x', rect(45, 6, 10, 34, 2.5)],
        ['x', rect(34.5, 14, 31, 10, 2.5)],
      ],
    },
  ],
};

const tint = (shape: string, style: string) => shape.replace(/\/>$/, ` style="${style}"/>`);

function drawLayer({ shape, on = [] }: Layer, pal: Palette): string {
  const outline = shape
    .map(([tone, s]) => tint(s, `fill:${pal.line[tone]};stroke:${pal.line[tone]}`))
    .join('');
  const details = [...shape, ...on]
    .map(([tone, s, width]: Detail) =>
      tint(
        s,
        width
          ? `fill:none;stroke:${pal.tone[tone]};stroke-width:${width};stroke-linecap:round`
          : `fill:${pal.tone[tone]}`,
      ),
    )
    .join('');
  return `<g style="stroke-width:${pal.width};stroke-linejoin:round">${outline}</g>${details}`;
}

function draw(color: Color, type: keyof typeof ART): string {
  const pal = color === 'w' ? WHITE : BLACK;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" style="display:block" aria-hidden="true" focusable="false">' +
    ART[type].map((layer) => drawLayer(layer, pal)).join('') +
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
