import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type MascotMood = 'idle' | 'happy' | 'sad' | 'think' | 'wait';

/**
 * "Pip", the chess game's mascot: a chunky cyan pawn with a big round head and a lime collar.
 * It reacts to the game (happy when you win, sad when you lose, thinking while the computer
 * moves, waiting for a friend). As in XO, the animation plays only when the mood changes: the
 * single-item @for keyed on the mood re-creates the SVG so the CSS animation restarts. The key is
 * an expression rather than the item itself: identity tracking makes dev mode log NG0956 for
 * this deliberate re-creation.
 */
@Component({
  selector: 'chess-mascot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Decorative: the page's speech bubble / status text carries the meaning.
  host: { 'aria-hidden': 'true' },
  template: `
    @for (m of [mood()]; track 'mood-' + m) {
      <svg [attr.class]="'pip ' + m" viewBox="0 0 80 80" aria-hidden="true" focusable="false">
        <ellipse cx="40" cy="76" rx="24" ry="3.5" class="ground" />
        <g class="figure">
          <rect x="15" y="64" width="50" height="11" rx="5.5" class="lip" />
          <rect x="15" y="60" width="50" height="11" rx="5.5" class="body" />
          <path d="M25 62q3-12 8-15h14q5 3 8 15z" class="body" />
          <rect x="22" y="44" width="36" height="8" rx="4" class="collar" />
          <g class="head">
            <circle cx="40" cy="25" r="21" class="lip" transform="translate(0 2.5)" />
            <circle cx="40" cy="25" r="21" class="body" />
            <ellipse cx="31" cy="12.5" rx="6" ry="3.6" class="hi" transform="rotate(-24 31 12.5)" />
            <circle cx="26" cy="31" r="3.6" class="cheek" />
            <circle cx="54" cy="31" r="3.6" class="cheek" />
            @switch (m) {
              @case ('happy') {
                <path d="M27 25q5-7 10 0M43 25q5-7 10 0" class="ink-stroke" />
                <path d="M33 31q7 10 14 0z" class="ink" />
              }
              @case ('sad') {
                <path d="M27 19.5l7-3M53 19.5l-7-3" class="ink-stroke" />
                <circle cx="33" cy="25" r="3.6" class="ink" />
                <circle cx="47" cy="25" r="3.6" class="ink" />
                <path d="M34.5 36q5.5-5 11 0" class="ink-stroke" />
                <path d="M55 33q2 4 0 6q-2-2 0-6z" class="tear" />
              }
              @case ('think') {
                <path d="M43 15q5-3 10 0" class="ink-stroke" />
                <circle cx="34" cy="24" r="3.6" class="ink" />
                <circle cx="49" cy="24" r="3.6" class="ink" />
                <circle cx="35.4" cy="22.4" r="1.3" class="glint" />
                <circle cx="50.4" cy="22.4" r="1.3" class="glint" />
                <path d="M37 34h8" class="ink-stroke" />
                <g class="dots">
                  <circle cx="64" cy="8" r="2.2" />
                  <circle cx="70" cy="4" r="2.6" />
                  <circle cx="76" cy="0" r="3" />
                </g>
              }
              @case ('wait') {
                <circle cx="31" cy="25" r="3.6" class="ink" />
                <circle cx="45" cy="25" r="3.6" class="ink" />
                <circle cx="29.8" cy="23.8" r="1.3" class="glint" />
                <circle cx="43.8" cy="23.8" r="1.3" class="glint" />
                <path d="M35 34q3 2.5 6 0" class="ink-stroke" />
              }
              @default {
                <circle cx="33" cy="24" r="3.6" class="ink" />
                <circle cx="47" cy="24" r="3.6" class="ink" />
                <circle cx="34.3" cy="22.7" r="1.3" class="glint" />
                <circle cx="48.3" cy="22.7" r="1.3" class="glint" />
                <path d="M35 32q5 5 10 0" class="ink-stroke" />
              }
            }
          </g>
        </g>
      </svg>
    }
  `,
  styles: `
    :host {
      display: inline-block;
      width: 64px;
      height: 64px;
      flex: none;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .figure {
      transform-origin: 50% 94%;
      transform-box: view-box;
    }
    .head {
      transform-origin: 50% 60%;
      transform-box: view-box;
    }
    .ground {
      fill: var(--line, #e5e5e5);
    }
    .lip {
      fill: var(--kin-color-primary-edge, #0096aa);
    }
    .body {
      fill: var(--kin-color-primary, #00bcd4);
    }
    .collar {
      fill: var(--kin-color-secondary, #aeea00);
      stroke: var(--kin-color-secondary-edge, #78a100);
      stroke-width: 2;
    }
    .hi {
      fill: #fff;
      opacity: 0.55;
    }
    .cheek {
      fill: var(--kin-color-secondary, #aeea00);
      opacity: 0.9;
    }
    .ink,
    .dots {
      fill: var(--kin-color-on-primary, #000437);
    }
    .glint {
      fill: #fff;
    }
    .tear {
      fill: #fff;
      opacity: 0.9;
    }
    .ink-stroke {
      fill: none;
      stroke: var(--kin-color-on-primary, #000437);
      stroke-width: 3;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .dots {
      opacity: 0.55;
    }
    .happy .figure {
      animation: hop 0.6s var(--ease-pop);
    }
    .sad .figure {
      animation: droop 0.5s var(--ease-out) both;
    }
    .think .head {
      animation: tilt 0.5s var(--ease-pop) both;
    }
    .think .dots circle {
      animation: blink 1.2s ease-in-out infinite;
    }
    .think .dots circle:nth-child(2) {
      animation-delay: 0.2s;
    }
    .think .dots circle:nth-child(3) {
      animation-delay: 0.4s;
    }
    .wait .head {
      animation: look 2.4s ease-in-out infinite;
    }
    .idle .figure {
      animation: settle 0.35s var(--ease-out);
    }
    @keyframes hop {
      30% {
        transform: translateY(-12px) scale(1.04, 0.96);
      }
      60% {
        transform: translateY(0) scale(1.06, 0.92);
      }
    }
    @keyframes droop {
      to {
        transform: translateY(2px) scale(1.03, 0.95);
      }
    }
    @keyframes tilt {
      to {
        transform: rotate(-8deg);
      }
    }
    @keyframes blink {
      50% {
        opacity: 0.2;
      }
    }
    @keyframes look {
      0%,
      100% {
        transform: rotate(0);
      }
      30%,
      50% {
        transform: rotate(-6deg);
      }
      70%,
      85% {
        transform: rotate(5deg);
      }
    }
    @keyframes settle {
      from {
        transform: scale(0.96);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .figure,
      .head,
      .dots circle {
        animation: none !important;
      }
      .think .head {
        transform: rotate(-8deg);
      }
    }
  `,
})
export class MascotComponent {
  readonly mood = input<MascotMood>('idle');
}
