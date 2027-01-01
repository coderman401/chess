import { HistoryEntry, inputOf } from '../chess/local-game';
import { MoveInput, PIECE_LABELS, PIECE_POINTS, PieceType, sameMove } from '../chess/types';
import { Judgement, Moment } from './game-review';
import { capitalized, moveWords } from './move-words';
import { Scene } from './tactics';

/*
  The words of a review, for people who don't read chess notation: first the move, then what it
  does. Every sentence says something the position itself shows; where nothing simple can be
  shown, it names the engine's answer and claims no more.

  Kept in step with the mobile app (chess-mobile, lib/core/review/explain.dart).
*/

/** A person hardly follows a longer line, told in words. */
const SHOWN_MOVES = 3;
const fits = (moves: number) => moves <= SHOWN_MOVES;

/**
 * What went wrong with the move of `m`, or why it was great. It doesn't give the better move
 * away. `fen` is the position before it.
 */
export function whatHappened(m: Moment, fen: string): string {
  if (m.kind === 'great') return whyBest(m, fen);
  const played = sentence(m.played);
  if (m.missedMate) {
    const mate = m.before.mate!;
    return mate === 1
      ? `${played} But you had checkmate in one move here.`
      : `${played} But you could have forced checkmate in ${mate} moves here.`;
  }
  if (m.kind === 'mistake') return whyNot(fen, inputOf(m.played), m.after);
  return new Scene(fen).captureGain(m.best) > 0
    ? `${played} But Pip had left something for you to take.`
    : `${played} But Pip's last move had given you a better chance.`;
}

/** What is wrong with `move`, played in `fen`, when the game then stands as `after` says. */
export function whyNot(fen: string, move: MoveInput, after: Judgement): string {
  const found = trouble(fen, move, after);
  if (found) return found;
  const before = new Scene(fen);
  const reply = before.play(move).entry(after.lines[0].moves[0]);
  return (
    `${sentence(before.entry(move))} Your position gets worse. ` +
    `Pip's best answer: ${moveWords(reply)}.`
  );
}

/** Why `move`, which the player tried in `m`, isn't the one to find. */
export function whyNotThat(m: Moment, fen: string, move: MoveInput, after: Judgement): string {
  const found = trouble(fen, move, after);
  if (found) return found;
  const tried = sentence(new Scene(fen).entry(move));
  return m.missedMate
    ? `${tried} That's no checkmate yet. Look for one.`
    : `${tried} That isn't bad, but there is a stronger move.`;
}

/** The plain harm in `move`, if there is any that the position shows. */
function trouble(fen: string, move: MoveInput, after: Judgement): string | null {
  const before = new Scene(fen);
  const scene = before.play(move);
  const played = sentence(before.entry(move));
  if (!after.lines.length) {
    return scene.isStalemate
      ? `${played} That's stalemate: Pip has no legal move, so the game is a draw.`
      : `${played} That ends the game in a draw.`;
  }
  if (after.mate !== null && after.mate < 0) {
    return after.mate === -1
      ? `${played} Now Pip can checkmate you with the next move.`
      : `${played} Now Pip can force checkmate in ${-after.mate} moves.`;
  }

  const line = after.lines[0].moves;
  const reply = line[0];
  const replied = scene.play(reply);
  const answer = `Pip's answer: ${moveWords(scene.entry(reply))}.`;
  const taken = scene.takenBy(reply);
  const won = before.takenBy(move);
  if (taken && scene.captureGain(reply) > (won ? PIECE_POINTS[won] : 0)) {
    const mine = `your ${PIECE_LABELS[taken]} on ${reply.to}`;
    if (won && reply.to === move.to) {
      return `${played} But Pip can take your ${PIECE_LABELS[taken]}, which is worth more.`;
    }
    if (!replied.canTake(reply.to)) {
      return `${played} Now nothing protects ${mine}, so Pip can take it.`;
    }
    const taker = scene.pieceAt(reply.from)!;
    return PIECE_POINTS[taker] < PIECE_POINTS[taken] && taker !== 'k'
      ? `${played} Now Pip can take ${mine} with a ${PIECE_LABELS[taker]}, which is worth less.`
      : `${played} Now Pip can win ${mine}.`;
  }
  const forked = replied.forkedFrom(reply.to);
  if (forked.length) return `${played} ${answer} It attacks your ${both(forked)} at once.`;
  const pinned = replied.pinnedFrom(reply.to);
  if (pinned) return `${played} ${answer} It pins your ${PIECE_LABELS[pinned]} to your king.`;
  const n = before.winsMaterialIn([move, ...line], true);
  if (n !== null && n > 1) {
    return fits(n - 1)
      ? `${played} Now Pip wins material. ${turns(scene, line.slice(0, n - 1))}`
      : `${played} Now Pip can win material. ${answer}`;
  }
  return null;
}

