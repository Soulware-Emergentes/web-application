import { Dialog } from '@angular/cdk/dialog';
import { DatePipe, NgOptimizedImage } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { FormField, applyEach, form, min, required, submit, validate } from '@angular/forms/signals';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { firstValueFrom, map } from 'rxjs';
import { DOCUMENT_NUMBER_FORMATS, LEGAL_DOCUMENT_TYPES, LegalDocumentType } from '../beneficiaries/legal-document';
import { Roles } from '../identity/roles';
import { FieldSheetStatusBadge } from './field-sheet-status-badge';
import { FollowUpTaskCard } from './follow-up-task-card';
import {
  FieldSheet,
  FieldSheetApproval,
  FieldSheetReading,
  FieldSheetsApi,
  MEASUREMENT_UNITS,
  MeasurementUnit,
  refusalOf,
} from './field-sheets-api';
import { ReadingMark, marksOf, valuesOf } from './reading-mark';
import { AiSummaryButton } from './ai-summary-button';
import { ApproveFieldSheetDialog } from './approve-field-sheet-dialog';
import { RejectFieldSheetDialog } from './reject-field-sheet-dialog';
import { ScanIntegrity } from './scan-integrity';

/** The data an approval confirms, as the form edits it. */
interface Review {
  documentType: LegalDocumentType;
  documentNumber: string;
  supplies: { name: string; amount: number | null; unit: MeasurementUnit }[];
  /** yyyy-MM-ddTHH:mm, as a datetime-local input writes it. */
  evaluationDate: string;
  securementDate: string;
}

/** How often a review whose scan is being read asks whether the reading is over. */
const READING_POLL_MILLIS = 4000;

/** The field sheet's confirmed data, or for one not reviewed yet, what its scan was read to say. */
function reviewOf(fieldSheet: FieldSheet | undefined): Review {
  const confirmed: Review = {
    documentType: fieldSheet?.beneficiaryDocumentType ?? 'DNI',
    documentNumber: fieldSheet?.beneficiaryDocumentNumber ?? '',
    supplies: (fieldSheet?.usedSupplies ?? []).map(({ name, amount, unit }) => ({ name, amount, unit })),
    evaluationDate: fieldSheet?.evaluationDate?.slice(0, 16) ?? '',
    securementDate: fieldSheet?.securementDate?.slice(0, 16) ?? '',
  };
  const isUnreviewed = fieldSheet?.status === 'DELIVERED';
  return isUnreviewed && fieldSheet.reading ? fillBlanks(confirmed, fieldSheet.reading) : confirmed;
}

/** The form as the AI summary fills it, replacing whatever was entered. */
function summaryOf(reading: FieldSheetReading): Review {
  const read = valuesOf(reading);
  return { ...read, documentType: read.documentType ?? 'DNI' };
}

/** Fills the fields still blank with what was read, leaving anything already entered as it is. */
function fillBlanks(review: Review, reading: FieldSheetReading): Review {
  const read = valuesOf(reading);
  const isDocumentBlank = review.documentNumber === '';
  return {
    documentType: isDocumentBlank && read.documentNumber !== '' ? (read.documentType ?? review.documentType) : review.documentType,
    documentNumber: isDocumentBlank ? read.documentNumber : review.documentNumber,
    supplies: review.supplies.length === 0 ? read.supplies : review.supplies,
    evaluationDate: review.evaluationDate || read.evaluationDate,
    securementDate: review.securementDate || read.securementDate,
  };
}

function emptySupply(): Review['supplies'][number] {
  return { name: '', amount: null, unit: 'KILOGRAM' };
}

/**
 * One field sheet beside its scan. A general management assistant confirms what the scan says and
 * approves it, or rejects it, once poi has accepted its delivery; anyone else, or a field sheet in
 * any other state, sees it as it stands.
 */
