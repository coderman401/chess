import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Placeholder; the real page arrives in a later task. */
@Component({
  selector: 'app-computer-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p class="placeholder">Play the computer: coming soon</p>',
})
export class ComputerPage {}
