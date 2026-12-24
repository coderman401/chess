import { Chess } from 'chess.js';
import { Color, GameResult, MoveInput, PieceType } from './types';

const VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export interface HistoryEntry {
  san: string;
  from: string;
  to: string;
  color: Color;
  /** The piece this move took, if any (also en passant). */
  captured?: PieceType;
}

/** Local (pass & play / vs computer) game state, backed by chess.js. No Angular dependency. */
export class LocalGame {
  private chess = new Chess();

  /** Replays `moves`; throws if any is illegal. */
  constructor(moves: MoveInput[] = []) {
    for (const m of moves) {
      if (!this.move(m)) throw new Error('Illegal move in history');
    }
  }

  fen(): string {
    return this.chess.fen();
  }

  turn(): Color {
    return this.chess.turn();
  }

  /** Returns null for an illegal move. Promotion defaults to a queen. */
  move(m: MoveInput): { san: string } | null {
    try {
      const r = this.chess.move({ from: m.from, to: m.to, promotion: m.promotion ?? 'q' });
      return { san: r.san };
    } catch {
      return null;
    }
  }

  undo(plies: number): void {
    for (let i = 0; i < plies; i++) {
      if (!this.chess.undo()) break;
    }
  }

  legalTargets(square: string): string[] {
    try {
      return [
        ...new Set(this.chess.moves({ square: square as never, verbose: true }).map((m) => m.to)),
      ];
    } catch {
      return [];
    }
  }

  history(): HistoryEntry[] {
    return this.chess.history({ verbose: true }).map((m) => ({
      san: m.san,
      from: m.from,
      to: m.to,
      color: m.color,
      ...(m.captured && { captured: m.captured }),
    }));
  }

  lastMove(): HistoryEntry | null {
    return this.history().at(-1) ?? null;
  }

  inCheck(): boolean {
    return this.chess.inCheck();
  }

  kingSquare(color: Color): string | null {
    for (const row of this.chess.board()) {
      for (const p of row) {
        if (p && p.type === 'k' && p.color === color) return p.square;
      }
    }
    return null;
  }

  result(): GameResult | null {
    const c = this.chess;
    if (c.isCheckmate()) return { winner: c.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' };
    if (c.isStalemate()) return { winner: null, reason: 'stalemate' };
    if (c.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' };
    if (c.isThreefoldRepetition()) return { winner: null, reason: 'threefold' };
    if (c.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty-move' };
    return null;
  }

  /**
   * Captured pieces per capturing side: `w` = pieces White has captured (black pieces taken),
   * `b` = pieces Black has captured (white pieces taken).
   */
  captured(): { w: PieceType[]; b: PieceType[] } {
    const out: { w: PieceType[]; b: PieceType[] } = { w: [], b: [] };
    for (const m of this.chess.history({ verbose: true })) {
      if (m.captured) out[m.color].push(m.captured);
    }
    return out;
  }

  /** White minus black material, from captures (1/3/3/5/9). */
  materialDiff(): number {
    const c = this.captured();
    const sum = (a: PieceType[]) => a.reduce((s, p) => s + VALUES[p], 0);
    return sum(c.w) - sum(c.b);
  }

  toJSON(): { moves: MoveInput[] } {
    return {
      moves: this.chess.history({ verbose: true }).map((m) => {
        const mv: MoveInput = { from: m.from, to: m.to };
        if (m.promotion) mv.promotion = m.promotion as MoveInput['promotion'];
        return mv;
      }),
    };
  }

  static fromJSON(data: unknown): LocalGame {
    try {
      const moves = (data as { moves?: unknown } | null)?.moves;
      if (!Array.isArray(moves)) return new LocalGame();
      const clean: MoveInput[] = moves.map((m: unknown) => {
        const o = m as Partial<MoveInput> | null;
        if (!o || typeof o.from !== 'string' || typeof o.to !== 'string')
          throw new Error('bad move');
        const mv: MoveInput = { from: o.from, to: o.to };
        if (o.promotion !== undefined) {
          if (!['q', 'r', 'b', 'n'].includes(o.promotion)) throw new Error('bad promotion');
          mv.promotion = o.promotion;
        }
        return mv;
      });
      return new LocalGame(clean);
    } catch {
      return new LocalGame();
    }
  }
}
