import { parseInfo, parseMove, winChance } from './uci';

describe('parseMove', () => {
  it('reads a move and a promotion, and nothing else', () => {
    expect(parseMove('e2e4')).toEqual({ from: 'e2', to: 'e4' });
    expect(parseMove('a7a8q')).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });
    for (const text of ['(none)', '', 'e2', 'e2e9', 'a7a8k']) expect(parseMove(text)).toBeNull();
  });
});

describe('parseInfo', () => {
  it('reads the rank, the score and the moves', () => {
    const info = parseInfo(
      'info depth 12 seldepth 18 multipv 2 score cp 100 nodes 9 nps 9 time 3 pv e2e4 e7e5 a7a8q',
    )!;
    expect(info.rank).toBe(2);
    expect(info.line.chance).toBe(winChance(100));
    expect(info.line.mate).toBeNull();
    expect(info.line.moves).toEqual([
      { from: 'e2', to: 'e4' },
      { from: 'e7', to: 'e5' },
      { from: 'a7', to: 'a8', promotion: 'q' },
    ]);
  });

  it('a mate is certain, for either side', () => {
    const mates = parseInfo('info depth 5 score mate 2 pv h5f7')!;
    expect(mates.rank).toBe(1);
    expect(mates.line).toMatchObject({ chance: 1, mate: 2 });
    const mated = parseInfo('info depth 5 multipv 1 score mate -3 pv a2a3')!;
    expect(mated.line).toMatchObject({ chance: 0, mate: -3 });
  });

  it.each([
    'info depth 9 multipv 1 score cp 13 lowerbound nodes 4 pv e2e4',
    'info depth 9 multipv 1 score cp 13 upperbound nodes 4 pv e2e4',
    'info depth 9 currmove e2e4 currmovenumber 1',
    'info depth 0 score mate 0',
    'info string NNUE evaluation using nn.nnue',
    'bestmove e2e4',
    '',
  ])('is null for what is no finished line: %s', (line) => {
    expect(parseInfo(line)).toBeNull();
  });
});

it('winChance goes from 0 to 1 and is even at 0', () => {
  expect(winChance(0)).toBe(0.5);
  expect(winChance(100)).toBeCloseTo(0.59, 2);
  expect(winChance(-100)).toBeCloseTo(0.41, 2);
  expect(winChance(5000)).toBeLessThan(1);
  expect(winChance(-5000)).toBeGreaterThan(0);
});
