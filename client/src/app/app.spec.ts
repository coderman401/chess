import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';

describe('App shell', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('creates the app', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it('redirects / to /computer', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    expect(router.url).toBe('/computer');
  });

  it('routes the other two modes', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/pass-and-play');
    expect(router.url).toBe('/pass-and-play');
    await router.navigateByUrl('/online?room=ABCD');
    expect(router.url).toBe('/online?room=ABCD');
  });

  it('shows the title and the three mode switches', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Chess');
    const text = el.querySelector('kin-button-toggle-group')?.textContent ?? '';
    expect(text).toContain('Computer');
    expect(text).toContain('Pass & play');
    expect(text).toContain('Online');
  });

  afterEach(() => {
    try { localStorage.clear(); } catch { /* ignore */ }
    document.documentElement.setAttribute('data-theme', 'light');
  });

  it('toggles the sound button state with a fixed label and remembers it', async () => {
    localStorage.clear();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const btn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="sound-toggle"]')!;
    expect(btn.getAttribute('aria-label')).toBe('Sound');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    btn.click();
    await fixture.whenStable();
    expect(btn.getAttribute('aria-label')).toBe('Sound');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('chess.sound')).toBe('off');
  });

  it('toggles the theme on <html> and remembers it', async () => {
    localStorage.clear();
    document.documentElement.setAttribute('data-theme', 'light');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const btn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="theme-toggle"]')!;
    btn.click();
    await fixture.whenStable();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('chess-theme')).toBe('dark');
    btn.click();
    await fixture.whenStable();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
