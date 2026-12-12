import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { CardComponent } from '@thehoperitual/ui/card';
import { KinConfirmDialog, KinConfirmDialogData } from '@thehoperitual/ui/confirm-dialog';
import { IconComponent } from '@thehoperitual/ui/icon';
import { KinDialogRef } from '@thehoperitual/ui/dialog';
import { KinToastService } from '@thehoperitual/ui/toast';
import { firstValueFrom } from 'rxjs';
import { BoardComponent } from '../../board/board';
import { moveSound } from '../../chess/game-rules';
import { LocalGame } from '../../chess/local-game';
import { Color, MoveInput, TimeControl } from '../../chess/types';
import { ConfettiComponent } from '../../shared/confetti';
import { MascotComponent, MascotMood } from '../../shared/mascot';
import { MoveListComponent } from '../../shared/move-list';
import { LOW_TIME_MS, PlayerCardComponent } from '../../shared/player-card';
import { describeResult, ResultToastComponent } from '../../shared/result-toast';
import { SoundService } from '../../shared/sound.service';
import { InviteComponent } from './invite';
import { LobbyComponent } from './lobby';
import { Ack, PublicRoomState } from './online.models';
import { SocketService } from './socket.service';

const TICK_MS = 100;
/** The server rules a player who is away this long on their own turn as abandoned. */
const ABANDON_MS = 60_000;
/** Retry a claim that never reached the server (offline / no answer) after this long. */
const RESEND_MS = 2_000;

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const seated = (r: PublicRoomState) => !!(r.players.w && r.players.b);
/** Identifies a position: a pending move stays valid until the game moves on or ends. */
const positionKey = (r: PublicRoomState) => `${r.id}:${r.gameNumber}:${r.moves.length}:${r.status}`;

/** Replays the server's move list (SAN carries the promotion piece). */
function replay(moves: PublicRoomState['moves']): LocalGame | null {
  try {
    return new LocalGame(
      moves.map((m) => {
        const promo = /=([QRBN])/.exec(m.san)?.[1].toLowerCase() as MoveInput['promotion'];
        return promo ? { from: m.from, to: m.to, promotion: promo } : { from: m.from, to: m.to };
      }),
    );
  } catch {
    return null;
  }
}

/**
 * A claim the server verifies (timeout, abandonment): sent once per situation `key`; repeated
 * only when the server says when (`NOT_YET` with `retryInMs`), or when it never got the claim.
 */
class Claim {
  private key: string | null = null;
  /** When to (re)send; null = never again for this key. */
  private sendAt: number | null = null;
  private inFlight = false;

  constructor(private readonly send: () => Promise<Ack<object>>) {}

  async due(key: string, now: number): Promise<void> {
    if (key !== this.key) {
      this.key = key;
      this.sendAt = now;
    }
    if (this.inFlight || this.sendAt === null || now < this.sendAt) return;
    this.inFlight = true;
    const r = await this.send();
    this.inFlight = false;
    if (this.key !== key) return;
    if (r.ok) this.sendAt = null;
    else if (r.code === 'NOT_YET') {
      this.sendAt = typeof r.retryInMs === 'number' ? Date.now() + r.retryInMs : null;
    } else if (r.code === 'OFFLINE' || r.code === 'TIMEOUT') this.sendAt = Date.now() + RESEND_MS;
    else this.sendAt = null;
  }
}

type View = 'lobby' | 'restoring' | 'invite' | 'game';

/**
 * Play a friend online. The server owns the game: the board shows the server's position (plus
 * your own move while the server confirms it), clocks count down from server state, and
 * timeouts / abandonment are claimed from here when the displayed time runs out.
 */
@Component({
  selector: 'app-online-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BoardComponent,
    PlayerCardComponent,
    MascotComponent,
    MoveListComponent,
    ResultToastComponent,
    ConfettiComponent,
    CardComponent,
    ButtonComponent,
    IconComponent,
    LobbyComponent,
    InviteComponent,
  ],
  templateUrl: './online-page.html',
  styleUrl: './online-page.scss',
})
export class OnlinePage {
  private readonly sock = inject(SocketService);
  private readonly sound = inject(SoundService);
  private readonly toast = inject(KinToastService);
  private readonly confirmDialog = inject(KinConfirmDialog);
  private readonly location = inject(Location);

  /** `?room=CODE` from an invite link; dropped once used. */
  protected readonly inviteCode = signal(
    inject(ActivatedRoute).snapshot.queryParamMap.get('room')?.trim().toUpperCase() || null,
  );
  protected readonly busy = signal(false);
  protected readonly lobbyError = signal<string | null>(null);
  protected readonly flipped = signal(false);
  protected readonly confetti = signal(0);
  private readonly now = signal(Date.now());
  /** Your move while the server confirms it; dropped once the position on the server changes. */
  private readonly pending = signal<{ key: string; move: MoveInput } | null>(null);

