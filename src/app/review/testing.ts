import { Chess } from 'chess.js';
import { HistoryEntry, LocalGame } from '../chess/local-game';
import { MoveInput } from '../chess/types';
import { EngineLine, parseMove } from '../engine/uci';
import { Scene } from './tactics';

/** Helpers for the specs of the review. */

export const START = new LocalGame().fen();

export const mv = (text: string): MoveInput => parseMove(text)!;
export const mvs = (text: string): MoveInput[] => text.split(' ').map(mv);
export const play = (moves: string): LocalGame => new LocalGame(mvs(moves));
export const entry = (fen: string, move: string): HistoryEntry => new Scene(fen).entry(mv(move));

/** A line of play such as `e2e4 e7e5`, as good for the side to move as `chance` says. */
export function lineOf(moves: string, chance = 0.5, mate: number | null = null): EngineLine {
  return { chance: mate === null ? chance : mate > 0 ? 1 : 0, mate, moves: mvs(moves) };
}

export function legalMoves(fen: string): string[] {
  return new Chess(fen).moves({ verbose: true }).map((m) => m.lan);
}

export interface Analysis {
  fen: string;
  time: number;
  answer: (lines: EngineLine[] | null) => void;
  fail: () => void;
}

/**
 * Analyses stay open until the test answers them, or `judge` does. Cancelling one doesn't answer
 * it, so a late answer can still arrive and must then be ignored.
 */
export class FakeJudge {
  analyses: Analysis[] = [];
  judge: ((fen: string) => EngineLine[]) | null = null;
  cancelled = 0;

  analyse(fen: string, time: number): Promise<EngineLine[] | null> {
    return new Promise((answer, reject) => {
      this.analyses.push({ fen, time, answer, fail: () => reject(new Error('boom')) });
      if (this.judge) answer(this.judge(fen));
    });
  }

  cancel(): void {
    this.cancelled++;
  }
}

/** 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 and then 4. Qh4, which misses mate on f7. */
export const MISSED = 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5h4';

/** Answers for `MISSED`: even everywhere, until there is a mate. */
export function judgeMissed(fen: string): EngineLine[] {
  if (fen === play('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6').fen()) {
    return [lineOf('h5f7', 1, 1), lineOf('h5e5', 0.6)];
  }
  const legal = legalMoves(fen);
  return [lineOf(legal[0]), lineOf(legal.at(-1)!)];
}
