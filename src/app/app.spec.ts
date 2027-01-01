import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { DeviceService } from './shared/device';
import { FocusMode } from './shared/focus-mode';

/** Runs the app as if on a phone / tablet (true) or a desktop (false). */
function onDevice(isMobileOrTablet: boolean) {
  TestBed.overrideProvider(DeviceService, { useValue: { isMobileOrTablet } });
}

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
    onDevice(true);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/pass-and-play');
    expect(router.url).toBe('/pass-and-play');
    await router.navigateByUrl('/online?room=ABCD');
    expect(router.url).toBe('/online?room=ABCD');
  });

  it('on a desktop, hides Pass & play and sends its URL to Computer', async () => {
    onDevice(false);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/pass-and-play');
    expect(router.url).toBe('/computer');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const text =
      (fixture.nativeElement as HTMLElement).querySelector('kin-button-toggle-group')
        ?.textContent ?? '';
    expect(text).toContain('Computer');
    expect(text).toContain('Online');
    expect(text).not.toContain('Pass & play');
    await router.navigateByUrl('/online');
    expect(router.url).toBe('/online');
  });

  it('hides the modes, and only them, in a review', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const focus = TestBed.inject(FocusMode);
    focus.on.set(true);
    await fixture.whenStable();
    expect(el.querySelector('kin-button-toggle-group')).toBeNull();
    expect(el.querySelector('[data-testid="sound-toggle"]')).not.toBeNull();
    focus.on.set(false);
    await fixture.whenStable();
    expect(el.querySelector('kin-button-toggle-group')).not.toBeNull();
  });

  it('has a footer crediting the author, linking to their site', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const footer = (fixture.nativeElement as HTMLElement).querySelector('footer')!;
    expect(footer.textContent).toContain('Made by');
    expect(footer.textContent).toContain('Realtime play powered by Socket.IO');
    const link = footer.querySelector<HTMLAnchorElement>('a')!;
    expect(link.textContent?.trim()).toBe('Coderman401');
    expect(link.href).toBe('https://kishanpanchal.in/');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  it('links the Stockfish licence from the footer', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      'footer [data-testid="licences-link"]',
    )!;
    expect(link.textContent?.trim()).toBe('Licences');
    expect(link.getAttribute('href')).toBe('/engine/Copying.txt');
    expect(link.title).toContain('Stockfish');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  it('links the privacy policy from the footer', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      'footer [data-testid="privacy-link"]',
    )!;
    expect(link.textContent?.trim()).toBe('Privacy policy');
    expect(link.getAttribute('href')).toBe('/privacy/');
  });

  it('shows the title and the three mode switches on a phone or tablet', async () => {
    onDevice(true);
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
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    document.documentElement.setAttribute('data-theme', 'light');
  });

  it('toggles the sound button state with a fixed label and remembers it', async () => {
    localStorage.clear();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const btn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="sound-toggle"]',
    )!;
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
    const btn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="theme-toggle"]',
    )!;
    btn.click();
    await fixture.whenStable();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('chess-theme')).toBe('dark');
    btn.click();
    await fixture.whenStable();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
