import { Injectable } from '@angular/core';
import { parseGameResult } from '../../chess/game-rules';
import { HistoryEntry, inputOf, LocalGame } from '../../chess/local-game';
import { Difficulty, GameResult, sameMove } from '../../chess/types';
import { DIFFICULTIES } from '../../engine/difficulty';

export const PAST_GAMES_KEY = 'chess.computer.past';

/** How many finished games are kept. */
export const MAX_PAST_GAMES = 20;

/** A finished game against the computer. */
export interface PastGame {
  difficulty: Difficulty;
  result: GameResult;
  moves: readonly HistoryEntry[];
  /** When it ended; null when that isn't known. */
  playedAt: Date | null;
}

/** Whether two games went the same way. */
export function sameMoves(a: readonly HistoryEntry[], b: readonly HistoryEntry[]): boolean {
  return a.length === b.length && a.every((m, i) => sameMove(inputOf(m), inputOf(b[i])));
}

/** Null when it can't be trusted. */
function parse(entry: unknown): PastGame | null {
  const o = (entry ?? {}) as Record<string, unknown>;
  const difficulty = o['difficulty'] as Difficulty;
  const result = parseGameResult(o['result']);
  const moves = (o['game'] as { moves?: unknown } | null | undefined)?.moves;
  if (!Object.hasOwn(DIFFICULTIES, String(difficulty)) || !result) return null;
  if (!Array.isArray(moves) || !moves.length) return null;
  const history = LocalGame.fromJSON({ moves }).history();
  if (history.length !== moves.length) return null; // an illegal move
  const playedAt = new Date(typeof o['playedAt'] === 'string' ? o['playedAt'] : NaN);
  return {
    difficulty,
    result,
    moves: history,
    playedAt: Number.isNaN(playedAt.getTime()) ? null : playedAt,
  };
}

/** The latest finished games against the computer, kept in this browser to look back at. */
@Injectable({ providedIn: 'root' })
export class PastGamesService {
  /** What was saved last, for when storage is unavailable. */
  private text = '[]';
  private parsed: { text: string; games: PastGame[] } | null = null;

  /** The newest first. */
  games(): PastGame[] {
    const text = this.read();
    if (this.parsed?.text !== text) {
      this.parsed = { text, games: this.entries().flatMap((entry) => parse(entry) ?? []) };
    }
    return this.parsed.games;
  }

  add(game: PastGame): void {
    const entry = {
      difficulty: game.difficulty,
      result: game.result,
      game: { moves: game.moves.map(inputOf) },
      playedAt: game.playedAt?.toISOString() ?? null,
    };
    // From storage again: another tab may have added one.
    this.text = JSON.stringify([entry, ...this.entries()].slice(0, MAX_PAST_GAMES));
    try {
      localStorage.setItem(PAST_GAMES_KEY, this.text);
    } catch {
      /* storage unavailable: the list lasts as long as the page */
    }
  }

  private entries(): unknown[] {
    try {
      const data: unknown = JSON.parse(this.read());
      return Array.isArray(data) ? data.slice(0, MAX_PAST_GAMES) : [];
    } catch {
      return [];
    }
  }

  private read(): string {
    try {
      return localStorage.getItem(PAST_GAMES_KEY) ?? '[]';
    } catch {
      return this.text;
    }
  }
}
