import { Chess, Square } from 'chess.js';
import { entryOf, HistoryEntry } from '../chess/local-game';
import { Color, MoveInput, PIECE_POINTS, PieceType } from '../chess/types';

// a1, b1 … h8
const SQUARES = Array.from(
  { length: 64 },
  (_, i) => `${'abcdefgh'[i % 8]}${Math.floor(i / 8) + 1}` as Square,
);

const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/** By worth, with the king above everything. */
const rank = (type: PieceType) => (type === 'k' ? 100 : PIECE_POINTS[type]);

/** A position, and what a person would see in it: what can be taken, and what is attacked. */
export class Scene {
  private readonly chess: Chess;

  constructor(readonly fen: string) {
    this.chess = new Chess(fen, { skipValidation: true });
  }

  get isStalemate(): boolean {
    return this.chess.isStalemate();
  }

  get isCheck(): boolean {
    return this.chess.inCheck();
  }

  /** How many moves each side has played, plus one. */
  get moveNumber(): number {
    return this.chess.moveNumber();
  }

  private get turn(): Color {
    return this.chess.turn();
  }

  play(m: MoveInput): Scene {
    return new Scene(this.made(m).after);
  }

  /** `m` as the history of a game has it. */
  entry(m: MoveInput): HistoryEntry {
    return entryOf(this.made(m));
  }

  private made(m: MoveInput) {
    const move = this.chess.move({ from: m.from, to: m.to, promotion: m.promotion ?? 'q' });
    this.chess.undo();
    return move;
  }

  pieceAt(square: string): PieceType | null {
    return this.chess.get(square as Square)?.type ?? null;
  }

  private colorAt(square: string): Color | null {
    return this.chess.get(square as Square)?.color ?? null;
  }

  /** What `m` takes, if anything. */
  takenBy(m: MoveInput): PieceType | null {
    const there = this.chess.get(m.to as Square);
    if (there) return there.color === this.turn ? null : there.type;
    return this.pieceAt(m.from) === 'p' && m.from[0] !== m.to[0] ? 'p' : null;
  }

  /** Whether the side to move can go to `square` and take what is there. */
  canTake(square: string): boolean {
    return this.cheapestTaker(square) !== null;
  }

  /** Whether the side to move wins something by taking on `square`. */
  canWin(square: string): boolean {
    return this.exchange(square) > 0;
  }

  /**
   * The points `m` wins by taking, when both sides go on taking on that square for as long as it
   * pays them. Negative when it costs more than it brings.
   */
  captureGain(m: MoveInput): number {
    const taken = this.takenBy(m);
    return taken ? PIECE_POINTS[taken] - this.play(m).exchange(m.to) : 0;
  }

  /**
   * What the piece on `square`, which has just moved there, attacks at once: at least two of the
   * king, something worth more than itself, or a piece without protection. Empty when that isn't
   * so, or when it can be taken with a profit.
   */
  forkedFrom(square: string): PieceType[] {
    if (this.exchange(square) > 0) return [];
    const by = this.pieceAt(square)!;
    const targets = this.squaresOf(this.turn)
      .filter((target) => this.covers(square, target) && this.isWorthTaking(target, by))
      .map((target) => this.pieceAt(target)!)
      .sort((a, b) => rank(b) - rank(a));
    return targets.length < 2 ? [] : targets;
  }

  private isWorthTaking(target: Square, by: PieceType): boolean {
    const type = this.pieceAt(target)!;
    if (type === 'k') return true;
    if (type === 'p') return false;
    return PIECE_POINTS[type] > PIECE_POINTS[by] || !this.chess.attackers(target, this.turn).length;
  }

  /**
   * The piece that can't move because the one on `square`, which has just moved there, would
   * then take the king. Pawns don't count.
   */
  pinnedFrom(square: string): PieceType | null {
    const type = this.pieceAt(square)!;
    const king = this.chess.findPiece({ type: 'k', color: this.turn })[0];
    if (!king || !'brq'.includes(type)) return null;
    const files = king.charCodeAt(0) - square.charCodeAt(0);
    const ranks = Number(king[1]) - Number(square[1]);
    const straight = files === 0 || ranks === 0;
    const diagonal = Math.abs(files) === Math.abs(ranks);
    if (!(straight && type !== 'b') && !(diagonal && type !== 'r')) return null;
    if (this.exchange(square) > 0) return null;

    const between: string[] = [];
    for (let i = 1; i < Math.max(Math.abs(files), Math.abs(ranks)); i++) {
      const file = String.fromCharCode(square.charCodeAt(0) + Math.sign(files) * i);
      const at = `${file}${Number(square[1]) + Math.sign(ranks) * i}`;
      if (this.pieceAt(at)) between.push(at);
    }
    if (between.length !== 1 || this.colorAt(between[0]) !== this.turn) return null;
    const pinned = this.pieceAt(between[0])!;
    return pinned === 'p' ? null : pinned;
  }

  /** Whether the piece on `square` protects or attacks what is on `target`. */
  covers(square: string, target: string): boolean {
    return this.chess.attackers(target as Square, this.colorAt(square)!).includes(square as Square);
  }

  /**
   * The pieces of the side to move that the other side would win if it were its turn, what is
   * worth most first. Pawns are left out.
   */
  get inDanger(): string[] {
    if (this.isCheck) return [];
    const fields = this.fen.split(' ');
    fields[1] = other(this.turn);
    fields[3] = '-';
    const theirs = new Scene(fields.join(' '));
    const points = (square: Square) => PIECE_POINTS[this.pieceAt(square)!];
    return this.squaresOf(this.turn)
      .filter((square) => !'pk'.includes(this.pieceAt(square)!) && theirs.canWin(square))
      .sort((a, b) => points(b) - points(a));
  }

  /**
   * The first point in `moves` where the side to move (or the other one) is at least two points
   * up and the next move doesn't take anything: how many moves that is. Null when there is none
   * within six.
   */
  winsMaterialIn(moves: MoveInput[], forOther = false): number | null {
    const side = forOther ? other(this.turn) : this.turn;
    const balance = (scene: Scene) => scene.material(side) - scene.material(other(side));
    const start = balance(this);
    let scene: Scene = this;
    for (const [i, move] of moves.slice(0, 7).entries()) {
      if (i > 0 && scene.takenBy(move) === null && balance(scene) >= start + 2) return i;
      scene = scene.play(move);
    }
    return null;
  }

  private squaresOf(color: Color): Square[] {
    return SQUARES.filter((square) => this.colorAt(square) === color);
  }

  private material(color: Color): number {
    return this.squaresOf(color).reduce((sum, s) => sum + PIECE_POINTS[this.pieceAt(s)!], 0);
  }

  /** What the side to move wins by taking on `square`; 0 when it is better not to. */
  private exchange(square: string): number {
    const taker = this.cheapestTaker(square);
    if (!taker) return 0;
    return Math.max(0, PIECE_POINTS[this.pieceAt(square)!] - this.play(taker).exchange(square));
  }

  private cheapestTaker(square: string): MoveInput | null {
    if (this.colorAt(square) !== other(this.turn)) return null;
    const takers = SQUARES.filter((from) =>
      this.chess.attackers(square as Square, this.turn).includes(from),
    ).sort((a, b) => rank(this.pieceAt(a)!) - rank(this.pieceAt(b)!));
    for (const from of takers) {
      const legal = this.chess
        .moves({ square: from, verbose: true })
        .some((move) => move.to === square);
      if (legal) return { from, to: square }; // a pawn that gets there becomes a queen
    }
    return null;
  }
}
