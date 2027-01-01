import { whatHappened, whyBest, whyGood, whyNot, whyNotThat } from './explain';
import { judge, Judgement, Moment } from './game-review';
import { entry, lineOf, mv, START } from './testing';

// The same positions and sentences as in the mobile app's explain_test.dart.

/** Pip can play `line` and White's chance is then `chance`. */
const pip = (line: string, chance = 0.3, mate: number | null = null) =>
  judge([lineOf(line, 1 - chance, mate)], false);
const mine = (line: string, chance = 0.6, mate: number | null = null) =>
  judge([lineOf(line, chance, mate)], true);
const DRAWN: Judgement = { chance: 0.5, mate: null, lines: [] };

function moment(
  fen: string,
  played: string,
  before: Judgement,
  more: Partial<Moment> = {},
): Moment {
  return {
    ply: 0,
    kind: 'missed',
    played: entry(fen, played),
    best: before.lines[0].moves[0],
    before,
    after: pip('e7e5'),
    missedMate: false,
    ...more,
  };
}

describe('what is wrong with a move', () => {
  const FOOL = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2';
  const NEAR_MATE = '7k/8/5KQ1/8/8/8/8/8 w - - 0 1';

  it.each<[string, string, string, Judgement, string]>([
    [
      'it allows mate at once',
      FOOL,
      'g2g4',
      pip('d8h4', 0, 1),
      'Pawn to g4. Now Pip can checkmate you with the next move.',
    ],
    [
      'it allows mate',
      FOOL,
      'g2g4',
      pip('d8h4', 0, 3),
      'Pawn to g4. Now Pip can force checkmate in 3 moves.',
    ],
    [
      'it is stalemate',
      NEAR_MATE,
      'g6f7',
      DRAWN,
      "Queen to f7. That's stalemate: Pip has no legal move, so the game is a draw.",
    ],
    [
      'it is another draw',
      NEAR_MATE,
      'g6e8',
      DRAWN,
      'Queen to e8 with check. That ends the game in a draw.',
    ],
    [
      'nothing protects a piece',
      '4k3/8/8/4r3/8/8/4N3/K7 w - - 0 1',
      'a1b1',
      pip('e5e2'),
      'King to b1. Now nothing protects your knight on e2, so Pip can take it.',
    ],
    [
      'a cheaper piece can take it',
      '4k3/2p5/8/8/8/8/3Q4/3RK3 w - - 0 1',
      'd2d6',
      pip('c7d6 d1d6'),
      'Queen to d6. Now Pip can take your queen on d6 with a pawn, which is worth less.',
    ],
    [
      'it gives a lot for a little',
      '4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1',
      'd2d6',
      pip('c7d6'),
      'Queen takes the pawn on d6. But Pip can take your queen, which is worth more.',
    ],
    [
      'it allows a fork',
      '4k3/8/8/8/1n6/8/P7/R3K3 w - - 0 1',
      'a2a3',
      pip('b4c2 e1d2'),
      "Pawn to a3. Pip's answer: knight to c2 with check. " +
        'It attacks your king and rook at once.',
    ],
    [
      'it loses a pawn',
      '4kb2/8/8/8/8/1PN5/8/4K3 w - - 0 1',
      'b3b4',
      pip('f8b4'),
      'Pawn to b4. Now nothing protects your pawn on b4, so Pip can take it.',
    ],
    [
      'it allows a pin',
      '4kb2/8/8/8/P7/2N5/1P6/4K3 w - - 0 1',
      'b2b3',
      pip('f8b4'),
      "Pawn to b3. Pip's answer: bishop to b4. It pins your knight to your king.",
    ],
    [
      'it loses something a few moves later',
      'r5k1/8/8/8/8/8/7P/3K3R w - - 0 1',
      'h2h3',
      pip('a8a1 d1d2 a1h1 d2e3'),
      'Pawn to h3. Now Pip wins material. Pip: rook to a1 with check. You: king to d2. ' +
        'Pip: rook takes the rook on h1.',
    ],
    [
      'otherwise it names the answer and claims no more',
      START,
      'f2f3',
      pip('e7e5 e2e4'),
      "Pawn to f3. Your position gets worse. Pip's best answer: pawn to e5.",
    ],
  ])('%s', (_, fen, move, after, words) => {
    expect(whyNot(fen, mv(move), after)).toBe(words);
  });

  it('a try that does no harm is told that there is better', () => {
    const before = mine('d2d4', 0.9);
    const tried = (missedMate: boolean) =>
      whyNotThat(moment(START, 'a2a3', before, { missedMate }), START, mv('e2e4'), pip('e7e5'));
    expect(tried(false)).toBe("Pawn to e4. That isn't bad, but there is a stronger move.");
    expect(tried(true)).toBe("Pawn to e4. That's no checkmate yet. Look for one.");
  });
});

