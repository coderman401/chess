import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { CardComponent } from '@thehoperitual/ui/card';
import { KinConfirmDialog, KinConfirmDialogData } from '@thehoperitual/ui/confirm-dialog';
import { KinDialog } from '@thehoperitual/ui/dialog';
import { IconComponent } from '@thehoperitual/ui/icon';
import { firstValueFrom } from 'rxjs';
import { BoardComponent } from '../../board/board';
import { ChessClock } from '../../chess/chess-clock';
import { flagResult, moveSound } from '../../chess/game-rules';
import { LocalGame } from '../../chess/local-game';
import { Color, GameResult, MoveInput, TimeControl } from '../../chess/types';
import { TIME_OPTIONS_TWO_PLAYER } from '../../engine/difficulty';
import { ConfettiComponent } from '../../shared/confetti';
import { MoveListComponent } from '../../shared/move-list';
import { LOW_TIME_MS, PlayerCardComponent } from '../../shared/player-card';
import { describeResult, ResultToastComponent } from '../../shared/result-toast';
import { SoundService } from '../../shared/sound.service';
import { openStatsDialog } from '../../shared/stats-dialog';
import { StatsService } from '../../shared/stats.service';
import { TimeControlPickerComponent } from '../../shared/time-control-picker';
import { parseSaved, PASSPLAY_STORAGE_KEY, SavedPassPlayGame } from './pass-play-game';

const TICK_MS = 100;
const NAME: Record<Color, string> = { w: 'White', b: 'Black' };
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/**
 * Two players, one device. A setup card picks the time control; then the board stays fixed
 * (White at the bottom unless flipped) with the top side's pieces rotated for the player
 * opposite. Standard chess clock from White's first move; Undo takes back one half-move.
 */
@Component({
  selector: 'app-pass-play-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BoardComponent,
    PlayerCardComponent,
    MoveListComponent,
    ResultToastComponent,
    ConfettiComponent,
    CardComponent,
    ButtonComponent,
    IconComponent,
    TimeControlPickerComponent,
  ],
  templateUrl: './pass-play-page.html',
  styleUrl: './pass-play-page.scss',
  host: { '(window:pagehide)': 'save()' },
})
export class PassPlayPage {
  private readonly sound = inject(SoundService);
  private readonly stats = inject(StatsService);
  private readonly confirmDialog = inject(KinConfirmDialog);
  private readonly dialog = inject(KinDialog);

  protected readonly timeOptions = TIME_OPTIONS_TWO_PLAYER;

  /** False while the setup card shows (no game in progress). */
  protected readonly playing = signal(false);
  /** The setup card's choice; the last game's time control once one has been played. */
  protected readonly setupMinutes = signal<TimeControl>(10);
  /** The current game's time control. */
  protected readonly minutes = signal<TimeControl>(null);
  protected readonly orientation = signal<Color>('w');
  protected readonly result = signal<GameResult | null>(null);
  protected readonly running = signal(false);
  protected readonly confetti = signal(0);
  /** Bumped on every change to the game or clock objects (they are mutable). */
  private readonly rev = signal(0);
  private readonly now = signal(Date.now());

  private game = new LocalGame();
  /** null for free time. */
  private clock: ChessClock | null = null;
  private readonly lowWarned = new Set<Color>();

  // ---- derived state -------------------------------------------------------------------------

  protected readonly fen = computed(() => (this.rev(), this.game.fen()));
  protected readonly turn = computed(() => (this.rev(), this.game.turn()));
  protected readonly history = computed(() => (this.rev(), this.game.history()));
  protected readonly lastMove = computed(() => (this.rev(), this.game.lastMove()));
  protected readonly captured = computed(() => (this.rev(), this.game.captured()));
  protected readonly materialDiff = computed(() => (this.rev(), this.game.materialDiff()));
  protected readonly legalTargets = computed(() => {
    this.rev();
    const g = this.game;
    return (square: string) => g.legalTargets(square);
  });
  protected readonly checkSquare = computed(() => {
    this.rev();
    return this.game.inCheck() ? this.game.kingSquare(this.game.turn()) : null;
  });
  /** Where the king fell: set only when the game ended by checkmate. */
  protected readonly matedSquare = computed(() =>
    this.result()?.reason === 'checkmate' ? this.checkSquare() : null,
  );
  protected readonly clocks = computed(() => {
    this.rev();
    this.now();
    const c = this.clock;
    return { w: c ? c.remaining('w') : null, b: c ? c.remaining('b') : null };
  });

  protected readonly inProgress = computed(
    () => this.playing() && this.history().length > 0 && !this.result(),
  );
  protected readonly canUndo = computed(() => this.inProgress());
  protected readonly interactive = computed<Color[]>(() =>
    this.playing() && !this.result() ? [this.turn()] : [],
  );
  /** With the board flipped, White sits at the top. */
  protected readonly whiteOnTop = computed(() => this.orientation() === 'b');
  protected readonly status = computed(() => {
    const r = this.result();
    if (r) return describeResult(r, null).title;
    return `${NAME[this.turn()]} to move${this.checkSquare() ? ', check!' : ''}`;
  });
  protected readonly timeLabel = computed(() => {
    const m = this.minutes();
    return m === null ? 'Free time' : `${m} min each`;
  });

