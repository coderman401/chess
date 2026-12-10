import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Placeholder; the real page arrives in a later task. */
@Component({
  selector: 'app-online-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p class="placeholder">Play online: coming soon</p>',
})
export class OnlinePage {}