@Component({
  selector: 'app-field-sheet-review',
  imports: [AiSummaryButton, DatePipe, FieldSheetStatusBadge, FollowUpTaskCard, FormField, NgOptimizedImage, ReadingMark, RouterLink, ScanIntegrity, TranslocoPipe],
  host: { class: 'flex min-h-full flex-col gap-lg bg-bg-page p-2xl lg:h-full' },
  template: `
    @if (fieldSheet.error()) {
      <p role="alert" class="rounded-md bg-status-error-subtle px-lg py-md text-body-sm text-status-error-text">
        {{ 'fieldSheetReview.loadFailed' | transloco }}
      </p>
      <a [routerLink]="backTo" [class]="secondaryButton + ' self-start'">{{ 'fieldSheetReview.back' | transloco }}</a>
    } @else if (fieldSheet.value(); as sheet) {
      <header class="flex flex-wrap items-center justify-between gap-md">
        <div class="flex flex-wrap items-center gap-md">
        <h1 class="text-h2 text-text-primary">
          {{ (reviewable() ? 'fieldSheetReview.validateTitle' : 'fieldSheetReview.title') | transloco: { code: sheet.code } }}
        </h1>
        <app-field-sheet-status-badge [status]="sheet.status" />
        @if (sheet.status !== 'DELIVERED') {
          <span class="group relative inline-flex">
            <button
              type="button"
              class="grid size-8 place-items-center rounded-full text-text-secondary hover:bg-bg-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
              aria-describedby="status-note"
              [attr.aria-label]="'fieldSheetReview.statusInfo' | transloco"
            >
              <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
                <circle cx="10" cy="10" r="8" />
                <path d="M10 9v5" stroke-linecap="round" />
                <circle cx="10" cy="6.25" r="0.6" fill="currentColor" />
              </svg>
            </button>
            <span
              id="status-note"
              role="tooltip"
              class="invisible absolute left-0 top-full z-10 mt-xs w-80 rounded-md border px-md py-sm text-body-sm opacity-0 shadow-md transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
              [class]="noteTone[sheet.status]"
            >
              @switch (sheet.status) {
                @case ('APPROVED') {
                  {{ 'fieldSheetReview.approved' | transloco: { date: (sheet.reviewDate | date: 'yyyy-MM-dd HH:mm') } }}
                }
                @case ('REJECTED') {
                  {{ 'fieldSheetReview.rejected' | transloco: { date: (sheet.reviewDate | date: 'yyyy-MM-dd HH:mm') } }}
                }
                @case ('SUBMITTED') {
                  {{ 'fieldSheetReview.awaitingPoi' | transloco }}
                }
                @case ('VOIDED') {
                  {{ 'fieldSheetReview.voided' | transloco }}
                }
              }
            </span>
          </span>
        }
        </div>

        <div class="flex flex-wrap items-center gap-md">
          <a [routerLink]="backTo" [class]="secondaryButton">{{ 'fieldSheetReview.back' | transloco }}</a>
          @if (reviewable()) {
            <button
              type="button"
              aria-haspopup="dialog"
              class="h-12 rounded-md bg-status-error px-xl text-label-lg text-text-on-primary hover:bg-status-error-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-status-error-pressed disabled:opacity-60"
              [disabled]="busy()"
              (click)="reject(sheet)"
            >
              {{ 'fieldSheetReview.reject' | transloco }}
            </button>
            <button
              type="submit"
              form="review-form"
              class="h-12 rounded-md bg-brand-primary px-xl text-label-lg text-text-on-primary hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-brand-primary-pressed disabled:opacity-60"
              [disabled]="busy()"
              [class.cursor-wait]="busy()"
            >
              {{ 'fieldSheetReview.approve' | transloco }}
            </button>
          }
        </div>
      </header>

      @if (failure(); as reason) {
        <p role="alert" [class]="banner + ' border-status-error bg-status-error-subtle text-status-error-text'">
          {{ reason === true ? ('fieldSheetReview.reviewFailed' | transloco) : reason }}
        </p>
      }

      <div class="grid min-h-0 flex-1 gap-lg lg:grid-cols-2 lg:grid-rows-1">
        <section class="flex flex-col gap-lg rounded-lg border border-border-default bg-bg-surface p-xl lg:min-h-0 lg:overflow-y-auto" aria-labelledby="review-data-title">
          <header class="flex flex-col gap-xs">
            <div class="flex flex-wrap items-center justify-between gap-md">
              <h2 id="review-data-title" class="text-h4 text-text-primary">{{ 'fieldSheetReview.data' | transloco }}</h2>
              @if (reviewable()) {
                <app-ai-summary-button [status]="readingStatus()" (pressed)="onAiSummary(sheet.id)" />
              }
            </div>
            @if (reviewable()) {
              <p class="text-caption text-text-secondary">{{ 'fieldSheetReview.dataHint' | transloco }}</p>
            }
          </header>

          <dl class="grid grid-cols-[auto_1fr] gap-x-lg gap-y-xs text-body-sm">
            <dt class="text-text-secondary">{{ 'fieldSheetReview.taskCode' | transloco }}</dt>
            <dd class="text-text-primary">{{ sheet.taskCode }}</dd>
            <dt class="text-text-secondary">{{ 'fieldSheetReview.submissionDate' | transloco }}</dt>
            <dd class="text-text-primary">{{ sheet.submissionDate | date: 'yyyy-MM-dd HH:mm' }}</dd>
          </dl>

          <app-follow-up-task-card [taskCode]="sheet.taskCode" [submittedBy]="sheet.submittedBy" />

          @if (!reviewable()) {
            @if (sheet.evaluationDate) {
              <section class="flex flex-col gap-md border-t border-border-default pt-lg" aria-labelledby="confirmed-title">
                <header class="flex flex-wrap items-baseline justify-between gap-sm">
                  <h3 id="confirmed-title" class="text-label-md text-text-primary">{{ 'fieldSheetReview.confirmedTitle' | transloco }}</h3>
                  @if (sheet.reviewDate) {
                    <p class="text-caption text-text-secondary">
                      {{ 'fieldSheetReview.reviewedOn' | transloco: { date: (sheet.reviewDate | date: 'yyyy-MM-dd HH:mm') } }}
                    </p>
                  }
                </header>

                <dl class="grid gap-sm sm:grid-cols-2">
                  <div [class]="tile + ' sm:col-span-2'">
                    <dt class="flex flex-wrap items-center justify-between gap-sm text-caption text-text-secondary">
                      {{ 'fieldSheetReview.beneficiaryDocument' | transloco }}
                      <app-reading-mark [mark]="confirmedMarks().document" />
                    </dt>
                    <dd class="text-body-md font-semibold text-text-primary">
                      {{ 'createPlot.documentTypes.' + sheet.beneficiaryDocumentType | transloco }}
                      <span class="tabular-nums">{{ sheet.beneficiaryDocumentNumber }}</span>
                    </dd>
                  </div>
                  <div [class]="tile">
                    <dt class="flex flex-wrap items-center justify-between gap-sm text-caption text-text-secondary">
                      {{ 'fieldSheetReview.evaluationDate' | transloco }}
                      <app-reading-mark [mark]="confirmedMarks().evaluationDate" />
                    </dt>
                    <dd class="text-body-md tabular-nums text-text-primary">{{ sheet.evaluationDate | date: 'yyyy-MM-dd HH:mm' }}</dd>
                  </div>
                  <div [class]="tile">
                    <dt class="flex flex-wrap items-center justify-between gap-sm text-caption text-text-secondary">
                      {{ 'fieldSheetReview.securementDate' | transloco }}
                      <app-reading-mark [mark]="confirmedMarks().securementDate" />
                    </dt>
                    <dd class="text-body-md tabular-nums" [class]="sheet.securementDate ? 'text-text-primary' : 'text-text-secondary'">
                      {{ sheet.securementDate ? (sheet.securementDate | date: 'yyyy-MM-dd HH:mm') : '—' }}
                    </dd>
                  </div>
                </dl>

                <div class="flex flex-col gap-xs">
                  <div class="flex flex-wrap items-center justify-between gap-sm">
                    <h4 class="text-caption text-text-secondary">{{ 'fieldSheetReview.supplies' | transloco }}</h4>
                    <app-reading-mark [mark]="confirmedMarks().supplies" />
                  </div>
                  @if (sheet.usedSupplies.length > 0) {
                    <div class="overflow-hidden rounded-md border border-border-default">
                      <table class="w-full text-body-sm">
                      <thead class="bg-bg-muted text-left text-caption text-text-secondary">
                        <tr>
                          <th scope="col" class="px-md py-xs font-medium">{{ 'fieldSheetReview.supplyColumn' | transloco }}</th>
                          <th scope="col" class="px-md py-xs text-right font-medium">{{ 'fieldSheetReview.amountColumn' | transloco }}</th>
                          <th scope="col" class="px-md py-xs font-medium">{{ 'fieldSheetReview.unitColumn' | transloco }}</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-border-default text-text-primary">
                        @for (supply of sheet.usedSupplies; track $index) {
                          <tr>
                            <td class="px-md py-sm">{{ supply.name }}</td>
                            <td class="px-md py-sm text-right tabular-nums">{{ supply.amount }}</td>
                            <td class="px-md py-sm text-text-secondary">{{ 'fieldSheetReview.units.' + supply.unit | transloco }}</td>
                          </tr>
                        }
                      </tbody>
                      </table>
                    </div>
                  } @else {
                    <p class="rounded-md border border-dashed border-border-strong px-md py-sm text-body-sm text-text-secondary">
                      {{ 'fieldSheetReview.noSuppliesUsed' | transloco }}
                    </p>
                  }
                </div>
              </section>
            } @else if (sheet.status === 'REJECTED') {
              <div class="flex flex-1 flex-col items-center justify-center gap-sm rounded-md border border-status-error bg-status-error-subtle px-xl py-2xl text-center">
                <span class="grid size-12 place-items-center rounded-full bg-bg-surface text-status-error-text" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M9 9l6 6M15 9l-6 6" />
                  </svg>
                </span>
                <p class="text-label-md text-status-error-text">{{ 'fieldSheetReview.rejectedTitle' | transloco }}</p>
                @if (sheet.reviewDate) {
                  <p class="text-caption text-status-error-text">
                    {{ 'fieldSheetReview.reviewedOn' | transloco: { date: (sheet.reviewDate | date: 'yyyy-MM-dd HH:mm') } }}
                  </p>
                }
                <p class="max-w-96 text-body-sm text-text-secondary">{{ 'fieldSheetReview.rejectedDetail' | transloco }}</p>
              </div>
            } @else {
              <div class="flex flex-1 flex-col items-center justify-center gap-sm rounded-md border border-dashed border-border-strong bg-bg-muted px-xl py-2xl text-center">
                <img ngSrc="/icons/field-sheets.svg" width="28" height="28" alt="" class="brightness-0 opacity-40" />
                <p class="text-label-md text-text-primary">{{ 'fieldSheetReview.notEvaluatedTitle' | transloco }}</p>
                <p class="max-w-80 text-body-sm text-text-secondary">{{ 'fieldSheetReview.notEvaluated' | transloco }}</p>
              </div>
            }
          } @else {
          <form id="review-form" class="flex flex-col gap-lg" novalidate (submit)="approve($event)">
            <fieldset class="flex flex-col gap-xs" [disabled]="!reviewable()">
              <legend class="mb-xs flex items-center gap-sm text-label-md text-text-primary">
                {{ 'fieldSheetReview.beneficiaryDocument' | transloco }}
                <app-reading-mark [mark]="marks().document" />
              </legend>
              @let documentNumber = reviewForm.documentNumber();
              <div class="flex gap-sm">
                <select [class]="field + ' shrink-0'" [attr.aria-label]="'createPlot.documentType' | transloco" [formField]="reviewForm.documentType">
                  @for (type of documentTypes; track type) {
                    <option [value]="type">{{ 'createPlot.documentTypes.' + type | transloco }}</option>
                  }
                </select>
                <input
                  autocomplete="off"
                  aria-describedby="review-document-error"
                  [attr.aria-label]="'fieldSheetReview.documentNumber' | transloco"
                  [class]="field + ' min-w-0 flex-1'"
                  [class.border-status-error]="documentNumber.touched() && documentNumber.invalid()"
                  [formField]="reviewForm.documentNumber"
                />
              </div>
              <p id="review-document-error" class="text-caption text-status-error-text empty:hidden">
                @if (documentNumber.touched() && documentNumber.errors()[0]; as error) {
                  {{ error.message ?? '' | transloco }}
                }
              </p>
            </fieldset>

            <fieldset class="grid gap-md sm:grid-cols-2" [disabled]="!reviewable()">
              <legend class="sr-only">{{ 'fieldSheetReview.dates' | transloco }}</legend>
              @let evaluationDate = reviewForm.evaluationDate();
              <div class="flex flex-col gap-xs">
                <div class="flex items-center gap-sm">
                  <label for="review-evaluation-date" class="text-label-md text-text-primary">{{ 'fieldSheetReview.evaluationDate' | transloco }}</label>
                  <app-reading-mark [mark]="marks().evaluationDate" />
                </div>
                <input
                  id="review-evaluation-date"
                  type="datetime-local"
                  aria-describedby="review-evaluation-error"
                  [class]="field"
                  [class.border-status-error]="evaluationDate.touched() && evaluationDate.invalid()"
                  [formField]="reviewForm.evaluationDate"
                />
                <p id="review-evaluation-error" class="text-caption text-status-error-text empty:hidden">
                  @if (evaluationDate.touched() && evaluationDate.errors()[0]; as error) {
                    {{ error.message ?? '' | transloco }}
                  }
                </p>
              </div>
              <div class="flex flex-col gap-xs">
                <div class="flex items-center gap-sm">
                  <label for="review-securement-date" class="text-label-md text-text-primary">{{ 'fieldSheetReview.securementDate' | transloco }}</label>
                  <app-reading-mark [mark]="marks().securementDate" />
                </div>
                <input id="review-securement-date" type="datetime-local" [class]="field" [formField]="reviewForm.securementDate" />
                <p class="text-caption text-text-secondary">{{ 'fieldSheetReview.optional' | transloco }}</p>
              </div>
            </fieldset>

            <fieldset class="flex flex-col gap-sm" [disabled]="!reviewable()">
              <legend class="mb-xs flex items-center gap-sm text-label-md text-text-primary">
                {{ 'fieldSheetReview.supplies' | transloco }}
                <app-reading-mark [mark]="marks().supplies" />
              </legend>
              @for (supply of reviewForm.supplies; track supply; let index = $index) {
                <div class="flex items-start gap-sm">
                  <input
                    autocomplete="off"
                    [class]="field + ' min-w-0 flex-1'"
                    [class.border-status-error]="supply.name().touched() && supply.name().invalid()"
                    [attr.aria-label]="'fieldSheetReview.supplyName' | transloco: { number: index + 1 }"
                    [placeholder]="'fieldSheetReview.supplyNamePlaceholder' | transloco"
                    [formField]="supply.name"
                  />
                  <input
                    type="number"
                    step="any"
                    [class]="field + ' w-28'"
                    [class.border-status-error]="supply.amount().touched() && supply.amount().invalid()"
                    [attr.aria-label]="'fieldSheetReview.supplyAmount' | transloco: { number: index + 1 }"
                    [placeholder]="'fieldSheetReview.supplyAmountPlaceholder' | transloco"
                    [formField]="supply.amount"
                  />
                  <select [class]="field + ' w-28'" [attr.aria-label]="'fieldSheetReview.supplyUnit' | transloco: { number: index + 1 }" [formField]="supply.unit">
                    @for (unit of units; track unit) {
                      <option [value]="unit">{{ 'fieldSheetReview.units.' + unit | transloco }}</option>
                    }
                  </select>
                  @if (reviewable()) {
                    <button
                      type="button"
                      class="grid size-12 shrink-0 place-items-center rounded-md hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
                      [attr.aria-label]="'fieldSheetReview.removeSupply' | transloco: { number: index + 1 }"
                      (click)="removeSupply(index)"
                    >
                      <img ngSrc="/icons/remove-vertex.svg" width="18" height="18" alt="" />
                    </button>
                  }
                </div>
              } @empty {
                <p class="text-caption text-text-secondary">{{ 'fieldSheetReview.noSupplies' | transloco }}</p>
              }
              @if (reviewable()) {
                <button
                  type="button"
                  class="flex items-center gap-1.5 self-start rounded-sm py-xs text-caption text-text-link hover:text-text-link-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
                  (click)="addSupply()"
                >
                  <img ngSrc="/icons/plus.svg" width="16" height="16" alt="" />
                  {{ 'fieldSheetReview.addSupply' | transloco }}
                </button>
              }
            </fieldset>
          </form>
          }
        </section>

        <section class="flex min-h-128 flex-col gap-md lg:min-h-0 rounded-lg border border-border-default bg-bg-surface p-xl" aria-labelledby="review-scan-title">
          <header class="flex flex-wrap items-start justify-between gap-md">
            <h2 id="review-scan-title" class="text-h4 text-text-primary">{{ 'fieldSheetReview.scan' | transloco }}</h2>
            <app-scan-integrity [fieldSheetId]="sheet.id" />
          </header>
          @if (scan.error()) {
            <p role="alert" class="text-body-sm text-status-error-text">{{ 'fieldSheetReview.scanFailed' | transloco }}</p>
          } @else if (scan.value(); as url) {
            <iframe class="min-h-0 flex-1 rounded-md border border-border-default bg-bg-muted" [src]="url" [title]="'fieldSheetReview.scanTitle' | transloco: { code: sheet.code }"></iframe>
          } @else {
            <p class="text-body-sm text-text-secondary" role="status">{{ 'fieldSheetReview.scanLoading' | transloco }}</p>
          }
        </section>
      </div>
    } @else {
      <p class="flex items-center gap-sm text-body-md text-text-secondary" role="status">
        <span class="size-5 animate-spin rounded-full border-2 border-border-default border-t-brand-primary" aria-hidden="true"></span>
        {{ 'fieldSheetReview.loading' | transloco }}
      </p>
    }
  `,
})
export class FieldSheetReview {
  private readonly fieldSheetsApi = inject(FieldSheetsApi);
  private readonly roles = inject(Roles);
  private readonly dialog = inject(Dialog);
  private readonly sanitizer = inject(DomSanitizer);

