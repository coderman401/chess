import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Color, MoveInput } from '../chess/types';
import { SoundService } from '../shared/sound.service';
import { arrowShape, BoardArrow } from './arrows';
import { BREAK_MS, BrokenKingComponent, BURST_MS } from './broken-king';
import { cellOf, squareAt } from './geometry';
import { PIECE_NAMES, PIECE_SVG, PieceKey } from './pieces';
import { Promotion, PromotionPickerComponent } from './promotion-picker';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const DRAG_THRESHOLD = 5; // px of movement before a press becomes a drag
const SLIDE_MS = 200;

export interface BoardCell {
  square: string;
  row: number;
  col: number;
  piece: PieceKey | null;
  light: boolean;
  label: string;
  file: string | null; // coordinate letter shown on the bottom row
  rank: string | null; // coordinate number shown on the left column
}

interface Press {
  from: string;
  pointerId: number;
  x0: number;
  y0: number;
  dragging: boolean;
}

interface Ghost {
  id: number;
  piece: PieceKey;
  row: number;
  col: number;
}

interface Hit {
  id: number;
  row: number;
  col: number;
}

/** Piece placement of a FEN as square → piece key. */
export function parsePlacement(fen: string): Map<string, PieceKey> {
  const board = new Map<string, PieceKey>();
  const ranks = (fen.split(' ')[0] ?? '').split('/');
  ranks.forEach((rankStr, i) => {
    let file = 0;
    for (const ch of rankStr) {
      if (/\d/.test(ch)) {
        file += Number(ch);
      } else if (file < 8) {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        board.set(`${'abcdefgh'[file]}${8 - i}`, `${color}${ch.toUpperCase()}` as PieceKey);
        file++;
      }
    }
  });
  return board;
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}

@Component({
  selector: 'chess-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrokenKingComponent, PromotionPickerComponent],
  templateUrl: './board.html',
  styleUrl: './board.scss',
})
export class BoardComponent {
  readonly fen = input<string>(START_FEN);
  readonly orientation = input<Color>('w');
  /** Sides the user may move: both for Pass & play, one otherwise, empty when locked. */
  readonly interactive = input<Color[]>([]);
  readonly legalTargets = input<(square: string) => string[]>(() => []);
  /** Only used to animate the move; the board no longer tints it. */
  readonly lastMove = input<{ from: string; to: string } | null>(null);
  readonly checkSquare = input<string | null>(null);
  /** The checkmated king's square: the king there breaks apart and stays in pieces. */
  readonly matedSquare = input<string | null>(null);
  /**
   * Pass & play: draw the pieces of the side at the top rotated 180°. Their shadow layer is not
   * rotated; it moves to the top edge of the square, where the rotated piece's base is.
   */
  readonly rotateTop = input(false);

  /** Moves to point out, drawn over the pieces. */
  readonly arrows = input<readonly BoardArrow[]>([]);

  readonly move = output<MoveInput>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly gridRef = viewChild.required<ElementRef<HTMLElement>>('grid');
  private readonly sanitizer = inject(DomSanitizer);
  private readonly sound = inject(SoundService);

  /** Static, trusted markup (Angular's sanitizer would strip <svg>). */
  protected readonly svg = Object.fromEntries(
    Object.entries(PIECE_SVG).map(([k, v]) => [k, this.sanitizer.bypassSecurityTrustHtml(v)]),
  ) as Record<PieceKey, SafeHtml>;

  protected readonly board = computed(() => parsePlacement(this.fen()));
  protected readonly turn = computed<Color>(() => (this.fen().split(' ')[1] === 'b' ? 'b' : 'w'));

  protected readonly rows = computed<BoardCell[][]>(() => {
    const board = this.board();
    const o = this.orientation();
    const mated = this.matedSquare();
    return Array.from({ length: 8 }, (_, row) =>
      Array.from({ length: 8 }, (_, col) => {
        const square = squareAt(row, col, o);
        const piece = board.get(square) ?? null;
        const fileIdx = square.charCodeAt(0) - 97;
        const rankNum = Number(square[1]);
        return {
          square,
          row,
          col,
          piece,
          light: (fileIdx + rankNum) % 2 === 1,
          label: piece
            ? `${square}, ${piece[0] === 'w' ? 'white' : 'black'} ${PIECE_NAMES[piece[1].toLowerCase()]}` +
              (square === mated ? ', checkmated' : '')
            : square,
          file: row === 7 ? square[0] : null,
          rank: col === 0 ? square[1] : null,
        };
      }),
    );
  });

