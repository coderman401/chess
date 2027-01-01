import { computed, signal } from '@angular/core';
import { moveSound } from '../chess/game-rules';
import { HistoryEntry, inputOf, LocalGame } from '../chess/local-game';
import { Color, MoveInput, sameMove } from '../chess/types';
import { EngineLine } from '../engine/uci';
import type { SoundCue } from '../shared/sound.service';
import { whatHappened, whyBest, whyGood, whyNotThat } from './explain';
import {
  accepts,
  findMoments,
  judge,
  Judgement,
  judgeOver,
  Moment,
  MomentKind,
} from './game-review';
import { capitalized, moveWords } from './move-words';

/** The analysis of a whole game takes about this long at most, and a position at most the second. */
const GAME_MS = 20_000;
const POSITION_MS = 250;
const LEAST_MS = 60;
/** A move the player tries is judged by itself, so it gets a little more. */
const TRY_MS = 400;

/**
 * - `loading`: the engine is going through the game (or `failed` to)
 * - `summary`: what there is to look at
 * - `moment`: one of the moments
 * - `game`: the whole game, move by move
 */
export type ReviewStage = 'loading' | 'failed' | 'summary' | 'moment' | 'game';

/**
 * How far the player is with a moment.
 * - `praise`: a great move, which is only shown
 * - `asking`: the board waits for a better move
 * - `checking`: the engine looks at the move that was tried, which was `wrong` or right (`found`)
 * - `shown`: the player asked to see the better move
 */
export type MomentStep = 'praise' | 'asking' | 'checking' | 'wrong' | 'found' | 'shown';

export interface ReviewArrow extends MoveInput {
  tone: 'good' | 'bad';
}

/** What a review needs of the engine. */
export interface Judge {
  analyse(fen: string, timeMs: number): Promise<EngineLine[] | null>;
  cancel(): void;
}

/**
 * Goes back over a finished game: the engine looks at every position, then the player looks at
 * the moments that mattered and tries to find the better moves.
 */
export class ReviewSession {
  private readonly _stage = signal<ReviewStage>('loading');
  private readonly _step = signal<MomentStep>('asking');
  private readonly _text = signal('');
  private readonly _index = signal(0);
  private readonly _moments = signal<Moment[]>([]);
  private readonly _finished = signal(false);
  private readonly _game = signal(new LocalGame());
  /** One for each position the engine has looked at so far. */
  private readonly judgements = signal<readonly Judgement[]>([]);
  /** The moments whose better move the player found without help, and those that were given away. */
  private readonly found = signal<ReadonlySet<Moment>>(new Set());
  private readonly seen = new Set<Moment>();
  private readonly tried = signal<MoveInput | null>(null);
  /** What Pip would answer to a wrong try. */
  private readonly reply = signal<MoveInput | null>(null);

  /** The game up to the next position the engine looks at. */
  private readonly walk = new LocalGame();
  /** What the engine is working on. An answer to anything else came too late. */
  private task: object | null = null;
  private paused = false;

  readonly stage = this._stage.asReadonly();
  readonly step = this._step.asReadonly();
  /** What there is to say about `moment` now. */
  readonly text = this._text.asReadonly();
  readonly index = this._index.asReadonly();
  readonly moments = this._moments.asReadonly();
  /** The player has been through all the moments. */
  readonly finished = this._finished.asReadonly();
  /** The position on the board. */
  readonly game = this._game.asReadonly();