  private readonly route = inject(ActivatedRoute);

  /** The field sheet's id, from the route. */
  private readonly id = toSignal(this.route.paramMap.pipe(map((params) => params.get('id') ?? '')), {
    requireSync: true,
  });

  /** The list the review was opened from, to go back to. */
  protected readonly backTo = this.route.snapshot.queryParamMap.get('from') === 'follow-ups' ? '/follow-ups' : '/field-sheets';

  protected readonly field =
    'h-12 rounded-md border border-border-strong bg-bg-surface px-md text-body-md text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:bg-bg-disabled disabled:text-text-disabled';
  protected readonly secondaryButton =
    'inline-flex h-12 items-center rounded-md border border-brand-primary bg-bg-surface px-xl text-label-lg text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus';
  protected readonly banner = 'rounded-md border px-lg py-md text-body-sm';
  /** The tone of the note on what a field sheet's status means, by status. */
  protected readonly noteTone: Record<string, string> = {
    APPROVED: 'border-status-success bg-status-success-subtle text-status-success-text',
    REJECTED: 'border-status-error bg-status-error-subtle text-status-error-text',
    SUBMITTED: 'border-status-info bg-status-info-subtle text-status-info-text',
    VOIDED: 'border-border-default bg-status-neutral-subtle text-status-neutral-text',
  };
  protected readonly tile = 'flex flex-col gap-2xs rounded-md border border-border-default bg-bg-muted px-md py-sm';
  protected readonly documentTypes = LEGAL_DOCUMENT_TYPES;
  protected readonly units = MEASUREMENT_UNITS;