  private readonly timeoutClaim = new Claim(() => this.sock.claimTimeout());
  private readonly abandonClaim = new Claim(() => this.sock.claimAbandon());
  private lowWarned = '';
  private prevRoom: PublicRoomState | null = null;
  /** The "play again?" popup while it is open. */
  private nextGameDialog: KinDialogRef<boolean> | null = null;

  protected readonly connection = this.sock.connection;
  protected readonly connected = computed(() => this.connection() === 'connected');
  protected readonly room = this.sock.room;
  protected readonly you = this.sock.you;

  protected readonly view = computed<View>(() => {
    const r = this.room();
    if (!r) return this.sock.hasSavedSession ? 'restoring' : 'lobby';
    if (!this.you()) return 'restoring';
    return seated(r) ? 'game' : 'invite';
  });

  protected readonly connectionText = computed(() => {
    switch (this.connection()) {
      case 'connecting':
        return 'Connecting to the server…';
      case 'reconnecting':
        return 'Connection lost. Reconnecting…';
      case 'offline':
        return "You're offline. The game continues when you're back online.";
      default:
        return null;
    }
  });

  // ---- game state ----------------------------------------------------------------------------

  /** You, or White while not seated yet (only used once `view()` is 'game'). */
  protected readonly me = computed<Color>(() => this.you() ?? 'w');
  protected readonly opp = computed<Color>(() => other(this.me()));
  protected readonly status = computed(() => this.room()?.status ?? 'waiting');
  protected readonly result = computed(() => this.room()?.result ?? null);
  protected readonly closed = computed(() => this.room()?.closed === true);
  protected readonly playing = computed(() => this.status() === 'playing');

  private readonly livePending = computed(() => {
    const p = this.pending();
    const r = this.room();
    return p && r && p.key === positionKey(r) ? p : null;
  });

  /** The position shown: the server's moves, plus your move while it is on its way. */
  private readonly game = computed(() => {
    const r = this.room();
    const g = r ? replay(r.moves) : null;
    const p = this.livePending();
    if (g && p && !g.move(p.move)) return replay(r!.moves);
    return g;
  });

  protected readonly fen = computed(() => {
    const p = this.livePending();
    const g = this.game();
    return p && g ? g.fen() : (this.room()?.fen ?? '');
  });
  protected readonly turn = computed<Color>(() => (this.fen().split(' ')[1] === 'b' ? 'b' : 'w'));
  protected readonly history = computed(() => this.game()?.history() ?? []);
  protected readonly lastMove = computed(() => this.game()?.lastMove() ?? null);
  protected readonly captured = computed(() => this.game()?.captured() ?? { w: [], b: [] });
  protected readonly materialDiff = computed(() => this.game()?.materialDiff() ?? 0);
  protected readonly checkSquare = computed(() => {
    const g = this.game();
    return g?.inCheck() ? g.kingSquare(g.turn()) : null;
  });
  protected readonly legalTargets = computed(() => {
    const g = this.game();
    return (square: string) => g?.legalTargets(square) ?? [];
  });

  protected readonly orientation = computed<Color>(() => (this.flipped() ? this.opp() : this.me()));
  protected readonly interactive = computed<Color[]>(() =>
    this.view() === 'game' && this.connected() && this.playing() && this.turn() === this.me()
      ? [this.me()]
      : [],
  );

  protected readonly players = computed(() => {
    const r = this.room();
    const now = this.now();
    const card = (c: Color) => {
      const p = r?.players[c] ?? null;
      return {
        color: c,
        name: p?.name ?? '',
        score: p?.score ?? 0,
        away: p ? p.awaySince !== null : false,
        clockMs: this.sock.clockMs(c, now),
        running: !!r && r.status === 'playing' && r.clockRunning && r.turn === c,
        captured: this.captured()[c],
        materialDiff: c === 'w' ? this.materialDiff() : -this.materialDiff(),
        isTurn: !!r && r.status === 'playing' && this.turn() === c,
      };
    };
    return { you: card(this.me()), opp: card(this.opp()) };
  });

  /** Ms until you may claim the win from an opponent who is away on their own turn, else null. */
  protected readonly abandonMs = computed(() => {
    const r = this.room();
    if (!r || r.status !== 'playing' || this.view() !== 'game' || r.turn !== this.opp())
      return null;
    const away = r.players[this.opp()]?.awaySince ?? null;
    if (away === null) return null;
    // The server counts from whichever is later: the disconnect or the start of the turn.
    const since = Math.max(away, r.turnStartedAt ?? 0);
    return Math.max(0, since + ABANDON_MS - (this.now() + this.sock.serverOffset()));
  });
  protected readonly abandonSeconds = computed(() =>
    Math.min(ABANDON_MS / 1000, Math.ceil((this.abandonMs() ?? 0) / 1000)),
  );

