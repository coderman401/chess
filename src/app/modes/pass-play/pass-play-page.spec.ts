import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { KinConfirmDialog } from '@thehoperitual/ui/confirm-dialog';
import { of } from 'rxjs';
import { BoardComponent } from '../../board/board';
import { SoundService } from '../../shared/sound.service';
import { StatsService } from '../../shared/stats.service';
import { PASSPLAY_STORAGE_KEY } from './pass-play-game';
import { PassPlayPage } from './pass-play-page';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('PassPlayPage', () => {
  let confirmAnswer: boolean;
  let openConfirm: ReturnType<typeof vi.fn>;
  let played: string[];
  let fixture: ComponentFixture<PassPlayPage>;
  let el: HTMLElement;

  async function create(saved?: unknown) {
    if (saved !== undefined) {
      localStorage.setItem(
        PASSPLAY_STORAGE_KEY,
        typeof saved === 'string' ? saved : JSON.stringify(saved),
      );
    }
    fixture = TestBed.createComponent(PassPlayPage);
    el = fixture.nativeElement as HTMLElement;
    await settle();
  }

  async function settle() {
    await flush();
    await fixture.whenStable();
  }

  /** Like a reload: the page goes away (saving) and comes back with the same storage. */
  async function reload() {
    fixture.destroy();
    await create();
  }

  const boardDe = () => fixture.debugElement.query(By.directive(BoardComponent));
  const board = () => boardDe().componentInstance as BoardComponent;
  const button = (id: string) => el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
  const card = (c: 'white' | 'black') =>
    el.querySelector<HTMLElement>(`[data-testid="${c}-card"]`)!;
  const timers = () => [...el.querySelectorAll('[role="timer"]')].map((t) => t.textContent?.trim());

  async function click(id: string) {
    button(id).click();
    await settle();
  }

  async function pickTime(label: string) {
    el.querySelector<HTMLInputElement>(
      `chess-time-control-picker input[aria-label="${label}"]`,
    )!.click();
    await settle();
  }

  async function start(label = '5 minutes each') {
    await pickTime(label);
    await click('start');
  }

  async function move(from: string, to: string) {
    board().move.emit({ from, to });
    await settle();
  }

  /** Advances fake time and lets the 100 ms tick render it. */
  async function wait(ms: number) {
    vi.advanceTimersByTime(ms);
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    confirmAnswer = true;
    openConfirm = vi.fn(() => ({ afterClosed: () => of(confirmAnswer) }));
    played = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: KinConfirmDialog, useValue: { openConfirm } },
        { provide: SoundService, useValue: { play: (c: string) => played.push(c) } },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('starts on the setup card with Free time and the five clock options', async () => {
    await create();
    expect(boardDe()).toBeNull();
    const labels = [...el.querySelectorAll('chess-time-control-picker input')].map((i) =>
      i.getAttribute('aria-label'),
    );
    expect(labels).toEqual([
      'Free time, no clock',
      '3 minutes each',
      '5 minutes each',
      '10 minutes each',
      '15 minutes each',
      '30 minutes each',
    ]);
    expect(button('start')).not.toBeNull();
  });

  it('choosing 5 min shows two 5:00 clocks on a fixed board with the top side rotated', async () => {
    await create();
    await start('5 minutes each');
    expect(board().fen()).toBe(START);
    expect(board().orientation()).toBe('w');
    expect(board().rotateTop()).toBe(true);
    expect(board().interactive()).toEqual(['w']);
    expect(timers()).toEqual(['5:00', '5:00']);
    expect(card('white').textContent).toContain('5:00');
    expect(card('black').textContent).toContain('5:00');
  });

  it('free time shows no clocks', async () => {
    await create();
    await start('Free time, no clock');
    expect(board().fen()).toBe(START);
    expect(timers()).toEqual([]);
  });

  it('lets each side move in turn, and the clock starts on White’s first move', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    await start('5 minutes each');
    await wait(5_000);
    expect(timers()).toEqual(['5:00', '5:00']); // nothing runs before White's first move

    await move('e2', 'e4');
    expect(board().fen().split(' ')[0]).toBe(AFTER_E4);
    expect(board().interactive()).toEqual(['b']);
    await wait(3_000);
    expect(card('black').textContent).toContain('4:57');
    expect(card('white').textContent).toContain('5:00');

    await move('e7', 'e5');
    expect(board().interactive()).toEqual(['w']);
    await wait(2_000);
    expect(card('white').textContent).toContain('4:58');
    expect(card('black').textContent).toContain('4:57');
    expect(el.querySelector('chess-move-list')?.textContent).toContain('e5');
    expect(played).toEqual(['move-white', 'move-black']);
  });

  it('Undo takes back one half-move and keeps the clocks as they were', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    await start('5 minutes each');
    expect(button('undo').disabled).toBe(true);
    await move('e2', 'e4');
    await move('e7', 'e5');
    await wait(1_000);

    await click('undo');
    expect(board().fen().split(' ')[0]).toBe(AFTER_E4);
    expect(board().interactive()).toEqual(['b']);
    await wait(2_000); // Black is to move again, so Black's clock runs
    expect(card('black').textContent).toContain('4:58');
    expect(card('white').textContent).toContain('4:59');

    await click('undo');
    expect(board().fen()).toBe(START);
    expect(button('undo').disabled).toBe(true);
    await wait(5_000); // back at the start, nothing runs
    expect(card('black').textContent).toContain('4:58');
    expect(card('white').textContent).toContain('4:59');
  });

  it('restores the game after a reload with the clock paused until the next move', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    await start('5 minutes each');
    await move('e2', 'e4');
    await wait(4_000);
    await move('e7', 'e5');

    await reload();
    const saved = JSON.parse(localStorage.getItem(PASSPLAY_STORAGE_KEY)!);
    expect(saved).toMatchObject({ minutes: 5, clock: { w: 300_000, b: 296_000 } });
    expect(board().fen().split(' ')[0]).toBe(AFTER_E4_E5);
    expect(board().interactive()).toEqual(['w']);
    await wait(10_000);
    expect(card('white').textContent).toContain('5:00'); // paused while the page was away

    await move('g1', 'f3');
    await wait(3_000);
    expect(card('black').textContent).toContain('4:53');
    expect(card('white').textContent).toContain('5:00');
  });

  it('restores a free-time game without clocks', async () => {
    await create();
    await start('Free time, no clock');
    await move('d2', 'd4');
    await reload();
    expect(board().fen().split(' ')[1]).toBe('b');
    expect(timers()).toEqual([]);
  });

  it('starts on the setup card when storage is corrupt', async () => {
    await create('{"minutes":5,"game":');
    expect(boardDe()).toBeNull();
    expect(button('start')).not.toBeNull();
  });

  it('Flip swaps which side is at the bottom and which card is on top', async () => {
    await create();
    await start();
    expect(card('black').classList).toContain('top');
    await click('flip');
    expect(board().orientation()).toBe('b');
    expect(board().rotateTop()).toBe(true);
    expect(card('white').classList).toContain('top');
    expect(card('black').classList).not.toContain('top');
  });

  it('the side to move resigns after a confirm naming it', async () => {
    await create();
    await start();
    expect(button('resign').disabled).toBe(true);
    await move('e2', 'e4');

    confirmAnswer = false;
    await click('resign');
    expect(openConfirm.mock.calls[0][0].title).toBe('Black resigns?');
    expect(board().interactive()).toEqual(['b']);

    confirmAnswer = true;
    played = [];
    await click('resign');
    expect(el.textContent).toContain('White wins');
    expect(el.textContent).toContain('Black resigned');
    expect(TestBed.inject(StatsService).stats().passPlay).toEqual({ white: 1, black: 0, draws: 0 });
    expect(played).toEqual(['win']);
    expect(el.querySelectorAll('chess-confetti .piece').length).toBeGreaterThan(0);
    expect(board().interactive()).toEqual([]);
    expect(button('undo').disabled).toBe(true);
  });

  it('a king in check stays whole when its player resigns', async () => {
    await create();
    await start('Free time, no clock');
    await move('e2', 'e4');
    await move('f7', 'f6');
    await move('d1', 'h5');
    expect(board().checkSquare()).toBe('e8');
    await click('resign');
    expect(el.textContent).toContain('Black resigned');
    expect(board().matedSquare()).toBeNull();
    expect(el.querySelector('chess-broken-king')).toBeNull();
  });

  it('a flag hands the win to the other side, with the low-time warning first', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    await start('3 minutes each');
    await move('e2', 'e4');
    await move('e7', 'e5');
    played = [];

    await wait(3 * 60_000 + 200);
    expect(el.textContent).toContain('Black wins');
    expect(el.textContent).toContain('Out of time');
    expect(played).toEqual(['lowtime', 'win']);
    expect(TestBed.inject(StatsService).stats().passPlay.black).toBe(1);
    expect(board().interactive()).toEqual([]);
  });

  it('records a checkmate once, and a finished game reloads finished without recording again', async () => {
    await create();
    await start('Free time, no clock');
    await move('f2', 'f3');
    await move('e7', 'e5');
    await move('g2', 'g4');
    await move('d8', 'h4');
    expect(el.textContent).toContain('Black wins');
    expect(el.textContent).toContain('Checkmate');
    expect(played.at(-1)).toBe('win');
    expect(el.querySelector('[data-square="e1"] chess-broken-king.breaking')).not.toBeNull();
    const stats = TestBed.inject(StatsService);
    expect(stats.stats().passPlay).toEqual({ white: 0, black: 1, draws: 0 });

    await reload();
    expect(el.textContent).toContain('Black wins');
    expect(board().interactive()).toEqual([]);
    expect(stats.stats().passPlay).toEqual({ white: 0, black: 1, draws: 0 });
    // still in pieces, but it doesn't break again
    expect(el.querySelector('[data-square="e1"] chess-broken-king')).not.toBeNull();
    expect(el.querySelector('chess-broken-king.breaking')).toBeNull();
  });

  it('New game asks during a game, then returns to the setup card', async () => {
    await create();
    await start();
    await move('e2', 'e4');

    confirmAnswer = false;
    await click('new-game');
    expect(openConfirm).toHaveBeenCalledTimes(1);
    expect(board().fen().split(' ')[0]).toBe(AFTER_E4);

    confirmAnswer = true;
    await click('new-game');
    expect(boardDe()).toBeNull();
    expect(button('start')).not.toBeNull();
    expect(localStorage.getItem(PASSPLAY_STORAGE_KEY)).toBeNull();

    await reload(); // nothing in progress: still the setup card
    expect(boardDe()).toBeNull();
  });

  describe('after the result toast clears', () => {
    /** Ends a game by resignation with timers faked, so the toast's 3 s can be stepped through. */
    async function resignFaked() {
      await create();
      await start();
      await move('e2', 'e4');
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      button('resign').click();
      await vi.advanceTimersByTimeAsync(0);
      await fixture.whenStable();
      openConfirm.mockClear();
    }
    async function advance(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      await fixture.whenStable();
    }
    const toast = () => el.querySelector('chess-result-toast .toast');

    it('shows no action, clears after 3 s and then asks about a new game', async () => {
      await resignFaked();
      expect(toast()?.textContent).toContain('wins');
      expect(el.querySelector('chess-result-toast button')).toBeNull();
      await advance(2_900);
      expect(toast()).not.toBeNull();
      expect(openConfirm).not.toHaveBeenCalled();
      await advance(200);
      expect(toast()).toBeNull();
      expect(openConfirm).toHaveBeenCalledTimes(1);
      expect(openConfirm.mock.calls[0][0].title).toBe('Play a new game?');
      // Accepting goes straight to the setup card, without a second confirm.
      expect(boardDe()).toBeNull();
      expect(button('start')).not.toBeNull();
    });

    it('keeps the finished board when the popup is declined', async () => {
      await resignFaked();
      confirmAnswer = false; // the resign went through; now decline the new-game popup
      await advance(3_100);
      expect(openConfirm).toHaveBeenCalledTimes(1);
      expect(boardDe()).not.toBeNull();
      expect(el.textContent).toContain('wins');
      expect(board().interactive()).toEqual([]);
      expect(button('new-game')).not.toBeNull(); // still reachable from the controls
    });

    it('does not ask if a new game was started before the toast cleared', async () => {
      await resignFaked();
      await advance(1_000);
      button('new-game').click();
      await advance(0);
      openConfirm.mockClear();
      await advance(5_000);
      expect(openConfirm).not.toHaveBeenCalled();
    });
  });
});
