import { MoveInput } from '../chess/types';

/** One way to play on that the engine looked at, from the side that is to move. */
export interface EngineLine {
  /** Of winning, from 0 to 1; exactly 1 or 0 only when there is a forced mate. */
  chance: number;
  /** Moves until mate; negative when it is the side to move that gets mated. */
  mate: number | null;
  /** Its first move and what the engine expects after it. */
  moves: MoveInput[];
}

/**
 * The chance of winning that goes with a score in hundredths of a pawn. The same gain means much
 * in an even game and little in one that is decided, as it does for people. The curve is the one
 * Lichess fitted to games between its players.
 */
export function winChance(centipawns: number): number {
  return 1 / (1 + Math.exp(-0.00368208 * centipawns));
}

/** A move such as `e2e4` or `a7a8q`; null for anything else. */
export function parseMove(text: string): MoveInput | null {
  const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(text);
  if (!m) return null;
  const move: MoveInput = { from: m[1], to: m[2] };
  if (m[3]) move.promotion = m[3] as MoveInput['promotion'];
  return move;
}

/**
 * The line of play in an `info` line and its rank, 1 being the best. Null when it has none, or
 * when its score is only a bound that the engine is still working on.
 */
export function parseInfo(text: string): { rank: number; line: EngineLine } | null {
  if (!text.startsWith('info ')) return null;
  const score = / score (cp|mate) (-?\d+) (?!lowerbound|upperbound)/.exec(text);
  const moves = / pv (.+)$/.exec(text);
  if (!score || !moves) return null;
  const value = Number(score[2]);
  const mate = score[1] === 'mate' ? value : null;
  return {
    rank: Number(/ multipv (\d+) /.exec(text)?.[1] ?? 1),
    line: {
      chance: mate === null ? winChance(value) : mate > 0 ? 1 : 0,
      mate,
      moves: moves[1]
        .trim()
        .split(/\s+/)
        .map(parseMove)
        .filter((m) => m !== null),
    },
  };
}
