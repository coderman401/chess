import { flagResult, hasMatingMaterial, moveSound, parseGameResult } from './game-rules';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('game rules', () => {
  it('classifies a move sound from its SAN', () => {
    expect(moveSound('e4')).toBe('move');
    expect(moveSound('Nxe5')).toBe('capture');
    expect(moveSound('O-O')).toBe('castle');
    expect(moveSound('O-O-O')).toBe('castle');
    expect(moveSound('Qh5+')).toBe('check');
    expect(moveSound('Qxf7#')).toBe('check');
    expect(moveSound('exd8=Q+')).toBe('check');
    expect(moveSound('O-O+')).toBe('check');
  });

  it('knows which side can still mate', () => {
    expect(hasMatingMaterial(START, 'b')).toBe(true);
    expect(hasMatingMaterial('4k3/8/8/8/8/8/8/4K2Q w - - 0 1', 'b')).toBe(false);
    expect(hasMatingMaterial('4k3/8/8/8/8/8/8/4K2Q w - - 0 1', 'w')).toBe(true);
    expect(hasMatingMaterial('4kn2/8/8/8/8/8/8/4K3 w - - 0 1', 'b')).toBe(false);
    expect(hasMatingMaterial('3bkn2/8/8/8/8/8/8/4K3 w - - 0 1', 'b')).toBe(true);
    expect(hasMatingMaterial('4k3/7p/8/8/8/8/8/4K3 w - - 0 1', 'b')).toBe(true);
  });

  it('turns a flag into a win for the other side, or a draw when it cannot mate', () => {
    expect(flagResult(START, 'w')).toEqual({ winner: 'b', reason: 'timeout' });
    expect(flagResult(START, 'b')).toEqual({ winner: 'w', reason: 'timeout' });
    expect(flagResult('4k3/8/8/8/8/8/8/4K2Q w - - 0 1', 'w')).toEqual({
      winner: null,
      reason: 'timeout-insufficient',
    });
  });

  it('reads a saved result: null when absent, undefined when corrupt', () => {
    expect(parseGameResult(undefined)).toBeNull();
    expect(parseGameResult(null)).toBeNull();
    expect(parseGameResult({ winner: 'w', reason: 'resigned' })).toEqual({
      winner: 'w',
      reason: 'resigned',
    });
    expect(parseGameResult({ winner: null, reason: 'stalemate' })).toEqual({
      winner: null,
      reason: 'stalemate',
    });
    expect(parseGameResult({ winner: 'x', reason: 'resigned' })).toBeUndefined();
    expect(parseGameResult({ winner: 'w', reason: 'bored' })).toBeUndefined();
    expect(parseGameResult('w')).toBeUndefined();
  });
});
