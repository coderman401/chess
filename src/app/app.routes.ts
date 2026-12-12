import { inject } from '@angular/core';
import { CanMatchFn, Routes } from '@angular/router';
import { DeviceService } from './shared/device';

/** Pass & play only exists on phones and tablets; elsewhere the URL falls through to Computer. */
const onMobileOrTablet: CanMatchFn = () => inject(DeviceService).isMobileOrTablet;

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'computer' },
  {
    path: 'computer',
    loadComponent: () => import('./modes/computer/computer-page').then((m) => m.ComputerPage),
  },
  {
    path: 'pass-and-play',
    canMatch: [onMobileOrTablet],
    loadComponent: () => import('./modes/pass-play/pass-play-page').then((m) => m.PassPlayPage),
  },
  // Reads ?room=CODE (handled by the page itself).
  {
    path: 'online',
    loadComponent: () => import('./modes/online/online-page').then((m) => m.OnlinePage),
  },
  { path: '**', redirectTo: 'computer' },
];
