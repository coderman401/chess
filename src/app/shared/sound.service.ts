import { Injectable, Signal, signal } from '@angular/core';

export type SoundCue =
  | 'move-white'
  | 'move-black'
  | 'capture'
  | 'capture-queen'
  | 'check'
  | 'castle'
  | 'win'
  | 'lose'
  | 'draw'
  | 'join'
  | 'tap'
  | 'lowtime'
  | 'shatter'
  // In a review: the move was right, or wasn't. They come just after the sound of the move.
  | 'correct'
  | 'wrong';

export const SOUND_KEY = 'chess.sound';

type Ctor = typeof AudioContext;

function readEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * Tiny synthesized sound effects (no audio files), like XO's. Browsers only allow audio after a
 * user gesture, which every cue here follows. Phones that support it also get a short
 * vibration on moves and wins. Sound off silences vibration too.
 */
@Injectable({ providedIn: 'root' })
export class SoundService {
  private ctx?: AudioContext;
  private readonly on = signal(readEnabled());
  readonly enabled: Signal<boolean> = this.on.asReadonly();

  toggle(): void {
    const next = !this.on();
    this.on.set(next);
    try {
      localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
      /* private mode */
    }
    if (next) this.play('tap');
  }

  play(cue: SoundCue): void {
    if (!this.on()) return;
    if (cue === 'move-white' || cue === 'move-black' || cue === 'castle') this.vibrate(12);
    if (cue === 'capture') this.vibrate(20);
    if (cue === 'capture-queen') this.vibrate([20, 30, 30]);
    if (cue === 'shatter') this.vibrate([30, 30, 15, 30, 10]);
    if (cue === 'win') this.vibrate([20, 40, 30]);
    const ctx = this.context();
    if (!ctx) return;
    const t = ctx.currentTime;
    switch (cue) {
      // Each side has its own knock, Black's a third higher, so you can hear who moved.
      case 'move-white':
        this.knock(ctx, t, 196);
        return;
      case 'move-black':
        this.knock(ctx, t, 247);
        return;
      // A piece drops off the board: a bright note falling onto a softer, lower one.
      case 'capture':
        this.crackle(ctx, t, 0.012, 2400, 0.1);
        this.glide(ctx, t, 988, 659, 0.05, 0.42, 'sine', 0.3);
        this.glide(ctx, t + 0.075, 659, 494, 0.05, 0.36, 'triangle', 0.12);
        return;
      // The queen goes: the same start, but leaping up into a little fanfare.
      case 'capture-queen':
        this.crackle(ctx, t, 0.012, 2400, 0.1);
        this.glide(ctx, t, 659, 1175, 0.045, 0.16, 'sine', 0.28);
        this.glide(ctx, t + 0.085, 1175, 1568, 0.03, 0.42, 'sine', 0.24);
        this.glide(ctx, t + 0.085, 392, 392, 0.03, 0.34, 'triangle', 0.1);
        return;
      case 'castle':
        this.tone(ctx, t, 330, 0.07, 'triangle', 0.13);
        this.tone(ctx, t + 0.1, 392, 0.08, 'triangle', 0.13);
        return;
      case 'check':
        this.tone(ctx, t, 880, 0.09, 'sine');
        this.tone(ctx, t + 0.1, 660, 0.12, 'sine');
        return;
      case 'tap':
        this.tone(ctx, t, 880, 0.05, 'sine', 0.06);
        return;
      case 'lowtime':
        this.tone(ctx, t, 1320, 0.04, 'sine', 0.07);
        return;
      case 'shatter':
        this.crackle(ctx, t, 0.09, 1400, 0.32);
        this.tone(ctx, t, 130, 0.18, 'triangle', 0.2);
        // chunks landing
        this.crackle(ctx, t + 0.4, 0.05, 2200, 0.12);
        this.crackle(ctx, t + 0.47, 0.04, 2800, 0.08);
        this.tone(ctx, t + 0.4, 190, 0.07, 'triangle', 0.1);
        return;
      case 'join':
        [523, 784].forEach((f, i) => this.tone(ctx, t + i * 0.09, f, 0.12, 'sine'));
        return;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(ctx, t + i * 0.085, f, 0.16, 'triangle'));
        return;
      case 'draw':
        [587, 587].forEach((f, i) => this.tone(ctx, t + i * 0.14, f, 0.12, 'sine'));
        return;
      case 'correct':
        this.tone(ctx, t + 0.2, 784, 0.12, 'sine', 0.16);
        this.tone(ctx, t + 0.3, 1175, 0.32, 'sine', 0.18);
        return;
      case 'wrong':
        this.tone(ctx, t + 0.2, 311, 0.16, 'triangle', 0.2);
        this.tone(ctx, t + 0.35, 233, 0.3, 'triangle', 0.2);
        return;
      case 'lose':
        [440, 370, 311].forEach((f, i) => this.tone(ctx, t + i * 0.12, f, 0.16, 'sine'));
        return;
    }
  }

  private tone(
    ctx: AudioContext,
    start: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    peak = 0.12,
  ): void {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    } catch {
      /* audio graph unavailable */
    }
  }

  /** A wooden piece set down: a low note with a woody overtone and a hint of a tap. */
  private knock(ctx: AudioContext, t: number, freq: number): void {
    this.crackle(ctx, t, 0.01, freq * 8, 0.09);
    this.glide(ctx, t, freq * 1.12, freq, 0.02, 0.2, 'triangle', 0.24);
    this.glide(ctx, t, freq * 2.7, freq * 2.7, 0.02, 0.06, 'sine', 0.06);
  }

  /** A struck note: instant attack, sliding `from` → `to` over `slide` s, then ringing out. */
  private glide(
    ctx: AudioContext,
    start: number,
    from: number,
    to: number,
    slide: number,
    dur: number,
    type: OscillatorType,
    peak: number,
  ): void {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, start + slide);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    } catch {
      /* audio graph unavailable */
    }
  }

  /** A short burst of filtered noise: something hard snapping. */
  private crackle(ctx: AudioContext, start: number, dur: number, freq: number, peak: number): void {
    try {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
      }
      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      noise.buffer = buffer;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, start);
      filter.Q.setValueAtTime(0.7, start);
      gain.gain.setValueAtTime(peak, start);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(start);
    } catch {
      /* audio graph unavailable */
    }
  }

  private context(): AudioContext | undefined {
    try {
      if (!this.ctx) {
        const C: Ctor | undefined =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
        if (!C) return undefined;
        this.ctx = new C();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    } catch {
      return undefined;
    }
  }

  private vibrate(pattern: number | number[]): void {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* unsupported */
    }
  }
}
