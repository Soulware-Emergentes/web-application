import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { NgOptimizedImage } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { refusalOf } from './field-sheets-api';

/** What is about to be handed in, and the upload to run once confirmed; it rejects when the upload fails. */
export interface ConfirmUploadData {
  fileName: string;
  taskCode: string;
  upload: () => Promise<void>;
}

/**
 * Asks the field agent to check the scan before it goes, then uploads it, staying open while it does
 * and saying why when it fails. Closes once the upload is done, or with nothing when cancelled.
 */
@Component({
  selector: 'app-confirm-upload-dialog',
  imports: [NgOptimizedImage, TranslocoPipe],
  host: { class: 'flex w-120 max-w-[calc(100vw-2rem)] flex-col gap-lg rounded-xl bg-bg-surface p-2xl shadow-lg' },
  template: `
    <div class="flex flex-col items-center gap-md text-center">
      <span class="grid size-16 place-items-center rounded-full bg-brand-primary-subtle ring-8 ring-brand-primary-subtle/40" aria-hidden="true">
        <img ngSrc="/icons/upload.svg" width="28" height="28" alt="" />
      </span>
      <h2 [id]="titleId" class="text-h3 text-text-primary">{{ 'uploadFieldSheet.confirmTitle' | transloco }}</h2>
      <p class="text-body-md text-text-secondary">{{ 'uploadFieldSheet.readyHint' | transloco }}</p>
    </div>

    <div class="flex items-center gap-md rounded-lg border border-border-default bg-bg-muted px-lg py-md">
      <span class="grid size-10 shrink-0 place-items-center rounded-md bg-brand-primary shadow-sm" aria-hidden="true">
        <img ngSrc="/icons/field-sheets.svg" width="20" height="20" alt="" />
      </span>
      <p class="min-w-0 flex-1 text-body-sm text-text-primary">
        <span class="block truncate text-label-md">{{ data.fileName }}</span>
        <span class="text-text-secondary">{{ 'uploadFieldSheet.confirmFor' | transloco: { task: data.taskCode } }}</span>
      </p>
    </div>

    @if (failure(); as reason) {
      <p role="alert" class="rounded-md bg-status-error-subtle px-lg py-md text-body-sm text-status-error-text">
        {{ reason === true ? ('uploadFieldSheet.errors.sendFailed' | transloco) : reason }}
      </p>
    }

    <footer class="grid grid-cols-2 gap-md">
      <button
        type="button"
        cdkFocusInitial
        class="h-12 rounded-md border border-brand-primary bg-bg-surface px-xl text-label-lg text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:cursor-not-allowed disabled:opacity-50"
        [disabled]="sending()"
        (click)="dialogRef.close()"
      >
        {{ 'uploadFieldSheet.cancel' | transloco }}
      </button>
      <button
        type="button"
        class="h-12 rounded-md bg-brand-primary px-xl text-label-lg text-text-on-primary hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-brand-primary-pressed disabled:cursor-wait disabled:bg-bg-disabled disabled:text-text-disabled"
        [disabled]="sending()"
        (click)="send()"
      >
        {{ (sending() ? 'uploadFieldSheet.sending' : 'uploadFieldSheet.send') | transloco }}
      </button>
    </footer>
  `,
})
export class ConfirmUploadDialog {
  static readonly titleId = 'confirm-upload-dialog-title';

  protected readonly titleId = ConfirmUploadDialog.titleId;
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<ConfirmUploadData>(DIALOG_DATA);

  protected readonly sending = signal(false);
  /** Why the upload failed: sgt's own words when it gave them, true when it gave none. */
  protected readonly failure = signal<string | true | null>(null);

  protected async send(): Promise<void> {
    this.sending.set(true);
    this.failure.set(null);
    try {
      await this.data.upload();
      this.dialogRef.close(true);
    } catch (error) {
      this.failure.set(refusalOf(error) ?? true);
    } finally {
      this.sending.set(false);
    }
  }
}
