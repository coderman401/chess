import { COMPUTER_STORAGE_KEY, parseSaved, undoPlies } from './computer-game';

describe('computer-game helpers', () => {
  it('uses the chess.computer storage key', () => {
    expect(COMPUTER_STORAGE_KEY).toBe('chess.computer');
  });

  it('undoes your move and the reply, or just your move while the computer thinks', () => {
    expect(undoPlies(0, 'w', 'w')).toBe(0);
    expect(undoPlies(1, 'b', 'w')).toBe(1);
    expect(undoPlies(2, 'w', 'w')).toBe(2);
    expect(undoPlies(5, 'b', 'w')).toBe(1);
  });

  describe('parseSaved', () => {
    const good = {
      difficulty: 'hard',
      minutes: 10,
      humanColor: 'w',
      game: {
        moves: [
          { from: 'e2', to: 'e4' },
          { from: 'e7', to: 'e5' },
        ],
      },
      clock: { w: 500_000, b: 600_000 },
    };

    it('restores a saved game with a paused clock', () => {
      const s = parseSaved(JSON.stringify(good), () => 0)!;
      expect(s.difficulty).toBe('hard');
      expect(s.minutes).toBe(10);
      expect(s.game.history().map((h) => h.san)).toEqual(['e4', 'e5']);
      expect(s.clock.remaining('w')).toBe(500_000);
      expect(s.result).toBeNull();
    });

    it('keeps a saved result', () => {
      const s = parseSaved(
        JSON.stringify({ ...good, result: { winner: 'b', reason: 'resigned' } }),
      );
      expect(s?.result).toEqual({ winner: 'b', reason: 'resigned' });
    });

    it('forces Easy to 20 minutes and falls back to the default for unknown minutes', () => {
      expect(parseSaved(JSON.stringify({ ...good, difficulty: 'easy', minutes: 5 }))?.minutes).toBe(
        20,
      );
      expect(parseSaved(JSON.stringify({ ...good, minutes: 7 }))?.minutes).toBe(15);
    });

    it('returns null for missing or corrupt data', () => {
      expect(parseSaved(null)).toBeNull();
      expect(parseSaved('{not json')).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, difficulty: 'grandmaster' }))).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, clock: { w: -1, b: 3 } }))).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, clock: null }))).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, humanColor: 'b' }))).toBeNull();
      expect(
        parseSaved(JSON.stringify({ ...good, game: { moves: [{ from: 'e2', to: 'e5' }] } })),
      ).toBeNull();
    });
  });
});