/** Why the best move of `m` was the one to play. `fen` is the position before it. */
export function whyBest(m: Moment, fen: string): string {
  const first = m.before.lines[0];
  const same = !!first && sameMove(first.moves[0], m.best);
  const reason = why(
    fen,
    m.best,
    same ? first.moves : [m.best],
    same ? m.before.mate : null,
    m.kind !== 'great' && (m.after.mate ?? 0) < 0,
  );
  return m.kind === 'great' && !m.played.san.endsWith('#')
    ? `${reason} Nothing else was nearly as good.`
    : reason;
}

/** Why `move`, which the player found instead of the best one, is good as well. */
export function whyGood(fen: string, move: MoveInput, after: Judgement): string {
  return why(
    fen,
    move,
    [move, ...(after.lines[0]?.moves ?? [])],
    after.mate !== null && after.mate > 0 ? after.mate + 1 : null,
  );
}

function why(
  fen: string,
  move: MoveInput,
  line: MoveInput[],
  mate: number | null,
  stopsMate = false,
): string {
  const before = new Scene(fen);
  const scene = before.play(move);
  const entry = before.entry(move);
  const piece = before.pieceAt(move.from)!;
  if (entry.san.endsWith('#')) {
    return `${capitalized(moveWords(entry, false))}. That's checkmate!`;
  }
  const played = sentence(entry);
  const rest = line.slice(1);
  if (mate !== null && mate > 0) {
    const start = `${played} It forces checkmate in ${mate} moves.`;
    return fits(rest.length) && line.length === mate * 2 - 1
      ? `${start} ${turns(scene, rest)}`
      : start;
  }
  if (stopsMate) return `${played} It stops the checkmate.`;

  const taken = before.takenBy(move);
  const gain = before.captureGain(move);
  if (taken && gain > 0) {
    if (!scene.canTake(move.to)) return `${played} Pip can't take back.`;
    if (PIECE_POINTS[piece] < PIECE_POINTS[taken]) {
      return `${played} A ${PIECE_LABELS[taken]} is worth more than your ${PIECE_LABELS[piece]}.`;
    }
    return gain === PIECE_POINTS[taken]
      ? `${played} Pip would lose more by taking back.`
      : `${played} You win material in the exchange on ${move.to}.`;
  }
  const forked = scene.forkedFrom(move.to);
  if (forked.length) return `${played} It attacks Pip's ${both(forked)} at once.`;
  const pinned = scene.pinnedFrom(move.to);
  const pins = pinned && `${played} It pins Pip's ${PIECE_LABELS[pinned]} to the king.`;
  if (pins && PIECE_POINTS[pinned] > PIECE_POINTS[piece]) return pins;
  const saved = rescue(before, scene, move);
  if (saved) return `${played} ${saved}`;
  if (pins) return pins;
  const n = before.winsMaterialIn(line);
  if (n !== null) {
    return fits(n - 1)
      ? `${played} It wins material. ${turns(scene, rest.slice(0, n - 1))}`
      : `${played} It wins material a few moves later.`;
  }
  if (taken && PIECE_POINTS[taken] === PIECE_POINTS[piece]) {
    return taken === piece
      ? `${played} It trades a pair of ${PIECE_LABELS[piece]}s, which suits you here.`
      : `${played} It trades your ${PIECE_LABELS[piece]} for a ${PIECE_LABELS[taken]}, ` +
          'which suits you here.';
  }
  if (move.promotion) return `${played} That is worth far more than a pawn.`;
  if (entry.san.startsWith('O-O')) return `${played} It brings your king to safety.`;
  if (scene.isCheck) return `${played} Pip has to answer it.`;
  if (before.moveNumber <= 12 && 'nb'.includes(piece) && '18'.includes(move.from[1])) {
    return `${played} It brings your ${PIECE_LABELS[piece]} into the game.`;
  }
  return line.length > 1
    ? `${played} It is stronger. Pip's best answer: ${moveWords(scene.entry(line[1]))}.`
    : `${played} It is stronger.`;
}

/** `Knight to e5.` */
function sentence(move: HistoryEntry): string {
  return `${capitalized(moveWords(move))}.`;
}

/** How the game goes on from `scene`, where Pip is to move: `Pip: king to h7. You: queen to g7.` */
function turns(scene: Scene, moves: MoveInput[]): string {
  return moves
    .map((move, i) => {
      const words = `${i % 2 ? 'You' : 'Pip'}: ${moveWords(scene.entry(move))}.`;
      scene = scene.play(move);
      return words;
    })
    .join(' ');
}

/** What `move` saves, when something was about to be taken. */
function rescue(before: Scene, after: Scene, move: MoveInput): string | null {
  for (const square of before.inDanger) {
    const piece = PIECE_LABELS[before.pieceAt(square)!];
    if (square === move.from) {
      if (after.canWin(move.to)) continue;
      return `It brings your ${piece} to safety.`;
    }
    if (!after.pieceAt(square) || after.canWin(square)) continue;
    return after.covers(move.to, square)
      ? `It protects your ${piece} on ${square}.`
      : `It keeps your ${piece} on ${square} safe.`;
  }
  return null;
}

function both([first, second]: PieceType[]): string {
  return first === second
    ? `two ${PIECE_LABELS[first]}s`
    : `${PIECE_LABELS[first]} and ${PIECE_LABELS[second]}`;
}
