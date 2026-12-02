import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

/** Asks before rejecting a field sheet, which cannot be undone. Closes with true to reject it. */
@Component({
  selector: 'app-reject-field-sheet-dialog',
  imports: [TranslocoPipe],
  host: { class: 'flex w-110 max-w-[calc(100vw-2rem)] flex-col gap-lg rounded-xl bg-bg-surface p-2xl shadow-lg' },
  template: `
    <div class="flex flex-col gap-sm">
      <h2 [id]="titleId" class="text-h3 text-text-primary">{{ 'rejectFieldSheet.title' | transloco: { code } }}</h2>
      <p class="text-body-md text-text-secondary">{{ 'rejectFieldSheet.message' | transloco }}</p>
    </div>
    <footer class="flex justify-end gap-md">
      <button
        type="button"
        cdkFocusInitial
        class="h-12 rounded-md border border-brand-primary bg-bg-surface px-xl text-label-lg text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
        (click)="dialogRef.close(false)"
      >
        {{ 'rejectFieldSheet.cancel' | transloco }}
      </button>
      <button
        type="button"
        class="h-12 rounded-md bg-status-error px-xl text-label-lg text-text-on-primary hover:bg-status-error-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-status-error-pressed"
        (click)="dialogRef.close(true)"
      >
        {{ 'rejectFieldSheet.reject' | transloco }}
      </button>
    </footer>
  `,
})
export class RejectFieldSheetDialog {
  static readonly titleId = 'reject-field-sheet-dialog-title';

  protected readonly titleId = RejectFieldSheetDialog.titleId;
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  protected readonly code = inject<string>(DIALOG_DATA);
}
