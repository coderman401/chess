import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { IconComponent } from '@thehoperitual/ui/icon';
import { Color, GameResult } from '../chess/types';
import { describeResult, TONE_ICON } from './result-toast';

/** How a game ended, until the player chooses: look back at it, or go on to the next one. */
@Component({
  selector: 'chess-result-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, IconComponent],
  template: `
    @let c = copy();
    <div [class]="'result result--' + c.tone">
      <div class="top" role="status">
        <span class="badge" aria-hidden="true"
          ><kin-icon>{{ icon() }}</kin-icon></span
        >
        <div>
          <p class="title display">{{ c.title }}</p>
          <p class="text">{{ c.text }}</p>
        </div>
      </div>
      <div class="buttons">
        <button
          kinButton
          type="button"
          size="sm"
          color="primary"
          data-testid="review"
          (click)="review.emit()"
        >
          <kin-icon btn-icon-left>school</kin-icon> Review
        </button>
        <button
          kinButton
          type="button"
          size="sm"
          variant="outlined"
          color="neutral"
          data-testid="new-game"
          (click)="newGame.emit()"
        >
          <kin-icon btn-icon-left>restart_alt</kin-icon> New game
        </button>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .result {
      --tone: var(--kin-color-primary-subtle);
      --tone-edge: var(--kin-color-primary-edge);
      --tone-ink: var(--kin-color-primary-text);
      --tone-badge: var(--kin-color-primary);
      --tone-badge-ink: var(--kin-color-on-primary);
      display: grid;
      gap: 12px;
      padding: 14px;
      border: var(--edge, 2px) solid var(--tone-edge);
      border-bottom-width: var(--lip, 4px);
      border-radius: var(--r-lg, 20px);
      background: var(--tone);
      animation: result-in 0.35s var(--ease-pop) both;
    }
    .result--win {
      --tone: var(--kin-color-secondary-subtle);
      --tone-edge: var(--kin-color-secondary-edge);
      --tone-ink: var(--kin-color-secondary-text);
      --tone-badge: var(--kin-color-secondary);
      --tone-badge-ink: var(--kin-color-on-secondary);
    }
    .result--lose {
      --tone: var(--kin-color-danger-subtle);
      --tone-edge: var(--kin-color-danger-edge);
      --tone-ink: var(--kin-color-danger-text);
      --tone-badge: var(--kin-color-danger);
      --tone-badge-ink: var(--kin-color-on-danger);
    }
    .top {
      display: flex;
      align-items: center;
      gap: 12px;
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
    .buttons {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    button {
      width: 100%;
      white-space: nowrap;
    }
    @keyframes result-in {
      from {
        opacity: 0;
        transform: scale(0.96);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .result {
        animation: none;
      }
    }
  `,
})
export class ResultCardComponent {
  readonly result = input.required<GameResult>();
  /** The viewer's colour. */
  readonly perspective = input.required<Color>();
  readonly review = output<void>();
  readonly newGame = output<void>();

  protected readonly copy = computed(() => describeResult(this.result(), this.perspective()));
  protected readonly icon = computed(() => TONE_ICON[this.copy().tone]);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // On a phone it sits under the board, which may be below the edge of the screen.
    afterNextRender(() => host.scrollIntoView?.({ block: 'nearest' }));
  }
}
