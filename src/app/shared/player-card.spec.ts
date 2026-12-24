import { TestBed } from '@angular/core/testing';
import { formatClock, LOW_TIME_MS, PlayerCardComponent } from './player-card';

describe('formatClock', () => {
  it('shows m:ss at 20 s and above', () => {
    expect(formatClock(5 * 60_000)).toBe('5:00');
    expect(formatClock(30 * 60_000)).toBe('30:00');
    expect(formatClock(65_400)).toBe('1:05');
    expect(formatClock(20_000)).toBe('0:20');
    expect(formatClock(20_999)).toBe('0:20');
  });

  it('shows tenths under 20 s', () => {
    expect(formatClock(19_999)).toBe('0:19.9');
    expect(formatClock(12_450)).toBe('0:12.4');
    expect(formatClock(9_050)).toBe('0:09.0');
    expect(formatClock(0)).toBe('0:00.0');
  });

  it('clamps negative and non-finite time to zero', () => {
    expect(formatClock(-250)).toBe('0:00.0');
    expect(formatClock(Number.NaN)).toBe('0:00.0');
  });

  it('uses a 20 s low-time threshold', () => {
    expect(LOW_TIME_MS).toBe(20_000);
  });
});

describe('PlayerCardComponent', () => {
  async function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(PlayerCardComponent);
    const base = {
      name: 'Alex',
      color: 'w',
      clockMs: null,
      running: false,
      captured: [],
      materialDiff: 0,
      score: null,
      badge: null,
      isTurn: false,
    };
    for (const [k, v] of Object.entries({ ...base, ...inputs })) {
      fixture.componentRef.setInput(k, v);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('hides the clock when clockMs is null', async () => {
    const el = await render({ clockMs: null });
    expect(el.querySelector('.clock')).toBeNull();
    expect(el.textContent).toContain('Alex');
  });

  it('shows the clock and marks low time under 20 s', async () => {
    let el = await render({ clockMs: 90_000 });
    expect(el.querySelector('.clock')?.textContent?.trim()).toBe('1:30');
    expect(el.querySelector('.clock')?.classList).not.toContain('low');

    el = await render({ clockMs: 12_400, running: true });
    expect(el.querySelector('.clock')?.textContent?.trim()).toBe('0:12.4');
    expect(el.querySelector('.clock')?.classList).toContain('low');
  });

  it('shows captured pieces, points, score and badge', async () => {
    const el = await render({
      captured: ['p', 'p', 'n'],
      materialDiff: 3,
      score: 2,
      badge: 'offline',
    });
    expect(el.querySelectorAll('.captured .cap').length).toBe(3);
    expect(el.querySelector('.points')?.textContent?.trim()).toBe('3 points');
    expect(el.querySelector('.score')?.textContent?.trim()).toBe('2');
    expect(el.textContent).toContain('offline');
  });

  it('shows points gained going up and points lost going down, and nothing when level', async () => {
    let chip = (await render({ materialDiff: 1 })).querySelector('.points')!;
    expect(chip.classList).toContain('up');
    expect(chip.textContent?.trim()).toBe('1 point');
    expect(chip.getAttribute('aria-label')).toBe('Up 1 point');

    chip = (await render({ materialDiff: -4 })).querySelector('.points')!;
    expect(chip.classList).not.toContain('up');
    expect(chip.textContent?.trim()).toBe('4 points');
    expect(chip.getAttribute('aria-label')).toBe('Down 4 points');

    expect((await render({ materialDiff: 0 })).querySelector('.points')).toBeNull();
  });

  it('has a clock icon next to the time', async () => {
    const el = await render({ clockMs: 90_000 });
    expect(el.querySelector('.clock svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.clock')?.getAttribute('aria-label')).toBe('Clock 1:30');
  });
});
