import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { CardComponent } from '@thehoperitual/ui/card';
import { IconComponent } from '@thehoperitual/ui/icon';
import { KinToastService } from '@thehoperitual/ui/toast';
import { TimeControl } from '../../chess/types';
import { MascotComponent } from '../../shared/mascot';

/**
 * Shown to the room creator until the friend joins: the room code with Share (where the browser
 * supports it), Copy invite link and Copy code.
 */
@Component({
  selector: 'chess-online-invite',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardComponent, ButtonComponent, IconComponent, MascotComponent],
  template: `
    <kin-card variant="elevated" class="card" data-testid="invite">
      <div class="body">
        <div class="head">
          <chess-mascot mood="wait" />
          <div>
            <h2 class="display title">Invite a friend</h2>
            <p class="text">Send them the link or the code. The game starts when they join.</p>
          </div>
        </div>

        <p
          class="code display"
          data-testid="invite-code"
          [attr.aria-label]="'Room code ' + spelled()"
        >
          {{ code() }}
        </p>
        <p class="note">
          <kin-icon>timer</kin-icon>
          {{ minutes() === null ? 'Free time' : minutes() + ' min each' }} · you play White
        </p>

        <div class="buttons">
          @if (canShare) {
            <button kinButton type="button" color="primary" data-testid="share" (click)="share()">
              <kin-icon>share</kin-icon> Share invite
            </button>
          }
          <button
            kinButton
            type="button"
            [color]="canShare ? 'neutral' : 'primary'"
            [variant]="canShare ? 'outlined' : 'filled'"
            data-testid="copy-link"
            (click)="copy(link(), 'Invite link copied')"
          >
            <kin-icon>link</kin-icon> Copy invite link
          </button>
          <button
            kinButton
            type="button"
            variant="outlined"
            color="neutral"
            data-testid="copy-code"
            (click)="copy(code(), 'Room code copied')"
          >
            <kin-icon>content_copy</kin-icon> Copy code
          </button>
        </div>

        <p class="waiting" role="status">
          <span class="dot" aria-hidden="true"></span> Waiting for your friend to join…
        </p>
        <button
          kinButton
          type="button"
          variant="text"
          color="neutral"
          data-testid="cancel-room"
          (click)="leave.emit()"
        >
          Cancel and leave the room
        </button>
      </div>
    </kin-card>
  `,
  styles: `
    :host {
      display: grid;
      justify-items: center;
      padding-top: 12px;
    }
    .card {
      --kin-card-border-radius: var(--r-lg);
      width: min(100%, 460px);
    }
    .body {
      display: grid;
      gap: 12px;
      padding: 6px;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 14px;

      chess-mascot {
        flex: none;
        width: 72px;
        height: 72px;
      }
    }
    .title {
      margin: 0;
      color: var(--heading);
      font-size: 24px;
    }
    .text {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 15px;
      font-weight: 600;
    }
    .code {
      margin: 4px 0 0;
      padding: 12px;
      border: var(--edge) dashed var(--line);
      border-radius: var(--r-md);
      background: var(--fill);
      color: var(--heading);
      font-size: clamp(30px, 9vw, 40px);
      font-weight: 700;
      letter-spacing: 0.18em;
      text-align: center;
    }
    .note,
    .waiting {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin: 0;
      color: var(--muted);
      font-size: 14px;
      font-weight: 700;

      kin-icon {
        font-size: 18px;
      }
    }
    .buttons {
      display: grid;
      gap: 8px;

      button {
        width: 100%;
      }
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--kin-color-secondary);
      animation: pulse 1.2s ease-in-out infinite;
    }
    @keyframes pulse {
      50% {
        opacity: 0.3;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot {
        animation: none;
      }
    }
  `,
})
export class InviteComponent {
  private readonly toast = inject(KinToastService);
  private readonly origin = inject(DOCUMENT).location?.origin ?? '';

  readonly code = input.required<string>();
  readonly minutes = input<TimeControl>(null);
  readonly leave = output<void>();

  protected readonly canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  protected readonly link = computed(() => `${this.origin}/online?room=${this.code()}`);
  /** "K 7 Q M 2 X", so screen readers read the code letter by letter. */
  protected readonly spelled = computed(() => this.code().split('').join(' '));

  protected async share(): Promise<void> {
    try {
      await navigator.share({
        title: 'Chess',
        text: `Play chess with me! Room code ${this.code()}`,
        url: this.link(),
      });
    } catch {
      /* the user closed the share sheet */
    }
  }

  protected async copy(value: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.toast.show(done, { color: 'success', position: 'bottom-center', duration: 2000 });
    } catch {
      this.toast.show(`Couldn't copy. The code is ${this.code()}.`, {
        color: 'warning',
        position: 'bottom-center',
      });
    }
  }
}
