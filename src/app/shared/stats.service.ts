import { Injectable, Signal, signal } from '@angular/core';
import { Color } from '../chess/types';

export type ComputerStatsKey = 'computer-easy' | 'computer-hard' | 'computer-expert';
export type Outcome = 'win' | 'loss' | 'draw';

export interface RecordTally {
  wins: number;
  losses: number;
  draws: number;
}
export interface PassPlayTally {
  white: number;
  black: number;
  draws: number;
}
export interface Stats {
  'computer-easy': RecordTally;
  'computer-hard': RecordTally;
  'computer-expert': RecordTally;
  passPlay: PassPlayTally;
}

export const STATS_KEY = 'chess.stats';
export const COMPUTER_STATS_KEYS: ComputerStatsKey[] = [
  'computer-easy',
  'computer-hard',
  'computer-expert',
];

const OUTCOME_FIELD: Record<Outcome, keyof RecordTally> = {
  win: 'wins',
  loss: 'losses',
  draw: 'draws',
};

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function obj(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function tally(v: unknown): RecordTally {
  const o = obj(v);
  return { wins: count(o['wins']), losses: count(o['losses']), draws: count(o['draws']) };
}

/** Normalises anything (including corrupt storage) into a complete Stats object. */
function parse(raw: unknown): Stats {
  const o = obj(raw);
  const pp = obj(o['passPlay']);
  return {
    'computer-easy': tally(o['computer-easy']),
    'computer-hard': tally(o['computer-hard']),
    'computer-expert': tally(o['computer-expert']),
    passPlay: { white: count(pp['white']), black: count(pp['black']), draws: count(pp['draws']) },
  };
}

function load(): Stats {
  try {
    const text = localStorage.getItem(STATS_KEY);
    return parse(text ? JSON.parse(text) : null);
  } catch {
    return parse(null);
  }
}

/**
 * Local win / loss / draw tallies (Computer per difficulty, Pass & play per colour), saved in
 * localStorage. Online rooms keep their own score on the server.
 */
@Injectable({ providedIn: 'root' })
export class StatsService {
  private readonly state = signal<Stats>(load());
  readonly stats: Signal<Stats> = this.state.asReadonly();

  record(key: ComputerStatsKey, outcome: Outcome): void {
    const field = OUTCOME_FIELD[outcome];
    this.update((s) => ({ ...s, [key]: { ...s[key], [field]: s[key][field] + 1 } }));
  }

  /** `winner` null = draw. */
  recordPassPlay(winner: Color | null): void {
    const field: keyof PassPlayTally =
      winner === 'w' ? 'white' : winner === 'b' ? 'black' : 'draws';
    this.update((s) => ({ ...s, passPlay: { ...s.passPlay, [field]: s.passPlay[field] + 1 } }));
  }

  reset(): void {
    this.update(() => parse(null));
  }

  private update(fn: (s: Stats) => Stats): void {
    const next = fn(this.state());
    this.state.set(next);
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: keep the in-memory tally */
    }
  }
}
