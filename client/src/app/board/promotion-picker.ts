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
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Color, MoveInput } from '../chess/types';
import { PIECE_NAMES, PIECE_SVG, PieceKey } from './pieces';

export type Promotion = NonNullable<MoveInput['promotion']>;
const CHOICES: Promotion[] = ['q', 'r', 'b', 'n'];

/**
 * A column of four promotion choices laid over the promotion file. The board positions the
 * host; `reverse` puts the queen at the bottom (closest to a promotion square on the bottom rank).
 */
@Component({
  selector: 'chess-promotion-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Choose a piece to promote to',
    '[class.reverse]': 'reverse()',
    '(keydown)': 'onKey($event)',
  },
  template: `
    @for (c of choices(); track c.promo) {
      <button
        type="button"
        class="choice"
        [attr.data-promo]="c.promo"
        [attr.aria-label]="c.label"
        (click)="pick.emit(c.promo)"
      >
        <span class="art" [class.rotated]="rotated()" [innerHTML]="c.html"></span>
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      background: var(--card, #fff);
      border: 2px solid var(--line, #e5e5e5);
      border-bottom-width: 4px;
      border-radius: 14px;
      box-shadow: 0 6px 20px rgb(0 0 0 / 0.16);
      overflow: hidden;
      box-sizing: border-box;
    }
    :host(.reverse) {
      flex-direction: column-reverse;
    }
    .choice {
      flex: 1;
      display: grid;
      place-items: center;
      min-height: 0;
      padding: 6%;
      border: 0;
      background: transparent;
      cursor: pointer;
    }
    .choice:hover,
    .choice:focus-visible {
      background: color-mix(in srgb, var(--kin-color-primary, #00bcd4) 22%, transparent);
    }
    .choice:focus-visible {
      outline: 3px solid var(--kin-color-primary-focus, #0096aa);
      outline-offset: -3px;
    }
    .art {
      display: block;
      width: 100%;
      aspect-ratio: 1;
      transition: transform 120ms;
    }
    .choice:hover .art {
      transform: scale(1.08);
    }
    .art.rotated {
      transform: rotate(180deg);
    }
    .choice:hover .art.rotated {
      transform: rotate(180deg) scale(1.08);
    }
  `,
})
export class PromotionPickerComponent {
  readonly color = input<Color>('w');
  /** Draw the choices upside down (Pass & play, side at the top). */
  readonly rotated = input(false);
  /** Queen at the bottom (promotion square on the bottom rank). */
  readonly reverse = input(false);
  readonly pick = output<Promotion>();
  readonly cancel = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly choices = computed(() =>
    CHOICES.map((promo) => {
      const key = `${this.color()}${promo.toUpperCase()}` as PieceKey;
      return {
        promo,
        label: `Promote to ${PIECE_NAMES[promo]}`,
        // Static, trusted markup from PIECE_SVG (Angular's sanitizer would strip <svg>).
        html: this.sanitizer.bypassSecurityTrustHtml(PIECE_SVG[key]) as SafeHtml,
      };
    }),
  );

  constructor() {
    afterNextRender(() => this.buttons()[0]?.focus());
  }

  protected onKey(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      this.cancel.emit();
      return;
    }
    const buttons = this.buttons();
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let step: number;
    if (ev.key === 'Tab') {
      step = ev.shiftKey ? -1 : 1; // keep focus inside the dialog (DOM order)
    } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      step = (ev.key === 'ArrowDown') !== this.reverse() ? 1 : -1; // visual order
    } else {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    buttons[(i + step + buttons.length) % buttons.length]?.focus();
  }

  private buttons(): HTMLButtonElement[] {
    return [...this.host.nativeElement.querySelectorAll<HTMLButtonElement>('button')];
  }
}
