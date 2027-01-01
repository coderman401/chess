import { Chess } from 'chess.js';
import { TestBed } from '@angular/core/testing';
import { STOCKFISH_RANDOM, STOCKFISH_WORKER, StockfishService } from './stockfish.service';

class FakeWorker {
  sent: string[] = [];
  listeners: Record<string, ((e: any) => void)[]> = {};
  terminated = false;
  addEventListener(t: string, fn: (e: any) => void) {
    (this.listeners[t] ??= []).push(fn);
  }
  removeEventListener() {}
  terminate() {
    this.terminated = true;
  }
  postMessage(msg: string) {
    this.sent.push(msg);
    if (msg === 'uci') queueMicrotask(() => this.say('uciok'));
    if (msg === 'isready') queueMicrotask(() => this.say('readyok'));
  }
  say(line: string) {
    this.listeners['message']?.forEach((f) => f({ data: line }));
  }
  fail() {
    this.listeners['error']?.forEach((f) => f({ message: 'boom' }));
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('StockfishService', () => {
  let workers: FakeWorker[];
  let rand: number;
  let svc: StockfishService;

  beforeEach(() => {
    workers = [];
    rand = 0.99;
    TestBed.configureTestingModule({
      providers: [
        { provide: STOCKFISH_WORKER, useValue: () => workers[workers.push(new FakeWorker()) - 1] },
        { provide: STOCKFISH_RANDOM, useValue: () => rand },
      ],
    });
    svc = TestBed.inject(StockfishService);
  });

  it('starts idle and creates the worker lazily', () => {
    expect(svc.status()).toBe('idle');
    expect(workers.length).toBe(0);
  });

  it('resolves a bestmove', async () => {
    const p = svc.bestMove(START, 'expert');
    expect(svc.status()).toBe('loading');
    await flush();
    const w = workers[0];
    expect(w.sent).toContain('position fen ' + START);
    expect(w.sent.at(-1)).toBe('go movetime 1200');
    expect(svc.status()).toBe('thinking');
    w.say('info depth 1');
    w.say('bestmove e2e4 ponder e7e5');
    expect(await p).toEqual({ from: 'e2', to: 'e4' });
    expect(svc.status()).toBe('ready');
  });

  it('parses promotion', async () => {
    const p = svc.bestMove(START, 'expert');
    await flush();
    workers[0].say('bestmove e7e8q');
    expect(await p).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
  });

  it('resolves null for bestmove (none)', async () => {
    const p = svc.bestMove(START, 'expert');
    await flush();
    workers[0].say('bestmove (none)');
    expect(await p).toBeNull();
  });

  it('sends difficulty options', async () => {
    const p = svc.bestMove(START, 'hard');
    await flush();
    const w = workers[0];
    expect(w.sent).toContain('setoption name UCI_LimitStrength value true');
    expect(w.sent).toContain('setoption name UCI_Elo value 1500');
    expect(w.sent.at(-1)).toBe('go movetime 600');
    w.say('bestmove e2e4');
    await p;
  });

  it('cancel resolves null, and the next call gets its own answer', async () => {
    const p1 = svc.bestMove(START, 'expert');
    await flush();
    const w = workers[0];
    svc.cancel();
    expect(w.sent).toContain('stop');
    expect(await p1).toBeNull();
    const p2 = svc.bestMove(START, 'expert');
    await flush();
    w.say('bestmove d2d4'); // stale answer of cancelled search
    w.say('bestmove e2e4'); // answer of the new search
    expect(await p2).toEqual({ from: 'e2', to: 'e4' });
  });

  it('cancel after a late bestmove already arrived does not swallow the next search', async () => {
    const p1 = svc.bestMove(START, 'expert');
    await flush();
    const w = workers[0];
    svc.cancel();
    await p1;
    w.say('bestmove d2d4');
    const p2 = svc.bestMove(START, 'expert');
    await flush();
    w.say('bestmove e2e4');
    expect(await p2).toEqual({ from: 'e2', to: 'e4' });
  });

  it('worker error sets error status and rejects', async () => {
    const p = svc.bestMove(START, 'expert');
    workers[0].fail();
    await expect(p).rejects.toBeTruthy();
    expect(svc.status()).toBe('error');
  });

  it('bestMove while in error rejects', async () => {
    const p = svc.bestMove(START, 'expert');
    workers[0].fail();
    await p.catch(() => {});
    await expect(svc.bestMove(START, 'expert')).rejects.toBeTruthy();
  });

  it('retry builds a new worker', async () => {
    const p = svc.bestMove(START, 'expert');
    workers[0].fail();
    await p.catch(() => {});
    svc.retry();
    expect(workers.length).toBe(1);
    expect(workers[0].terminated).toBe(true);
    expect(svc.status()).toBe('idle');
    const p2 = svc.bestMove(START, 'expert');
    await flush();
    expect(workers.length).toBe(2);
    workers[1].say('bestmove e2e4');
    expect(await p2).toEqual({ from: 'e2', to: 'e4' });
  });

  it('easy difficulty plays a random legal move with 25% chance, without the engine', async () => {
    const seq = [0.1, 0]; // chance roll succeeds, then pick the first legal move
    TestBed.resetTestingModule();
    workers = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: STOCKFISH_WORKER, useValue: () => workers[workers.push(new FakeWorker()) - 1] },
        { provide: STOCKFISH_RANDOM, useValue: () => seq.shift() ?? 0.99 },
      ],
    });
    const m = await TestBed.inject(StockfishService).bestMove(START, 'easy');
    expect(m).not.toBeNull();
    expect(
      new Chess(START).moves({ verbose: true }).some((x) => x.from === m!.from && x.to === m!.to),
    ).toBe(true);
    expect(workers.length).toBe(0);
  });

  it('easy difficulty otherwise asks the engine', async () => {
    rand = 0.9;
    const p = svc.bestMove(START, 'easy');
    await flush();
    const w = workers[0];
    expect(w.sent).toContain('setoption name Skill Level value 0');
    expect(w.sent.at(-1)).toBe('go depth 1');
    w.say('bestmove g1f3');
    expect(await p).toEqual({ from: 'g1', to: 'f3' });
  });

  it('easy random path rejects (not throws) on invalid fen', async () => {
    rand = 0.1;
    await expect(svc.bestMove('not a fen', 'easy')).rejects.toBeTruthy();
  });

  it('status is set synchronously and does not flicker to ready on internal cancel', async () => {
    const p1 = svc.bestMove(START, 'expert');
    await flush();
    expect(svc.status()).toBe('thinking');
    const seen: string[] = [];
    const p2 = svc.bestMove(START, 'expert');
    seen.push(svc.status());
    expect(seen).toEqual(['thinking']);
    expect(await p1).toBeNull();
    await flush();
    workers[0].say('bestmove d2d4');
    workers[0].say('bestmove e2e4');
    expect(await p2).toEqual({ from: 'e2', to: 'e4' });
  });

  it('status is loading synchronously on first call', () => {
    svc.bestMove(START, 'expert');
    expect(svc.status()).toBe('loading');
  });

  it('cancel during loading resolves null and never sends go', async () => {
    const p = svc.bestMove(START, 'expert');
    svc.cancel();
    expect(await p).toBeNull();
    expect(svc.status()).toBe('loading');
    await flush();
    expect(workers[0].sent.some((m) => m.startsWith('go'))).toBe(false);
    expect(svc.status()).toBe('ready');
    const p2 = svc.bestMove(START, 'expert');
    await flush();
    workers[0].say('bestmove e2e4');
    expect(await p2).toEqual({ from: 'e2', to: 'e4' });
  });

  it('worker error after go rejects the pending search and sets error', async () => {
    const p = svc.bestMove(START, 'expert');
    await flush();
    workers[0].fail();
    await expect(p).rejects.toBeTruthy();
    expect(svc.status()).toBe('error');
  });

  describe('watchdog', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('load timeout fails after 15 s without readyok, and retry recovers', async () => {
      TestBed.resetTestingModule();
      const silent: FakeWorker[] = [];
      class Silent extends FakeWorker {
        override postMessage(m: string) {
          this.sent.push(m);
        }
      }
      let useSilent = true;
      TestBed.configureTestingModule({
        providers: [
          {
            provide: STOCKFISH_WORKER,
            useValue: () => {
              const w = useSilent ? new Silent() : new FakeWorker();
              silent.push(w);
              return w;
            },
          },
        ],
      });
      const s = TestBed.inject(StockfishService);
      const p = s.bestMove(START, 'expert');
      const assertion = expect(p).rejects.toThrow('Engine load timed out');
      await vi.advanceTimersByTimeAsync(14_999);
      expect(s.status()).toBe('loading');
      await vi.advanceTimersByTimeAsync(1);
      await assertion;
      expect(s.status()).toBe('error');
      useSilent = false;
      s.retry();
      const p2 = s.bestMove(START, 'expert');
      await vi.advanceTimersByTimeAsync(0);
      silent[1].say('bestmove e2e4');
      expect(await p2).toEqual({ from: 'e2', to: 'e4' });
    });

    it('search timeout fails after budget + 10 s, and retry recovers', async () => {
      const p = svc.bestMove(START, 'expert');
      const assertion = expect(p).rejects.toThrow('Engine search timed out');
      await vi.advanceTimersByTimeAsync(0);
      expect(svc.status()).toBe('thinking');
      await vi.advanceTimersByTimeAsync(1200 + 10_000 - 1);
      expect(svc.status()).toBe('thinking');
      await vi.advanceTimersByTimeAsync(1);
      await assertion;
      expect(svc.status()).toBe('error');
      svc.retry();
      const p2 = svc.bestMove(START, 'expert');
      await vi.advanceTimersByTimeAsync(0);
      workers[1].say('bestmove e2e4');
      expect(await p2).toEqual({ from: 'e2', to: 'e4' });
    });

    it('a normal bestmove clears the search timer', async () => {
      const p = svc.bestMove(START, 'expert');
      await vi.advanceTimersByTimeAsync(0);
      workers[0].say('bestmove e2e4');
      await p;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(svc.status()).toBe('ready');
    });
  });

  describe('analyse', () => {
    it('asks for two lines at full strength', async () => {
      const p = svc.analyse(START, 200);
      await flush();
      const w = workers[0];
      expect(w.sent.slice(2)).toEqual([
        'setoption name MultiPV value 2',
        'position fen ' + START,
        'setoption name UCI_LimitStrength value false',
        'setoption name Skill Level value 20',
        'go depth 14 movetime 200',
      ]);
      w.say('info depth 1 multipv 1 score cp 10 pv a2a3');
      w.say('info depth 1 multipv 2 score cp 5 pv b2b3');
      w.say('info depth 2 multipv 1 score cp 40 pv e2e4 e7e5');
      w.say('info depth 2 multipv 2 score cp 30 pv d2d4');
      w.say('info depth 3 multipv 1 score cp 90 lowerbound pv h2h4');
      w.say('bestmove e2e4');
      const lines = (await p)!;
      expect(lines.map((l) => l.moves[0].to)).toEqual(['e4', 'd4']);
      expect(lines[0].moves.length).toBe(2);
    });

    it('the computer then plays with one line again', async () => {
      const p = svc.analyse(START, 200);
      await flush();
      const w = workers[0];
      w.say('info depth 1 multipv 1 score cp 10 pv e2e4');
      w.say('bestmove e2e4');
      await p;
      for (let i = 0; i < 2; i++) {
        w.sent = [];
        const move = svc.bestMove(START, 'hard');
        await flush();
        expect(w.sent.filter((l) => l.includes('MultiPV'))).toEqual(
          i === 0 ? ['setoption name MultiPV value 1'] : [],
        );
        expect(w.sent).toContain('setoption name UCI_Elo value 1500');
        w.say('bestmove e2e4');
        await move;
      }
    });

    it('cancelled, it is null and what the engine still says is ignored', async () => {
      const p = svc.analyse(START, 200);
      await flush();
      svc.cancel();
      expect(await p).toBeNull();
      const next = svc.analyse(START, 200);
      await flush();
      const w = workers[0];
      w.say('info depth 9 multipv 1 score cp 900 pv a2a3');
      w.say('bestmove a2a3');
      w.say('info depth 1 multipv 1 score cp 10 pv e2e4');
      w.say('bestmove e2e4');
      expect((await next)!.map((l) => l.moves)).toEqual([[{ from: 'e2', to: 'e4' }]]);
    });

    it('an answer without a line fails', async () => {
      const p = svc.analyse(START, 200);
      await flush();
      workers[0].say('bestmove (none)');
      await expect(p).rejects.toThrow('no line of play');
      expect(svc.status()).toBe('ready'); // the engine itself is fine
    });

    it('starts a fresh engine after one that failed', async () => {
      const failed = svc.bestMove(START, 'expert');
      await flush();
      workers[0].fail();
      await expect(failed).rejects.toBeDefined();
      const p = svc.analyse(START, 200);
      await flush();
      expect(workers.length).toBe(2);
      workers[1].say('info depth 1 multipv 1 score cp 10 pv e2e4');
      workers[1].say('bestmove e2e4');
      expect((await p)!.length).toBe(1);
    });
  });
});
