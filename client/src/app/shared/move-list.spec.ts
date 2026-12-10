import { TestBed } from '@angular/core/testing';
import { MoveListComponent, pairMoves } from './move-list';

const sans = (...s: string[]) => s.map((san) => ({ san }));

describe('pairMoves', () => {
  it('numbers White / Black pairs', () => {
    expect(pairMoves(sans('e4', 'e5', 'Nf3'))).toEqual([
      { n: 1, white: 'e4', black: 'e5' },
      { n: 2, white: 'Nf3', black: null },
    ]);
    expect(pairMoves([])).toEqual([]);
  });
});

describe('MoveListComponent', () => {
  it('renders the pairs and marks the latest move', async () => {
    const fixture = TestBed.createComponent(MoveListComponent);
    fixture.componentRef.setInput('moves', sans('e4', 'e5', 'Nf3'));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const rows = el.querySelectorAll('li');
    expect(rows.length).toBe(2);
    const cells = (li: Element) => Array.from(li.children).map((c) => c.textContent?.trim());
    expect(cells(rows[0])).toEqual(['1.', 'e4', 'e5']);
    expect(cells(rows[1])).toEqual(['2.', 'Nf3', '']);
    expect(el.querySelector('.latest')?.textContent).toBe('Nf3');

    fixture.componentRef.setInput('moves', sans('e4', 'e5', 'Nf3', 'Nc6'));
    await fixture.whenStable();
    expect(el.querySelector('.latest')?.textContent).toBe('Nc6');
  });

  it('shows an empty state', async () => {
    const fixture = TestBed.createComponent(MoveListComponent);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No moves yet');
  });
});
