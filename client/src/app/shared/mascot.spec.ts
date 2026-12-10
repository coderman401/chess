import { TestBed } from '@angular/core/testing';
import { MascotComponent } from './mascot';

describe('MascotComponent', () => {
  it('re-creates the drawing when the mood changes so the animation restarts', async () => {
    const fixture = TestBed.createComponent(MascotComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const first = el.querySelector('svg')!;
    expect(first.getAttribute('class')).toBe('pip idle');

    fixture.componentRef.setInput('mood', 'happy');
    await fixture.whenStable();
    const second = el.querySelector('svg')!;
    expect(second.getAttribute('class')).toBe('pip happy');
    expect(second).not.toBe(first);
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws every mood', async () => {
    const fixture = TestBed.createComponent(MascotComponent);
    const el = fixture.nativeElement as HTMLElement;
    for (const mood of ['idle', 'happy', 'sad', 'think', 'wait'] as const) {
      fixture.componentRef.setInput('mood', mood);
      await fixture.whenStable();
      expect(el.querySelector(`svg.${mood} .ink`)).not.toBeNull();
    }
  });
});
