import { Injectable, signal } from '@angular/core';

/** Whether something is open that isn't to be left by accident: the shell then hides the modes. */
@Injectable({ providedIn: 'root' })
export class FocusMode {
  readonly on = signal(false);
}
