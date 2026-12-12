import { TestBed } from '@angular/core/testing';
import { SOCKET_FACTORY, SocketService } from './socket.service';
import { PublicRoomState } from './online.models';

class FakeSocket {
  connected = false;
  emitted: { event: string; payload: any; ack?: (r: any) => void }[] = [];
  private handlers = new Map<string, ((...a: any[]) => void)[]>();
  private ioHandlers = new Map<string, ((...a: any[]) => void)[]>();
  io = {
    on: (e: string, fn: (...a: any[]) => void) => this.add(this.ioHandlers, e, fn),
    off: () => undefined,
  };
  on(e: string, fn: (...a: any[]) => void) {
    this.add(this.handlers, e, fn);
    return this;
  }
  off() {
    return this;
  }
  emit(event: string, ...args: any[]) {
    const ack = typeof args[args.length - 1] === 'function' ? args.pop() : undefined;
    this.emitted.push({ event, payload: args[0], ack });
    return this;
  }
  connect() {
    return this;
  }
  disconnect() {
    this.connected = false;
    this.fire('disconnect', 'io client disconnect');
    return this;
  }
  fire(e: string, ...a: any[]) {
    if (e === 'connect') this.connected = true;
    if (e === 'disconnect') this.connected = false;
    (this.handlers.get(e) ?? []).forEach((f) => f(...a));
  }
  fireIo(e: string, ...a: any[]) {
    (this.ioHandlers.get(e) ?? []).forEach((f) => f(...a));
  }
  of(event: string) {
    return this.emitted.filter((x) => x.event === event);
  }
  private add(m: Map<string, ((...a: any[]) => void)[]>, e: string, fn: (...a: any[]) => void) {
    m.set(e, [...(m.get(e) ?? []), fn]);
  }
}

const state = (over: Partial<PublicRoomState> = {}): PublicRoomState => ({
  id: 'ABCD',
  gameNumber: 1,
  timeControlMinutes: 5,
  fen: 'start',
  moves: [],
  turn: 'b',
  status: 'playing',
  result: null,
  clocks: { w: 300000, b: 300000 },
  clockRunning: true,
  serverNow: Date.now(),
  turnStartedAt: Date.now(),
  players: { w: null, b: null },
  draws: 0,
  drawOffer: null,
  rematch: { w: false, b: false },
  closed: false,
  closedReason: null,
  ...over,
});

