import { TestBed } from '@angular/core/testing';
import { BREAK_MS, BrokenKingComponent, BURST_MS, SHARDS } from './broken-king';

type Point = readonly [number, number];

function area(points: readonly Point[]): number {
  return Math.abs(
    points.reduce((sum, [x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length];
      return sum + (x * ny - nx * y) / 2;
    }, 0),
  );
}

describe('BrokenKingComponent', () => {
  it('cuts the whole drawing into 6 to 8 chunks, with nothing missing or doubled', () => {
    expect(SHARDS.length).toBeGreaterThanOrEqual(6);
    expect(SHARDS.length).toBeLessThanOrEqual(8);
    expect(SHARDS.reduce((sum, s) => sum + area(s.points), 0)).toBeCloseTo(100 * 100);
  });

  it('every chunk comes to rest on the lower part of its own square', () => {
    for (const { rest } of SHARDS) {
      expect(rest.x).toBeGreaterThan(10);
      expect(rest.x).toBeLessThan(90);
      expect(rest.y).toBeGreaterThan(50);
      expect(rest.y).toBeLessThan(95);
    }
  });

  it('is over well before the 3 s result toast', () => {
    expect(BURST_MS).toBeLessThan(BREAK_MS);
    expect(BREAK_MS).toBeLessThanOrEqual(1500);
  });

  it('draws every chunk from the king of that colour, hidden from assistive tech', async () => {
    const fixture = TestBed.createComponent(BrokenKingComponent);
    fixture.componentRef.setInput('color', 'b');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const shards = [...el.querySelectorAll<HTMLElement>('.shard')];
    expect(shards.length).toBe(SHARDS.length);
    for (const s of shards) expect(s.querySelector('svg')?.outerHTML).toContain('--piece-black');
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});
