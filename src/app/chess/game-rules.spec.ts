import { flagResult, hasMatingMaterial, moveSound, parseGameResult } from './game-rules';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('game rules', () => {
  it('picks the sound of a move', () => {
    expect(moveSound({ san: 'e4', color: 'w' })).toBe('move-white');
    expect(moveSound({ san: 'e5', color: 'b' })).toBe('move-black');
    expect(moveSound({ san: 'O-O', color: 'w' })).toBe('castle');
    expect(moveSound({ san: 'O-O-O', color: 'b' })).toBe('castle');
    expect(moveSound({ san: 'Qh5+', color: 'w' })).toBe('check');
    expect(moveSound({ san: 'O-O+', color: 'w' })).toBe('check');
  });

  it('taking a piece always sounds like it, even with check, and a queen has her own sound', () => {
    expect(moveSound({ san: 'Nxe5', color: 'w', captured: 'p' })).toBe('capture');
    expect(moveSound({ san: 'Bxf7+', color: 'w', captured: 'p' })).toBe('capture');
    expect(moveSound({ san: 'Nxd8', color: 'w', captured: 'q' })).toBe('capture-queen');
    expect(moveSound({ san: 'exd8=Q+', color: 'w', captured: 'q' })).toBe('capture-queen');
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
