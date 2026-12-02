import { Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { FieldSheetStatus } from './field-sheets-api';

const TONES: Record<FieldSheetStatus, string> = {
  SUBMITTED: 'bg-status-neutral-subtle text-status-neutral-text',
  DELIVERED: 'bg-status-info-subtle text-status-info-text',
  APPROVED: 'bg-status-success-subtle text-status-success-text',
  REJECTED: 'bg-status-error-subtle text-status-error-text',
  VOIDED: 'bg-status-neutral-subtle text-status-neutral-text',
};
const DOTS: Record<FieldSheetStatus, string> = {
  SUBMITTED: 'bg-status-neutral',
  DELIVERED: 'bg-status-info',
  APPROVED: 'bg-status-success',
  REJECTED: 'bg-status-error',
  VOIDED: 'bg-status-neutral',
};

/** Where a field sheet stands, as a coloured label. */
@Component({
  selector: 'app-field-sheet-status-badge',
  imports: [TranslocoPipe],
  host: {
    class: 'inline-flex items-center gap-xs rounded-full px-sm py-2xs text-label-sm whitespace-nowrap',
    '[class]': 'tone()',
  },
  template: `
    <span class="size-1.5 rounded-full" [class]="dot()" aria-hidden="true"></span>
    {{ 'fieldSheets.statuses.' + status() | transloco }}
  `,
})
export class FieldSheetStatusBadge {
  readonly status = input.required<FieldSheetStatus>();

  protected readonly tone = computed(() => TONES[this.status()]);
  protected readonly dot = computed(() => DOTS[this.status()]);
}