  protected readonly incomingDraw = computed(
    () => this.playing() && this.room()?.drawOffer === this.opp(),
  );
  protected readonly drawOffered = computed(() => this.room()?.drawOffer === this.me());
  protected readonly askedRematch = computed(() => this.room()?.rematch[this.me()] === true);
  protected readonly friendRematch = computed(
    () =>
      !this.closed() && this.status() === 'finished' && this.room()?.rematch[this.opp()] === true,
  );

  protected readonly statusText = computed(() => {
    const r = this.result();
    if (r) return describeResult(r, this.me()).title;
    if (this.livePending()) return 'Sending your move…';
    if (this.turn() === this.me()) return this.checkSquare() ? 'Your move, check!' : 'Your move';
    return `${this.players().opp.name}'s move`;
  });
  protected readonly timeLabel = computed(() => {
    const m = this.room()?.timeControlMinutes ?? null;
    const time = m === null ? 'Free time' : `${m} min each`;
    return `Game ${this.room()?.gameNumber ?? 1} · ${time}`;
  });
  protected readonly mood = computed<MascotMood>(() => {
    const r = this.result();
    if (r) return r.winner === null ? 'idle' : r.winner === this.me() ? 'happy' : 'sad';
    return this.turn() === this.me() ? 'idle' : 'think';
  });
  protected readonly finished = computed(() => this.status() === 'finished');

