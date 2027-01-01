import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { IconComponent } from '@thehoperitual/ui/icon';
import { PIECE_SVG, PieceKey } from '../board/pieces';
import { HistoryEntry } from '../chess/local-game';
import { Moment, MOMENT_LABELS, roundOf } from './game-review';
import { MOMENT_ICONS } from './moment-icons';
import { moveWords, pieceMoved } from './move-words';

/**
 * Every move of the game as the piece and where it went, White's and Black's side by side, the
 * key ones marked. The one on the board stays in view.
 */
@Component({
  selector: 'chess-review-moves',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <div class="scroller" #scroller role="group" aria-label="Moves">
      @for (m of items(); track m.ply) {
        @if (m.ply % 2 === 1) {
          <span class="n" aria-hidden="true">{{ m.round }}.</span>
        }
        <button
          type="button"
          [class.selected]="m.ply === ply()"
          [attr.aria-current]="m.ply === ply() ? 'step' : null"
          [attr.aria-label]="m.label"
          (click)="pick.emit(m.ply)"
        >
          <span class="piece" [innerHTML]="m.art"></span>
          <span>{{ m.to }}</span>
          @if (m.kind; as kind) {
            <kin-icon [class]="'mark ' + kind">{{ icons[kind] }}</kin-icon>
          }
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .scroller {
      position: relative;
      display: grid;
      grid-template-columns: 2.4em 1fr 1fr;
      align-items: center;
      gap: 2px 4px;
      max-height: 208px;
      overflow-y: auto;
      overscroll-behavior: contain;
      font-size: 15px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .n {
      padding-left: 6px;
      color: var(--muted);
      font-weight: 800;
    }
    button {
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 36px;
      padding: 2px 8px;
      border: 2px solid transparent;
      border-radius: 10px;
      background: none;
      color: var(--ink);
      font: inherit;
      cursor: pointer;

      &:focus-visible {
        outline-offset: -3px;
      }
      &.selected {
        border-color: var(--kin-color-primary-edge);
        background: var(--kin-color-primary-subtle);
        color: var(--kin-color-primary-text);
      }
    }
    @media (hover: hover) {
      button:not(.selected):hover {
        background: var(--fill);
      }
    }
    .piece {
      width: 22px;
      height: 22px;
    }
    .mark {
      margin-left: auto;
      font-size: 18px;
    }
    .great {
      color: var(--gain);
    }
    .missed {
      color: var(--kin-color-warning-text);
    }
    .mistake {
      color: var(--loss);
    }
    @media (max-width: 760px) {
      .scroller {
        max-height: 156px;
      }
    }
  `,
})
export class ReviewMovesComponent {
  readonly moves = input.required<readonly HistoryEntry[]>();
  readonly moments = input.required<readonly Moment[]>();
  /** Half-moves on the board. */
  readonly ply = input.required<number>();
  /** The half-moves to put on the board. */
  readonly pick = output<number>();

  protected readonly icons = MOMENT_ICONS;
  private readonly sanitizer = inject(DomSanitizer);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  protected readonly items = computed(() =>
    this.moves().map((move, i) => {
      const kind = this.moments().find((m) => m.ply === i)?.kind;
      const piece = `${move.color}${pieceMoved(move).toUpperCase()}` as PieceKey;
      return {
        ply: i + 1,
        round: roundOf(i),
        to: move.to,
        kind,
        art: this.sanitizer.bypassSecurityTrustHtml(PIECE_SVG[piece]), // static, trusted markup
        label: [
          `Move ${roundOf(i)}`,
          `${move.color === 'w' ? 'White' : 'Black'} ${moveWords(move)}`,
          ...(kind ? [MOMENT_LABELS[kind]] : []),
        ].join(', '),
      };
    }),
  );

  constructor() {
    afterRenderEffect(() => {
      this.ply();
      const box = this.scroller().nativeElement;
      const move = box.querySelector<HTMLElement>('.selected');
      // Only this list moves; the page stays where it is.
      box.scrollTop = move ? move.offsetTop - (box.clientHeight - move.offsetHeight) / 2 : 0;
    });
  }
}
