import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { BadgeColor, BadgeComponent } from '@thehoperitual/ui/badge';
import { CardComponent } from '@thehoperitual/ui/card';
import { PIECE_NAMES, PIECE_SVG, PieceKey } from '../board/pieces';
import { Color, PieceType } from '../chess/types';

/** Below this the clock shows tenths and turns red. */
export const LOW_TIME_MS = 20_000;

/** m:ss at 20 s and above; m:ss.t (tenths, rounded down) below. */
export function formatClock(ms: number): string {
  const t = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  if (t < LOW_TIME_MS) {
    const tenths = Math.floor(t / 100);
    const s = Math.floor(tenths / 10);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${tenths % 10}`;
  }
  const s = Math.floor(t / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const ORDER: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];

/**
 * One side of the match strip: avatar, name (+ badge such as "offline" / "thinking…"), the
 * points they are up or down, the pieces they have captured, an optional room score, and the
 * clock. Project `[avatar]` content to replace the default king tile.
 */
@Component({
  selector: 'chess-player-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardComponent, BadgeComponent],
  template: `
    <kin-card
      variant="elevated"
      class="pc"
      [class.turn]="isTurn()"
      [class.w]="color() === 'w'"
      role="group"
      [attr.aria-label]="label()"
    >
      <div class="row">
        <span class="avatar" aria-hidden="true">
          <ng-content select="[avatar]"><span class="king" [innerHTML]="king()"></span></ng-content>
        </span>
        <div class="who">
          <span class="line">
            <b class="name">{{ name() }}</b>
            @if (badge(); as b) {
              <kin-badge class="tag" size="sm" [rounded]="true" [color]="badgeColor()" [text]="b" />
            }
          </span>
          <span class="loot">
            <!-- tracked by value, so the chip pops again whenever the points change -->
            @for (d of points(); track d) {
              <span
                class="points"
                role="img"
                [class.up]="d > 0"
                [attr.aria-label]="(d > 0 ? 'Up ' : 'Down ') + pointsText()"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  @if (d > 0) {
                    <path d="M12 3 L21 12.5 H16.5 V20 H7.5 V12.5 H3 Z" />
                    <path class="shine" d="M10.8 9.2 V16.5" />
                  } @else {
                    <path d="M12 21 L3 11.5 H7.5 V4 H16.5 V11.5 H21 Z" />
                    <path class="shine" d="M10.8 7 V13" />
                  }
                </svg>
                {{ pointsText() }}
              </span>
            }
            <span
              class="captured"
              [attr.role]="capturedLabel() ? 'img' : null"
              [attr.aria-label]="capturedLabel()"
            >
              @for (c of capturedArt(); track $index) {
                <span class="cap" [class.gap]="c.gap" [innerHTML]="c.html"></span>
              }
            </span>
          </span>
        </div>
        @if (score() !== null) {
          <span class="score display" [attr.aria-label]="'Score ' + score()">{{ score() }}</span>
        }
        @if (clockMs() !== null) {
          <span
            class="clock"
            role="timer"
            [class.running]="running()"
            [class.low]="low()"
            [attr.aria-label]="'Clock ' + clock()"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <circle class="face" cx="12" cy="12" r="10.5" />
              <path class="hands" d="M12 6.5 V12 L16 14.5" />
            </svg>
            {{ clock() }}
          </span>
        }
      </div>
    </kin-card>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .pc {
      --kin-card-border-radius: var(--r-md, 16px);
      transition:
        border-color 0.2s var(--ease-out),
        background-color 0.2s var(--ease-out);
    }
    .pc ::ng-deep .kin-card--content {
      padding: 0;
    }
    .pc.turn {
      --kin-card-border-color: var(--kin-color-primary-edge);
      --kin-card-background: var(--kin-color-primary-subtle);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px 8px 8px;
      min-height: 48px;
    }
    .avatar {
      flex: none;
      display: grid;
      place-items: center;
      width: 42px;
      height: 42px;
      border-radius: 12px;
      background: var(--fill);
    }
    .king,
    .king ::ng-deep svg {
      display: block;
      width: 34px;
      height: 34px;
    }
    .who {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 2px;
      line-height: 1.2;
    }
    .line {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 800;
      font-size: 16px;
      color: var(--heading);
    }
    .tag {
      flex: none;
    }
    .loot {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0 8px;
      min-height: 22px;
    }
    .points {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--loss);
      font-size: 13px;
      font-weight: 800;
      text-transform: uppercase;
      white-space: nowrap;
      animation: pop 0.35s var(--ease-pop);
    }
    .points.up {
      color: var(--gain);
    }
    .points svg {
      width: 18px;
      height: 18px;
      fill: var(--loss-icon);
      stroke: var(--loss-icon);
      stroke-width: 3;
      stroke-linejoin: round;
    }
    .points.up svg {
      fill: var(--gain-icon);
      stroke: var(--gain-icon);
    }
    .points .shine {
      fill: none;
      stroke: #fff;
      stroke-opacity: 0.45;
      stroke-linecap: round;
    }
    @keyframes pop {
      from {
        transform: scale(0.5);
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .points {
        animation: none;
      }
    }
    .captured {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
    }
    .cap,
    .cap ::ng-deep svg {
      display: block;
      width: 22px;
      height: 22px;
    }
    .cap + .cap {
      margin-left: -9px;
    }
    .cap.gap {
      margin-left: -3px;
    }
    .score {
      flex: none;
      font-size: 26px;
      font-weight: 700;
      color: var(--heading);
      font-variant-numeric: tabular-nums;
    }
    .clock {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-width: 96px;
      padding: 4px 10px 4px 8px;
      border-radius: 10px;
      background: var(--fill);
      color: var(--heading);
      font: 800 20px/1.2 var(--font-ui);
      font-variant-numeric: tabular-nums;
    }
    .clock svg {
      flex: none;
      width: 20px;
      height: 20px;
    }
    .clock .face {
      fill: currentColor;
      fill-opacity: 0.2;
    }
    .clock .hands {
      fill: none;
      stroke: currentColor;
      stroke-width: 3;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .clock.running {
      background: var(--kin-color-primary);
      color: var(--kin-color-on-primary);
    }
    .clock.low {
      background: var(--kin-color-danger-subtle);
      color: var(--kin-color-danger-text);
    }
    .clock.low.running {
      background: var(--kin-color-danger);
      color: var(--kin-color-on-danger);
    }
  `,
})
export class PlayerCardComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly name = input('');
  readonly color = input<Color>('w');
  /** Remaining time; null = untimed (no clock shown). */
  readonly clockMs = input<number | null>(null);
  readonly running = input(false);
  /** Pieces this player has taken (the opponent's colour). */
  readonly captured = input<PieceType[]>([]);
  /** Points this player is up (positive) or down (negative) from captures; 0 hides them. */
  readonly materialDiff = input(0);
  /** Room score; null hides it. */
  readonly score = input<number | null>(null);
  readonly badge = input<string | null>(null);
  readonly badgeColor = input<BadgeColor>('neutral');
  readonly isTurn = input(false);

  protected readonly clock = computed(() => formatClock(this.clockMs() ?? 0));
  protected readonly low = computed(() => {
    const ms = this.clockMs();
    return ms !== null && ms < LOW_TIME_MS;
  });

  /** The points chip's value as a list of none or one, for the template's keyed loop. */
  protected readonly points = computed(() => (this.materialDiff() ? [this.materialDiff()] : []));
  protected readonly pointsText = computed(() => {
    const n = Math.abs(this.materialDiff());
    return `${n} ${n === 1 ? 'point' : 'points'}`;
  });

  protected readonly king = computed(() => this.svg(`${this.color()}K`));

  protected readonly capturedArt = computed(() => {
    const opp: Color = this.color() === 'w' ? 'b' : 'w';
    const sorted = [...this.captured()].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    return sorted.map((t, i) => ({
      html: this.svg(`${opp}${t.toUpperCase()}` as PieceKey),
      gap: i > 0 && sorted[i - 1] !== t,
    }));
  });

  protected readonly capturedLabel = computed(() => {
    const n = this.captured().length;
    if (!n) return null;
    const names = this.captured().map((t) => PIECE_NAMES[t]);
    return `Captured: ${names.join(', ')}`;
  });

  protected readonly label = computed(() => {
    const side = this.color() === 'w' ? 'White' : 'Black';
    const badge = this.badge() ? `, ${this.badge()}` : '';
    return `${this.name()}, ${side}${badge}${this.isTurn() ? ', to move' : ''}`;
  });

  private svg(key: PieceKey): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(PIECE_SVG[key]);
  }
}
