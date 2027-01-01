import { HistoryEntry, inputOf } from '../chess/local-game';
import { Color, GameResult, MoveInput, sameMove } from '../chess/types';
import { EngineLine } from '../engine/uci';

/** The most moments one review has, and how many of them may be great moves. */
export const MAX_MOMENTS = 9;
export const MAX_GREAT = 3;

/** The chance of winning a move has to give away to be worth looking at. */
const SLIP = 0.1;
/** What still counts as equally good. */
const SAME = 0.05;
/** How much better a great move is than anything else that could be played. */
const ONLY_MOVE = 0.15;
/** Below this the game is as good as lost, and the best move no reason to cheer. */
const ALIVE = 0.4;
/** The longest mate a person can be expected to see. */
const SHORT_MATE = 3;

/** How a position stands, from the side of the player whose game is reviewed. */
export interface Judgement {
  /** Of winning, from 0 to 1; 1 and 0 are certain. */
  chance: number;
  /** Moves until mate; negative when the player gets mated. */
  mate: number | null;
  /** How the side to move could play on, best first. Empty when the game is over. */
  lines: EngineLine[];
}

/** From what the engine says; `mine` when the player is to move. */
export function judge(lines: EngineLine[], mine: boolean): Judgement {
  const { chance, mate } = lines[0];
  return {
    chance: mine ? chance : 1 - chance,
    mate: mate === null || mine ? mate : -mate,
    lines,
  };
}

/** Of a position that ended the game, which the engine has nothing to say about. */
export function judgeOver(result: GameResult, player: Color): Judgement {
  const chance = result.winner === null ? 0.5 : result.winner === player ? 1 : 0;
  return { chance, mate: null, lines: [] };
}

export type MomentKind = 'great' | 'missed' | 'mistake';

export const MOMENT_LABELS: Record<MomentKind, string> = {
  great: 'Great move',
  missed: 'Missed chance',
  mistake: 'Mistake',
};

/** The number of the move that `ply` half-moves came before. White's and Black's share one. */
export function roundOf(ply: number): number {
  return Math.floor(ply / 2) + 1;
}

/** A move of the player that is worth another look. */
export interface Moment {
  /** How many half-moves were played before it. */
  ply: number;
  kind: MomentKind;
  played: HistoryEntry;
  /** What was to be played; the move itself when it was great. */
  best: MoveInput;
  before: Judgement;
  after: Judgement;
  /** There was a short mate, and it was gone after the move. */
  missedMate: boolean;
}

/** Whether a move that leads to `tried` is about as good as the best one of `m`. */
export function accepts(m: Moment, tried: Judgement): boolean {
  return tried.chance >= (m.missedMate ? 1 : m.before.chance - SAME);
}

/**
 * The moments of a game that are worth a review, in the order they were played. `judgements` are
 * of the start position and of the one after each of the `moves`.
 */
export function findMoments(
  moves: readonly HistoryEntry[],
  judgements: readonly Judgement[],
  player: Color,
): Moment[] {
  const great: [Moment, number][] = [];
  const slips: [Moment, number][] = [];
  for (const [ply, played] of moves.entries()) {
    if (played.color !== player) continue;
    const before = judgements[ply];
    const after = judgements[ply + 1];
    const { lines } = before;
    if (!lines.length) continue;
    const input = inputOf(played);
    const first = lines[0].moves[0];
    const moment = (kind: MomentKind, missedMate = false): Moment => ({
      ply,
      kind,
      played,
      best: kind === 'great' ? input : first,
      before,
      after,
      missedMate,
    });

    if (played.san.endsWith('#')) {
      great.push([moment('great'), Infinity]);
      continue;
    }
    if (sameMove(input, first)) {
      const previous = ply === 0 ? null : moves[ply - 1];
      const takesBack = !!previous?.captured && previous.to === played.to;
      const lead = lines.length < 2 ? 0 : lines[0].chance - lines[1].chance;
      if (lead >= ONLY_MOVE && after.chance >= ALIVE && !takesBack) {
        great.push([moment('great'), lead]);
      }
      continue;
    }

    const loss = before.chance - after.chance;
    const mate = before.mate ?? 0;
    const missedMate = mate > 0 && mate <= SHORT_MATE && after.chance < 1;
    if (loss < SLIP && !missedMate) continue;
    const earlier = ply === 0 ? before.chance : judgements[ply - 1].chance;
    const given = before.chance - earlier;
    const missed = missedMate || (given >= SLIP && after.chance >= earlier - SAME);
    // A mate that got away comes first among what is hardly worse.
    slips.push([
      moment(missed ? 'missed' : 'mistake', missedMate),
      missedMate ? Math.max(loss, 0.5) : loss,
    ]);
  }

  const top = (found: [Moment, number][], count: number) =>
    found
      .sort((a, b) => (a[1] === b[1] ? 0 : b[1] - a[1]))
      .slice(0, count)
      .map(([moment]) => moment);
  const best = top(great, MAX_GREAT);
  return [...best, ...top(slips, MAX_MOMENTS - best.length)].sort((a, b) => a.ply - b.ply);
}
