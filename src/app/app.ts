import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { ButtonComponent } from '@thehoperitual/ui/button';
import { ButtonToggleComponent, ButtonToggleGroupComponent } from '@thehoperitual/ui/button-toggle';
import { IconComponent } from '@thehoperitual/ui/icon';
import { filter } from 'rxjs';
import { DeviceService } from './shared/device';
import { FocusMode } from './shared/focus-mode';
import { SoundService } from './shared/sound.service';

type Theme = 'light' | 'dark';
const THEME_KEY = 'chess-theme';

const MODES = [
  { path: 'computer', label: 'Computer', icon: 'smart_toy' },
  { path: 'pass-and-play', label: 'Pass & play', icon: 'group' },
  { path: 'online', label: 'Online', icon: 'public' },
] as const;

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* storage unavailable */
  }
  try {
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    /* no matchMedia */
  }
  return 'light';
}

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    ButtonComponent,
    ButtonToggleGroupComponent,
    ButtonToggleComponent,
    IconComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);

  /** Pass & play is only offered on phones and tablets. */
  protected readonly modes = inject(DeviceService).isMobileOrTablet
    ? MODES
    : MODES.filter((m) => m.path !== 'pass-and-play');
  protected readonly mode = signal<string>(this.modeFromUrl(this.router.url));
  protected readonly theme = signal<Theme>(readStoredTheme());
  /** In a review the modes are hidden. */
  protected readonly focused = inject(FocusMode).on.asReadonly();
  private readonly sound = inject(SoundService);
  protected readonly soundOn = this.sound.enabled;

  constructor() {
    this.applyTheme(this.theme());
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((e) => this.mode.set(this.modeFromUrl(e.urlAfterRedirects)));
  }

  protected selectMode(path: unknown): void {
    if (typeof path === 'string' && path !== this.mode()) {
      this.mode.set(path);
      void this.router.navigate(['/', path]);
    }
  }

  protected toggleTheme(): void {
    const next: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(next);
    this.applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }

  protected toggleSound(): void {
    this.sound.toggle();
  }

  private applyTheme(theme: Theme): void {
    document.documentElement.setAttribute('data-theme', theme);
  }

  private modeFromUrl(url: string): string {
    const seg = url.split(/[?#]/)[0].split('/').filter(Boolean)[0];
    return this.modes.some((m) => m.path === seg) ? seg : 'computer';
  }
}
