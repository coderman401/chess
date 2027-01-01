import { Difficulty } from '../../chess/types';
import { play } from '../../review/testing';
import { MAX_PAST_GAMES, PAST_GAMES_KEY, PastGame, PastGamesService } from './past-games';

const past = (moves: string, difficulty: Difficulty = 'easy'): PastGame => ({
  difficulty,
  result: { winner: 'b', reason: 'resigned' },
  moves: play(moves).history(),
  playedAt: new Date(2026, 11, 30, 18, 5),
});

const firstMoves = (games: PastGamesService) => games.games().map((g) => g.moves[0].san);

describe('PastGamesService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('keeps what is needed to show and review a game', () => {
    const game = past('e2e4 e7e5 g1f3', 'hard');
    new PastGamesService().add(game);
    expect(new PastGamesService().games()).toEqual([game]);
  });

  it('the newest comes first, and only 20 are kept', () => {
    const games = new PastGamesService();
    for (let i = 0; i < 20; i++) games.add(past('e2e4'));
    games.add(past('d2d4'));
    expect(MAX_PAST_GAMES).toBe(20);
    for (const list of [games, new PastGamesService()]) {
      expect(list.games().length).toBe(20);
      expect(firstMoves(list).slice(0, 2)).toEqual(['d4', 'e4']);
    }
  });

  it('keeps a game that another tab added', () => {
    const [here, there] = [new PastGamesService(), new PastGamesService()];
    here.add(past('e2e4'));
    there.add(past('d2d4'));
    here.add(past('c2c4'));
    expect(firstMoves(here)).toEqual(['c4', 'd4', 'e4']);
  });

  it('a damaged entry costs only itself', () => {
    const games = new PastGamesService();
    games.add(past('e2e4'));
    games.add(past('d2d4'));
    const saved = JSON.parse(localStorage.getItem(PAST_GAMES_KEY)!);
    localStorage.setItem(
      PAST_GAMES_KEY,
      JSON.stringify([
        null,
        'x',
        { ...saved[0], game: { moves: [{ from: 'e2', to: 'e7' }] } },
        { ...saved[0], difficulty: 'silly' },
        { ...saved[0], result: null },
        { ...saved[0], game: { moves: [] } },
        { ...saved[0], game: null },
        { ...saved[0], playedAt: 'never' },
        saved[1],
      ]),
    );
    expect(firstMoves(games)).toEqual(['d4', 'e4']);
    expect(games.games()[0].playedAt).toBeNull(); // still worth reviewing
  });

  it('survives storage that is damaged or throws', () => {
    for (const text of ['{', '3', '{}', 'null']) {
      localStorage.setItem(PAST_GAMES_KEY, text);
      expect(new PastGamesService().games()).toEqual([]);
    }
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const games = new PastGamesService();
    games.add(past('e2e4'));
    games.add(past('d2d4'));
    expect(firstMoves(games)).toEqual(['d4', 'e4']);
  });
});
