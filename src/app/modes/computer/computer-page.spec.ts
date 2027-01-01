import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { KinConfirmDialog } from '@thehoperitual/ui/confirm-dialog';
import { Observable, of } from 'rxjs';
import { BoardComponent } from '../../board/board';
import { Difficulty, MoveInput } from '../../chess/types';
import { EngineStatus, StockfishService } from '../../engine/stockfish.service';
import { EngineLine } from '../../engine/uci';
import { ReviewViewComponent } from '../../review/review-view';
import { judgeMissed, lineOf, MISSED, mvs } from '../../review/testing';
import { DeviceService } from '../../shared/device';
import { FocusMode } from '../../shared/focus-mode';
import { SoundService } from '../../shared/sound.service';
import { StatsService } from '../../shared/stats.service';
import { COMPUTER_STORAGE_KEY } from './computer-game';
import { COMPUTER_REPLY_DELAY_MS, ComputerPage } from './computer-page';
import { PAST_GAMES_KEY } from './past-games';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

interface Call {
  fen: string;
  difficulty: Difficulty;
  resolve: (m: MoveInput | null) => void;
  reject: (e: unknown) => void;
}

/** Engine double: searches stay pending until the test replies; cancel() never resolves them, so a
 * late reply can be delivered after a cancel to prove the page ignores it. */
class FakeEngine {
  readonly status = signal<EngineStatus>('idle');
  calls: Call[] = [];
  bestMove = vi.fn((fen: string, difficulty: Difficulty) => {
    if (this.status() === 'error') return Promise.reject(new Error('Engine failed to load'));
    this.status.set('thinking');
    return new Promise<MoveInput | null>((resolve, reject) =>
      this.calls.push({ fen, difficulty, resolve, reject }),
    );
  });
  cancel = vi.fn(() => {
    if (this.status() === 'thinking') this.status.set('ready');
  });
  retry = vi.fn(() => this.status.set('idle'));
  /** How a review is answered: at once, or not at all. */
  judge: ((fen: string) => EngineLine[]) | null = judgeMissed;
  analyse = vi.fn((fen: string) =>
    this.judge ? Promise.resolve(this.judge(fen)) : new Promise<EngineLine[]>(() => {}),
  );

  /** Like the real service: a load failure rejects the search and sets the error status. */
  fail() {
    this.status.set('error');
    this.calls.at(-1)!.reject(new Error('Engine failed to load'));
  }