describe('SocketService', () => {
  let sock: FakeSocket;
  let svc: SocketService;

  const setup = () => {
    sock = new FakeSocket();
    TestBed.configureTestingModule({
      providers: [{ provide: SOCKET_FACTORY, useValue: () => sock }],
    });
    svc = TestBed.inject(SocketService);
  };

  /** A saved session for room ABCD (the `state()` room), as after a reload. */
  const saveSession = () =>
    localStorage.setItem(
      'chess.online',
      JSON.stringify({ playerId: 'player-12345', room: 'ABCD' }),
    );

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('syncs clocks to the server clock via serverOffset', () => {
    saveSession();
    setup();
    svc.connect();
    sock.fire('connect');
    sock.fire('roomState', state({ serverNow: Date.now() + 120000, turn: 'b' }));
    expect(svc.serverOffset()).toBeCloseTo(120000, -2);
    expect(svc.clockMs('b')).toBeCloseTo(300000, -2);
    expect(svc.clockMs('w')).toBe(300000);
    vi.advanceTimersByTime(10000);
    expect(svc.clockMs('b')).toBeCloseTo(290000, -2);
    expect(svc.clockMs('w')).toBe(300000);
  });

  it('clockMs is null when untimed and never negative', () => {
    saveSession();
    setup();
    svc.connect();
    sock.fire('roomState', state({ clocks: null, clockRunning: false }));
    expect(svc.clockMs('w')).toBeNull();
    sock.fire('roomState', state({ clocks: { w: 1000, b: 1000 }, serverNow: Date.now() }));
    vi.advanceTimersByTime(5000);
    expect(svc.clockMs('b')).toBe(0);
  });

  it('rejoins on (re)connect when a session is saved, and clears it on NOT_IN_ROOM', async () => {
    localStorage.setItem(
      'chess.online',
      JSON.stringify({ playerId: 'player-12345', room: 'ABCD' }),
    );
    setup();
    expect(svc.hasSavedSession).toBe(true);
    svc.connect();
    sock.fire('connect');
    expect(sock.of('rejoin')[0].payload).toEqual({ playerId: 'player-12345', room: 'ABCD' });
    sock.of('rejoin')[0].ack!({ ok: true, room: state(), you: 'b' });
    await Promise.resolve();
    expect(svc.you()).toBe('b');
    sock.fire('disconnect', 'transport close');
    sock.fire('connect');
    expect(sock.of('rejoin').length).toBe(2);
    sock.of('rejoin')[1].ack!({ ok: false, code: 'NOT_IN_ROOM', error: 'x' });
    await Promise.resolve();
    expect(svc.hasSavedSession).toBe(false);
    expect(localStorage.getItem('chess.online')).toBeNull();
    expect(svc.room()).toBeNull();
    expect(svc.you()).toBeNull();
  });

  it('createGame saves the session and leave clears it', async () => {
    setup();
    svc.connect();
    sock.fire('connect');
    const p = svc.createGame('Ann', 5);
    const c = sock.of('createGame')[0];
    expect(c.payload.playerName).toBe('Ann');
    expect(c.payload.timeControl).toBe(5);
    expect(c.payload.playerId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    c.ack!({ ok: true, room: state({ id: 'WXYZ' }), you: 'w', playerId: c.payload.playerId });
    expect((await p).ok).toBe(true);
    expect(svc.you()).toBe('w');
    expect(JSON.parse(localStorage.getItem('chess.online')!).room).toBe('WXYZ');
    const l = svc.leave();
    sock.of('leaveGame')[0].ack!({ ok: true });
    await l;
    expect(localStorage.getItem('chess.online')).toBeNull();
    expect(svc.room()).toBeNull();
  });

  it('sends heartbeat every 5s only while room() is set and connected', () => {
    saveSession();
    setup();
    svc.connect();
    sock.fire('connect');
    vi.advanceTimersByTime(15000);
    expect(sock.of('heartbeat').length).toBe(0);
    sock.fire('roomState', state());
    vi.advanceTimersByTime(5000);
    expect(sock.of('heartbeat').length).toBe(1);
    vi.advanceTimersByTime(10000);
    expect(sock.of('heartbeat').length).toBe(3);
    sock.fire('disconnect', 'transport close');
    vi.advanceTimersByTime(20000);
    expect(sock.of('heartbeat').length).toBe(3);
  });

  it('maps socket events to connection states', () => {
    setup();
    expect(svc.connection()).toBe('idle');
    svc.connect();
    expect(svc.connection()).toBe('connecting');
    sock.fire('connect');
    expect(svc.connection()).toBe('connected');
    sock.fire('disconnect', 'transport close');
    expect(svc.connection()).toBe('reconnecting');
    sock.fireIo('reconnect_attempt');
    expect(svc.connection()).toBe('reconnecting');
    sock.fireIo('reconnect_failed');
    expect(svc.connection()).toBe('offline');
    svc.disconnect();
    expect(svc.connection()).toBe('idle');
  });

  it('fails actions while disconnected and passes NOT_YET acks through', async () => {
    setup();
    svc.connect();
    const r = await svc.move({ from: 'e2', to: 'e4' });
    expect(r.ok).toBe(false);
    sock.fire('connect');
    const p = svc.claimAbandon();
    sock.of('claimAbandon')[0].ack!({ ok: false, code: 'NOT_YET', error: 'x', retryInMs: null });
    expect(await p).toEqual({ ok: false, code: 'NOT_YET', error: 'x', retryInMs: null });
  });
  it('leave() during an in-flight rejoin waits for it, then leaves; later roomStates are ignored', async () => {
    saveSession();
    setup();
    svc.connect();
    sock.fire('connect');
    // The server seats the player and broadcasts before it acks the rejoin.
    sock.fire('roomState', state());
    const l = svc.leave();
    await Promise.resolve();
    expect(sock.of('leaveGame').length).toBe(0); // the server hasn't seated us yet
    sock.of('rejoin')[0].ack!({ ok: true, room: state(), you: 'b' });
    await vi.waitFor(() => expect(sock.of('leaveGame').length).toBe(1));
    sock.of('leaveGame')[0].ack!({ ok: true });
    expect((await l).ok).toBe(true);
    expect(svc.room()).toBeNull();
    expect(svc.you()).toBeNull();
    expect(svc.hasSavedSession).toBe(false);
    sock.fire('roomState', state());
    expect(svc.room()).toBeNull();
  });

  it('ignores roomState without a saved session or for another room', () => {
    setup();
    svc.connect();
    sock.fire('connect');
    sock.fire('roomState', state());
    expect(svc.room()).toBeNull();
    saveSession();
    TestBed.resetTestingModule();
    setup();
    svc.connect();
    sock.fire('connect');
    sock.fire('roomState', state({ id: 'OTHER1' }));
    expect(svc.room()).toBeNull();
    sock.fire('roomState', state());
    expect(svc.room()?.id).toBe('ABCD');
  });

  it('leave() keeps the session when the server never hears it', async () => {
    setup();
    svc.connect();
    sock.fire('connect');
    const p = svc.createGame('Ann', 5);
    sock.of('createGame')[0].ack!({ ok: true, room: state(), you: 'w', playerId: 'x' });
    await p;
    sock.fire('disconnect', 'transport close');
    const r = await svc.leave();
    expect(r.ok).toBe(false);
    expect(svc.room()?.id).toBe('ABCD');
    expect(svc.hasSavedSession).toBe(true);
    expect(JSON.parse(localStorage.getItem('chess.online')!).room).toBe('ABCD');
  });

  it('ignores a rejoin ack for a session replaced by a new game', async () => {
    localStorage.setItem(
      'chess.online',
      JSON.stringify({ playerId: 'player-12345', room: 'ABCD' }),
    );
    setup();
    svc.connect();
    sock.fire('connect');
    const p = svc.createGame('Ann', null);
    sock.of('createGame')[0].ack!({
      ok: true,
      room: state({ id: 'NEWONE' }),
      you: 'w',
      playerId: 'player-12345',
    });
    await p;
    sock.of('rejoin')[0].ack!({ ok: true, room: state({ id: 'ABCD' }), you: 'b' });
    await Promise.resolve();
    expect(svc.room()?.id).toBe('NEWONE');
    expect(svc.you()).toBe('w');
  });

  it('replaces a stored playerId that does not match the id format', async () => {
    localStorage.setItem('chess.online', JSON.stringify({ playerId: 'bad id!', room: 'ABCD' }));
    setup();
    expect(svc.hasSavedSession).toBe(false);
    svc.connect();
    sock.fire('connect');
    expect(sock.of('rejoin').length).toBe(0);
    void svc.createGame('Ann', 5);
    const id = sock.of('createGame')[0].payload.playerId;
    expect(id).not.toBe('bad id!');
    expect(id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it('swaps you() when a rematch starts the next game', async () => {
    setup();
    svc.connect();
    sock.fire('connect');
    const p = svc.createGame('Ann', 5);
    sock.of('createGame')[0].ack!({
      ok: true,
      room: state({ gameNumber: 1 }),
      you: 'w',
      playerId: 'x',
    });
    await p;
    expect(svc.you()).toBe('w');
    sock.fire('roomState', state({ gameNumber: 2 }));
    expect(svc.you()).toBe('b');
    sock.fire('roomState', state({ gameNumber: 2, moves: [{ san: 'e4', from: 'e2', to: 'e4' }] }));
    expect(svc.you()).toBe('b');
    sock.fire('roomState', state({ gameNumber: 3 }));
    expect(svc.you()).toBe('w');
  });
});
