import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Color } from '../chess/types';
import { PIECE_SVG } from './pieces';

type Point = readonly [number, number];

interface Shard {
  /** Outline of the chunk in the drawing's 100×100 box. */
  points: Point[];
  /** Middle of the visible king in the chunk (the cut runs on to the empty corners). */
  middle: Point;
  /** Where the chunk's middle comes to rest in the square (0-100), and how far it has turned. */
  rest: { x: number; y: number; turn: number };
}

/** The winning move lands first (the board's slide), then the king shakes, bursts and settles. */
const LAND_MS = 200;
const SHATTER_MS = 1000;
/** From the mate to the king flying apart (40% into the shatter keyframes): time for the sound. */
export const BURST_MS = LAND_MS + SHATTER_MS * 0.4;
/** From the mate to the last chunk lying still. */
export const BREAK_MS = LAND_MS + SHATTER_MS;

/** The cracks run from here to the edges of the drawing. */
const HIT: Point = [49, 46];
const UP_LEFT: Point[] = [[40, 38], [37, 24], [30, 0]]; // prettier-ignore
const UP_RIGHT: Point[] = [[58, 36], [61, 26], [72, 0]]; // prettier-ignore
const RIGHT: Point[] = [[62, 50], [74, 43], [100, 46]]; // prettier-ignore
const DOWN_RIGHT: Point[] = [[55, 59], [66, 66], [80, 100]]; // prettier-ignore
const DOWN_LEFT: Point[] = [[45, 60], [35, 67], [20, 100]]; // prettier-ignore
const LEFT: Point[] = [[38, 50], [26, 45], [0, 51]]; // prettier-ignore
const NECK: Point = [49, 29]; // crossing crack under the king's cross
const ANKLE: Point = [51, 73]; // crossing crack above its foot

const back = (crack: Point[]) => [...crack].reverse();

/** Back to front. Together the chunks tile the whole box, so nothing goes missing. */
export const SHARDS: Shard[] = [
  // centre, under the cross
  {
    points: [HIT, UP_LEFT[0], UP_LEFT[1], NECK, UP_RIGHT[1], UP_RIGHT[0]],
    middle: [49, 35],
    rest: { x: 51, y: 57, turn: 24 },
  },
  // left shoulder
  {
    points: [HIT, ...LEFT, [0, 0], ...back(UP_LEFT)],
    middle: [27, 37],
    rest: { x: 29, y: 61, turn: -16 },
  },
  // right shoulder
  {
    points: [HIT, ...UP_RIGHT, [100, 0], ...back(RIGHT)],
    middle: [72, 36],
    rest: { x: 72, y: 61, turn: 20 },
  },
  // foot
  {
    points: [DOWN_LEFT[1], ANKLE, DOWN_RIGHT[1], DOWN_RIGHT[2], DOWN_LEFT[2]],
    middle: [50, 79],
    rest: { x: 50, y: 81, turn: 5 },
  },
  // left flank
  {
    points: [HIT, ...DOWN_LEFT, [0, 100], ...back(LEFT)],
    middle: [31, 57],
    rest: { x: 27, y: 78, turn: -42 },
  },
  // right flank
  {
    points: [HIT, ...RIGHT, [100, 100], ...back(DOWN_RIGHT)],
    middle: [69, 57],
    rest: { x: 74, y: 78, turn: 46 },
  },
  // lower middle
  {
    points: [HIT, DOWN_RIGHT[0], DOWN_RIGHT[1], ANKLE, DOWN_LEFT[1], DOWN_LEFT[0]],
    middle: [50, 64],
    rest: { x: 53, y: 73, turn: -12 },
  },
  // the cross, lying on top
  {
    points: [UP_LEFT[1], UP_LEFT[2], UP_RIGHT[2], UP_RIGHT[1], NECK],
    middle: [50, 16],
    rest: { x: 43, y: 69, turn: -58 },
  },
];

/** Small splinters that fly off and vanish: direction in % of the square, turn, size in %. */
const CHIPS = [
  { x: -52, y: -34, turn: -220, size: 7 },
  { x: -30, y: -58, turn: 160, size: 5 },
  { x: 8, y: -64, turn: -140, size: 6 },
  { x: 36, y: -50, turn: 240, size: 5 },
  { x: 56, y: -28, turn: 190, size: 7 },
  { x: 48, y: 4, turn: -170, size: 5 },
];

/** Static style of a chunk: its cut, and the offsets its keyframes move through. */
function shardStyle({ points, middle, rest }: Shard): Record<string, string> {
  const [mx, my] = middle;
  const [dx, dy] = [mx - HIT[0], my - HIT[1]];
  const len = Math.hypot(dx, dy) || 1;
  const pct = (n: number) => `${n.toFixed(2)}%`;
  return {
    'clip-path': `polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(',')})`,
    'transform-origin': `${pct(mx)} ${pct(my)}`,
    // cracked: a hair apart, away from the hit
    '--cx': pct((dx / len) * 1.8),
    '--cy': pct((dy / len) * 1.8),
    // flying: out and up
    '--fx': pct((dx / len) * 24),
    '--fy': pct((dy / len) * 16 - 22),
    '--fr': `${rest.turn * 0.55}deg`,
    '--rx': pct(rest.x - mx),
    '--ry': pct(rest.y - my),
    '--rr': `${rest.turn}deg`,
  };
}