  protected readonly arrowShapes = computed(() =>
    this.arrows().map((a) => arrowShape(a, this.orientation())),
  );

  protected readonly selected = signal<string | null>(null);
  protected readonly focused = signal<string>('');
  protected readonly drag = signal<{
    from: string;
    dx: number;
    dy: number;
    over: string | null;
  } | null>(null);
  protected readonly promotion = signal<{ from: string; to: string; color: Color } | null>(null);
  protected readonly ghosts = signal<Ghost[]>([]);
  /** Squares where a piece was just taken, lit up for a moment. */
  protected readonly hits = signal<Hit[]>([]);
  /** The mated king is breaking apart right now (afterwards it just lies there). */
  protected readonly breaking = signal(false);

  protected readonly targets = computed(() => {
    const sel = this.selected();
    return new Set(sel ? this.legalTargets()(sel) : []);
  });

  /** The colour drawn at the top of the board. */
  private readonly topColor = computed<Color>(() => (this.orientation() === 'w' ? 'b' : 'w'));

  protected readonly pickerPos = computed(() => {
    const p = this.promotion();
    if (!p) return null;
    const { row, col } = cellOf(p.to, this.orientation());
    return { left: `${col * 12.5}%`, top: row === 0 ? '0' : '50%', reverse: row !== 0 };
  });

  private press: Press | null = null;
  private suppressClick = false;
  private draggedMove: { from: string; to: string } | null = null;
  private prevBoard: Map<string, PieceKey> | null = null;
  private ghostId = 0;
  private shown = false; // the board has been on screen before this change

  constructor() {
    // Whenever the position changes: drop the selection, close the picker, animate what moved.
    effect(() => {
      const board = this.board();
      untracked(() => this.onPositionChange(board));
    });
    // Break the king only when the mate happens in front of the player: a board opened on a
    // finished game, or a player who prefers reduced motion, gets the rubble straight away.
    effect((onCleanup) => {
      const mated = this.matedSquare();
      const live = this.shown && !reducedMotion();
      this.shown = true;
      untracked(() => this.breaking.set(mated !== null && live));
      if (mated === null || !live) return;
      const crack = setTimeout(() => this.sound.play('shatter'), BURST_MS);
      const settled = setTimeout(() => this.breaking.set(false), BREAK_MS);
      onCleanup(() => {
        clearTimeout(crack);
        clearTimeout(settled);
      });
    });
    // A side that may no longer move (flag fall, resign, lock) keeps neither a selection nor an
    // open promotion picker.
    effect(() => {
      const allowed = this.interactive();
      untracked(() => {
        const sel = this.selected();
        const piece = sel ? this.board().get(sel) : undefined;
        if (piece && !allowed.includes(piece[0] as Color)) this.selected.set(null);
        const promo = this.promotion();
        if (promo && !allowed.includes(promo.color)) {
          this.promotion.set(null);
          this.draggedMove = null;
        }
      });
    });
  }

  // ---- template helpers ----------------------------------------------------------------------

  /** The piece on this square belongs to a side the user may move now. */
  protected isMovable(piece: PieceKey | null): boolean {
    return (
      piece !== null && piece[0] === this.turn() && this.interactive().includes(piece[0] as Color)
    );
  }

  protected isRotated(piece: PieceKey): boolean {
    return this.rotateTop() && piece[0] === this.topColor();
  }

  protected tabIndex(square: string): number {
    return square === this.currentFocus() ? 0 : -1;
  }

  protected dragTransform(square: string): string | null {
    const d = this.drag();
    return d && d.from === square ? `translate(${d.dx}px, ${d.dy}px)` : null;
  }

  protected ghostStyle(g: Ghost | Hit) {
    return { left: `${g.col * 12.5}%`, top: `${g.row * 12.5}%` };
  }

