import { ChessClock } from './chess-clock';

describe('ChessClock', () => {
  let t: number;
  const now = () => t;
  beforeEach(() => (t = 1000));

  it('does not run until started', () => {
    const c = new ChessClock({ w: 1_000_000, b: 1_000_000 }, now);
    t += 5000;
    expect(c.remaining('w')).toBe(1_000_000);
  });

  it('counts down the running side', () => {
    const c = new ChessClock({ w: 1_000_000, b: 1_000_000 }, now);
    c.start('w');
    t += 1000;
    expect(c.remaining('w')).toBe(999_000);
    expect(c.remaining('b')).toBe(1_000_000);
  });

  it('switch banks time and runs the other side', () => {
    const c = new ChessClock({ w: 1_000_000, b: 1_000_000 }, now);
    c.start('w');
    t += 1000;
    c.switch();
    t += 2000;
    expect(c.remaining('w')).toBe(999_000);
    expect(c.remaining('b')).toBe(998_000);
  });

  it('switch is a no-op when paused', () => {
    const c = new ChessClock({ w: 10, b: 10 }, now);
    c.switch();
    t += 5;
    expect(c.remaining('w')).toBe(10);
    expect(c.remaining('b')).toBe(10);
  });

  it('pause stops both', () => {
    const c = new ChessClock({ w: 1000, b: 1000 }, now);
    c.start('b');
    t += 300;
    c.pause();
    t += 5000;
    expect(c.remaining('b')).toBe(700);
    expect(c.remaining('w')).toBe(1000);
  });

  it('flags at zero and never goes negative', () => {
    const c = new ChessClock({ w: 1000, b: 1000 }, now);
    expect(c.flagged()).toBeNull();
    c.start('w');
    t += 1000;
    expect(c.flagged()).toBe('w');
    t += 1000;
    expect(c.remaining('w')).toBe(0);
  });

  it('round-trips JSON, restored paused', () => {
    const c = new ChessClock({ w: 1000, b: 1000 }, now);
    c.start('w');
    t += 400;
    const data = JSON.parse(JSON.stringify(c.toJSON()));
    t += 9999;
    const r = ChessClock.fromJSON(data, now)!;
    expect(r.remaining('w')).toBe(600);
    t += 5000;
    expect(r.remaining('w')).toBe(600);
    r.start('b');
    t += 100;
    expect(r.remaining('b')).toBe(900);
  });

  it('fromJSON returns null on invalid data', () => {
    expect(ChessClock.fromJSON('x', now)).toBeNull();
    expect(ChessClock.fromJSON(null, now)).toBeNull();
    expect(ChessClock.fromJSON({ w: 1 }, now)).toBeNull();
    expect(ChessClock.fromJSON({ w: -1, b: 5 }, now)).toBeNull();
    expect(ChessClock.fromJSON({ w: 'a', b: 5 }, now)).toBeNull();
  });
});
