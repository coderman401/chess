import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  InjectionToken,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { KinAlert } from '@thehoperitual/ui/alert';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { ButtonToggleComponent, ButtonToggleGroupComponent } from '@thehoperitual/ui/button-toggle';
import { CardComponent } from '@thehoperitual/ui/card';
import { KinConfirmDialog, KinConfirmDialogData } from '@thehoperitual/ui/confirm-dialog';
import { KinDialog } from '@thehoperitual/ui/dialog';
import { IconComponent } from '@thehoperitual/ui/icon';
import { firstValueFrom } from 'rxjs';
import { BoardComponent } from '../../board/board';
import { ChessClock } from '../../chess/chess-clock';
import { flagResult, moveSound } from '../../chess/game-rules';
import { HistoryEntry, LocalGame } from '../../chess/local-game';
import { Color, Difficulty, GameResult, MoveInput, TimeControl } from '../../chess/types';
import { DIFFICULTIES, TIME_OPTIONS_COMPUTER } from '../../engine/difficulty';
import { StockfishService } from '../../engine/stockfish.service';
import { ReviewSession } from '../../review/review-session';
import { ReviewViewComponent } from '../../review/review-view';
import { ConfettiComponent } from '../../shared/confetti';
import { DeviceService } from '../../shared/device';
import { FocusMode } from '../../shared/focus-mode';
import { MoveListComponent } from '../../shared/move-list';
import { LOW_TIME_MS, PlayerCardComponent } from '../../shared/player-card';
import { ResultCardComponent } from '../../shared/result-card';
import { SoundService } from '../../shared/sound.service';
import { TimeControlPickerComponent } from '../../shared/time-control-picker';
import { openStatsDialog } from '../../shared/stats-dialog';
import { StatsService } from '../../shared/stats.service';
import {
  COMPUTER_STORAGE_KEY,
  minutesFor,
  parseSaved,
  SavedComputerGame,
  undoPlies,
} from './computer-game';
import { PastGamesService, sameMoves } from './past-games';
import { openPastGames } from './past-games-dialog';

const TICK_MS = 100;

/** Shortest wait before the computer's reply shows, so instant Easy replies don't feel abrupt. */
export const COMPUTER_REPLY_DELAY_MS = new InjectionToken<number>('COMPUTER_REPLY_DELAY_MS', {
  providedIn: 'root',
  factory: () => 450,
});
const LEVELS: Difficulty[] = ['easy', 'hard', 'expert'];

/**
 * Play the computer (Stockfish). You are White. Only your clock runs: from your first move, on
 * your turns, never while the engine thinks. Every engine reply is tagged with a position token
 * so a reply that arrives after Undo / New game / a settings change is never applied.
 *
 * A finished game can be reviewed, in place of the board. A game in progress, and its clock, wait
 * behind a review: there is one engine for both.
 */
@Component({
  selector: 'app-computer-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BoardComponent,
    PlayerCardComponent,
    MoveListComponent,
    ResultCardComponent,
    ReviewViewComponent,
    ConfettiComponent,
    CardComponent,
    ButtonComponent,
    ButtonToggleGroupComponent,
    ButtonToggleComponent,
    IconComponent,
    KinAlert,
    TimeControlPickerComponent,
  ],
  templateUrl: './computer-page.html',
  styleUrl: './computer-page.scss',
  host: {
    '(window:pagehide)': 'save()',
    '(window:popstate)': 'onPopState()',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
})
export class ComputerPage {
  private readonly engine = inject(StockfishService);
  private readonly sound = inject(SoundService);
  private readonly stats = inject(StatsService);
  private readonly confirmDialog = inject(KinConfirmDialog);
  private readonly dialog = inject(KinDialog);
  private readonly injector = inject(Injector);
  private readonly pastGames = inject(PastGamesService);
  private readonly focusMode = inject(FocusMode);
  private readonly device = inject(DeviceService);
  private readonly replyDelayMs = inject(COMPUTER_REPLY_DELAY_MS);
  private readonly difficultyGroup = viewChild<ButtonToggleGroupComponent>('difficultyGroup');

  protected readonly human: Color = 'w';
  protected readonly computer: Color = 'b';
  protected readonly levels = LEVELS.map((d) => ({ value: d, label: DIFFICULTIES[d].label }));
  protected readonly timeOptions = TIME_OPTIONS_COMPUTER;

  protected readonly difficulty = signal<Difficulty>('easy');
  protected readonly minutes = signal(minutesFor('easy'));
  protected readonly orientation = signal<Color>('w');
  protected readonly result = signal<GameResult | null>(null);
  /** A reply has been requested and not yet applied. */
  protected readonly awaiting = signal(false);
  protected readonly running = signal(false);
  protected readonly confetti = signal(0);
  /** Bumped on every change to the game or clock objects (they are mutable). */
  private readonly rev = signal(0);
  private readonly now = signal(Date.now());

