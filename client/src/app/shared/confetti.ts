import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

interface Piece {
  x: number;
  dx: number;
  r: number;
  delay: number;
  color: string;
  shape: string;
}

const COLORS = [
  'var(--kin-color-primary)',
  'var(--kin-color-secondary)',
  'var(--kin-color-primary-edge)',
  'var(--kin-color-secondary-edge)',
  '#ffc800',
];
const SHAPES = ['', 'round', 'bar'];

function reducedMotion(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

/**
 * Brand-coloured confetti for a win. Each change of `fire` (bump the number) replays it;
 * 0 shows nothing. Skipped entirely when the user prefers reduced motion.
 */
@Component({
  selector: 'chess-confetti',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @for (burst of bursts(); track burst.id) {
      @for (p of burst.pieces; track $index) {
        <i
          [class]="'piece ' + p.shape"
          [style.left.%]="p.x"
          [style.background]="p.color"
          [style.--dx.px]="p.dx"
          [style.--r.deg]="p.r"
          [style.animation-delay.ms]="p.delay"
        ></i>
      }
    }
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 40;
    }
    .piece {
      position: absolute;
      top: -16px;
      width: 10px;
      height: 14px;
      border-radius: 3px;
      opacity: 0;
      animation: fall 1.6s cubic-bezier(0.2, 0.6, 0.4, 1) forwards;
    }
    .round {
      width: 11px;
      height: 11px;
      border-radius: 50%;
    }
    .bar {
      width: 6px;
      height: 18px;
    }
    @keyframes fall {
      0% {
        opacity: 1;
        transform: translate3d(0, 0, 0) rotate(0);
      }
      100% {
        opacity: 0;
        transform: translate3d(var(--dx), 105vh, 0) rotate(var(--r));
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .piece {
        display: none;
      }
    }
  `,
})
export class ConfettiComponent {
  readonly fire = input(0);

  // a new burst id re-creates the pieces, restarting the animation
  protected readonly bursts = computed(() => {
    const id = this.fire();
    if (!id || reducedMotion()) return [];
    const pieces: Piece[] = Array.from({ length: 42 }, (_, i) => ({
      x: Math.random() * 100,
      dx: (Math.random() - 0.5) * 240,
      r: (Math.random() - 0.5) * 900,
      delay: Math.random() * 280,
      color: COLORS[i % COLORS.length],
      shape: SHAPES[i % SHAPES.length],
    }));
    return [{ id, pieces }];
  });
}