  reply(m: MoveInput | null, call = this.calls.at(-1)!) {
    this.status.set('ready');
    call.resolve(m);
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('ComputerPage', () => {
  let engine: FakeEngine;
  let confirmAnswer: boolean;
  let openConfirm: ReturnType<typeof vi.fn>;
  let played: string[];
  let fixture: ComponentFixture<ComputerPage>;
  let el: HTMLElement;
  let timeoutsFaked = false;

  async function create(saved?: unknown) {
    if (saved !== undefined) {
      localStorage.setItem(
        COMPUTER_STORAGE_KEY,
        typeof saved === 'string' ? saved : JSON.stringify(saved),
      );
    }
    fixture = TestBed.createComponent(ComputerPage);
    el = fixture.nativeElement as HTMLElement;
    await settle();
  }

  /** Lets promises, the hold-back timer and change detection run (also under fake setTimeout). */
  async function settle() {
    if (timeoutsFaked) await vi.advanceTimersByTimeAsync(0);
    else await flush();
    await fixture.whenStable();
  }

  const board = () =>
    fixture.debugElement.query(By.directive(BoardComponent)).componentInstance as BoardComponent;
  const button = (id: string) => el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;

  async function humanMove(from: string, to: string) {
    board().move.emit({ from, to });
    await settle();
  }

  async function engineReply(m: MoveInput | null, call?: Call) {
    engine.reply(m, call);
    await settle();
  }

  async function click(id: string) {
    button(id).click();
    await settle();
  }

  async function pickDifficulty(label: string) {
    el.querySelector<HTMLInputElement>(
      `[data-testid="difficulty"] input[aria-label="${label}"]`,
    )!.click();
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    engine = new FakeEngine();
    confirmAnswer = true;
    openConfirm = vi.fn(() => ({ afterClosed: () => of(confirmAnswer) }));
    played = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: StockfishService, useValue: engine },
        { provide: KinConfirmDialog, useValue: { openConfirm } },
        { provide: SoundService, useValue: { play: (c: string) => played.push(c) } },
        { provide: COMPUTER_REPLY_DELAY_MS, useValue: 0 },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
    timeoutsFaked = false;
    localStorage.clear();
  });

  it('asks the engine for a reply after your move and plays it', async () => {
    await create();
    expect(board().fen()).toBe(START);
    expect(board().interactive()).toEqual(['w']);

    await humanMove('e2', 'e4');
    expect(engine.bestMove).toHaveBeenCalledWith(AFTER_E4, 'easy');
    expect(board().interactive()).toEqual([]);

    await engineReply({ from: 'e7', to: 'e5' });
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
    expect(board().lastMove()).toMatchObject({ from: 'e7', to: 'e5' });
    expect(board().interactive()).toEqual(['w']);
    expect(el.querySelector('chess-move-list')?.textContent).toContain('e5');
    expect(played).toEqual(['move-white', 'move-black']);
  });

  it('holds an instant reply back briefly, and still drops it on Undo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    timeoutsFaked = true;
    TestBed.overrideProvider(COMPUTER_REPLY_DELAY_MS, { useValue: 60 });
    await create();
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });
    await vi.advanceTimersByTimeAsync(59);
    await settle();
    expect(board().fen()).toBe(AFTER_E4);
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).toContain('thinking…');
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');

    await humanMove('g1', 'f3');
    await engineReply({ from: 'b8', to: 'c6' });
    await click('undo'); // during the hold-back
    await vi.advanceTimersByTimeAsync(100);
    await settle();
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
    expect(board().fen().split(' ')[1]).toBe('w');
  });

  it('shows "thinking…" on the computer card while the engine searches', async () => {
    await create();
    await humanMove('e2', 'e4');
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).toContain('thinking…');
    await engineReply({ from: 'e7', to: 'e5' });
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).not.toContain(
      'thinking',
    );
  });

  it('Undo while thinking cancels the search and never applies the late reply', async () => {
    await create();
    await humanMove('e2', 'e4');
    const stale = engine.calls[0];

    await click('undo');
    expect(engine.cancel).toHaveBeenCalled();
    expect(board().fen()).toBe(START);
    expect(board().interactive()).toEqual(['w']);

    await engineReply({ from: 'e7', to: 'e5' }, stale);
    expect(board().fen()).toBe(START);
    expect(el.querySelector('chess-move-list')?.textContent).toContain('No moves yet');
  });

  it('a late reply is not applied to a different position', async () => {
    await create();
    await humanMove('e2', 'e4');
    const stale = engine.calls[0];
    await click('undo');
    await humanMove('d2', 'd4');
    // The search for the e4 position answers late; the d4 search is still pending.
    await engineReply({ from: 'e7', to: 'e5' }, stale);
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR');
    await engineReply({ from: 'd7', to: 'd5' });
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR');
  });

  it('Undo after the reply takes back both moves', async () => {
    await create();
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });
    await humanMove('g1', 'f3');
    await engineReply({ from: 'b8', to: 'c6' });
    await click('undo');
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
    expect(engine.cancel).toHaveBeenCalled();
  });

  it('New game while thinking cancels the search and ignores the late reply', async () => {
    await create();
    await humanMove('e2', 'e4');
    const stale = engine.calls[0];

    await click('new-game');
    expect(openConfirm).toHaveBeenCalled();
    expect(engine.cancel).toHaveBeenCalled();
    expect(board().fen()).toBe(START);

    await engineReply({ from: 'e7', to: 'e5' }, stale);
    expect(board().fen()).toBe(START);
  });

  it('keeps the game when New game is not confirmed', async () => {
    await create();
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });
    confirmAnswer = false;
    await click('new-game');
    expect(board().fen()).not.toBe(START);
  });

  it('Easy hides the time picker; Hard shows 5 options defaulting to 15', async () => {
    await create();
    expect(el.querySelector('chess-time-control-picker')).toBeNull();
    expect(el.querySelector('[data-testid="time-note"]')?.textContent).toContain('20 min');
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('20:00');

    await pickDifficulty('Hard');
    expect(openConfirm).not.toHaveBeenCalled(); // no game in progress
    const picker = el.querySelector('chess-time-control-picker')!;
    expect(picker.querySelectorAll('input').length).toBe(5);
    expect(picker.querySelector('.kin-button-toggle--selected')?.textContent).toContain('15');
    expect(el.querySelector('[data-testid="time-note"]')).toBeNull();
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('15:00');
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).toContain('Pip (Hard)');
  });

  it('changing difficulty mid-game asks first, then starts a new game', async () => {
    await create();
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });

    confirmAnswer = false;
    await pickDifficulty('Expert');
    expect(board().fen()).not.toBe(START);
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).toContain('Pip (Easy)');

    confirmAnswer = true;
    await pickDifficulty('Expert');
    expect(board().fen()).toBe(START);
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).toContain(
      'Pip (Expert)',
    );
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('10:00');
  });

  it('changing the time mid-game asks first and cancels a pending search', async () => {
    await create();
    await pickDifficulty('Hard');
    await humanMove('e2', 'e4');
    const stale = engine.calls[0];
    el.querySelector<HTMLInputElement>(
      'chess-time-control-picker input[aria-label="5 minutes each"]',
    )!.click();
    await settle();
    expect(openConfirm).toHaveBeenCalled();
    expect(engine.cancel).toHaveBeenCalled();
    expect(board().fen()).toBe(START);
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('5:00');
    await engineReply({ from: 'e7', to: 'e5' }, stale);
    expect(board().fen()).toBe(START);
  });

  it('runs only your clock, from your first move, paused while the engine thinks', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    vi.advanceTimersByTime(5_000);
    await settle();
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('20:00');

    await humanMove('e2', 'e4');
    vi.advanceTimersByTime(5_000); // engine thinking: your clock is paused
    await settle();
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('20:00');

    await engineReply({ from: 'e7', to: 'e5' });
    vi.advanceTimersByTime(3_000);
    await settle();
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('19:57');
    expect(el.querySelectorAll('[role="timer"]').length).toBe(1);
  });

  it('flag ends the game with a timeout loss and records it', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });
    played = [];

    vi.advanceTimersByTime(20 * 60_000 + 200);
    await settle();
    expect(el.textContent).toContain('Out of time');
    expect(el.textContent).toContain('You lost');
    expect(TestBed.inject(StatsService).stats()['computer-easy']).toEqual({
      wins: 0,
      losses: 1,
      draws: 0,
    });
    expect(played).toEqual(['lowtime', 'lose']); // the low-time beep at 20 s, then the loss
    expect(board().interactive()).toEqual([]);
  });

  it('Resign asks first, then records a loss', async () => {
    await create();
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });
    await click('resign');
    expect(openConfirm).toHaveBeenCalled();
    expect(el.textContent).toContain('You resigned');
    expect(TestBed.inject(StatsService).stats()['computer-easy'].losses).toBe(1);
  });

  it('a checkmate win plays the win sound, records it, and waits for the player', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    timeoutsFaked = true;
    await create();
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });
    await humanMove('f1', 'c4');
    await engineReply({ from: 'b8', to: 'c6' });
    await humanMove('d1', 'h5');
    await engineReply({ from: 'g8', to: 'f6' });
    played = [];
    await humanMove('h5', 'f7');

    expect(engine.bestMove).toHaveBeenCalledTimes(3);
    expect(played).toEqual(['win']);
    expect(board().matedSquare()).toBe('e8');
    expect(el.querySelector('[data-square="e8"] chess-broken-king')).not.toBeNull();
    const card = el.querySelector('chess-result-card')!;
    expect(card.textContent).toContain('You won!');
    expect(card.textContent).toContain('Checkmate');
    expect(el.querySelectorAll('chess-confetti .piece').length).toBeGreaterThan(0);
    expect(TestBed.inject(StatsService).stats()['computer-easy'].wins).toBe(1);
    expect(button('undo').disabled).toBe(true);

    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(played).toEqual(['win', 'shatter']); // the king has broken by now
    expect(board().fen()).not.toBe(START);

    expect(el.querySelectorAll('[data-testid="new-game"]').length).toBe(1);
    await click('new-game');
    expect(openConfirm).not.toHaveBeenCalled();
    expect(board().fen()).toBe(START);
    expect(el.querySelector('chess-broken-king')).toBeNull();
    expect(el.querySelector('chess-result-card')).toBeNull();
    expect(board().interactive()).toEqual(['w']);
  });

  it('engine error shows an alert whose Retry re-requests the move', async () => {
    await create();
    await humanMove('e2', 'e4');
    engine.fail();
    await settle();
    expect(el.querySelector('kin-alert')?.textContent).toContain(
      "Couldn't load the computer player",
    );

    await click('retry');
    expect(engine.retry).toHaveBeenCalled();
    expect(engine.bestMove).toHaveBeenCalledTimes(2);
    expect(engine.bestMove).toHaveBeenLastCalledWith(AFTER_E4, 'easy');
    expect(el.querySelector('kin-alert')).toBeNull();
  });

  it('ignores the null a cancelled search resolves with (as the real service does)', async () => {
    engine.cancel.mockImplementation(() => {
      engine.status.set('ready');
      engine.calls.at(-1)!.resolve(null);
    });
    await create();
    await humanMove('e2', 'e4');
    await click('undo');
    expect(engine.cancel).toHaveBeenCalled();
    expect(board().fen()).toBe(START);
    expect(board().interactive()).toEqual(['w']);
    expect(el.querySelector('kin-alert')).toBeNull();

    await humanMove('d2', 'd4');
    await engineReply({ from: 'd7', to: 'd5' });
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR');
  });

  it('a search that rejects without an engine error still offers Retry', async () => {
    await create();
    await humanMove('e2', 'e4');
    engine.status.set('idle');
    engine.calls[0].reject(new Error('worker hiccup'));
    await settle();
    expect(engine.status()).toBe('idle');
    expect(el.querySelector('kin-alert')?.textContent).toContain(
      "Couldn't load the computer player",
    );
    expect(button('retry')).not.toBeNull();

    await click('retry');
    expect(engine.bestMove).toHaveBeenCalledTimes(2);
    expect(engine.bestMove).toHaveBeenLastCalledWith(AFTER_E4, 'easy');
    expect(el.querySelector('kin-alert')).toBeNull();
    await engineReply({ from: 'e7', to: 'e5' });
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
  });

  it('a search that throws, or answers no move, also offers Retry; Undo clears it', async () => {
    await create();
    engine.bestMove.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    await humanMove('e2', 'e4');
    expect(el.querySelector('kin-alert')).not.toBeNull();
    await click('undo');
    expect(el.querySelector('kin-alert')).toBeNull();

    await humanMove('e2', 'e4');
    await engineReply(null); // not cancelled by us
    expect(el.querySelector('kin-alert')).not.toBeNull();
    await click('new-game');
    expect(el.querySelector('kin-alert')).toBeNull();
    expect(board().fen()).toBe(START);
  });

  it('saves the game and restores it with the clock paused', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    await pickDifficulty('Hard');
    await humanMove('e2', 'e4');
    await engineReply({ from: 'e7', to: 'e5' });
    vi.advanceTimersByTime(4_000);
    fixture.destroy();

    const saved = JSON.parse(localStorage.getItem(COMPUTER_STORAGE_KEY)!);
    expect(saved).toMatchObject({ difficulty: 'hard', minutes: 15, humanColor: 'w' });
    expect(saved.game.moves).toEqual([
      { from: 'e2', to: 'e4' },
      { from: 'e7', to: 'e5' },
    ]);
    expect(saved.clock.w).toBe(15 * 60_000 - 4_000);

    await create();
    expect(board().fen().split(' ')[0]).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).toContain('Pip (Hard)');
    vi.advanceTimersByTime(10_000);
    await settle();
    expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('14:56');
  });

  it('re-asks the engine when restored on its turn', async () => {
    await create({
      difficulty: 'expert',
      minutes: 10,
      humanColor: 'w',
      game: { moves: [{ from: 'e2', to: 'e4' }] },
      clock: { w: 600_000, b: 600_000 },
    });
    expect(engine.bestMove).toHaveBeenCalledWith(AFTER_E4, 'expert');
  });

  it('starts fresh from corrupt storage', async () => {
    await create('{"difficulty":"hard","clock":');
    expect(board().fen()).toBe(START);
    expect(el.querySelector('[data-testid="computer-card"]')?.textContent).toContain('Pip (Easy)');
  });

  it('flips the board', async () => {
    await create();
    await click('flip');
    expect(board().orientation()).toBe('b');
  });

  describe('the review', () => {
    const CLOCK = { w: 600_000, b: 600_000 };
    const finished = (moves = MISSED) => ({
      difficulty: 'hard',
      minutes: 10,
      humanColor: 'w',
      game: { moves: mvs(moves) },
      clock: CLOCK,
      result: { winner: 'b', reason: 'resigned' },
    });
    const past = () => JSON.parse(localStorage.getItem(PAST_GAMES_KEY) ?? '[]');
    const review = () => el.querySelector('chess-review');
    const press = async (label: string) => {
      [...el.querySelectorAll<HTMLButtonElement>('chess-review button')]
        .find((b) => b.textContent?.includes(label))!
        .click();
      await settle();
    };
    const words = () => el.querySelector('[data-testid="words"]')!.textContent;
    /** A past game to look at while another one is on the board. */
    const savePast = () => {
      const { difficulty, game, result } = finished();
      localStorage.setItem(
        PAST_GAMES_KEY,
        JSON.stringify([{ difficulty, game, result, playedAt: null }]),
      );
    };
    const openPast = async () => {
      await click('past-games');
      [...document.querySelectorAll<HTMLButtonElement>('chess-past-games-dialog li button')]
        .at(-1)!
        .click();
      await settle();
      await vi.waitFor(() => expect(review()).not.toBeNull());
    };

    it('opens from the result, hides the modes, and comes back to the result', async () => {
      await create(finished());
      expect(el.querySelector('chess-result-card')).not.toBeNull();
      await click('review');
      expect(review()).not.toBeNull();
      expect(el.querySelector('chess-result-card')).toBeNull();
      expect(TestBed.inject(FocusMode).on()).toBe(true);
      expect(words()).toContain('One moment to look at');

      await click('close-review');
      expect(openConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Leave the review?',
          cancelButtonConfig: { text: 'Keep reviewing' },
        }),
      );
      expect(review()).toBeNull();
      expect(TestBed.inject(FocusMode).on()).toBe(false);
      expect(el.querySelector('chess-result-card')).not.toBeNull();

      // Opened again, it is still there.
      const asked = engine.analyse.mock.calls.length;
      await click('review');
      expect(words()).toContain('One moment to look at');
      expect(engine.analyse).toHaveBeenCalledTimes(asked);
    });

    it('staying changes nothing, whichever way out was pressed', async () => {
      await create(finished());
      await click('review');
      await press('Start');
      confirmAnswer = false;
      for (const leave of [
        () => click('close-review'),
        () => window.dispatchEvent(new PopStateEvent('popstate')),
      ]) {
        openConfirm.mockClear();
        await leave();
        await settle();
        expect(openConfirm).toHaveBeenCalledTimes(1);
        expect(words()).toContain('Missed chance · move 4');
      }
    });

    it("the browser's Back asks first, once, and then leaves the review", async () => {
      await create(finished());
      await click('review');
      let answer!: (leave: boolean) => void;
      openConfirm.mockImplementation(() => ({
        afterClosed: () =>
          new Observable<boolean>((o) => {
            answer = (leave) => (o.next(leave), o.complete());
          }),
      }));
      history.back();
      await vi.waitFor(() => expect(openConfirm).toHaveBeenCalledTimes(1));
      window.dispatchEvent(new PopStateEvent('popstate')); // impatient
      await settle();
      expect(openConfirm).toHaveBeenCalledTimes(1);
      expect(review()).not.toBeNull();
      answer(true);
      await settle();
      expect(review()).toBeNull();
    });

    it('goes on to a new game', async () => {
      await create(finished());
      await click('review');
      await press('New game');
      expect(review()).toBeNull();
      expect(board().fen()).toBe(START);
      await humanMove('e2', 'e4');
      expect(engine.bestMove).toHaveBeenCalledWith(AFTER_E4, 'hard');
    });

    it('a failed engine is left without asking, and the next game gets a new one', async () => {
      await create(finished());
      engine.analyse.mockImplementationOnce(() => {
        engine.status.set('error');
        return Promise.reject(new Error('boom'));
      });
      await click('review');
      expect(words()).toContain("Couldn't review this game");
      await press('Close');
      expect(openConfirm).not.toHaveBeenCalled();
      expect(engine.retry).toHaveBeenCalled();
      expect(el.querySelector('kin-alert')).toBeNull();
    });

    it('a game in progress waits behind it with its clock', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      savePast();
      await create();
      await humanMove('e2', 'e4');
      await engineReply({ from: 'e7', to: 'e5' });
      const fen = board().fen();
      await openPast();
      expect(review()!.textContent).not.toContain('New game'); // it would lose the game
      vi.advanceTimersByTime(60_000);
      await settle();
      await press('Back to game');
      expect(board().fen()).toBe(fen);
      expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('20:00');
      vi.advanceTimersByTime(3_000); // and it runs again
      await settle();
      expect(el.querySelector('[data-testid="human-card"]')?.textContent).toContain('19:57');
    });

    it('Pip is asked again after it, and a late reply is dropped', async () => {
      savePast();
      await create();
      await humanMove('e2', 'e4');
      await openPast();
      await engineReply({ from: 'e7', to: 'e5' }); // too late
      await click('close-review');
      expect(board().fen()).toBe(AFTER_E4);
      expect(engine.bestMove).toHaveBeenCalledTimes(2);
      await engineReply({ from: 'e7', to: 'e5' });
      expect(board().interactive()).toEqual(['w']);
    });

    it('stops while a phone hides the page, and goes on after it', async () => {
      TestBed.overrideProvider(DeviceService, { useValue: { isMobileOrTablet: true } });
      engine.judge = null;
      await create(finished());
      await click('review');
      expect(engine.analyse).toHaveBeenCalledTimes(1);
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(engine.cancel).toHaveBeenCalled();
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(engine.analyse).toHaveBeenCalledTimes(2);
      hidden.mockRestore();
    });

    it('uses the sounds of the page', async () => {
      await create(finished());
      await click('review');
      await press('Start');
      played = [];
      (
        fixture.debugElement.query(By.directive(ReviewViewComponent))
          .componentInstance as ReviewViewComponent
      )
        .session()
        .tryMove({ from: 'h5', to: 'f7' });
      expect(played).toEqual(['capture', 'correct']);
    });

    it('keeps a game that ends, and not one that was dropped', async () => {
      await create();
      await humanMove('e2', 'e4');
      await engineReply({ from: 'e7', to: 'e5' });
      await click('new-game');
      expect(past()).toEqual([]);
      await humanMove('d2', 'd4');
      await click('resign');
      expect(past().length).toBe(1);
      expect(past()[0]).toMatchObject({
        difficulty: 'easy',
        result: { winner: 'b', reason: 'resigned' },
        game: { moves: [{ from: 'd2', to: 'd4' }] },
      });
      expect(Date.parse(past()[0].playedAt)).not.toBeNaN();
      fixture.destroy();
      await create(); // a reload doesn't keep it twice
      expect(past().length).toBe(1);
    });

    it('takes in a finished game from before past games were kept', async () => {
      await create(finished());
      expect(past()).toMatchObject([{ difficulty: 'hard', playedAt: null }]);
    });

    it('a mistake counts for what the engine says', async () => {
      engine.judge = () => [lineOf('e2e4')];
      await create(finished('e2e4'));
      await click('review');
      expect(words()).toContain('No mistakes to show');
    });
  });
});
