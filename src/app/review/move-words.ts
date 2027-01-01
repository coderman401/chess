import { HistoryEntry } from '../chess/local-game';
import { PIECE_LABELS, PieceType } from '../chess/types';

/** The piece that made the move; for castling the king. */
export function pieceMoved(m: Pick<HistoryEntry, 'san'>): PieceType {
  const first = m.san[0];
  if (first === 'O') return 'k';
  return 'KQRBN'.includes(first) ? (first.toLowerCase() as PieceType) : 'p';
}

/**
 * The move as a person would say it, such as `knight to e5` or `pawn on a5 takes the pawn on b4`.
 * Where the piece came from is only told when it says which one it was. `check` adds that the
 * move gives check or checkmate.
 */
export function moveWords(m: HistoryEntry, check = true): string {
  const san = m.san.replace(/[+#]/g, '');
  const ending = !check
    ? ''
    : m.san.endsWith('#')
      ? ' with checkmate'
      : m.san.endsWith('+')
        ? ' with check'
        : '';
  if (san.startsWith('O-O')) {
    return `castles ${san === 'O-O' ? 'kingside' : 'queenside'}${ending}`;
  }
  const piece = pieceMoved(m);
  // Notation, too, names the square only when two pieces of a kind could go there: `Nbd2`.
  const which = piece === 'p' ? !!m.captured : san.replace('x', '').length > 3;
  const who = which ? `${PIECE_LABELS[piece]} on ${m.from}` : PIECE_LABELS[piece];
  // A pawn taken in passing stands beside the one that takes it.
  const what = !m.captured
    ? `to ${m.to}`
    : m.enPassant
      ? `takes the pawn on ${m.to[0]}${m.from[1]} in passing`
      : `takes the ${PIECE_LABELS[m.captured]} on ${m.to}`;
  const becomes = m.promotion ? ` and becomes a ${PIECE_LABELS[m.promotion]}` : '';
  return `${who} ${what}${becomes}${ending}`;
}

/** `words` as the start of a sentence. */
export function capitalized(words: string): string {
  return words[0].toUpperCase() + words.slice(1);
}
