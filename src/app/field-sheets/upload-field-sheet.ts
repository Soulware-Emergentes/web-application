import { Dialog } from '@angular/cdk/dialog';
import { DatePipe, DecimalPipe, NgOptimizedImage } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormField, form, required } from '@angular/forms/signals';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { catchError, firstValueFrom, map, of, switchMap, throwError } from 'rxjs';
import { BeneficiariesApi, documentKey } from '../beneficiaries/beneficiaries-api';
import { areaInHectares } from '../plots/perimeter';
import { PlotThumbnail } from '../plots/plot-thumbnail';
import { PlotsApi, RegisteredPlot } from '../plots/plots-api';
import { ConfirmUploadData, ConfirmUploadDialog } from './confirm-upload-dialog';
import { FieldSheet, FieldSheetsApi, uploadScan } from './field-sheets-api';
import { BeneficiaryFollowUp, PoiTasksApi } from './poi-tasks-api';

const PDF = 'application/pdf';
/** As many pending visits as poi hands out in one page, which covers a field agent's load. */
const PENDING_LIMIT = 100;

/** Where the screen was opened from, and goes back to when done. */
export type UploadOrigin = 'follow-ups' | 'field-sheets';

/** The state a page opening this screen is handed back once a field sheet is submitted. */
export const SUBMITTED_STATE = 'submitted';

type ScanCheck = 'NONE' | 'READY' | 'REFUSED';

interface PendingFollowUp {
  followUp: BeneficiaryFollowUp;
  beneficiaryName: string | null;
}

/**
 * Where a field agent hands in a field sheet for one of their pending follow-up visits: the visit is
 * picked from a list of theirs, already chosen when opened from one (`?task=`), and the scan shows
 * whole beside the form before it is sent. The scan goes straight to the object store, then the
 * field sheet is submitted with the key it went under. Done or cancelled, it goes back to where it
 * was opened from (`?from=`), handing that page the field sheet it submitted.
 */
