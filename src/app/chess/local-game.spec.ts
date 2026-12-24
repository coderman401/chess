import { LocalGame } from './local-game';

const play = (g: LocalGame, ...sans: [string, string][]) =>
  sans.forEach(([from, to]) => expect(g.move({ from, to })).not.toBeNull());

describe('LocalGame', () => {
  it('starts as a new game', () => {
    const g = new LocalGame();
    expect(g.turn()).toBe('w');
    expect(g.result()).toBeNull();
    expect(g.inCheck()).toBe(false);
    expect(g.kingSquare('w')).toBe('e1');
    expect(g.kingSquare('b')).toBe('e8');
  });

  it('plays legal moves and rejects illegal ones', () => {
    const g = new LocalGame();
    expect(g.move({ from: 'e2', to: 'e4' })).toEqual({ san: 'e4' });
    expect(g.turn()).toBe('b');
    expect(g.move({ from: 'e2', to: 'e5' })).toBeNull();
    expect(g.move({ from: 'zz', to: 'e5' })).toBeNull();
    expect(g.history()).toEqual([{ san: 'e4', from: 'e2', to: 'e4', color: 'w' }]);
    expect(g.lastMove()).toEqual({ san: 'e4', from: 'e2', to: 'e4', color: 'w' });
  });

  it('lastMove is null with no moves', () => {
    expect(new LocalGame().lastMove()).toBeNull();
  });

  it('defaults promotion to queen', () => {
    const g = new LocalGame();
    play(g, ['a2', 'a4'], ['b7', 'b5'], ['a4', 'b5'], ['a7', 'a6'], ['b5', 'a6'], ['c8', 'b7'], ['a6', 'b7'], ['b8', 'c6']);
    expect(g.move({ from: 'b7', to: 'a8' })?.san).toBe('bxa8=Q');
  });

  it('honours explicit promotion', () => {
    const g = new LocalGame();
    play(g, ['a2', 'a4'], ['b7', 'b5'], ['a4', 'b5'], ['a7', 'a6'], ['b5', 'a6'], ['c8', 'b7'], ['a6', 'b7'], ['b8', 'c6']);
    expect(g.move({ from: 'b7', to: 'a8', promotion: 'n' })?.san).toBe('bxa8=N');
  });

  it('undo(2) removes two plies', () => {
    const g = new LocalGame();
    play(g, ['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3']);
    g.undo(2);
    expect(g.history().map((h) => h.san)).toEqual(['e4']);
    expect(g.turn()).toBe('b');
    g.undo(10);
    expect(g.history()).toEqual([]);
  });

  it('legalTargets lists destinations', () => {
    const g = new LocalGame();
    expect(g.legalTargets('e2').sort()).toEqual(['e3', 'e4']);
    expect(g.legalTargets('e5')).toEqual([]);
  });

  it('legalTargets dedupes promotion squares', () => {
    const g = new LocalGame();
    play(g, ['a2', 'a4'], ['b7', 'b5'], ['a4', 'b5'], ['a7', 'a6'], ['b5', 'a6'], ['c8', 'b7'], ['a6', 'b7'], ['b8', 'c6']);
    expect(g.legalTargets('b7').sort()).toEqual(['a8', 'b8']);
  });

  it("detects fool's mate", () => {
    const g = new LocalGame();
    play(g, ['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']);
    expect(g.result()).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(g.inCheck()).toBe(true);
  });

  it('detects stalemate', () => {
    const g = new LocalGame();
    play(g, ['e2', 'e3'], ['a7', 'a5'], ['d1', 'h5'], ['a8', 'a6'], ['h5', 'a5'], ['h7', 'h5'], ['h2', 'h4'], ['a6', 'h6'], ['a5', 'c7'], ['f7', 'f6'], ['c7', 'd7'], ['e8', 'f7'], ['d7', 'b7'], ['d8', 'd3'], ['b7', 'b8'], ['d3', 'h7'], ['b8', 'c8'], ['f7', 'g6'], ['c8', 'e6']);
    expect(g.result()).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('detects threefold repetition', () => {
    const g = new LocalGame();
    for (let i = 0; i < 2; i++) play(g, ['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']);
    expect(g.result()).toEqual({ winner: null, reason: 'threefold' });
  });

  it('tracks captures and material diff after e4 d5 exd5', () => {
    const g = new LocalGame();
    play(g, ['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5']);
    expect(g.captured()).toEqual({ w: ['p'], b: [] });
    expect(g.materialDiff()).toBe(1);
  });

  it('round-trips JSON', () => {
    const g = new LocalGame();
    play(g, ['e2', 'e4'], ['e7', 'e5']);
    const copy = LocalGame.fromJSON(JSON.parse(JSON.stringify(g.toJSON())));
    expect(copy.fen()).toBe(g.fen());
  });

  it('constructor replays moves', () => {
    const g = new LocalGame([{ from: 'e2', to: 'e4' }]);
    expect(g.turn()).toBe('b');
  });

  it('fromJSON falls back to a new game on invalid data', () => {
    const start = new LocalGame().fen();
    expect(LocalGame.fromJSON('garbage').fen()).toBe(start);
    expect(LocalGame.fromJSON(null).fen()).toBe(start);
    expect(LocalGame.fromJSON({ moves: 'x' }).fen()).toBe(start);
    expect(LocalGame.fromJSON({ moves: [{ from: 'e2', to: 'e5' }] }).fen()).toBe(start);
    expect(LocalGame.fromJSON({ moves: [null] }).fen()).toBe(start);
  });
});