describe('why a move is good', () => {
  const good = (fen: string, line: string, mate: number | null = null) =>
    whyBest(moment(fen, line.slice(0, 4), mine(line, 0.6, mate), { kind: 'mistake' }), fen);

  it.each<[string, string, string, number | null, string]>([
    ['it mates', '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', 'e1e8', 1, "Rook to e8. That's checkmate!"],
    [
      'it forces mate',
      '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1',
      'f6f7 h8h7 g1g7',
      2,
      'King to f7. It forces checkmate in 2 moves. Pip: king to h7. ' +
        'You: queen to g7 with checkmate.',
    ],
    [
      'it takes something for nothing',
      '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1',
      'f3e5 e8e7',
      null,
      "Knight takes the knight on e5. Pip can't take back.",
    ],
    [
      'it takes something bigger',
      '4k3/8/3p4/4r3/8/5N2/8/4K3 w - - 0 1',
      'f3e5 d6e5',
      null,
      'Knight takes the rook on e5. A rook is worth more than your knight.',
    ],
    [
      'it forks',
      'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
      'd5c7 e8d7',
      null,
      "Knight to c7 with check. It attacks Pip's king and rook at once.",
    ],
    [
      'it pins',
      '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1',
      'f1b5 e8d7',
      null,
      "Bishop to b5. It pins Pip's knight to the king.",
    ],
    [
      'it pins something bigger, which counts more than safety',
      '2r2k2/4q3/1Pp4p/p7/3BBPp1/4P3/P4PKP/2R5 w - - 1 38',
      'd4c5 e7c5',
      null,
      "Bishop to c5. It pins Pip's queen to the king.",
    ],
    [
      'it wins something a few moves later, told move by move',
      '3k3r/8/8/8/8/8/8/R5K1 w - - 0 1',
      'a1a8 d8d7 a8h8 d7e6',
      null,
      'Rook to a8 with check. It wins material. Pip: king to d7. ' +
        'You: rook takes the rook on h8.',
    ],
    [
      'it trades',
      'rnbqkbnr/ppp2ppp/4p3/3P4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3',
      'd5e6 c8e6',
      null,
      'Pawn on d5 takes the pawn on e6. It trades a pair of pawns, which suits you here.',
    ],
    [
      'it brings a piece to safety',
      '4k3/8/8/4r3/8/8/4N3/K7 w - - 0 1',
      'e2c3 e5e1',
      null,
      'Knight to c3. It brings your knight to safety.',
    ],
    [
      'it protects a piece',
      '4k3/8/8/4r3/8/8/4N3/K6B w - - 0 1',
      'h1f3 e8e7',
      null,
      'Bishop to f3. It protects your knight on e2.',
    ],
    [
      'it castles',
      '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1',
      'e1g1 e8e7',
      null,
      'Castles kingside. It brings your king to safety.',
    ],
    [
      'it checks',
      '4k3/8/8/8/8/8/8/K6R w - - 0 1',
      'h1e1 e8d7',
      null,
      'Rook to e1 with check. Pip has to answer it.',
    ],
    [
      'it brings a piece out',
      START,
      'g1f3 d7d5',
      null,
      'Knight to f3. It brings your knight into the game.',
    ],
    [
      'otherwise it names the answer',
      START,
      'e2e4 e7e5',
      null,
      "Pawn to e4. It is stronger. Pip's best answer: pawn to e5.",
    ],
  ])('%s', (_, fen, line, mate, words) => {
    expect(good(fen, line, mate)).toBe(words);
  });

  it('does not claim to save what was safe, or what is still lost', () => {
    expect(good('4k3/8/8/4r3/8/8/3PN3/K7 w - - 0 1', 'd2d4 e5e2')).not.toContain(
      'knight on e2 safe',
    );
    // it was protected all along
    expect(good('4k3/8/8/4r3/8/8/4N3/K4B2 w - - 0 1', 'a1b1 e8e7')).not.toContain('safe');
    // still nothing protects it
    expect(good('4k3/8/8/4r3/8/8/K3N3/8 w - - 0 1', 'a2b2 e8e7')).toContain('stronger');
  });

  it('a try that forces mate counts its own move', () => {
    expect(whyGood('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', mv('f6f7'), pip('h8h7 g1g7', 1, -1))).toBe(
      'King to f7. It forces checkmate in 2 moves. Pip: king to h7. ' +
        'You: queen to g7 with checkmate.',
    );
  });
});

describe('what happened', () => {
  const LOOSE = '4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1';

  it('a missed mate or piece is told without the move', () => {
    const fen = '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1';
    const mate = moment(fen, 'a1b1', mine('e1e8', 1, 1), {
      after: pip('g8f8'),
      missedMate: true,
    });
    expect(whatHappened(mate, fen)).toBe('King to b1. But you had checkmate in one move here.');
    const piece = moment(LOOSE, 'f3g1', mine('f3e5'), { after: pip('e8e7') });
    expect(whatHappened(piece, LOOSE)).toBe(
      'Knight to g1. But Pip had left something for you to take.',
    );
  });

  it('a great move is praised', () => {
    const great = moment(LOOSE, 'f3e5', mine('f3e5'), { after: pip('e8e7'), kind: 'great' });
    expect(whatHappened(great, LOOSE)).toBe(
      "Knight takes the knight on e5. Pip can't take back. Nothing else was nearly as good.",
    );
  });
});
