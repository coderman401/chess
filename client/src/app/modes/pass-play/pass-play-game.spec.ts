import { parseSaved, PASSPLAY_STORAGE_KEY } from './pass-play-game';

describe('pass-play-game helpers', () => {
  it('uses the chess.passplay storage key', () => {
    expect(PASSPLAY_STORAGE_KEY).toBe('chess.passplay');
  });

  describe('parseSaved', () => {
    const good = {
      minutes: 5,
      game: {
        moves: [
          { from: 'e2', to: 'e4' },
          { from: 'e7', to: 'e5' },
        ],
      },
      clock: { w: 290_000, b: 295_000 },
    };

    it('restores a timed game with a paused clock', () => {
      const s = parseSaved(JSON.stringify(good), () => 0)!;
      expect(s.minutes).toBe(5);
      expect(s.game.history().map((h) => h.san)).toEqual(['e4', 'e5']);
      expect(s.clock?.remaining('w')).toBe(290_000);
      expect(s.clock?.flagged()).toBeNull();
      expect(s.result).toBeNull();
    });

    it('restores a free-time game without a clock', () => {
      const s = parseSaved(JSON.stringify({ ...good, minutes: null, clock: null }))!;
      expect(s.minutes).toBeNull();
      expect(s.clock).toBeNull();
      expect(s.game.history()).toHaveLength(2);
    });

    it('keeps a saved result', () => {
      const s = parseSaved(
        JSON.stringify({ ...good, result: { winner: 'w', reason: 'resigned' } }),
      );
      expect(s?.result).toEqual({ winner: 'w', reason: 'resigned' });
    });

    it('returns null for missing or corrupt data', () => {
      expect(parseSaved(null)).toBeNull();
      expect(parseSaved('')).toBeNull();
      expect(parseSaved('{not json')).toBeNull();
      expect(parseSaved('null')).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, minutes: 7 }))).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, minutes: '5' }))).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, clock: null }))).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, clock: { w: -1, b: 3 } }))).toBeNull();
      expect(parseSaved(JSON.stringify({ ...good, game: null }))).toBeNull();
      expect(
        parseSaved(JSON.stringify({ ...good, game: { moves: [{ from: 'e2', to: 'e5' }] } })),
      ).toBeNull();
      expect(
        parseSaved(JSON.stringify({ ...good, result: { winner: 'w', reason: 'bored' } })),
      ).toBeNull();
    });
  });
});