  protected readonly fieldSheet = rxResource({
    params: () => this.id(),
    stream: ({ params: id }) => this.fieldSheetsApi.byId(id),
  });
  /** The scan, through a signed link sgt gives for a while; trusted, as sgt signed it. */
  protected readonly scan = rxResource({
    params: () => this.id(),
    stream: ({ params: id }) =>
      this.fieldSheetsApi.scan(id).pipe(map((link) => this.sanitizer.bypassSecurityTrustResourceUrl(link.url))),
  });

  protected readonly reviewable = computed(
    () => this.roles.active() === 'general-management-assistant' &&
      this.fieldSheet.hasValue() &&
      this.fieldSheet.value().status === 'DELIVERED',
  );

  /**
   * The reading as last polled or retried, once it changed after the field sheet loaded; kept apart
   * from the field sheet so a reading arriving does not reset what the reviewer entered.
   */
  private readonly latestReading = signal<Pick<FieldSheet, 'readingStatus' | 'reading'> | null>(null);
  protected readonly readingStatus = computed(
    () => this.latestReading()?.readingStatus ?? (this.fieldSheet.hasValue() ? this.fieldSheet.value().readingStatus : 'NOT_REQUESTED'),
  );
  /** What the scan was read to say, null until the reading is done. */
  private readonly reading = computed(() =>
    this.latestReading() ? this.latestReading()!.reading : this.fieldSheet.hasValue() ? this.fieldSheet.value().reading : null,
  );