/**
 * The checkmated king in pieces: chunks cut from the king's own drawing, so they always match the
 * piece and the theme. Shows the settled rubble; with `breaking` it first plays the break
 * (`BREAK_MS` long). Fills its positioned parent, like the piece it replaces.
 */
@Component({
  selector: 'chess-broken-king',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class.breaking]': 'breaking()',
    '[class.white]': "color() === 'w'",
    '[style.--land]': 'land',
    '[style.--shatter]': 'shatter',
  },
  template: `
    @if (breaking()) {
      <span class="whole" [innerHTML]="art()"></span>
    }
    @for (style of shardStyles; track $index) {
      <span class="shard" [style]="style" [innerHTML]="art()"></span>
    }
    @if (breaking()) {
      @for (c of chips; track $index) {
        <i
          class="chip"
          [style.width.%]="c.size"
          [style.height.%]="c.size"
          [style.--x.cqi]="c.x"
          [style.--y.cqi]="c.y"
          [style.--r.deg]="c.turn"
        ></i>
      }
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      display: block;
      container-type: inline-size;
      --chip: var(--piece-black, #616161);
    }
    :host(.white) {
      --chip: var(--piece-white-line, #9bb0bb);
    }
    /* behind the chunks until they crack, so their seams don't show early */
    .whole {
      position: absolute;
      inset: 0;
      opacity: 0;
    }
    .shard {
      position: absolute;
      inset: 0;
      transform: translate(var(--rx), var(--ry)) rotate(var(--rr));
    }
    .chip {
      position: absolute;
      left: 47%;
      top: 44%;
      background: var(--chip);
      clip-path: polygon(0 20%, 70% 0, 100% 75%, 35% 100%);
      opacity: 0;
    }
    :host(.breaking) {
      animation: shake calc(var(--shatter) * 0.4) var(--land) linear;
    }
    :host(.breaking) .whole {
      animation: whole calc(var(--shatter) * 0.16) var(--land) backwards;
    }
    :host(.breaking) .shard {
      animation: shatter var(--shatter) var(--land) backwards;
    }
    :host(.breaking) .chip {
      animation: chip calc(var(--shatter) * 0.55) calc(var(--land) + var(--shatter) * 0.4)
        cubic-bezier(0.15, 0.7, 0.4, 1);
    }
    @keyframes shake {
      0%,
      100% {
        translate: 0 0;
      }
      15%,
      45%,
      75% {
        translate: -2.5% 0;
      }
      30%,
      60%,
      90% {
        translate: 2.5% 0;
      }
    }
    @keyframes whole {
      from,
      to {
        opacity: 1;
      }
    }
    @keyframes shatter {
      0%,
      14% {
        transform: none;
      }
      18%,
      40% {
        transform: translate(var(--cx), var(--cy));
        animation-timing-function: cubic-bezier(0.1, 0.7, 0.4, 1);
      }
      62% {
        transform: translate(var(--fx), var(--fy)) rotate(var(--fr));
        animation-timing-function: cubic-bezier(0.6, 0, 0.9, 0.5);
      }
      84% {
        transform: translate(var(--rx), var(--ry)) rotate(var(--rr));
        animation-timing-function: ease-out;
      }
      91% {
        transform: translate(var(--rx), calc(var(--ry) - 4%)) rotate(var(--rr));
        animation-timing-function: ease-in;
      }
      100% {
        transform: translate(var(--rx), var(--ry)) rotate(var(--rr));
      }
    }
    @keyframes chip {
      0% {
        opacity: 1;
        transform: none;
      }
      60% {
        opacity: 1;
      }
      100% {
        opacity: 0;
        transform: translate(var(--x), var(--y)) rotate(var(--r));
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host(.breaking),
      :host(.breaking) .whole,
      :host(.breaking) .shard,
      :host(.breaking) .chip {
        animation: none;
      }
    }
  `,
})
export class BrokenKingComponent {
  readonly color = input.required<Color>();
  /** Play the break; otherwise the king just lies there in pieces. */
  readonly breaking = input(false);

  private readonly sanitizer = inject(DomSanitizer);

  protected readonly land = `${LAND_MS}ms`;
  protected readonly shatter = `${SHATTER_MS}ms`;
  protected readonly chips = CHIPS;
  protected readonly shardStyles = SHARDS.map(shardStyle);
  /** Static, trusted markup (Angular's sanitizer would strip <svg>). */
  protected readonly art = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(PIECE_SVG[`${this.color()}K`]),
  );
}
