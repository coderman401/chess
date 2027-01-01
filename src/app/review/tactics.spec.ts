import { Scene } from './tactics';
import { mv } from './testing';

const gain = (fen: string, move: string) => new Scene(fen).captureGain(mv(move));

describe('what a capture wins', () => {
  it('everything, when nothing protects the piece', () => {
    expect(gain('4k3/8/8/4n3/8/5N2/8/4K3 w - - 0 1', 'f3e5')).toBe(3);
  });
  it('the difference, when it is taken back', () => {
    expect(gain('4k3/8/3p4/4r3/8/5N2/8/4K3 w - - 0 1', 'f3e5')).toBe(2);
    expect(gain('4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1', 'f3e5')).toBe(-2);
  });
  it('taking back stops where it no longer pays', () => {
    // Rook takes, and Black's queen would be lost for it.
    expect(gain('3qk3/8/8/3p4/8/8/3R4/3RK3 w - - 0 1', 'd2d5')).toBe(1);
  });
  it('a pinned piece protects nothing', () => {
    expect(gain('4k3/4n3/8/3p4/8/2N5/8/4RK2 w - - 0 1', 'c3d5')).toBe(1);
  });
  it('nothing without a capture, and a pawn en passant', () => {
    expect(gain('4k3/8/8/8/8/5N2/8/4K3 w - - 0 1', 'f3e5')).toBe(0);
    expect(gain('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')).toBe(1);
  });
});

describe('a fork', () => {
  const forked = (fen: string, move: string) =>
    new Scene(fen).play(mv(move)).forkedFrom(move.slice(2));

  it("is two bigger pieces attacked by one that can't be taken", () => {
    expect(forked('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7')).toEqual(['k', 'r']);
  });
  it('is none when the piece just gets taken', () => {
    expect(forked('r2qk3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7')).toEqual([]);
  });
  it('is none with a protected piece of the same worth', () => {
    expect(forked('r5k1/8/b2n4/8/8/8/5B2/4K3 w - - 0 1', 'f2g3')).toEqual([]);
  });
});

it('a pin names the piece between the bishop and the king', () => {
  const pinned = (fen: string, move: string) =>
    new Scene(fen).play(mv(move)).pinnedFrom(move.slice(2));
  expect(pinned('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')).toBe('n');
  expect(pinned('4k3/3p4/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5')).toBeNull();
  expect(pinned('4k3/8/8/3q4/8/8/8/R3K3 w - - 0 1', 'a1a8')).toBeNull(); // a check, no pin
  expect(pinned('4k3/8/4n3/8/8/8/3K4/R7 w - - 0 1', 'a1e1')).toBe('n');
});

describe('in danger', () => {
  it('is what the other side could win now, the best first', () => {
    expect(new Scene('4k3/8/3p4/r3N3/8/8/8/R3K3 w - - 0 1').inDanger).toEqual(['a1', 'e5']);
  });
  it('is nothing while in check', () => {
    expect(new Scene('4r1k1/8/8/1p6/N7/8/8/4K3 w - - 0 1').inDanger).toEqual([]);
  });
});