  private readonly review = signal<Review>(reviewOf(undefined));
  /** Which fields of the form still say what was read, and which the reviewer corrected. */
  protected readonly marks = computed(() => marksOf(this.review(), this.reading()));
  /** The same, for the data a review already confirmed. */
  protected readonly confirmedMarks = computed(() =>
    marksOf(reviewOf(this.fieldSheet.hasValue() ? this.fieldSheet.value() : undefined), this.reading()),
  );
  protected readonly reviewForm = form(this.review, (path) => {
    required(path.documentNumber, { message: 'createPlot.errors.documentRequired' });
    validate(path.documentNumber, ({ value, valueOf }) => {
      const type = valueOf(path.documentType);
      return value() === '' || DOCUMENT_NUMBER_FORMATS[type].test(value())
        ? null
        : { kind: 'documentFormat', message: `createPlot.errors.documentFormat.${type}` };
    });
    required(path.evaluationDate, { message: 'fieldSheetReview.errors.evaluationDateRequired' });
    applyEach(path.supplies, (supply) => {
      required(supply.name, { message: 'fieldSheetReview.errors.supplyNameRequired' });
      required(supply.amount, { message: 'fieldSheetReview.errors.supplyAmountRequired' });
      min(supply.amount, 0);
    });
  });

  protected readonly busy = signal(false);
  /** Why the last review failed: sgt's own words when it gave them, true when it gave none. */
  protected readonly failure = signal<string | true | null>(null);

