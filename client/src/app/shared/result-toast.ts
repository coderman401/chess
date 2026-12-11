import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { IconComponent } from '@thehoperitual/ui/icon';
import { Color, GameResult, ResultReason } from '../chess/types';

export type ResultTone = 'win' | 'lose' | 'draw';
export interface ResultCopy {
  tone: ResultTone;
  title: string;
  text: string;
}

const COLOR_NAME: Record<Color, string> = { w: 'White', b: 'Black' };

/** Why the game was drawn (also used if a decisive reason ever arrives without a winner). */
const DRAW_TEXT: Record<ResultReason, string> = {
  checkmate: 'Checkmate',
  stalemate: 'Stalemate',
  threefold: 'Threefold repetition',
  'fifty-move': '50-move rule',
  insufficient: 'Insufficient material',
  timeout: 'Out of time',
  'timeout-insufficient': 'Out of time, but no mating material',
  resigned: 'Resigned',
  'draw-agreed': 'Draw agreed',
  abandoned: 'Abandoned',
  left: 'Left the game',
};

/**
 * Toast copy for a finished game. `perspective` is the colour of the player looking at the
 * screen; null is the neutral Pass & play view, which names the winning colour instead.
 */
export function describeResult(result: GameResult, perspective: Color | null): ResultCopy {
  const { winner, reason } = result;
  if (winner === null) {
    return { tone: 'draw', title: 'Draw', text: DRAW_TEXT[reason] };
  }
  const loser: Color = winner === 'w' ? 'b' : 'w';

  if (perspective === null) {
    const title = `${COLOR_NAME[winner]} wins`;
    const text: Partial<Record<ResultReason, string>> = {
      resigned: `${COLOR_NAME[loser]} resigned`,
      left: `${COLOR_NAME[loser]} left`,
      abandoned: `${COLOR_NAME[loser]} disconnected`,
    };
    return { tone: 'win', title, text: text[reason] ?? DRAW_TEXT[reason] };
  }

  if (perspective === winner) {
    switch (reason) {
      case 'left':
        return { tone: 'win', title: 'Your friend left', text: 'You win' };
      case 'abandoned':
        return { tone: 'win', title: 'Your friend disconnected', text: 'You win' };
      case 'resigned':
        return { tone: 'win', title: 'You won!', text: 'Your opponent resigned' };
      default:
        return { tone: 'win', title: 'You won!', text: DRAW_TEXT[reason] };
    }
  }

  switch (reason) {
    case 'left':
      return { tone: 'lose', title: 'You lost', text: 'You left the game' };
    case 'abandoned':
      return { tone: 'lose', title: 'You lost', text: 'You were disconnected too long' };
    case 'resigned':
      return { tone: 'lose', title: 'You lost', text: 'You resigned' };
    default:
      return { tone: 'lose', title: 'You lost', text: DRAW_TEXT[reason] };
  }
}

const TONE_ICON: Record<ResultTone, string> = {
  win: 'emoji_events',
  lose: 'close',
  draw: 'drag_handle',
};

/**
 * End-of-game toast (XO style): a small sticker at the bottom centre, toned win / lose / draw,
 * with the next action (New game / Rematch). The board stays visible behind it.
 */
@Component({
  selector: 'chess-result-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, IconComponent],
  template: `
    @if (copy(); as c) {
      <div
        [class]="'toast toast--' + c.tone"
        role="alertdialog"
        aria-live="assertive"
        [attr.aria-label]="c.title + '. ' + c.text"
      >
        <span class="badge" aria-hidden="true">
          <kin-icon>{{ icon(c.tone) }}</kin-icon>
        </span>
        <div class="copy">
          <p class="title display">{{ c.title }}</p>
          <p class="text">{{ c.text }}</p>
        </div>
        @if (note(); as n) {
          <span class="note" role="status">{{ n }}</span>
        } @else if (actionLabel()) {
          <button
            kinButton
            type="button"
            size="sm"
            [color]="c.tone === 'lose' ? 'neutral' : c.tone === 'win' ? 'secondary' : 'primary'"
            (click)="action.emit()"
          >
            {{ actionLabel() }}
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .toast {
      --tone: var(--kin-color-primary-subtle);
      --tone-edge: var(--kin-color-primary-edge);
      --tone-ink: var(--kin-color-primary-text);
      --tone-badge: var(--kin-color-primary);
      --tone-badge-ink: var(--kin-color-on-primary);
      position: fixed;
      inset-inline: 0;
      bottom: max(16px, env(safe-area-inset-bottom, 0px));
      z-index: 30;
      box-sizing: border-box;
      width: min(440px, calc(100vw - 32px));
      margin-inline: auto;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px 10px 14px;
      border: var(--edge, 2px) solid var(--tone-edge);
      border-bottom-width: var(--lip, 4px);
      border-radius: var(--r-md, 16px);
      background: var(--tone);
      animation: toast-in 0.35s var(--ease-pop) 0.3s both;
    }
    .toast--win {
      --tone: var(--kin-color-secondary-subtle);
      --tone-edge: var(--kin-color-secondary-edge);
      --tone-ink: var(--kin-color-secondary-text);
      --tone-badge: var(--kin-color-secondary);
      --tone-badge-ink: var(--kin-color-on-secondary);
    }
    .toast--lose {
      --tone: var(--kin-color-danger-subtle);
      --tone-edge: var(--kin-color-danger-edge);
      --tone-ink: var(--kin-color-danger-text);
      --tone-badge: var(--kin-color-danger);
      --tone-badge-ink: var(--kin-color-on-danger);
    }
    .badge {
      flex: none;
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--tone-badge);
      color: var(--tone-badge-ink);
      font-size: 22px;
    }
    .copy {
      flex: 1;
      min-width: 0;
    }
    .title,
    .text {
      margin: 0;
      color: var(--tone-ink);
      line-height: 1.25;
    }
    .title {
      font-size: 18px;
      font-weight: 700;
    }
    .text {
      font-size: 14px;
      font-weight: 700;
      opacity: 0.9;
    }
    button {
      flex: none;
    }
    .note {
      flex: none;
      max-width: 40%;
      color: var(--tone-ink);
      font-size: 13px;
      font-weight: 800;
      text-align: end;
    }
    @keyframes toast-in {
      from {
        opacity: 0;
        transform: translateY(16px) scale(0.96);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .toast {
        animation: none;
      }
    }
  `,
})
export class ResultToastComponent {
  readonly result = input<GameResult | null>(null);
  /** The viewer's colour; null = neutral (Pass & play). */
  readonly perspective = input<Color | null>(null);
  readonly actionLabel = input('');
  /** Shown instead of the action while set (e.g. "Waiting for your friend…" after Rematch). */
  readonly note = input<string | null>(null);
  readonly action = output<void>();

  protected readonly copy = computed(() => {
    const r = this.result();
    return r ? describeResult(r, this.perspective()) : null;
  });

  protected icon(tone: ResultTone): string {
    return TONE_ICON[tone];
  }
}