  private game = new LocalGame();
  private clock = this.freshClock(this.minutes());
  /** The clock runs on your turns only once you have moved (in this game, or since a reload). */
  private clockArmed = false;
  /** Identifies the position an engine request was made for. */
  private token = 0;
  private lowWarned = false;

  /** The latest review that was opened; closing it doesn't lose it. */
  private review: ReviewSession | null = null;
  /** The one on screen. */
  protected readonly openedReview = signal<ReviewSession | null>(null);
  private askingToLeave = false;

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
  protected readonly humanClock = computed(
    () => (this.rev(), this.now(), this.clock.remaining(this.human)),
  );

  protected readonly inProgress = computed(() => this.history().length > 0 && !this.result());
  protected readonly canUndo = computed(
    () => !this.result() && undoPlies(this.history().length, this.turn(), this.human) > 0,
  );
  protected readonly interactive = computed<Color[]>(() =>
    !this.result() && !this.awaiting() && this.turn() === this.human ? [this.human] : [],
  );
  /** The last search failed without the engine reporting an error (threw, rejected, or no move). */
  private readonly searchFailed = signal(false);
  protected readonly engineError = computed(
    () => this.searchFailed() || this.engine.status() === 'error',
  );
  protected readonly thinking = computed(() => !this.engineError() && this.awaiting());
  protected readonly computerName = computed(
    () => `Pip (${DIFFICULTIES[this.difficulty()].label})`,
  );
  protected readonly editableTime = computed(() => DIFFICULTIES[this.difficulty()].editable);
  /** With the board flipped, the computer sits at the bottom. */
  protected readonly computerOnTop = computed(() => this.orientation() === this.human);

