import { NgOptimizedImage } from '@angular/common';
import { Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { FieldSheet } from './field-sheets-api';
import { SUBMITTED_STATE } from './upload-field-sheet';

/** @returns the field sheet the upload screen just submitted, when it is what led here; call while being created */
export function submittedOnArrival(): FieldSheet | null {
  const state = inject(Router).currentNavigation()?.extras.state;
  return (state?.[SUBMITTED_STATE] as FieldSheet | undefined) ?? null;
}

/** Says a field sheet was handed in, with a link to it, until dismissed. */
@Component({
  selector: 'app-submitted-notice',
  imports: [NgOptimizedImage, RouterLink, TranslocoPipe],
  host: { role: 'status', class: 'flex items-start gap-md rounded-md border border-status-success bg-status-success-subtle px-lg py-md' },
  template: `
    <img ngSrc="/icons/check.svg" width="20" height="20" alt="" />
    <div class="flex min-w-0 flex-1 flex-col gap-2xs">
      <p class="text-label-md text-status-success-text">{{ 'fieldSheets.submittedTitle' | transloco: { code: fieldSheet().code } }}</p>
      <p class="text-body-sm text-text-primary">
        {{ 'fieldSheets.submittedMessage' | transloco: { task: fieldSheet().taskCode } }}
        <a class="text-brand-primary underline" [routerLink]="['/field-sheets', fieldSheet().id]">{{ 'followUps.viewFieldSheet' | transloco }}</a>
      </p>
    </div>
    <button
      type="button"
      class="grid size-8 shrink-0 place-items-center rounded-md hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
      [attr.aria-label]="'fieldSheets.dismiss' | transloco"
      (click)="dismissed.emit()"
    >
      <img ngSrc="/icons/close.svg" width="14" height="14" alt="" />
    </button>
  `,
})
export class SubmittedNotice {
  readonly fieldSheet = input.required<FieldSheet>();
  readonly dismissed = output<void>();
}
