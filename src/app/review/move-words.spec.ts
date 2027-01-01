import { capitalized, moveWords, pieceMoved } from './move-words';
import { entry, play, START } from './testing';

it.each([
  ['a pawn', START, 'e2e4', 'pawn to e4'],
  ['a piece', START, 'g1f3', 'knight to f3'],
  ['a bishop is no b-pawn', '4k3/8/8/8/8/8/8/2B1K3 w - - 0 1', 'c1b2', 'bishop to b2'],
  [
    'a pawn that takes, with where it came from',
    '4k3/8/8/P7/1p6/P7/8/4K3 w - - 0 1',
    'a3b4',
    'pawn on a3 takes the pawn on b4',
  ],
  [
    'a piece that takes',
    '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1',
    'f3e5',
    'knight takes the knight on e5',
  ],
  [
    'one of two pieces that could go there',
    '4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1',
    'b1d2',
    'knight on b1 to d2',
  ],
  [
    'en passant, with the square of the pawn that goes',
    '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
    'e5d6',
    'pawn on e5 takes the pawn on d5 in passing',
  ],
  ['a promotion', '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', 'e7e8q', 'pawn to e8 and becomes a queen'],
  [
    'a promotion that takes and checks',
    '5r2/4P1k1/8/8/8/8/8/4K3 w - - 0 1',
    'e7f8q',
    'pawn on e7 takes the rook on f8 and becomes a queen with check',
  ],
  ['castling', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1g1', 'castles kingside'],
  ['castling the long way', '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1c1', 'castles queenside'],
  ['checkmate', '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', 'e1e8', 'rook to e8 with checkmate'],
])('%s', (_, fen, move, words) => {
  expect(moveWords(entry(fen, move))).toBe(words);
});

it('reads the same from the history of a game', () => {
  const game = play('e2e4 a7a6 e4e5 d7d5 e5d6');
  expect(moveWords(game.lastMove()!)).toBe('pawn on e5 takes the pawn on d5 in passing');
});

it('check can be left out, and the first letter made large', () => {
  const move = entry('4k3/8/8/8/8/8/8/K6R w - - 0 1', 'h1e1');
  expect(moveWords(move)).toBe('rook to e1 with check');
  expect(capitalized(moveWords(move, false))).toBe('Rook to e1');
});

it('knows the piece that moved', () => {
  const of = (move: string) => pieceMoved(entry('4k3/P7/8/8/8/8/8/R3K2R w KQ - 0 1', move));
  expect(of('a7a8q')).toBe('p');
  expect(of('e1g1')).toBe('k');
  expect(of('a1b1')).toBe('r');
});