  /** How much of the game the engine has looked at, from 0 to 1. */
  readonly progress = computed(() => this.judgements().length / (this.moves.length + 1));
  readonly moment = computed<Moment | undefined>(() => this._moments()[this._index()]);
  /** How many moments ask for a better move, and how many of those the player found. */
  readonly faults = computed(() => this._moments().length - this.count('great'));
  readonly foundCount = computed(() => this.found().size);
  /** Half-moves played in `game`. */
  readonly ply = computed(() => this._game().history().length);
  /** The moment that is the latest move of `game`, if it is one. */
  readonly momentHere = computed(() => this._moments().find((m) => m.ply === this.ply() - 1));
  readonly whatHappenedHere = computed(() => {
    const moment = this.momentHere();
    return moment ? whatHappened(moment, this.gameAt(moment.ply).fen()) : '';
  });
  /** The sides that may move on the board now. */
  readonly interactive = computed<Color[]>(() =>
    this._stage() === 'moment' && this._step() === 'asking' ? [this.player] : [],
  );
  readonly arrows = computed<ReviewArrow[]>(() => {
    const moment = this.moment();
    if (this._stage() !== 'moment' || !moment) return [];
    const played = inputOf(moment.played);
    const reply = this.reply();
    switch (this._step()) {
      case 'praise':
        return [{ ...played, tone: 'good' }];
      case 'asking':
        return [{ ...played, tone: 'bad' }];
      case 'checking':
        return [];
      case 'wrong':
        return reply ? [{ ...reply, tone: 'bad' }] : [];
      case 'found':
        return [{ ...this.tried()!, tone: 'good' }];
      case 'shown':
        return [
          { ...played, tone: 'bad' },
          { ...moment.best, tone: 'good' },
        ];
    }
  });

  /** `moves` is everything that was played, by both sides; those of `player` are reviewed. */
  constructor(
    readonly moves: readonly HistoryEntry[],
    readonly player: Color,
    private readonly engine: Judge,
    private readonly play: (cue: SoundCue) => void,
  ) {
    this._game.set(this.gameAt(moves.length));
    void this.analyse();
  }

  count(kind: MomentKind): number {
    return this._moments().filter((m) => m.kind === kind).length;
  }

  gameAt(ply: number): LocalGame {
    return new LocalGame(this.moves.slice(0, ply).map(inputOf));
  }

  /** Tries the analysis again from where it failed. */
  retry(): void {
    if (this._stage() !== 'failed') return;
    this._stage.set('loading');
    void this.analyse();
  }

  showSummary(): void {
    if (!this.ready()) return;
    this.drop();
    this._stage.set('summary');
    this._game.set(this.gameAt(this.moves.length));
  }

  /** Goes to a moment, as it was before anything was tried. */
  showMoment(index: number): void {
    if (!this.ready() || !this._moments()[index]) return;
    this.drop();
    this._index.set(index);
    this._stage.set('moment');
    this.ask();
  }

  /** The next moment; after the last one, back to the summary. */
  next(): void {
    if (this._index() + 1 < this._moments().length) {
      this.showMoment(this._index() + 1);
      return;
    }
    this._finished.set(true);
    this.showSummary();
  }

  back(): void {
    if (this._index() > 0) this.showMoment(this._index() - 1);
    else this.showSummary();
  }

  tryMove(move: MoveInput): void {
    const moment = this.moment();
    if (!this.interactive().length || !moment) return;
    const game = this.gameAt(moment.ply);
    if (!game.move(move)) return;
    const entry = game.lastMove()!;
    const tried = inputOf(entry);
    if (sameMove(tried, inputOf(moment.played))) {
      this._text.set('That is what you played. Look for another move.');
      this.play('wrong');
      return;
    }
    this._game.set(game);
    this.tried.set(tried);
    this.play(moveSound(entry));
    if (sameMove(tried, moment.best)) {
      this.markFound(moment, whyBest(moment, this.fenBefore(moment)));
    } else {
      this._step.set('checking');
      this._text.set(`${capitalized(moveWords(entry))}. Pip is looking at it…`);
      void this.check(moment, tried, game);
    }
  }

  /** Takes a wrong move back. */
  tryAgain(): void {
    if (this._stage() === 'moment' && this._step() === 'wrong') this.ask();
  }