  constructor() {
    this.restore();
    const timer = setInterval(() => this.tick(), TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.save();
      this.cancelSearch();
      this.review?.dispose();
      this.focusMode.on.set(false);
    });
    this.requestEngineMove();
  }

  // ---- moves ---------------------------------------------------------------------------------

  protected onHumanMove(m: MoveInput): void {
    if (this.result() || this.awaiting() || this.game.turn() !== this.human) return;
    if (this.clock.flagged() === this.human) {
      this.endGame(flagResult(this.game.fen(), this.human));
      return;
    }
    const r = this.game.move(m);
    if (!r) return;
    this.clock.pause();
    this.running.set(false);
    this.clockArmed = true;
    this.afterMove();
    this.requestEngineMove();
  }

  private requestEngineMove(): void {
    if (this.result() || this.game.turn() !== this.computer || this.engineError()) return;
    const token = ++this.token;
    const fen = this.game.fen();
    this.awaiting.set(true);
    let search: Promise<MoveInput | null>;
    try {
      search = this.engine.bestMove(fen, this.difficulty());
    } catch {
      this.awaiting.set(false);
      this.searchFailed.set(true);
      return;
    }
    const started = Date.now();
    search.then(
      (mv) => {
        if (token !== this.token) return; // cancelled, or the position changed meanwhile
        const wait = this.replyDelayMs - (Date.now() - started);
        if (mv && wait > 0) setTimeout(() => this.finishReply(token, mv, fen), wait);
        else this.finishReply(token, mv, fen);
      },
      () => {
        if (token !== this.token) return;
        this.awaiting.set(false);
        this.searchFailed.set(true); // the alert offers Retry
      },
    );
  }

  private finishReply(token: number, mv: MoveInput | null, fen: string): void {
    if (token !== this.token) return;
    this.awaiting.set(false);
    if (mv) this.applyEngineMove(mv, fen);
    else this.searchFailed.set(true); // no move, and not because we cancelled
  }

  private applyEngineMove(mv: MoveInput, fen: string): void {
    if (this.result() || this.game.fen() !== fen) return;
    const r = this.game.move(mv);
    if (!r) return;
    if (this.clockArmed && !this.game.result()) {
      this.clock.start(this.human);
      this.running.set(true);
    }
    this.afterMove();
  }

  /** After either side's move: game end (which saves) or the move sound, then save. */
  private afterMove(): void {
    this.token++;
    this.rev.update((n) => n + 1);
    const res = this.game.result();
    if (res) {
      this.endGame(res);
      return;
    }
    this.sound.play(moveSound(this.game.lastMove()!));
    this.save();
  }

  private tick(): void {
    if (!this.running()) return;
    this.now.set(Date.now());
    if (this.clock.flagged() === this.human) {
      this.endGame(flagResult(this.game.fen(), this.human));
    } else if (!this.lowWarned && this.clock.remaining(this.human) < LOW_TIME_MS) {
      this.lowWarned = true;
      this.sound.play('lowtime');
    }
  }

  private endGame(res: GameResult): void {
    this.cancelSearch();
    this.clock.pause();
    this.running.set(false);
    this.now.set(Date.now());
    this.result.set(res);
    this.keep(res, new Date());
    const outcome = res.winner === null ? 'draw' : res.winner === this.human ? 'win' : 'loss';
    this.stats.record(`computer-${this.difficulty()}`, outcome);
    this.sound.play(outcome === 'win' ? 'win' : outcome === 'loss' ? 'lose' : 'draw');
    if (outcome === 'win') this.confetti.update((n) => n + 1);
    this.save();
  }

  /** Drops any pending search (its reply, even a late one, is never applied) and any failure. */
  private cancelSearch(): void {
    this.token++;
    this.awaiting.set(false);
    this.searchFailed.set(false);
    this.engine.cancel();
  }

  // ---- controls ------------------------------------------------------------------------------

  protected undo(): void {
    if (!this.canUndo()) return;
    const plies = undoPlies(this.game.history().length, this.game.turn(), this.human);
    this.cancelSearch();
    this.game.undo(plies);
    if (this.game.history().length === 0) {
      this.clock.pause();
      this.running.set(false);
      this.clockArmed = false;
    } else if (this.clockArmed && !this.running()) {
      this.clock.start(this.human); // undo doesn't give back time: the clock keeps what it had
      this.running.set(true);
    }
    this.rev.update((n) => n + 1);
    this.save();
  }

  protected async newGame(): Promise<void> {
    if (this.inProgress() && !(await this.ask('newGame'))) return;
    this.startNewGame(this.difficulty(), this.minutes());
  }

  protected async resign(): Promise<void> {
    if (!this.inProgress() || !(await this.ask('resign')) || !this.inProgress()) return;
    this.endGame({ winner: this.computer, reason: 'resigned' });
  }

  protected async pickDifficulty(v: unknown): Promise<void> {
    if (!LEVELS.includes(v as Difficulty) || v === this.difficulty()) return;
    const d = v as Difficulty;
    const ok = !this.inProgress() || (await this.ask('settings'));
    if (ok) this.startNewGame(d, minutesFor(d));
    // After a render, show the real difficulty again (snaps back on cancel); a render in between
    // keeps the native radios in step.
    afterNextRender(() => this.difficultyGroup()?.value.set(this.difficulty()), {
      injector: this.injector,
    });
  }

  protected async pickMinutes(v: TimeControl): Promise<void> {
    if (v === null || v === this.minutes() || !this.editableTime()) return;
    if (this.inProgress() && !(await this.ask('settings'))) return; // the picker snaps back itself
    this.startNewGame(this.difficulty(), minutesFor(this.difficulty(), v));
  }

  protected retry(): void {
    this.searchFailed.set(false);
    this.engine.retry();
    this.requestEngineMove();
  }

  protected flip(): void {
    this.orientation.update((o) => (o === 'w' ? 'b' : 'w'));
  }

  protected openStats(): void {
    openStatsDialog(this.dialog);
  }

  private startNewGame(difficulty: Difficulty, minutes: number): void {
    this.review?.dispose(); // the next game needs the engine
    this.review = null;
    this.cancelSearch();
    this.difficulty.set(difficulty);
    this.minutes.set(minutes);
    this.game = new LocalGame();
    this.clock = this.freshClock(minutes);
    this.clockArmed = false;
    this.lowWarned = false;
    this.running.set(false);
    this.result.set(null);
    this.now.set(Date.now());
    this.rev.update((n) => n + 1);
    this.save();
  }

  // ---- past games and their review -----------------------------------------------------------

  protected async openPastGames(): Promise<void> {
    const game = await openPastGames(this.dialog, this.pastGames.games());
    if (game) this.openReview(game.moves);
  }

  /** Reviews a finished game: the one on the board or an older one. */
  protected openReview(moves: readonly HistoryEntry[]): void {
    this.clock.pause();
    this.running.set(false);
    this.cancelSearch();
    if (this.review && sameMoves(this.review.moves, moves)) {
      this.review.resume();
    } else {
      this.review?.dispose();
      this.review = new ReviewSession(moves, this.human, this.engine, (cue) =>
        this.sound.play(cue),
      );
    }
    this.openedReview.set(this.review);
    this.focusMode.on.set(true);
    this.holdBack();
  }

  protected async leaveReview(): Promise<void> {
    if (await this.mayLeaveReview()) this.closeReview();
  }

  protected async leaveForNewGame(): Promise<void> {
    if (!(await this.mayLeaveReview())) return;
    this.closeReview();
    this.startNewGame(this.difficulty(), this.minutes());
  }

  /** Without asking when there is nothing to leave: the review didn't load. */
  private async mayLeaveReview(): Promise<boolean> {
    const review = this.openedReview();
    if (!review || this.askingToLeave) return false;
    if (review.stage() === 'failed') return true;
    this.askingToLeave = true;
    const leave = await this.ask('leaveReview');
    this.askingToLeave = false;
    return leave && this.openedReview() === review;
  }

  /** Back to the game, which goes on where it was. */
  private closeReview(): void {
    this.review?.pause(); // before the game needs the engine
    this.openedReview.set(null);
    this.focusMode.on.set(false);
    history.back(); // takes away the entry of `holdBack`
    if (this.engine.status() === 'error') this.engine.retry(); // the review's failure, not the game's
    if (this.result()) return;
    if (this.game.turn() === this.computer) {
      this.requestEngineMove();
    } else if (this.clockArmed) {
      this.clock.start(this.human);
      this.running.set(true);
    }
  }

  /** One more entry in the browser's history, so that Back comes to us before it leaves the page. */
  private holdBack(): void {
    history.pushState(history.state, '');
  }

  protected onPopState(): void {
    if (!this.openedReview()) return;
    this.holdBack();
    void this.leaveReview();
  }

  /** Phones may freeze the engine of a page that isn't on screen, so its search ends here. */
  protected onVisibilityChange(): void {
    if (!this.device.isMobileOrTablet) return;
    if (document.hidden) this.openedReview()?.pause();
    else this.openedReview()?.resume();
  }

  private keep(result: GameResult, playedAt: Date | null): void {
    const moves = this.game.history();
    if (moves.length) {
      this.pastGames.add({ difficulty: this.difficulty(), result, moves, playedAt });
    }
  }

  private freshClock(minutes: number): ChessClock {
    return new ChessClock({ w: minutes * 60_000, b: minutes * 60_000 });
  }

  private async ask(kind: 'newGame' | 'resign' | 'settings' | 'leaveReview'): Promise<boolean> {
    const copy: Record<typeof kind, KinConfirmDialogData> = {
      newGame: {
        title: 'Start a new game?',
        message: 'The game in progress will be lost.',
        icon: 'restart_alt',
        iconColor: 'primary',
        confirmButtonConfig: { text: 'New game', color: 'primary' },
      },
      settings: {
        title: 'Start a new game?',
        message: 'Changing this starts a new game. The game in progress will be lost.',
        icon: 'restart_alt',
        iconColor: 'primary',
        confirmButtonConfig: { text: 'New game', color: 'primary' },
      },
      resign: {
        title: 'Resign this game?',
        message: 'Pip wins and it counts as a loss.',
        icon: 'flag',
        iconColor: 'danger',
        confirmButtonConfig: { text: 'Resign', color: 'danger' },
      },
      leaveReview: {
        title: 'Leave the review?',
        message: 'The game stays in Past games.',
        icon: 'school',
        iconColor: 'primary',
        confirmButtonConfig: { text: 'Leave', color: 'primary' },
        cancelButtonConfig: { text: 'Keep reviewing' },
      },
    };
    const ref = this.confirmDialog.openConfirm({
      cancelButtonConfig: { text: 'Keep playing' },
      ...copy[kind],
    });
    return (await firstValueFrom(ref.afterClosed(), { defaultValue: false })) === true;
  }

  // ---- persistence ---------------------------------------------------------------------------

  protected save(): void {
    const data: SavedComputerGame = {
      difficulty: this.difficulty(),
      minutes: this.minutes(),
      humanColor: 'w',
      game: this.game.toJSON(),
      clock: this.clock.toJSON(),
      result: this.result(),
    };
    try {
      localStorage.setItem(COMPUTER_STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage unavailable: the game just won't survive a reload */
    }
  }

  private restore(): void {
    let text: string | null = null;
    try {
      text = localStorage.getItem(COMPUTER_STORAGE_KEY);
    } catch {
      return;
    }
    const s = parseSaved(text);
    if (!s) return;
    this.difficulty.set(s.difficulty);
    this.minutes.set(s.minutes);
    this.game = s.game;
    this.clock = s.clock; // paused until your next move
    this.result.set(s.result ?? s.game.result());
    this.lowWarned = s.clock.remaining(this.human) < LOW_TIME_MS;
    this.rev.update((n) => n + 1);
    // A game that ended before past games were kept.
    const result = this.result();
    const latest = this.pastGames.games()[0];
    if (result && !(latest && sameMoves(latest.moves, this.game.history()))) {
      this.keep(result, null);
    }
  }
}