  constructor() {
    this.restore();
    const timer = setInterval(() => this.tick(), TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.save();
    });
  }

  // ---- moves ---------------------------------------------------------------------------------

  protected onMove(m: MoveInput): void {
    if (!this.playing() || this.result()) return;
    const flagged = this.clock?.flagged();
    if (flagged) {
      this.endGame(flagResult(this.game.fen(), flagged));
      return;
    }
    const r = this.game.move(m);
    if (!r) return;
    this.rev.update((n) => n + 1);
    const res = this.game.result();
    if (res) {
      this.endGame(res);
      return;
    }
    if (this.clock) {
      this.clock.start(this.game.turn()); // banks the mover's time; from White's first move on
      this.running.set(true);
    }
    this.sound.play(moveSound(this.game.lastMove()!));
    this.save();
  }

  private tick(): void {
    if (!this.running() || !this.clock) return;
    this.now.set(Date.now());
    const flagged = this.clock.flagged();
    if (flagged) {
      this.endGame(flagResult(this.game.fen(), flagged));
      return;
    }
    const side = this.game.turn();
    if (!this.lowWarned.has(side) && this.clock.remaining(side) < LOW_TIME_MS) {
      this.lowWarned.add(side);
      this.sound.play('lowtime');
    }
  }

  private endGame(res: GameResult): void {
    this.clock?.pause();
    this.running.set(false);
    this.now.set(Date.now());
    this.result.set(res);
    this.stats.recordPassPlay(res.winner);
    this.sound.play(res.winner ? 'win' : 'draw');
    if (res.winner) this.confetti.update((n) => n + 1);
    this.save();
  }

  // ---- controls ------------------------------------------------------------------------------

  protected start(): void {
    const minutes = this.setupMinutes();
    this.minutes.set(minutes);
    this.game = new LocalGame();
    this.clock =
      minutes === null ? null : new ChessClock({ w: minutes * 60_000, b: minutes * 60_000 });
    this.lowWarned.clear();
    this.running.set(false);
    this.result.set(null);
    this.now.set(Date.now());
    this.playing.set(true);
    this.rev.update((n) => n + 1);
    this.save();
  }

  protected undo(): void {
    if (!this.canUndo()) return;
    this.game.undo(1);
    if (this.game.history().length === 0) {
      this.clock?.pause(); // back to the start: nothing runs until White moves again
      this.running.set(false);
    } else if (this.running()) {
      this.clock?.start(this.game.turn()); // undo doesn't give back time
    }
    this.rev.update((n) => n + 1);
    this.save();
  }

  /** Back to the setup card (asks first while a game is in progress). */
  protected async newGame(): Promise<void> {
    if (this.inProgress() && !(await this.ask(this.confirmNewGame()))) return;
    this.clock?.pause();
    this.running.set(false);
    this.result.set(null);
    this.setupMinutes.set(this.minutes());
    this.playing.set(false);
    this.game = new LocalGame();
    this.clock = null;
    this.rev.update((n) => n + 1);
    try {
      localStorage.removeItem(PASSPLAY_STORAGE_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  /** The result toast has cleared: offer a new game (the board stays as it is if declined). */
  protected async onResultCleared(): Promise<void> {
    const result = this.result();
    if (!result) return;
    const ref = this.confirmDialog.openConfirm({
      title: 'Play a new game?',
      message: `${describeResult(result, null).title}. Pick a time control and play again.`,
      icon: 'restart_alt',
      iconColor: 'primary',
      confirmButtonConfig: { text: 'New game', color: 'primary' },
      cancelButtonConfig: { text: 'Not now' },
    });
    const yes = (await firstValueFrom(ref.afterClosed(), { defaultValue: false })) === true;
    if (yes && this.result() === result) await this.newGame();
  }

  /** The side to move resigns. */
  protected async resign(): Promise<void> {
    if (!this.inProgress()) return;
    const side = this.game.turn();
    if (!(await this.ask(this.confirmResign(side)))) return;
    if (!this.inProgress() || this.game.turn() !== side) return;
    this.endGame({ winner: other(side), reason: 'resigned' });
  }

  protected flip(): void {
    this.orientation.update(other);
  }

  protected openStats(): void {
    openStatsDialog(this.dialog);
  }

  private confirmNewGame(): KinConfirmDialogData {
    return {
      title: 'Start a new game?',
      message: 'The game in progress will be lost.',
      icon: 'restart_alt',
      iconColor: 'primary',
      confirmButtonConfig: { text: 'New game', color: 'primary' },
    };
  }

  private confirmResign(side: Color): KinConfirmDialogData {
    return {
      title: `${NAME[side]} resigns?`,
      message: `${NAME[other(side)]} wins the game.`,
      icon: 'flag',
      iconColor: 'danger',
      confirmButtonConfig: { text: `${NAME[side]} resigns`, color: 'danger' },
    };
  }

  private async ask(data: KinConfirmDialogData): Promise<boolean> {
    const ref = this.confirmDialog.openConfirm({
      ...data,
      cancelButtonConfig: { text: 'Keep playing' },
    });
    return (await firstValueFrom(ref.afterClosed(), { defaultValue: false })) === true;
  }

  // ---- persistence ---------------------------------------------------------------------------

  protected save(): void {
    if (!this.playing()) return;
    const data: SavedPassPlayGame = {
      minutes: this.minutes(),
      game: this.game.toJSON(),
      clock: this.clock ? this.clock.toJSON() : null,
      result: this.result(),
    };
    try {
      localStorage.setItem(PASSPLAY_STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage unavailable: the game just won't survive a reload */
    }
  }

  private restore(): void {
    let text: string | null = null;
    try {
      text = localStorage.getItem(PASSPLAY_STORAGE_KEY);
    } catch {
      return;
    }
    const s = parseSaved(text);
    if (!s) return;
    this.minutes.set(s.minutes);
    this.setupMinutes.set(s.minutes);
    this.game = s.game;
    this.clock = s.clock; // paused until the next move
    this.result.set(s.result ?? s.game.result());
    for (const c of ['w', 'b'] as const) {
      if (s.clock && s.clock.remaining(c) < LOW_TIME_MS) this.lowWarned.add(c);
    }
    this.playing.set(true);
    this.rev.update((n) => n + 1);
  }
}
