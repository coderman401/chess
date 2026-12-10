import { TestBed } from '@angular/core/testing';
import { TimeControl } from '../chess/types';
import { TimeControlPickerComponent } from './time-control-picker';

describe('TimeControlPickerComponent', () => {
  async function render(value: TimeControl, allowFree = true) {
    const fixture = TestBed.createComponent(TimeControlPickerComponent);
    fixture.componentRef.setInput('options', [3, 5, 10]);
    fixture.componentRef.setInput('allowFree', allowFree);
    fixture.componentRef.setInput('value', value);
    const emitted: TimeControl[] = [];
    fixture.componentInstance.valueChange.subscribe((v) => emitted.push(v));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const radios = Array.from(el.querySelectorAll<HTMLInputElement>('input'));
    return { fixture, el, radios, emitted };
  }

  it('offers Free time plus each option and marks the current value', async () => {
    const { el, radios } = await render(5);
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Free time, no clock',
      '3 minutes each',
      '5 minutes each',
      '10 minutes each',
    ]);
    expect(el.querySelector('.kin-button-toggle--selected')?.textContent).toContain('5');
  });

  it('hides Free time unless allowed', async () => {
    const { radios } = await render(10, false);
    expect(radios.length).toBe(3);
  });

  it('emits minutes, or null for Free time', async () => {
    const { radios, emitted } = await render(5);
    radios[3].click();
    radios[0].click();
    expect(emitted).toEqual([10, null]);
  });

  it('snaps back to the bound value when the parent does not adopt the pick', async () => {
    const { fixture, el, radios, emitted } = await render(5);
    radios[1].click();
    expect(emitted).toEqual([3]);
    await fixture.whenStable();
    await fixture.whenStable();
    expect(el.querySelector('.kin-button-toggle--selected')?.textContent).toContain('5');
    expect(radios[2].checked).toBe(true);
    expect(radios[1].checked).toBe(false);
  });
});
