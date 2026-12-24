import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { KinConfirmDialog } from '@thehoperitual/ui/confirm-dialog';
import { KinToastService } from '@thehoperitual/ui/toast';
import { of, Subject } from 'rxjs';
import { BoardComponent } from '../../board/board';
import { Color, MoveInput } from '../../chess/types';
import { SoundService } from '../../shared/sound.service';
import { Ack, Connection, PublicPlayer, PublicRoomState } from './online.models';
import { OnlinePage } from './online-page';
import { SocketService } from './socket.service';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const flush = () => new Promise((r) => setTimeout(r, 0));

const player = (name: string, over: Partial<PublicPlayer> = {}): PublicPlayer => ({
  name,
  connected: true,
  awaySince: null,
  score: 0,
  ...over,
});

const state = (over: Partial<PublicRoomState> = {}): PublicRoomState => ({
  id: 'ABC234',
  gameNumber: 1,
  timeControlMinutes: 5,
  fen: START,
  moves: [],
  turn: 'w',
  status: 'playing',
  result: null,
  clocks: { w: 300000, b: 300000 },
  clockRunning: false,
  serverNow: Date.now(),
  turnStartedAt: Date.now(),
  players: { w: player('Ann'), b: player('Bob') },
  draws: 0,
  drawOffer: null,
  rematch: { w: false, b: false },
  closed: false,
  closedReason: null,
  ...over,
});

type Reply = Ack<object>;

/** A SocketService stand-in whose signals the test drives; every action records its call. */
class FakeSocketService {
  readonly connection = signal<Connection>('connected');
  readonly room = signal<PublicRoomState | null>(null);
  readonly you = signal<Color | null>(null);
  readonly serverOffset = signal(0);
  readonly saved = signal(false);
  /** The next reply for each action; default ok. */
  replies: Record<string, Reply[]> = {};

  get hasSavedSession(): boolean {
    return this.saved();
  }

  connect = vi.fn();
  createGame = vi.fn((_name: string, _minutes: number | null) => this.reply('createGame'));
  joinGame = vi.fn((_name: string, _code: string) => this.reply('joinGame'));
  move = vi.fn((_m: MoveInput) => this.reply('move'));
  offerDraw = vi.fn(() => this.reply('offerDraw'));
  respondDraw = vi.fn((_accept: boolean) => this.reply('respondDraw'));
  resign = vi.fn(() => this.reply('resign'));
  rematch = vi.fn(() => this.reply('rematch'));
  claimTimeout = vi.fn(() => this.reply('claimTimeout'));
  claimAbandon = vi.fn(() => this.reply('claimAbandon'));
  leave = vi.fn(async () => {
    const r: Reply = this.replies['leave']?.shift() ?? { ok: true };
    if (r.ok) {
      this.room.set(null);
      this.you.set(null);
      this.saved.set(false);
    }
    return r;
  });

  clockMs(color: Color, nowMs: number = Date.now()): number | null {
    const r = this.room();
    if (!r?.clocks) return null;
    let ms = r.clocks[color];
    if (r.clockRunning && r.turn === color) ms -= nowMs + this.serverOffset() - r.serverNow;
    return Math.max(0, ms);
  }

  /** Seats us in `st` as `you`. */
  enter(st: PublicRoomState, you: Color = 'w') {
    this.room.set(st);
    this.you.set(you);
    this.saved.set(true);
  }

  private reply(action: string): Promise<any> {
    return Promise.resolve(this.replies[action]?.shift() ?? { ok: true });
  }
}

