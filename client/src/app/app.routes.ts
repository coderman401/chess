import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'computer' },
  { path: 'computer', loadComponent: () => import('./modes/computer/computer-page').then((m) => m.ComputerPage) },
  { path: 'pass-and-play', loadComponent: () => import('./modes/pass-play/pass-play-page').then((m) => m.PassPlayPage) },
  // Reads ?room=CODE (handled by the page itself).
  { path: 'online', loadComponent: () => import('./modes/online/online-page').then((m) => m.OnlinePage) },
  { path: '**', redirectTo: 'computer' },
];