  /** Gives the better move away. */
  showMe(): void {
    const moment = this.moment();
    if (this._stage() !== 'moment' || !moment || moment.kind === 'great') return;
    this.drop();
    this._game.set(this.gameAt(moment.ply));
    this._step.set('shown');
    if (!this.found().has(moment)) this.seen.add(moment);
    this._text.set(whyBest(moment, this.fenBefore(moment)));
  }

  /** Steps through the whole game: `ply` half-moves of it are on the board. */
  showGame(ply: number): void {
    if (!this.ready() || ply < 0 || ply > this.moves.length) return;
    this.drop();
    const forward = this._stage() === 'game' && ply === this.ply() + 1;
    this._stage.set('game');
    this._game.set(this.gameAt(ply));
    if (forward) this.play(moveSound(this.moves[ply - 1]));
  }

  /** Stops the engine, which is needed elsewhere or may be frozen by the phone. */
  pause(): void {
    this.paused = true;
    this.drop();
    if (this._stage() === 'moment' && this._step() === 'checking') this.ask();
  }

  /** Goes on where `pause` stopped it. */
  resume(): void {
    this.paused = false;
    if (this._stage() === 'loading' && !this.task) void this.analyse();
  }

  dispose(): void {
    this.paused = true;
    this.drop();
  }

  private ready(): boolean {
    return this._stage() !== 'loading' && this._stage() !== 'failed';
  }

  private fenBefore(moment: Moment): string {
    return this.gameAt(moment.ply).fen();
  }

  private ask(): void {
    const moment = this.moment()!;
    const great = moment.kind === 'great';
    this._game.set(this.gameAt(great ? moment.ply + 1 : moment.ply));
    this._step.set(great ? 'praise' : 'asking');
    this._text.set(whatHappened(moment, this.fenBefore(moment)));
  }

  private markFound(moment: Moment, why: string): void {
    this.play('correct');
    this._step.set('found');
    this._text.set(why);
    if (!this.seen.has(moment)) this.found.update((found) => new Set(found).add(moment));
  }

  private async check(moment: Moment, tried: MoveInput, game: LocalGame): Promise<void> {
    const task = (this.task = {});
    let judged: Judgement | null = null;
    try {
      judged = await this.judge(game, TRY_MS);
    } catch {
      /* told below, like an engine that was called away */
    }
    if (this.task !== task) return;
    this.task = null;
    if (!judged) {
      this.ask();
      this._text.set("Couldn't check that move. Try it again.");
    } else if (accepts(moment, judged)) {
      this.markFound(moment, whyGood(this.fenBefore(moment), tried, judged));
    } else {
      this.reply.set(judged.lines[0]?.moves[0] ?? null);
      this._step.set('wrong');
      this.play('wrong');
      this._text.set(whyNotThat(moment, this.fenBefore(moment), tried, judged));
    }
  }

  private async analyse(): Promise<void> {
    if (this.paused) return;
    const task = (this.task = {});
    const positions = this.moves.length + 1;
    const time = Math.min(POSITION_MS, Math.max(LEAST_MS, Math.floor(GAME_MS / positions)));
    try {
      while (this.judgements().length < positions) {
        const judged = await this.judge(this.walk, time);
        if (this.task !== task) return;
        if (!judged) throw new Error('The engine was called away');
        const next = this.moves[this.judgements().length];
        this.judgements.update((all) => [...all, judged]);
        if (next) this.walk.move(inputOf(next));
      }
      this._moments.set(findMoments(this.moves, this.judgements(), this.player));
      this._stage.set('summary');
    } catch {
      if (this.task !== task) return;
      this._stage.set('failed');
    }
    this.task = null;
  }

  /** Null when the engine was called away. */
  private async judge(game: LocalGame, time: number): Promise<Judgement | null> {
    const result = game.result();
    if (result) return judgeOver(result, this.player);
    const mine = game.turn() === this.player;
    const lines = await this.engine.analyse(game.fen(), time);
    return lines && judge(lines, mine);
  }

  private drop(): void {
    if (!this.task) return;
    this.task = null;
    this.engine.cancel();
  }
}