describe('OnlinePage', () => {
  let sock: FakeSocketService;
  let played: string[];
  let toasts: string[];
  let confirmAnswer: boolean;
  let openConfirm: ReturnType<typeof vi.fn>;
  let query: Record<string, string>;
  let fixture: ComponentFixture<OnlinePage>;
  let el: HTMLElement;

  async function create() {
    fixture = TestBed.createComponent(OnlinePage);
    el = fixture.nativeElement as HTMLElement;
    await settle();
  }

  async function settle() {
    await flush();
    await fixture.whenStable();
  }

  async function wait(ms: number) {
    vi.advanceTimersByTime(ms);
    await settle();
  }

  const boardDe = () => fixture.debugElement.query(By.directive(BoardComponent));
  const board = () => boardDe().componentInstance as BoardComponent;
  const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
    el.querySelector<T>(`[data-testid="${id}"]`);

  async function click(id: string) {
    byId<HTMLButtonElement>(id)!.click();
    await settle();
  }

  async function type(id: string, value: string) {
    const input = el.querySelector<HTMLInputElement>(`[data-testid="${id}"] input`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  async function set(st: Partial<PublicRoomState>) {
    sock.room.update((r) => ({ ...r!, serverNow: Date.now(), ...st }));
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    sock = new FakeSocketService();
    played = [];
    toasts = [];
    confirmAnswer = true;
    openConfirm = vi.fn(() => ({ afterClosed: () => of(confirmAnswer), close: vi.fn() }));
    query = {};
    TestBed.configureTestingModule({
      providers: [
        { provide: SocketService, useValue: sock },
        { provide: KinConfirmDialog, useValue: { openConfirm } },
        { provide: SoundService, useValue: { play: (c: string) => played.push(c) } },
        {
          provide: KinToastService,
          useValue: { show: (m: string) => toasts.push(m), error: (m: string) => toasts.push(m) },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(query);
              },
            },
          },
        },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
    localStorage.clear();
  });

  // ---- lobby -------------------------------------------------------------------------------

  it('connects and creates a game with the chosen minutes, remembering the name', async () => {
    await create();
    expect(sock.connect).toHaveBeenCalled();
    expect(boardDe()).toBeNull();
    await type('create-name', 'Ann');
    el.querySelector<HTMLInputElement>(
      '[data-testid="create-card"] chess-time-control-picker input[aria-label="5 minutes each"]',
    )!.click();
    await settle();
    await click('create');
    expect(sock.createGame).toHaveBeenCalledWith('Ann', 5);
    expect(localStorage.getItem('chess.name')).toBe('Ann');
  });

  it('offers Free time and 3/5/10/15/30 when starting a game', async () => {
    await create();
    const labels = [
      ...el.querySelectorAll('[data-testid="create-card"] chess-time-control-picker input'),
    ].map((i) => i.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Free time, no clock',
      '3 minutes each',
      '5 minutes each',
      '10 minutes each',
      '15 minutes each',
      '30 minutes each',
    ]);
  });

  it('pre-fills the remembered name and joins a friend with name + code', async () => {
    localStorage.setItem('chess.name', 'Bob');
    await create();
    const name = el.querySelector<HTMLInputElement>('[data-testid="join-name"] input')!;
    expect(name.value).toBe('Bob');
    await type('join-code', ' abc234 ');
    await click('join');
    expect(sock.joinGame).toHaveBeenCalledWith('Bob', 'ABC234');
  });

  it('an invite link pre-fills the code and shows only the join path (no settings)', async () => {
    query = { room: 'xyz789' };
    await create();
    expect(byId('create-card')).toBeNull();
    expect(el.querySelector('chess-time-control-picker')).toBeNull();
    const code = el.querySelector<HTMLInputElement>('[data-testid="join-code"] input')!;
    expect(code.value).toBe('XYZ789');
    await type('join-name', 'Bob');
    await click('join');
    expect(sock.joinGame).toHaveBeenCalledWith('Bob', 'XYZ789');
  });

  it('shows a failed join inline', async () => {
    sock.replies['joinGame'] = [
      { ok: false, code: 'ROOM_FULL', error: 'Sorry, this room is full.' },
    ];
    await create();
    await type('join-name', 'Bob');
    await type('join-code', 'ABC234');
    await click('join');
    expect(byId('lobby-error')?.textContent).toContain('Sorry, this room is full.');
  });

  // ---- invite ------------------------------------------------------------------------------

  it('shows the invite card until the friend takes the second seat, then the board', async () => {
    await create();
    sock.enter(state({ status: 'waiting', players: { w: player('Ann'), b: null } }), 'w');
    await settle();
    expect(byId('invite')).not.toBeNull();
    expect(byId('invite-code')?.textContent).toContain('ABC234');
    expect(boardDe()).toBeNull();
    await set({ status: 'playing', players: { w: player('Ann'), b: player('Bob') } });
    expect(byId('invite')).toBeNull();
    expect(boardDe()).not.toBeNull();
    expect(played).toContain('join');
  });

  it('copies the invite link and the code', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await create();
    sock.enter(state({ status: 'waiting', players: { w: player('Ann'), b: null } }), 'w');
    await settle();
    await click('copy-link');
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/online?room=ABC234`);
    await click('copy-code');
    expect(writeText).toHaveBeenLastCalledWith('ABC234');
    expect(toasts.length).toBe(2);
  });

  // ---- game --------------------------------------------------------------------------------

  it('orients the board to you and lets you move only on your turn while playing', async () => {
    await create();
    sock.enter(state(), 'b');
    await settle();
    expect(board().orientation()).toBe('b');
    expect(board().interactive()).toEqual([]);
    await set({ turn: 'b', fen: AFTER_E4, moves: [{ san: 'e4', from: 'e2', to: 'e4' }] });
    expect(board().interactive()).toEqual(['b']);
    expect(played).toContain('move-white');
    await set({ status: 'finished', result: { winner: 'w', reason: 'resigned' } });
    expect(board().interactive()).toEqual([]);
  });

  it('shows names, scores, clocks and an offline badge on the player cards', async () => {
    await create();
    sock.enter(
      state({ players: { w: player('Ann', { score: 2 }), b: player('Bob', { awaySince: 1 }) } }),
      'w',
    );
    await settle();
    const you = byId('you-card')!.textContent!;
    const opp = byId('opponent-card')!.textContent!;
    expect(you).toContain('Ann');
    expect(you).toContain('2');
    expect(you).toContain('5:00');
    expect(opp).toContain('Bob');
    expect(opp).toContain('offline');
    expect(you).not.toContain('offline');
  });

  it('shows the move at once and keeps it until the server answers; a rejection restores the server position', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    let answer!: (r: Reply) => void;
    sock.move.mockImplementationOnce(() => new Promise<Reply>((r) => (answer = r)));
    board().move.emit({ from: 'e2', to: 'e4' });
    await settle();
    expect(sock.move).toHaveBeenCalledWith({ from: 'e2', to: 'e4' });
    expect(board().fen().split(' ')[0]).toBe(AFTER_E4.split(' ')[0]);
    expect(board().interactive()).toEqual([]);
    answer({ ok: false, code: 'NOT_YOUR_TURN', error: "It's not your turn." });
    await settle();
    expect(board().fen()).toBe(START);
    expect(board().interactive()).toEqual(['w']);
    expect(toasts).toContain("It's not your turn.");
  });

  it('switches to the server position once it echoes the move', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    sock.move.mockImplementationOnce(() => new Promise<Reply>(() => undefined));
    board().move.emit({ from: 'e2', to: 'e4' });
    await settle();
    await set({ fen: AFTER_E4, turn: 'b', moves: [{ san: 'e4', from: 'e2', to: 'e4' }] });
    expect(board().fen()).toBe(AFTER_E4);
    expect(board().lastMove()).toEqual({ from: 'e2', to: 'e4', san: 'e4', color: 'w' });
  });

  it('counts down an away opponent on their turn and claims the win at 60 s', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    sock.enter(
      state({
        turn: 'b',
        fen: AFTER_E4,
        moves: [{ san: 'e4', from: 'e2', to: 'e4' }],
        players: {
          w: player('Ann'),
          b: player('Bob', { connected: false, awaySince: Date.now() }),
        },
      }),
      'w',
    );
    await settle();
    expect(byId('abandon')?.textContent).toContain('claim the win in 60s');
    await wait(59_000);
    expect(byId('abandon')?.textContent).toContain('claim the win in 1s');
    expect(sock.claimAbandon).not.toHaveBeenCalled();
    await wait(1_000);
    expect(sock.claimAbandon).toHaveBeenCalledTimes(1);
    await wait(5_000);
    expect(sock.claimAbandon).toHaveBeenCalledTimes(1);
  });

  it('retries the abandon claim after retryInMs on NOT_YET, and not at all when it is null', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    sock.replies['claimAbandon'] = [
      { ok: false, code: 'NOT_YET', error: 'x', retryInMs: 3000 },
      { ok: false, code: 'NOT_YET', error: 'x', retryInMs: null },
    ];
    await create();
    sock.enter(
      state({
        turn: 'b',
        players: { w: player('Ann'), b: player('Bob', { awaySince: Date.now() }) },
      }),
      'w',
    );
    await wait(60_100);
    expect(sock.claimAbandon).toHaveBeenCalledTimes(1);
    await wait(2_500);
    expect(sock.claimAbandon).toHaveBeenCalledTimes(1);
    await wait(600);
    expect(sock.claimAbandon).toHaveBeenCalledTimes(2);
    await wait(30_000);
    expect(sock.claimAbandon).toHaveBeenCalledTimes(2);
  });

  it('does not count down while the away opponent is waiting for your move', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    sock.enter(
      state({
        turn: 'w',
        players: { w: player('Ann'), b: player('Bob', { awaySince: Date.now() }) },
      }),
      'w',
    );
    await wait(61_000);
    expect(byId('abandon')).toBeNull();
    expect(sock.claimAbandon).not.toHaveBeenCalled();
  });

  it('claims a timeout once when a displayed clock reaches 0; no retry when retryInMs is null', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    sock.replies['claimTimeout'] = [{ ok: false, code: 'NOT_YET', error: 'x', retryInMs: null }];
    await create();
    sock.enter(state({ clockRunning: true, turn: 'b', clocks: { w: 290000, b: 2000 } }), 'w');
    await wait(1_500);
    expect(sock.claimTimeout).not.toHaveBeenCalled();
    await wait(600);
    expect(sock.claimTimeout).toHaveBeenCalledTimes(1);
    await wait(10_000);
    expect(sock.claimTimeout).toHaveBeenCalledTimes(1);
  });

  it('retries the timeout claim after retryInMs on NOT_YET', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    sock.replies['claimTimeout'] = [{ ok: false, code: 'NOT_YET', error: 'x', retryInMs: 1000 }];
    await create();
    sock.enter(state({ clockRunning: true, turn: 'w', clocks: { w: 0, b: 3000 } }), 'b');
    await wait(200);
    expect(sock.claimTimeout).toHaveBeenCalledTimes(1);
    await wait(1_100);
    expect(sock.claimTimeout).toHaveBeenCalledTimes(2);
    await wait(5_000);
    expect(sock.claimTimeout).toHaveBeenCalledTimes(2);
  });

  it('offers a draw, and answers an incoming offer with Accept / Decline', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    await click('offer-draw');
    expect(sock.offerDraw).toHaveBeenCalled();
    await set({ drawOffer: 'w' });
    expect(byId<HTMLButtonElement>('offer-draw')!.disabled).toBe(true);
    await set({ drawOffer: 'b' });
    expect(byId('draw-offer')?.textContent).toContain('Bob offers a draw');
    await click('decline-draw');
    expect(sock.respondDraw).toHaveBeenLastCalledWith(false);
    await click('accept-draw');
    expect(sock.respondDraw).toHaveBeenLastCalledWith(true);
  });

  it('resigns after a confirm', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    confirmAnswer = false;
    await click('resign');
    expect(sock.resign).not.toHaveBeenCalled();
    confirmAnswer = true;
    await click('resign');
    expect(sock.resign).toHaveBeenCalledTimes(1);
  });

  it('flips the board', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    await click('flip');
    expect(board().orientation()).toBe('b');
  });

  it('breaks the mated king, but not one whose player resigned while in check', async () => {
    const MATE = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    await create();
    sock.enter(state(), 'w');
    await settle();
    await set({
      fen: MATE,
      moves: [
        { san: 'f3', from: 'f2', to: 'f3' },
        { san: 'e5', from: 'e7', to: 'e5' },
        { san: 'g4', from: 'g2', to: 'g4' },
        { san: 'Qh4#', from: 'd8', to: 'h4' },
      ],
      status: 'finished',
      result: { winner: 'b', reason: 'checkmate' },
    });
    expect(el.querySelector('[data-square="e1"] chess-broken-king.breaking')).not.toBeNull();
    await set({ result: { winner: 'b', reason: 'resigned' } });
    expect(board().checkSquare()).toBe('e1');
    expect(el.querySelector('chess-broken-king')).toBeNull();
  });

  describe('after the game ends', () => {
    const FINISHED = { status: 'finished', result: { winner: 'w', reason: 'checkmate' } } as const;
    const toast = () => el.querySelector('chess-result-toast .toast');

    /** Enters a room with fake timers on, so the toast's 3 s can be stepped through. */
    async function enterFaked(st: PublicRoomState, you: 'w' | 'b' = 'w') {
      await create();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      sock.enter(st, you);
      await advance(0);
    }
    async function advance(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      await fixture.whenStable();
    }
    async function setFaked(st: Partial<PublicRoomState>) {
      sock.room.update((r) => ({ ...r!, serverNow: Date.now(), ...st }));
      await advance(0);
    }

    it('shows the toast with no action, then offers a rematch in a popup', async () => {
      await enterFaked(state());
      await setFaked({
        ...FINISHED,
        players: { w: player('Ann', { score: 1 }), b: player('Bob') },
      });
      expect(played).toContain('win');
      expect(toast()?.textContent).toContain('You won!');
      expect(el.querySelector('chess-result-toast button')).toBeNull();
      await advance(2_900);
      expect(openConfirm).not.toHaveBeenCalled();
      await advance(200);
      expect(toast()).toBeNull();
      expect(openConfirm).toHaveBeenCalledTimes(1);
      expect(openConfirm.mock.calls[0][0].title).toBe('Play again?');
      expect(openConfirm.mock.calls[0][0].confirmButtonConfig.text).toBe('Rematch');
      expect(sock.rematch).toHaveBeenCalledTimes(1);

      await setFaked({ rematch: { w: true, b: false } });
      expect(byId('rematch-waiting')?.textContent).toContain('Waiting for your friend…');
      expect(byId('rematch')).toBeNull();
    });

    it('mentions a rematch your friend already asked for', async () => {
      await enterFaked(state({ ...FINISHED, rematch: { w: false, b: true } }));
      expect(byId('friend-rematch')?.textContent).toContain('Bob wants a rematch');
      await advance(3_100);
      expect(openConfirm.mock.calls[0][0].message).toContain('Bob wants a rematch');
    });

    it('leaves the Rematch button in the panel when the popup is declined', async () => {
      confirmAnswer = false;
      await enterFaked(state(FINISHED));
      await advance(3_100);
      expect(openConfirm).toHaveBeenCalledTimes(1);
      expect(sock.rematch).not.toHaveBeenCalled();
      expect(boardDe()).not.toBeNull();
      byId<HTMLButtonElement>('rematch')!.click();
      await advance(0);
      expect(sock.rematch).toHaveBeenCalledTimes(1);
    });

    it('does not ask again when you already asked for the rematch', async () => {
      await enterFaked(state({ ...FINISHED, rematch: { w: true, b: false } }));
      await advance(3_100);
      expect(openConfirm).not.toHaveBeenCalled();
    });

    it('offers a new room instead once your friend has left', async () => {
      await enterFaked(
        state({ status: 'finished', result: { winner: 'w', reason: 'left' }, closed: true }),
      );
      expect(toast()?.textContent).toContain('Your friend left');
      await advance(3_100);
      expect(openConfirm.mock.calls[0][0].title).toBe('Your friend left');
      expect(openConfirm.mock.calls[0][0].confirmButtonConfig.text).toBe('New room');
      expect(sock.leave).toHaveBeenCalledTimes(1);
      expect(sock.rematch).not.toHaveBeenCalled();
    });

    it('closes the popup when the game restarts under it', async () => {
      const closed = new Subject<boolean>();
      const close = vi.fn(() => closed.next(false));
      openConfirm.mockReturnValueOnce({ afterClosed: () => closed, close });
      await enterFaked(state(FINISHED));
      await advance(3_100);
      expect(openConfirm).toHaveBeenCalledTimes(1);
      expect(close).not.toHaveBeenCalled();
      await setFaked({
        gameNumber: 2,
        status: 'playing',
        result: null,
        rematch: { w: false, b: false },
      });
      expect(close).toHaveBeenCalledTimes(1);
      expect(sock.rematch).not.toHaveBeenCalled();
    });

    it('locks Rematch while not connected', async () => {
      confirmAnswer = false;
      await enterFaked(state(FINISHED));
      await advance(3_100);
      sock.connection.set('offline');
      await advance(0);
      expect(byId<HTMLButtonElement>('rematch')!.disabled).toBe(true);
      sock.connection.set('connected');
      await advance(0);
      expect(byId<HTMLButtonElement>('rematch')!.disabled).toBe(false);
    });
  });

  it('plays the lose sound for a loss and no confetti', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    await set({ status: 'finished', result: { winner: 'b', reason: 'resigned' } });
    expect(played).toContain('lose');
    expect(el.querySelector('chess-result-toast')!.textContent).toContain('You lost');
  });

  it('a closed room shows "Your friend left" with New room, which leaves and returns to the lobby', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    await set({
      status: 'finished',
      result: { winner: 'w', reason: 'left' },
      closed: true,
      closedReason: 'left',
    });
    expect(byId('closed')?.textContent).toContain('Your friend left');
    await click('new-room');
    expect(sock.leave).toHaveBeenCalled();
    expect(boardDe()).toBeNull();
    expect(byId('create-card')).not.toBeNull();
  });

  it('leaving mid-game asks first and warns it counts as a loss', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    confirmAnswer = false;
    await click('leave');
    expect(openConfirm.mock.calls[0][0].message).toContain('Leaving now counts as a loss');
    expect(sock.leave).not.toHaveBeenCalled();
    confirmAnswer = true;
    await click('leave');
    expect(sock.leave).toHaveBeenCalled();
    expect(byId('create-card')).not.toBeNull();
  });

  it('shows a reconnecting card while a saved game is being restored', async () => {
    sock.saved.set(true);
    sock.connection.set('connecting');
    await create();
    expect(byId('create-card')).toBeNull();
    expect(byId('restoring')).not.toBeNull();
    expect(byId('connection')?.textContent).toContain('Connecting');
    sock.enter(state(), 'w');
    sock.connection.set('connected');
    await settle();
    expect(boardDe()).not.toBeNull();
    expect(byId('connection')).toBeNull();
  });

  it('shows the connection banner when the connection drops', async () => {
    await create();
    sock.enter(state(), 'w');
    sock.connection.set('reconnecting');
    await settle();
    expect(byId('connection')?.textContent).toContain('Reconnecting');
    sock.connection.set('offline');
    await settle();
    expect(byId('connection')?.textContent).toContain('offline');
  });
  // ---- fix round 1 ---------------------------------------------------------------------------

  it('a leave the server never hears keeps you in the game and says so', async () => {
    sock.replies['leave'] = [{ ok: false, code: 'OFFLINE', error: 'Not connected to the server.' }];
    await create();
    sock.enter(state(), 'w');
    await settle();
    await click('leave');
    expect(sock.leave).toHaveBeenCalled();
    expect(boardDe()).not.toBeNull();
    expect(toasts).toContain("Couldn't leave — you're offline. Try again when you're back.");
  });

  it('New room in a closed room also stays put when the leave fails', async () => {
    sock.replies['leave'] = [{ ok: false, code: 'TIMEOUT', error: 'The server did not respond.' }];
    await create();
    sock.enter(
      state({ status: 'finished', result: { winner: 'w', reason: 'left' }, closed: true }),
      'w',
    );
    await settle();
    await click('new-room');
    expect(byId('closed')).not.toBeNull();
    expect(toasts.length).toBe(1);
  });

  it('locks the board and the game buttons while not connected', async () => {
    await create();
    sock.enter(state(), 'w');
    sock.connection.set('reconnecting');
    await settle();
    expect(board().interactive()).toEqual([]);
    for (const id of ['offer-draw', 'resign', 'leave']) {
      expect(byId<HTMLButtonElement>(id)!.disabled, id).toBe(true);
    }
    sock.connection.set('connected');
    await settle();
    expect(board().interactive()).toEqual(['w']);
    for (const id of ['offer-draw', 'resign', 'leave']) {
      expect(byId<HTMLButtonElement>(id)!.disabled, id).toBe(false);
    }
  });

  it('keeps your pending move through an unrelated room update before the echo', async () => {
    await create();
    sock.enter(state(), 'w');
    await settle();
    sock.move.mockImplementationOnce(() => new Promise<Reply>(() => undefined));
    board().move.emit({ from: 'e2', to: 'e4' });
    await settle();
    await set({ players: { w: player('Ann'), b: player('Bob', { awaySince: Date.now() }) } });
    expect(board().fen().split(' ')[0]).toBe(AFTER_E4.split(' ')[0]);
  });

  it("counts the away opponent's 60 s from the server's turn start when that is later", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await create();
    sock.enter(
      state({
        turn: 'b',
        turnStartedAt: Date.now() - 50_000,
        players: { w: player('Ann'), b: player('Bob', { awaySince: Date.now() - 55_000 }) },
      }),
      'w',
    );
    await settle();
    expect(byId('abandon')?.textContent).toContain('claim the win in 10s');
    await wait(9_000);
    expect(sock.claimAbandon).not.toHaveBeenCalled();
    await wait(1_100);
    expect(sock.claimAbandon).toHaveBeenCalledTimes(1);
  });
});