  constructor() {
    // The form shows the field sheet as it stands each time it loads.
    effect(() => {
      const fieldSheet = this.fieldSheet.hasValue() ? this.fieldSheet.value() : undefined;
      if (fieldSheet) {
        this.review.set(reviewOf(fieldSheet));
      }
    });

    // While the scan is being read, the field sheet is asked for again until the reading is over.
    effect((onCleanup) => {
      const isBeingRead = this.reviewable() && this.readingStatus() === 'STARTED';
      if (!isBeingRead) {
        return;
      }
      const id = this.id();
      const timer = setInterval(() => void this.pollReading(id), READING_POLL_MILLIS);
      onCleanup(() => clearInterval(timer));
    });
  }

  /** Fills the form with the AI summary once there is one; otherwise asks sgt to generate it. */
  protected async onAiSummary(id: string): Promise<void> {
    const reading = this.reading();
    if (this.readingStatus() === 'DONE' && reading) {
      this.review.set(summaryOf(reading));
      return;
    }
    this.failure.set(null);
    try {
      const { readingStatus, reading: requested } = await firstValueFrom(this.fieldSheetsApi.requestReading(id));
      this.latestReading.set({ readingStatus, reading: requested });
    } catch (error) {
      this.failure.set(refusalOf(error) ?? true);
    }
  }

