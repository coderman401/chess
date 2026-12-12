import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';

export interface MoveRow {
  n: number;
  white: string;
  black: string | null;
}

/** Groups SAN moves into numbered White / Black pairs. */
export function pairMoves(moves: readonly { san: string }[]): MoveRow[] {
  const rows: MoveRow[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push({ n: i / 2 + 1, white: moves[i].san, black: moves[i + 1]?.san ?? null });
  }
  return rows;
}

/** The game's moves in algebraic notation as numbered pairs; keeps the latest move in view. */
@Component({
  selector: 'chess-move-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scroller" #scroller tabindex="0" role="region" aria-label="Moves">
      @if (rows().length) {
        <ol class="rows">
          @for (r of rows(); track r.n; let last = $last) {
            <li class="row">
              <span class="n">{{ r.n }}.</span>
              <span class="san" [class.latest]="last && !r.black">{{ r.white }}</span>
              <span class="san" [class.latest]="last && r.black">{{ r.black ?? '' }}</span>
            </li>
          }
        </ol>
      } @else {
        <p class="empty">No moves yet</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .scroller {
      max-height: var(--move-list-height, 220px);
      overflow-y: auto;
      overscroll-behavior: contain;
      border-radius: var(--r-sm, 12px);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 2px;
    }
    .row {
      display: grid;
      grid-template-columns: 2.6em 1fr 1fr;
      align-items: center;
      padding: 3px 8px;
      border-radius: 8px;
      font-size: 15px;
      font-weight: 700;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .row:nth-child(odd) {
      background: var(--fill);
    }
    .n {
      color: var(--muted);
      font-weight: 800;
    }
    .san {
      padding: 1px 6px;
      justify-self: start;
      border-radius: 6px;
    }
    .san.latest {
      background: var(--kin-color-primary-subtle);
      color: var(--kin-color-primary-text);
      box-shadow: inset 0 0 0 2px var(--kin-color-primary-edge);
    }
    .empty {
      margin: 0;
      padding: 8px;
      color: var(--muted);
      font-size: 14px;
      font-weight: 700;
    }
  `,
})
export class MoveListComponent {
  readonly moves = input<readonly { san: string }[]>([]);

  protected readonly rows = computed(() => pairMoves(this.moves()));
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  constructor() {
    afterRenderEffect(() => {
      this.rows();
      const el = this.scroller().nativeElement;
      el.scrollTop = el.scrollHeight;
    });
  }
}
