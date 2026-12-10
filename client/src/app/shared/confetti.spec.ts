import { TestBed } from '@angular/core/testing';
import { ConfettiComponent } from './confetti';

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduce && q.includes('reduce'),
    media: q,
  }));
}

describe('ConfettiComponent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows nothing until fired, then a burst each time fire changes', async () => {
    stubMotion(false);
    const fixture = TestBed.createComponent(ConfettiComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.piece').length).toBe(0);

    fixture.componentRef.setInput('fire', 1);
    await fixture.whenStable();
    const first = el.querySelector('.piece');
    expect(el.querySelectorAll('.piece').length).toBe(42);

    fixture.componentRef.setInput('fire', 2);
    await fixture.whenStable();
    expect(el.querySelectorAll('.piece').length).toBe(42);
    expect(el.querySelector('.piece')).not.toBe(first);
  });

  it('is skipped when the user prefers reduced motion', async () => {
    stubMotion(true);
    const fixture = TestBed.createComponent(ConfettiComponent);
    fixture.componentRef.setInput('fire', 1);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.piece').length).toBe(0);
  });
});
