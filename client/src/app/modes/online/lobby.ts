import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { CardComponent } from '@thehoperitual/ui/card';
import { IconComponent } from '@thehoperitual/ui/icon';
import { FormFieldComponent, InputComponent } from '@thehoperitual/ui/input';
import { TimeControl } from '../../chess/types';
import { TIME_OPTIONS_TWO_PLAYER } from '../../engine/difficulty';
import { MascotComponent } from '../../shared/mascot';
import { TimeControlPickerComponent } from '../../shared/time-control-picker';

export const NAME_KEY = 'chess.name';
const MAX_NAME = 24; // the server trims longer names
const CODE_LENGTH = 6;

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* storage unavailable: the name just isn't remembered */
  }
}

const cleanName = (v: string) => v.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
/** Room codes are 6 letters/digits; tolerate spaces, lower case and a pasted "room-" prefix. */
const cleanCode = (v: string) =>
  v
    .toUpperCase()
    .replace(/^\s*ROOM-/, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);

/**
 * Online lobby: **Start a game** (name + time control; only the room creator picks it) and
 * **Join a friend** (name + code). An invite link's code shows only the join path. The name is
 * remembered in localStorage.
 */
@Component({
  selector: 'chess-online-lobby',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CardComponent,
    ButtonComponent,
    IconComponent,
    FormFieldComponent,
    InputComponent,
    MascotComponent,
    TimeControlPickerComponent,
  ],
  template: `
    <header class="head">
      <chess-mascot mood="idle" />
      <div>
        <h2 class="display title">Play a friend online</h2>
        <p class="text">
          @if (joinOnly()) {
            You've been invited to a game. Enter your name to join.
          } @else {
            Start a room and send the code, or join with your friend's code.
          }
        </p>
      </div>
    </header>

    @if (error(); as e) {
      <p class="error" role="alert" data-testid="lobby-error"><kin-icon>error</kin-icon> {{ e }}</p>
    }

    <div class="cards" [class.single]="joinOnly()">
      @if (!joinOnly()) {
        <kin-card variant="elevated" class="card" data-testid="create-card">
          <form (submit)="onCreate($event)">
            <h3 class="card-title display"><kin-icon>add_circle</kin-icon> Start a game</h3>
            <kin-form-field label="Your name" data-testid="create-name">
              <kin-input [(value)]="name" />
            </kin-form-field>
            <span class="label">Time per side</span>
            <chess-time-control-picker
              label="Time per side"
              [allowFree]="true"
              [options]="timeOptions"
              [value]="minutes()"
              (valueChange)="minutes.set($event)"
            />
            <button
              kinButton
              type="submit"
              color="primary"
              data-testid="create"
              [disabled]="busy() || !validName()"
            >
              <kin-icon>play_arrow</kin-icon> Create room
            </button>
          </form>
        </kin-card>
      }

      <kin-card variant="elevated" class="card" data-testid="join-card">
        <form (submit)="onJoin($event)">
          <h3 class="card-title display"><kin-icon>group_add</kin-icon> Join a friend</h3>
          <kin-form-field label="Your name" data-testid="join-name">
            <kin-input [(value)]="name" />
          </kin-form-field>
          <kin-form-field label="Room code" data-testid="join-code">
            <kin-input class="code" [(value)]="code" placeholder="e.g. K7QM2X" />
          </kin-form-field>
          <button
            kinButton
            type="submit"
            color="secondary"
            data-testid="join"
            [disabled]="busy() || !validName() || !validCode()"
          >
            <kin-icon>login</kin-icon> Join game
          </button>
        </form>
      </kin-card>
    </div>

    @if (joinOnly()) {
      <button
        kinButton
        type="button"
        variant="text"
        color="neutral"
        class="own"
        data-testid="start-own"
        (click)="joinOnly.set(false)"
      >
        Start your own game instead
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
      justify-items: center;
      padding-top: 12px;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 14px;
      width: min(100%, 760px);

      chess-mascot {
        flex: none;
        width: 72px;
        height: 72px;
      }
    }
    .title {
      margin: 0;
      color: var(--heading);
      font-size: 26px;
    }
    .text {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 15px;
      font-weight: 600;
    }
    .error {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      color: var(--kin-color-danger-text);
      font-weight: 700;
    }
    .cards {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      width: min(100%, 760px);
      align-items: start;
    }
    .cards.single {
      grid-template-columns: minmax(0, 1fr);
      width: min(100%, 420px);
    }
    .card {
      --kin-card-border-radius: var(--r-lg);
      min-width: 0;
    }
    form {
      display: grid;
      gap: 12px;
      padding: 6px;
    }
    .card-title {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      color: var(--heading);
      font-size: 20px;

      kin-icon {
        color: var(--kin-color-primary);
      }
    }
    .label {
      margin-bottom: -6px;
      color: var(--muted);
      font-size: 13px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .code ::ng-deep input {
      letter-spacing: 0.2em;
      text-transform: uppercase;
    }
    button[type='submit'] {
      width: 100%;
    }
    @media (max-width: 760px) {
      .cards {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class LobbyComponent {
  /** The code from an invite link (`?room=CODE`): pre-filled, and only the join path shows. */
  readonly inviteCode = input<string | null>(null);
  readonly busy = input(false);
  readonly error = input<string | null>(null);

  readonly create = output<{ name: string; minutes: TimeControl }>();
  readonly join = output<{ name: string; code: string }>();

  protected readonly timeOptions = TIME_OPTIONS_TWO_PLAYER;
  protected readonly name = signal(readName());
  protected readonly minutes = signal<TimeControl>(10);
  protected readonly code = linkedSignal(() => cleanCode(this.inviteCode() ?? ''));
  protected readonly joinOnly = linkedSignal(() => !!this.inviteCode());

  protected readonly validName = computed(() => cleanName(this.name()) !== '');
  protected readonly validCode = computed(() => cleanCode(this.code()).length === CODE_LENGTH);

  protected onCreate(ev: Event): void {
    ev.preventDefault();
    const name = cleanName(this.name());
    if (!name || this.busy()) return;
    saveName(name);
    this.create.emit({ name, minutes: this.minutes() });
  }

  protected onJoin(ev: Event): void {
    ev.preventDefault();
    const name = cleanName(this.name());
    const code = cleanCode(this.code());
    if (!name || code.length !== CODE_LENGTH || this.busy()) return;
    saveName(name);
    this.join.emit({ name, code });
  }
}
