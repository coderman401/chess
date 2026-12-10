import { inject, Injectable, InjectionToken, signal } from '@angular/core';
import { Chess } from 'chess.js';
import { Difficulty, MoveInput } from '../chess/types';
import { DIFFICULTIES, EASY_RANDOM_CHANCE } from './difficulty';

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'thinking' | 'error';

export const STOCKFISH_WORKER = new InjectionToken<() => Worker>('STOCKFISH_WORKER', {
  providedIn: 'root',
  factory: () => () => new Worker('/engine/stockfish-19-lite-single.js'),
});

/** Random source in [0, 1); injectable so tests are deterministic. */
export const STOCKFISH_RANDOM = new InjectionToken<() => number>('STOCKFISH_RANDOM', {
  providedIn: 'root',
  factory: () => Math.random,
});

const LOAD_TIMEOUT_MS = 15_000;
const SEARCH_MARGIN_MS = 10_000;

/** Time the engine is expected to need for a `go` command (depth searches assumed to take <= 2 s). */
function searchBudgetMs(go: string): number {
  const m = /movetime\s+(\d+)/.exec(go);
  return m ? Number(m[1]) : 2000;
}

interface Pending {
  id: number;
  resolve: (m: MoveInput | null) => void;
  reject: (e: unknown) => void;
  goSent: boolean;
}

@Injectable({ providedIn: 'root' })
export class StockfishService {
  private readonly makeWorker = inject(STOCKFISH_WORKER);
  private readonly random = inject(STOCKFISH_RANDOM);

  private readonly _status = signal<EngineStatus>('idle');
  readonly status = this._status.asReadonly();

  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private waiters: { match: string; resolve: () => void }[] = [];
  private failReady: ((e: unknown) => void) | null = null;
  private searchId = 0;
  private pending: Pending | null = null;
  /** Number of `bestmove` lines still owed by searches that were cancelled after `go`. */
  private stale = 0;
  private readyFlag = false;
  private loadTimer: ReturnType<typeof setTimeout> | undefined;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  bestMove(fen: string, difficulty: Difficulty): Promise<MoveInput | null> {
    if (this._status() === 'error') return Promise.reject(new Error('Engine failed to load'));
    this.cancel();

    const cfg = DIFFICULTIES[difficulty];
    if (difficulty === 'easy' && this.random() < EASY_RANDOM_CHANCE) {
      try {
        const moves = new Chess(fen).moves({ verbose: true });
        if (moves.length) {
          const m = moves[Math.floor(this.random() * moves.length) % moves.length];
          const out: MoveInput = { from: m.from, to: m.to };
          if (m.promotion) out.promotion = m.promotion as MoveInput['promotion'];
          return Promise.resolve(out);
        }
      } catch (e) {
        return Promise.reject(e);
      }
    }
    this._status.set(this.readyFlag ? 'thinking' : 'loading');

    const id = ++this.searchId;
    return new Promise<MoveInput | null>((resolve, reject) => {
      const p: Pending = { id, resolve, reject, goSent: false };
      this.pending = p;
      let ready: Promise<void>;
      try {
        ready = this.ensureReady();
      } catch (e) {
        this.fail(e);
        return;
      }
      ready.then(
        () => {
          if (this.pending !== p || !this.worker) return; // cancelled meanwhile
          this.send('position fen ' + fen);
          cfg.uci.forEach((l) => this.send(l));
          this.send(cfg.go);
          p.goSent = true;
          this._status.set('thinking');
          this.searchTimer = setTimeout(
            () => this.fail(new Error('Engine search timed out')),
            searchBudgetMs(cfg.go) + SEARCH_MARGIN_MS,
          );
        },
        () => {
          /* handled by fail() */
        },
      );
    });
  }

  /** Cancels the active search: its promise resolves null and its late bestmove is ignored. */
  cancel(): void {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.searchId++;
    this.clearSearchTimer();
    if (p.goSent) {
      this.stale++;
      this.send('stop');
    }
    p.resolve(null);
    if (this._status() !== 'error') this._status.set(this.worker ? (this.readyFlag ? 'ready' : 'loading') : 'idle');
  }

  /** Discards the failed worker so the next bestMove builds a fresh one. */
  retry(): void {
    this.teardown();
    this._status.set('idle');
  }

  private ensureReady(): Promise<void> {
    if (this.ready) return this.ready;
    this._status.set('loading');
    this.readyFlag = false;
    const w = this.makeWorker();
    this.worker = w;
    w.addEventListener('message', (e) => this.onLine(String((e as MessageEvent).data)));
    w.addEventListener('error', (e) => this.fail(e));
    w.addEventListener('messageerror', (e) => this.fail(e));
    this.ready = new Promise<void>((resolve, reject) => {
      this.failReady = reject;
      this.expect('uciok')
        .then(() => {
          this.send('isready');
          return this.expect('readyok');
        })
        .then(() => {
          this.readyFlag = true;
          this.clearLoadTimer();
          if (this.worker === w) this._status.set(this.pending ? 'loading' : 'ready');
          resolve();
        });
      this.send('uci');
    });
    this.ready.catch(() => {});
    this.loadTimer = setTimeout(() => this.fail(new Error('Engine load timed out')), LOAD_TIMEOUT_MS);
    return this.ready;
  }

  private expect(match: string): Promise<void> {
    return new Promise((resolve) => this.waiters.push({ match, resolve }));
  }

  private clearLoadTimer(): void {
    clearTimeout(this.loadTimer);
    this.loadTimer = undefined;
  }

  private clearSearchTimer(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = undefined;
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private onLine(line: string): void {
    line = line.trim();
    const wi = this.waiters.findIndex((x) => x.match === line);
    if (wi >= 0) {
      this.waiters.splice(wi, 1)[0].resolve();
      return;
    }
    if (!line.startsWith('bestmove')) return;
    if (this.stale > 0) {
      this.stale--;
      return;
    }
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.clearSearchTimer();
    this._status.set('ready');
    const mv = line.split(/\s+/)[1];
    if (!mv || mv === '(none)' || mv.length < 4) {
      p.resolve(null);
      return;
    }
    const out: MoveInput = { from: mv.slice(0, 2), to: mv.slice(2, 4) };
    if (mv.length > 4) out.promotion = mv[4] as MoveInput['promotion'];
    p.resolve(out);
  }

  private fail(err: unknown): void {
    this.clearLoadTimer();
    this.clearSearchTimer();
    const p = this.pending;
    this.pending = null;
    this.failReady?.(err);
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.waiters = [];
    this.stale = 0;
    this._status.set('error');
    p?.reject(err instanceof Error ? err : new Error('Engine failed to load'));
  }

  private teardown(): void {
    this.clearLoadTimer();
    this.clearSearchTimer();
    this.pending?.resolve(null);
    this.pending = null;
    this.searchId++;
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.readyFlag = false;
    this.waiters = [];
    this.stale = 0;
  }
}