@Component({
  selector: 'app-upload-field-sheet',
  imports: [DatePipe, DecimalPipe, FormField, NgOptimizedImage, PlotThumbnail, TranslocoPipe],
  host: { class: 'grid min-h-full gap-2xl bg-bg-page p-2xl lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]' },
  template: `
    <div class="flex flex-col gap-lg lg:min-h-[calc(100dvh-4rem)]">
      <h1 class="text-h2 text-text-primary">{{ 'uploadFieldSheet.title' | transloco }}</h1>

      <form id="upload-field-sheet-form" class="flex flex-1 flex-col gap-lg" novalidate (submit)="send($event)">
        <div class="flex flex-col gap-xs">
          <label for="upload-task" class="text-label-md text-text-primary">{{ 'uploadFieldSheet.task' | transloco }}</label>
          <select
            id="upload-task"
            class="h-12 rounded-md border border-border-strong bg-bg-surface px-md text-body-md text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:bg-bg-disabled"
            [formField]="uploadForm.taskCode"
          >
            <option value="">
              {{ (pending.isLoading() ? 'uploadFieldSheet.tasksLoading' : 'uploadFieldSheet.taskPlaceholder') | transloco }}
            </option>
            @for (item of pendingFollowUps(); track item.followUp.code) {
              <option [value]="item.followUp.code">
                {{ item.followUp.code }} · {{ item.beneficiaryName ?? item.followUp.beneficiary.documentNumber }}
              </option>
            }
          </select>
          @if (pending.error()) {
            <p role="alert" class="text-caption text-status-error-text">{{ 'uploadFieldSheet.errors.tasksFailed' | transloco }}</p>
          } @else if (pending.hasValue() && pendingFollowUps().length === 0) {
            <p role="status" class="text-caption text-text-secondary">{{ 'uploadFieldSheet.noTasks' | transloco }}</p>
          }
        </div>

        <section
          class="flex flex-col gap-md rounded-lg border border-border-default bg-bg-surface p-lg"
          [attr.aria-label]="'uploadFieldSheet.beneficiary' | transloco"
        >
          @if (selected(); as item) {
            <div class="flex flex-col gap-2xs">
              <p class="text-h4 text-text-primary">{{ item.beneficiaryName ?? item.followUp.beneficiary.documentNumber }}</p>
              <p class="text-body-sm text-text-secondary">
                {{ 'plotSearch.documentTypes.' + item.followUp.beneficiary.documentType | transloco }}
                {{ item.followUp.beneficiary.documentNumber }}
              </p>
            </div>
            <p class="text-body-md text-text-primary">{{ item.followUp.description }}</p>

            <div class="flex flex-col gap-sm border-t border-border-default pt-md" aria-live="polite">
              <h2 class="text-label-md text-text-primary">{{ 'uploadFieldSheet.plot' | transloco }}</h2>
              @if (plot.isLoading()) {
                <p class="text-body-sm text-text-secondary">{{ 'uploadFieldSheet.plotLoading' | transloco }}</p>
              } @else if (plot.error()) {
                <p class="text-body-sm text-status-error-text">{{ 'uploadFieldSheet.plotFailed' | transloco }}</p>
              } @else if (plot.value(); as registered) {
                <dl class="grid grid-cols-[auto_1fr] gap-x-lg gap-y-2xs text-body-sm">
                  <dt class="text-text-secondary">{{ 'plotDetail.ubigeo' | transloco }}</dt>
                  <dd class="text-text-primary">{{ registered.ubigeo }}</dd>
                  <dt class="text-text-secondary">{{ 'plotDetail.area' | transloco }}</dt>
                  <dd class="text-text-primary">{{ areaOf(registered) | number: '1.2-2' }}</dd>
                  <dt class="text-text-secondary">{{ 'plotDetail.registrationDate' | transloco }}</dt>
                  <dd class="text-text-primary">{{ registered.registrationDate | date: 'yyyy-MM-dd' }}</dd>
                </dl>
                <app-plot-thumbnail class="h-48 rounded-md border border-border-default" [plot]="registered" />
              } @else {
                <p class="text-body-sm text-text-secondary">{{ 'uploadFieldSheet.noPlot' | transloco }}</p>
              }
            </div>
          } @else {
            <div class="flex flex-col gap-2xs">
              <p class="text-h4 text-text-primary">{{ 'uploadFieldSheet.noTaskTitle' | transloco }}</p>
              <p class="text-body-sm text-text-secondary">{{ 'uploadFieldSheet.noTaskHint' | transloco }}</p>
            </div>

            <div class="flex flex-col gap-sm border-t border-border-default pt-md">
              <h2 class="text-label-md text-text-primary">{{ 'uploadFieldSheet.plot' | transloco }}</h2>
              <dl class="grid grid-cols-[auto_1fr] gap-x-lg gap-y-2xs text-body-sm">
                <dt class="text-text-secondary">{{ 'plotDetail.ubigeo' | transloco }}</dt>
                <dd class="text-text-disabled">—</dd>
                <dt class="text-text-secondary">{{ 'plotDetail.area' | transloco }}</dt>
                <dd class="text-text-disabled">—</dd>
                <dt class="text-text-secondary">{{ 'plotDetail.registrationDate' | transloco }}</dt>
                <dd class="text-text-disabled">—</dd>
              </dl>
              <div class="grid h-48 place-items-center rounded-md border border-dashed border-border-strong bg-bg-muted">
                <img ngSrc="/icons/map.svg" width="32" height="32" alt="" class="opacity-40" />
              </div>
            </div>
          }
        </section>

        <label
          class="flex flex-1 cursor-pointer flex-col items-center justify-center gap-xs rounded-md border border-dashed px-lg py-xl text-center has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-border-focus"
          [class]="scanCheck() === 'REFUSED' ? 'border-status-error bg-status-error-subtle' : 'border-border-strong bg-bg-surface'"
          (dragover)="$event.preventDefault()"
          (drop)="dropScan($event)"
        >
          <img ngSrc="/icons/upload.svg" width="20" height="20" alt="" />
          @switch (scanCheck()) {
            @case ('READY') {
              <span class="text-label-md text-text-primary">{{ scan()?.name }}</span>
              <span class="text-caption text-text-secondary">{{ 'uploadFieldSheet.scanReadyHint' | transloco }}</span>
            }
            @case ('REFUSED') {
              <span class="text-label-md text-status-error-text">{{ 'uploadFieldSheet.scanRefused' | transloco }}</span>
              <span class="text-caption text-text-secondary">{{ 'uploadFieldSheet.scanRefusedHint' | transloco }}</span>
            }
            @default {
              <span class="text-label-md text-text-primary">{{ 'uploadFieldSheet.scan' | transloco }}</span>
              <span class="text-caption text-text-secondary">{{ 'uploadFieldSheet.scanHint' | transloco }}</span>
            }
          }
          <input type="file" accept="application/pdf,.pdf" class="sr-only" (change)="chooseScan($event)" />
        </label>
      </form>

      <footer class="mt-auto flex justify-end gap-md">
        <button
          type="button"
          class="h-12 rounded-md border border-brand-primary bg-bg-surface px-xl text-label-lg text-brand-primary hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
          (click)="leave()"
        >
          {{ 'uploadFieldSheet.cancel' | transloco }}
        </button>
        <button
          type="submit"
          form="upload-field-sheet-form"
          class="h-12 rounded-md bg-brand-primary px-xl text-label-lg text-text-on-primary hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-brand-primary-pressed disabled:cursor-not-allowed disabled:bg-bg-disabled disabled:text-text-disabled"
          aria-haspopup="dialog"
          [disabled]="uploadForm().invalid() || scanCheck() !== 'READY'"
        >
          {{ 'uploadFieldSheet.send' | transloco }}
        </button>
      </footer>
    </div>

    <div class="flex min-h-[32rem] overflow-hidden rounded-md border border-border-default bg-bg-muted lg:min-h-[calc(100dvh-4rem)]">
      @if (preview(); as url) {
        <iframe [src]="url" [title]="'uploadFieldSheet.preview' | transloco" class="w-full flex-1"></iframe>
      } @else {
        <p class="m-auto px-lg text-center text-body-sm text-text-secondary">{{ 'uploadFieldSheet.previewEmpty' | transloco }}</p>
      }
    </div>
  `,
})
export class UploadFieldSheet {
  private readonly router = inject(Router);
  private readonly fieldSheetsApi = inject(FieldSheetsApi);
  private readonly poiTasksApi = inject(PoiTasksApi);
  private readonly beneficiariesApi = inject(BeneficiariesApi);
  private readonly plotsApi = inject(PlotsApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly dialog = inject(Dialog);

  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly origin: UploadOrigin = this.query.get('from') === 'follow-ups' ? 'follow-ups' : 'field-sheets';

  private readonly upload = signal({ taskCode: this.query.get('task') ?? '' });
  protected readonly uploadForm = form(this.upload, (path) => required(path.taskCode));

  /** The field agent's pending visits, each with its beneficiary's name when the registry knows it. */
  protected readonly pending = rxResource({
    stream: () =>
      this.poiTasksApi.followUps({ beneficiaryDocumentNumber: '', code: '', activityCode: '', status: 'PENDING' }, 0, PENDING_LIMIT).pipe(
        switchMap(({ content }) => {
          const documents = content.map(({ beneficiary }) => ({ type: beneficiary.documentType, number: beneficiary.documentNumber }));
          const names = documents.length ? this.beneficiariesApi.namesOf(documents) : of(new Map<string, string>());
          return names.pipe(
            map((found) => content.map((followUp) => ({ followUp, beneficiaryName: found.get(documentKey(this.documentOf(followUp))) ?? null }))),
          );
        }),
      ),
  });
  protected readonly pendingFollowUps = computed<PendingFollowUp[]>(() => (this.pending.hasValue() ? this.pending.value() : []));
  protected readonly selected = computed(() => this.pendingFollowUps().find(({ followUp }) => followUp.code === this.upload().taskCode));

  /** The chosen visit's beneficiary's plot: null when they hold none. */
  protected readonly plot = rxResource({
    params: () => {
      const item = this.selected();
      return item ? this.documentOf(item.followUp) : undefined;
    },
    stream: ({ params: document }) =>
      this.plotsApi.ofOwner(document).pipe(
        catchError((error: unknown) => (error instanceof HttpErrorResponse && error.status === 404 ? of(null) : throwError(() => error))),
      ),
  });

  protected readonly scan = signal<File | null>(null);
  protected readonly scanCheck = signal<ScanCheck>('NONE');
  /** The attached scan, as the browser's own viewer shows it, from a link to the local file. */
  protected readonly preview = signal<SafeResourceUrl | null>(null);
  private previewLink: string | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.showPreview(null));
  }

  protected chooseScan(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.takeScan(input.files?.[0]);
    input.value = '';
  }

  protected dropScan(event: DragEvent): void {
    event.preventDefault();
    this.takeScan(event.dataTransfer?.files[0]);
  }

  /** Asks to confirm the scan is legible; the dialog uploads it, and this screen leaves once it has. */
  protected send(event: SubmitEvent): void {
    event.preventDefault();
    const scan = this.scan();
    const { taskCode } = this.upload();
    if (!scan || this.uploadForm().invalid()) {
      return;
    }
    let submitted: FieldSheet | undefined;
    this.dialog
      .open<boolean, ConfirmUploadData>(ConfirmUploadDialog, {
        ariaLabelledBy: ConfirmUploadDialog.titleId,
        backdropClass: 'bg-overlay-scrim',
        disableClose: true,
        data: {
          fileName: scan.name,
          taskCode,
          upload: async () => {
            const slot = await firstValueFrom(this.fieldSheetsApi.uploadSlot());
            await uploadScan(slot, scan);
            submitted = await firstValueFrom(this.fieldSheetsApi.submit(taskCode, slot.key));
          },
        },
      })
      .closed.subscribe((done) => {
        if (done && submitted) {
          void this.router.navigate(['/', this.origin], { state: { [SUBMITTED_STATE]: submitted } });
        }
      });
  }

  protected leave(): void {
    void this.router.navigate(['/', this.origin]);
  }

  protected areaOf(plot: RegisteredPlot): number {
    return areaInHectares(plot.boundary);
  }

  private documentOf({ beneficiary }: BeneficiaryFollowUp) {
    return { type: beneficiary.documentType, number: beneficiary.documentNumber };
  }

  private takeScan(file: File | undefined): void {
    if (!file) {
      return;
    }
    const isPdf = file.type === PDF || file.name.toLowerCase().endsWith('.pdf');
    this.scan.set(isPdf ? file : null);
    this.scanCheck.set(isPdf ? 'READY' : 'REFUSED');
    this.showPreview(isPdf ? file : null);
  }

  /** Shows the file, or nothing, releasing the link to whatever was shown before. */
  private showPreview(file: File | null): void {
    if (this.previewLink) {
      URL.revokeObjectURL(this.previewLink);
    }
    this.previewLink = file ? URL.createObjectURL(file) : null;
    this.preview.set(
      this.previewLink ? this.sanitizer.bypassSecurityTrustResourceUrl(`${this.previewLink}#view=Fit&zoom=page-fit`) : null,
    );
  }
}