  private async pollReading(id: string): Promise<void> {
    try {
      const { readingStatus, reading } = await firstValueFrom(this.fieldSheetsApi.byId(id));
      this.latestReading.set({ readingStatus, reading });
      if (reading) {
        this.review.update((review) => fillBlanks(review, reading));
      }
    } catch {
      // Asked again on the next tick.
    }
  }

  protected addSupply(): void {
    this.review.update((review) => ({ ...review, supplies: [...review.supplies, emptySupply()] }));
  }

  protected removeSupply(index: number): void {
    this.review.update((review) => ({ ...review, supplies: review.supplies.filter((_, at) => at !== index) }));
  }

  protected async approve(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const id = this.id();
    this.failure.set(null);
    await submit(this.reviewForm, async () => {
      const code = this.fieldSheet.hasValue() ? this.fieldSheet.value().code : '';
      const confirmed = await firstValueFrom(
        this.dialog.open<boolean>(ApproveFieldSheetDialog, {
          data: code,
          ariaLabelledBy: ApproveFieldSheetDialog.titleId,
          backdropClass: 'bg-overlay-scrim',
        }).closed,
      );
      if (confirmed) {
        await this.settle(this.fieldSheetsApi.approve(id, approvalOf(this.review())));
      }
    });
  }

  protected reject(sheet: FieldSheet): void {
    this.dialog
      .open<boolean>(RejectFieldSheetDialog, {
        data: sheet.code,
        ariaLabelledBy: RejectFieldSheetDialog.titleId,
        backdropClass: 'bg-overlay-scrim',
      })
      .closed.subscribe((confirmed) => {
        if (confirmed) {
          this.failure.set(null);
          void this.settle(this.fieldSheetsApi.reject(sheet.id));
        }
      });
  }

  /** Sends a review and shows the field sheet as it stands afterward. */
  private async settle(review: ReturnType<FieldSheetsApi['reject']>): Promise<void> {
    this.busy.set(true);
    try {
      this.fieldSheet.set(await firstValueFrom(review));
    } catch (error) {
      this.failure.set(refusalOf(error) ?? true);
    } finally {
      this.busy.set(false);
    }
  }
}

function approvalOf(review: Review): FieldSheetApproval {
  return {
    beneficiaryDocumentType: review.documentType,
    beneficiaryDocumentNumber: review.documentNumber,
    usedSupplies: review.supplies.map(({ name, amount, unit }) => ({ name: name.trim(), amount: amount ?? 0, unit })),
    evaluationDate: review.evaluationDate,
    securementDate: review.securementDate === '' ? null : review.securementDate,
  };
}
