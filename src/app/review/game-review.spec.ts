import { inputOf } from '../chess/local-game';
import { accepts, findMoments, judge, Judgement, judgeOver } from './game-review';
import { lineOf, mv, play } from './testing';

/** A position where White's chance is `chance` and the engine would play `best`. */
function at(
  chance: number,
  {
    best = 'a2a3',
    second,
    mate = null,
  }: { best?: string; second?: number; mate?: number | null } = {},
): Judgement {
  const first = lineOf(best, chance, mate);
  const lines = second === undefined ? [first] : [first, lineOf('h2h3', second)];
  return { chance: first.chance, mate, lines };
}

const find = (moves: string, judgements: Judgement[]) =>
  findMoments(play(moves).history(), judgements, 'w');

describe('a judgement', () => {
  it('is from the side of the player', () => {
    const lines = [lineOf('e2e4', 0.7), lineOf('d2d4', 0.6)];
    expect(judge(lines, true).chance).toBe(0.7);
    expect(judge(lines, false).chance).toBeCloseTo(0.3, 9);
    const mate = [lineOf('e2e4', 1, 2)];
    expect(judge(mate, true).mate).toBe(2);
    expect(judge(mate, false)).toMatchObject({ chance: 0, mate: -2 });
  });

  it('of a finished game is its result', () => {
    expect(judgeOver({ winner: 'w', reason: 'checkmate' }, 'w').chance).toBe(1);
    expect(judgeOver({ winner: 'b', reason: 'checkmate' }, 'w').chance).toBe(0);
    expect(judgeOver({ winner: null, reason: 'stalemate' }, 'w').chance).toBe(0.5);
  });
});

describe('a mistake', () => {
  it('gives away a tenth of the chances', () => {
    const moments = find('e2e4', [at(0.55), at(0.44)]);
    expect(moments.length).toBe(1);
    expect(moments[0]).toMatchObject({ kind: 'mistake', ply: 0, best: mv('a2a3') });
    expect(moments[0].played.san).toBe('e4');
    expect(find('e2e4', [at(0.55), at(0.46)])).toEqual([]);
  });
  it('is never the move the engine would play itself', () => {
    expect(find('e2e4', [at(0.55, { best: 'e2e4' }), at(0.3)])).toEqual([]);
  });
  it('is not what the computer does', () => {
    expect(find('e2e4 e7e5', [at(0.5), at(0.5), at(0.9)])).toEqual([]);
  });
  it('is not a slip in a game that stays won', () => {
    expect(find('e2e4', [at(0.99), at(0.93)])).toEqual([]);
  });
});

describe('a missed chance', () => {
  it('was given by the move before it, and gone after it', () => {
    const moments = find('e2e4 e7e5 g1f3', [at(0.5), at(0.5), at(0.8), at(0.5)]);
    expect(moments.length).toBe(1);
    expect(moments[0]).toMatchObject({ kind: 'missed', ply: 2, missedMate: false });
  });
  it('is a mistake when it leaves you worse than before', () => {
    const moments = find('e2e4 e7e5 g1f3', [at(0.5), at(0.5), at(0.8), at(0.4)]);
    expect(moments.map((m) => m.kind)).toEqual(['mistake']);
  });
  it('is a mate in up to three, however well you still stand', () => {
    const missed = (mate: number, after: Judgement) => find('e2e4', [at(1, { mate }), after])[0];
    expect(missed(3, at(0.97))).toMatchObject({ kind: 'missed', missedMate: true });
    expect(missed(4, at(0.97))).toBeUndefined();
    expect(missed(1, at(1, { mate: 5 }))).toBeUndefined(); // it is still coming
    expect(missed(5, at(0.5)).missedMate).toBe(false);
  });
});

describe('a great move', () => {
  it('is the only good one', () => {
    const [moment] = find('e2e4', [at(0.6, { best: 'e2e4', second: 0.4 }), at(0.6)]);
    expect(moment.kind).toBe('great');
    expect(moment.best).toEqual(inputOf(moment.played));
    expect(find('e2e4', [at(0.6, { best: 'e2e4', second: 0.5 }), at(0.6)])).toEqual([]);
  });
  it('is not one of a lost game, nor one without a choice', () => {
    expect(find('e2e4', [at(0.35, { best: 'e2e4', second: 0.1 }), at(0.35)])).toEqual([]);
    expect(find('e2e4', [at(0.6, { best: 'e2e4' }), at(0.6)])).toEqual([]);
  });
  it('is not just taking back', () => {
    const even = at(0.5);
    const taking = at(0.5, { best: 'c3e4', second: 0.2 });
    expect(find('e2e4 d7d5 b1c3 d5e4 c3e4', [even, even, even, even, taking, even])).toEqual([]);
  });
  it('is always the one that mates', () => {
    const moments = find('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7', [
      ...Array.from({ length: 6 }, () => at(0.5)),
      at(1, { best: 'c4f7', mate: 1 }),
      judgeOver({ winner: 'w', reason: 'checkmate' }, 'w'),
    ]);
    expect(moments.length).toBe(1);
    expect(moments[0]).toMatchObject({ kind: 'great', ply: 6, best: mv('h5f7') });
  });
});

describe('of a long game', () => {
  const ROUND = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  const shuffle = (plies: number) =>
    Array.from({ length: plies }, (_, i) => ROUND[i % 4]).join(' ');

  it('nine moments are kept, the worst ones, in order', () => {
    const drops = Array.from({ length: 12 }, (_, i) => 0.15 + 0.02 * i);
    const moments = find(shuffle(24), [
      ...drops.flatMap((drop) => [at(0.6), at(0.6 - drop)]),
      at(0.6),
    ]);
    expect(moments.map((m) => m.ply)).toEqual([6, 8, 10, 12, 14, 16, 18, 20, 22]);
  });
  it('at most three are great', () => {
    const moments = find(shuffle(10), [
      ...[0, 1, 2, 3, 4].flatMap((i) => [
        at(0.6, { best: i % 2 ? 'f3g1' : 'g1f3', second: 0.4 - 0.05 * i }),
        at(0.6),
      ]),
      at(0.6),
    ]);
    expect(moments.map((m) => m.ply)).toEqual([4, 6, 8]);
  });
});

it('a try counts when it is about as good as the best move', () => {
  const [moment] = find('e2e4', [at(0.6), at(0.4)]);
  expect(accepts(moment, at(0.56))).toBe(true);
  expect(accepts(moment, at(0.54))).toBe(false);
});

it('where mate was missed only a mate counts', () => {
  const [moment] = find('e2e4', [at(1, { mate: 1 }), at(0.97)]);
  expect(accepts(moment, at(0.99))).toBe(false);
  expect(accepts(moment, at(1, { mate: 2 }))).toBe(true);
});

it('nothing is found without a move', () => {
  expect(findMoments([], [at(0.5)], 'w')).toEqual([]);
});