  constructor() {
    this.sock.connect();
    effect(() => {
      const r = this.room();
      untracked(() => this.onRoomChange(r));
    });
    const timer = setInterval(() => this.tick(), TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.nextGameDialog?.close(false);
    });
  }

  // ---- server state --------------------------------------------------------------------------

  /** Sounds and confetti for what changed since the last room state (not on first sight). */
  private onRoomChange(r: PublicRoomState | null): void {
    const prev = this.prevRoom;
    this.prevRoom = r;
    // The popup is about this finished game: close it once the game restarts or the room closes.
    if (
      this.nextGameDialog &&
      (!r ||
        !prev ||
        r.id !== prev.id ||
        r.status !== 'finished' ||
        r.gameNumber !== prev.gameNumber ||
        r.closed !== prev.closed)
    ) {
      this.nextGameDialog.close(false);
    }
    if (!r || !prev || prev.id !== r.id || !this.you()) return;
    if (r.gameNumber !== prev.gameNumber) {
      this.sound.play('tap'); // rematch: a fresh game with colours swapped
      return;
    }
    if (!seated(prev) && seated(r)) this.sound.play('join');
    if (prev.status !== 'finished' && r.status === 'finished' && r.result) {
      const w = r.result.winner;
      this.sound.play(w === null ? 'draw' : w === this.me() ? 'win' : 'lose');
      if (w === this.me()) this.confetti.update((n) => n + 1);
    } else if (r.moves.length > prev.moves.length) {
      this.sound.play(moveSound(r.moves[r.moves.length - 1].san));
    }
    if (r.drawOffer === this.opp() && prev.drawOffer !== r.drawOffer) this.sound.play('tap');
  }

  private tick(): void {
    const r = this.room();
    if (!r || r.status !== 'playing' || this.view() !== 'game') return;
    const now = Date.now();
    this.now.set(now);

    // Displayed clock at zero: ask the server to rule on it.
    const moving = r.turn;
    const left = this.sock.clockMs(moving, now);
    const key = `${r.id}:${r.gameNumber}:${r.moves.length}`;
    if (r.clockRunning && left === 0) void this.timeoutClaim.due(key, now);

    // Opponent away on their turn for long enough: claim the win.
    if (this.abandonMs() === 0) {
      const away = r.players[this.opp()]?.awaySince;
      void this.abandonClaim.due(`${key}:${away}`, now);
    }

    const mine = this.sock.clockMs(this.me(), now);
    if (moving === this.me() && r.clockRunning && mine !== null && mine < LOW_TIME_MS) {
      const game = `${r.id}:${r.gameNumber}`;
      if (this.lowWarned !== game) {
        this.lowWarned = game;
        this.sound.play('lowtime');
      }
    }
  }

  // ---- lobby ---------------------------------------------------------------------------------

  protected async create(e: { name: string; minutes: TimeControl }): Promise<void> {
    await this.enter(() => this.sock.createGame(e.name, e.minutes));
  }

  protected async join(e: { name: string; code: string }): Promise<void> {
    await this.enter(() => this.sock.joinGame(e.name, e.code));
  }

  private async enter(call: () => Promise<Ack<object>>): Promise<void> {
    this.busy.set(true);
    this.lobbyError.set(null);
    const r = await call();
    this.busy.set(false);
    if (!r.ok) {
      this.lobbyError.set(r.error);
      return;
    }
    this.flipped.set(false);
    if (this.inviteCode()) {
      this.inviteCode.set(null);
      this.location.replaceState(this.location.path().split('?')[0] || '/online');
    }
  }

  // ---- game actions --------------------------------------------------------------------------

  protected async onMove(m: MoveInput): Promise<void> {
    const base = this.room();
    if (!base || this.interactive().length === 0 || this.livePending()) return;
    const pending = { key: positionKey(base), move: m };
    this.pending.set(pending);
    const r = await this.sock.move(m);
    if (r.ok) return; // the server's new state replaces the pending move
    if (this.pending() === pending) this.pending.set(null);
    if (r.code !== 'GAME_OVER') this.fail(r);
  }

  protected async offerDraw(): Promise<void> {
    this.fail(await this.sock.offerDraw());
  }

  protected async respondDraw(accept: boolean): Promise<void> {
    this.fail(await this.sock.respondDraw(accept));
  }

  protected async resign(): Promise<void> {
    if (!this.playing()) return;
    const ok = await this.ask({
      title: 'Resign this game?',
      message: `${this.players().opp.name} wins the game.`,
      icon: 'flag',
      iconColor: 'danger',
      confirmButtonConfig: { text: 'Resign', color: 'danger' },
    });
    if (ok && this.playing()) this.fail(await this.sock.resign());
  }

  protected async rematch(): Promise<void> {
    this.fail(await this.sock.rematch());
  }

  /**
   * The result toast has cleared: ask whether to play again (Rematch, or New room once the
   * friend has left). Skipped if you already asked for the rematch from the panel.
   */
  protected async onResultCleared(): Promise<void> {
    if (!this.finished() || this.askedRematch() || this.nextGameDialog) return;
    const closed = this.closed();
    const friend = this.players().opp.name;
    const ref = this.confirmDialog.openConfirm(
      closed
        ? {
            title: 'Your friend left',
            message: 'This room is closed. Start a new room to play again.',
            icon: 'person_off',
            iconColor: 'primary',
            confirmButtonConfig: { text: 'New room', color: 'primary' },
            cancelButtonConfig: { text: 'Not now' },
          }
        : {
            title: 'Play again?',
            message: this.friendRematch()
              ? `${friend} wants a rematch.`
              : `Ask ${friend} for a rematch. Colours swap.`,
            icon: 'replay',
            iconColor: 'primary',
            confirmButtonConfig: { text: 'Rematch', color: 'primary' },
            cancelButtonConfig: { text: 'Not now' },
          },
    );
    this.nextGameDialog = ref;
    const yes = (await firstValueFrom(ref.afterClosed(), { defaultValue: false })) === true;
    if (this.nextGameDialog === ref) this.nextGameDialog = null;
    if (!yes) return;
    if (closed) await this.newRoom();
    else await this.rematch();
  }

  protected async leaveRoom(): Promise<void> {
    if (this.view() === 'game' && !this.closed()) {
      const ok = await this.ask({
        title: 'Leave the room?',
        message: this.playing()
          ? 'Leaving now counts as a loss, and the room closes.'
          : 'The room closes, so you and your friend can’t come back to it.',
        icon: 'logout',
        iconColor: 'danger',
        confirmButtonConfig: { text: 'Leave room', color: 'danger' },
      });
      if (!ok) return;
    }
    await this.newRoom();
  }

  /**
   * Leaves the room and goes back to the lobby. If the server never got it (offline, no
   * answer), you are still seated: stay on the game and say so.
   */
  protected async newRoom(): Promise<void> {
    const r = await this.sock.leave();
    if (!r.ok) {
      const unreachable = r.code === 'OFFLINE' || r.code === 'TIMEOUT';
      this.toast.show(
        unreachable ? "Couldn't leave — you're offline. Try again when you're back." : r.error,
        { color: 'danger', position: 'top-center' },
      );
      return;
    }
    this.pending.set(null);
    this.flipped.set(false);
  }

  protected flip(): void {
    this.flipped.update((f) => !f);
  }

  private fail(r: Ack<object>): void {
    if (!r.ok) this.toast.show(r.error, { color: 'danger', position: 'top-center' });
  }

  private async ask(data: KinConfirmDialogData): Promise<boolean> {
    const ref = this.confirmDialog.openConfirm({
      ...data,
      cancelButtonConfig: { text: 'Keep playing' },
    });
    return (await firstValueFrom(ref.afterClosed(), { defaultValue: false })) === true;
  }
}