  protected dropGhost(id: number): void {
    this.ghosts.update((gs) => gs.filter((g) => g.id !== id));
  }

  protected dropHit(id: number): void {
    this.hits.update((hs) => hs.filter((h) => h.id !== id));
  }

  /** Focused square for the roving tabindex: last keyboard position, else the selection, else a1/h8 corner. */
  private currentFocus(): string {
    return this.focused() || this.selected() || squareAt(7, 0, this.orientation());
  }

  // ---- move logic ----------------------------------------------------------------------------

  private canPick(square: string): boolean {
    return this.isMovable(this.board().get(square) ?? null) && !this.promotion();
  }

  /** A tap (click, Enter/Space) on a square. */
  protected tap(square: string): void {
    if (this.promotion()) return;
    const sel = this.selected();
    if (sel && sel !== square && this.targets().has(square)) {
      this.tryMove(sel, square);
    } else if (this.canPick(square)) {
      this.selected.set(sel === square ? null : square);
    } else {
      this.selected.set(null);
    }
  }

  private tryMove(from: string, to: string, dragged = false): void {
    const piece = this.board().get(from);
    if (!piece) return;
    this.selected.set(null);
    // A dropped piece is already where it lands: don't slide it in again when the fen updates.
    this.draggedMove = dragged ? { from, to } : null;
    if (piece[1] === 'P' && (to[1] === '8' || to[1] === '1')) {
      this.promotion.set({ from, to, color: piece[0] as Color });
    } else {
      this.move.emit({ from, to });
    }
  }

  protected onPromotion(choice: Promotion): void {
    const p = this.promotion();
    this.promotion.set(null);
    if (!p || !this.interactive().includes(p.color)) return;
    this.focusSquare(p.to);
    this.move.emit({ from: p.from, to: p.to, promotion: choice });
  }

  protected cancelPromotion(): void {
    const p = this.promotion();
    this.promotion.set(null);
    this.draggedMove = null;
    if (p) this.focusSquare(p.from);
  }

  // ---- pointer -------------------------------------------------------------------------------

  protected onPointerDown(ev: PointerEvent): void {
    if (this.press) return; // one pointer at a time: a second finger is ignored
    this.suppressClick = false;
    if (ev.button !== 0) return;
    const square = this.squareFromEvent(ev);
    if (!square || !this.canPick(square)) return;
    this.press = {
      from: square,
      pointerId: ev.pointerId,
      x0: ev.clientX,
      y0: ev.clientY,
      dragging: false,
    };
  }

  protected onPointerMove(ev: PointerEvent): void {
    const p = this.press;
    if (!p || ev.pointerId !== p.pointerId) return;
    const dx = ev.clientX - p.x0;
    const dy = ev.clientY - p.y0;
    if (!p.dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      p.dragging = true;
      try {
        this.gridRef().nativeElement.setPointerCapture?.(ev.pointerId);
      } catch {
        /* pointer already released */
      }
      this.selected.set(p.from);
    }
    ev.preventDefault();
    this.drag.set({ from: p.from, dx, dy, over: this.squareAtPoint(ev.clientX, ev.clientY) });
  }

  protected onPointerUp(ev: PointerEvent): void {
    const p = this.press;
    if (!p || ev.pointerId !== p.pointerId) return;
    this.press = null;
    if (!p.dragging) return;
    this.suppressClick = true;
    this.drag.set(null);
    const to = this.squareAtPoint(ev.clientX, ev.clientY);
    if (to && to !== p.from && this.targets().has(to)) {
      this.tryMove(p.from, to, true);
    }
  }

  protected onPointerCancel(ev: PointerEvent): void {
    // Touch input is implicitly captured by the touched element; moving the capture to the grid
    // fires a (bubbling) lostpointercapture from that element, which is not a cancel.
    if (ev.type === 'lostpointercapture' && ev.target !== this.gridRef().nativeElement) return;
    if (this.press && ev.pointerId !== this.press.pointerId) return;
    this.press = null;
    this.drag.set(null);
  }

