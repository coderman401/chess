import { Color } from './types';

export interface ClockState {
  w: number;
  b: number;
}

/** Two-sided chess clock driven by an injectable time source. No Angular dependency. */
export class ChessClock {
  private ms: ClockState;
  private running: Color | null = null;
  private since = 0;

  constructor(
    ms: ClockState,
    private readonly now: () => number = Date.now,
  ) {
    this.ms = { w: ms.w, b: ms.b };
  }

  /** Starts (or restarts) `color`'s clock; banks any time from the side that was running. */
  start(color: Color): void {
    this.bank(this.now());
    this.running = color;
    this.since = this.now();
  }

  /** Banks the running side's time and starts the other side. No-op while paused. */
  switch(at: number = this.now()): void {
    if (!this.running) return;
    this.bank(at);
    this.running = this.running === 'w' ? 'b' : 'w';
    this.since = at;
  }

  pause(): void {
    this.bank(this.now());
    this.running = null;
  }

  remaining(color: Color): number {
    if (this.running !== color) return this.ms[color];
    return Math.max(0, this.ms[color] - (this.now() - this.since));
  }

  flagged(): Color | null {
    if (this.remaining('w') <= 0) return 'w';
    if (this.remaining('b') <= 0) return 'b';
    return null;
  }

  /** Snapshot with the running side's elapsed time banked; the restored clock is paused. */
  toJSON(): ClockState {
    return { w: this.remaining('w'), b: this.remaining('b') };
  }

  /** Restores a paused clock, or returns null for invalid data (callers should start fresh). */
  static fromJSON(d: unknown, now: () => number = Date.now): ChessClock | null {
    const o = d as Partial<ClockState> | null;
    const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
    return ok(o?.w) && ok(o?.b) ? new ChessClock({ w: o.w, b: o.b }, now) : null;
  }

  private bank(at: number): void {
    if (this.running) {
      this.ms[this.running] = Math.max(0, this.ms[this.running] - (at - this.since));
      this.since = at;
    }
  }
}