  protected onClick(ev: MouseEvent): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const square = this.squareFromEvent(ev);
    if (square) {
      this.focused.set(square);
      this.tap(square);
    }
  }

  private squareFromEvent(ev: MouseEvent): string | null {
    const cell = (ev.target as Element | null)?.closest?.('[data-square]');
    return cell?.getAttribute('data-square') ?? this.squareAtPoint(ev.clientX, ev.clientY);
  }

  private squareAtPoint(x: number, y: number): string | null {
    const r = this.gridRef().nativeElement.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const col = Math.floor(((x - r.left) / r.width) * 8);
    const row = Math.floor(((y - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return squareAt(row, col, this.orientation());
  }

  // ---- keyboard ------------------------------------------------------------------------------

  protected onKeydown(ev: KeyboardEvent): void {
    const delta: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const current = this.currentFocus();
    if (ev.key in delta) {
      ev.preventDefault();
      const [dr, dc] = delta[ev.key];
      const { row, col } = cellOf(current, this.orientation());
      const r = Math.min(7, Math.max(0, row + dr));
      const c = Math.min(7, Math.max(0, col + dc));
      this.focusSquare(squareAt(r, c, this.orientation()));
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      this.focused.set(current);
      this.tap(current);
    } else if (ev.key === 'Escape') {
      this.selected.set(null);
    }
  }

  private focusSquare(square: string): void {
    this.focused.set(square);
    const el = this.host.nativeElement.querySelector<HTMLElement>(`[data-square="${square}"]`);
    el?.focus({ preventScroll: true });
  }

  // ---- animation -----------------------------------------------------------------------------

  private onPositionChange(board: Map<string, PieceKey>): void {
    this.selected.set(null);
    this.promotion.set(null);
    this.press = null;
    this.drag.set(null);
    this.ghosts.set([]);
    this.hits.set([]);
    const prev = this.prevBoard;
    this.prevBoard = board;
    const dragged = this.draggedMove;
    this.draggedMove = null;
    if (!prev) return;

    const removed: string[] = [];
    const added: string[] = [];
    for (const [sq, p] of prev) if (board.get(sq) !== p) removed.push(sq);
    for (const [sq, p] of board) if (prev.get(sq) !== p) added.push(sq);
    // A normal move touches at most 4 squares (castling); anything else is a jump: no animation.
    if (!added.length || removed.length + added.length > 6) return;

    const last = this.lastMove();
    const slides: { from: string; to: string }[] = [];
    const used = new Set<string>();
    for (const to of added) {
      const piece = board.get(to)!;
      let from = removed.find((r) => !used.has(r) && r !== to && prev.get(r) === piece);
      // Promotion: the pawn slides in and becomes the new piece.
      if (!from && last?.to === to && removed.includes(last.from)) from = last.from;
      if (from) {
        used.add(from);
        if (!(dragged && dragged.from === from && dragged.to === to)) slides.push({ from, to });
      }
    }
    const o = this.orientation();
    const captured = removed.filter((sq) => !used.has(sq));
    // Fewer pieces than before: these were taken, not taken back by an undo.
    if (board.size < prev.size) {
      this.hits.set(captured.map((sq) => ({ id: ++this.ghostId, ...cellOf(sq, o) })));
    }
    if (reducedMotion()) return; // the light above only fades; nothing else moves
    this.ghosts.set(
      captured.map((sq) => ({ id: ++this.ghostId, piece: prev.get(sq)!, ...cellOf(sq, o) })),
    );
    if (!slides.length) return;

    afterNextRender(
      {
        write: () => {
          for (const s of slides) {
            const unit = this.host.nativeElement.querySelector<HTMLElement>(
              `[data-unit="${s.to}"]`,
            );
            if (!unit || typeof unit.animate !== 'function') continue;
            const a = cellOf(s.from, o);
            const b = cellOf(s.to, o);
            unit.style.zIndex = '3';
            const anim = unit.animate(
              [
                { transform: `translate(${(a.col - b.col) * 100}%, ${(a.row - b.row) * 100}%)` },
                { transform: 'translate(0, 0)' },
              ],
              { duration: SLIDE_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
            );
            anim.onfinish = anim.oncancel = () => unit.style.removeProperty('z-index');
          }
        },
      },
      { injector: this.injector },
    );
  }
}
