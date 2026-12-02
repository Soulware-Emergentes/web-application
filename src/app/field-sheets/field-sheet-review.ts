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
import {
  FieldSheet,
  FieldSheetApproval,
  FieldSheetsApi,
  MEASUREMENT_UNITS,
  MeasurementUnit,
  refusalOf,
} from './field-sheets-api';
import { ApproveFieldSheetDialog } from './approve-field-sheet-dialog';
import { RejectFieldSheetDialog } from './reject-field-sheet-dialog';

/** The data an approval confirms, as the form edits it. */
interface Review {
  documentType: LegalDocumentType;
  documentNumber: string;
  supplies: { name: string; amount: number | null; unit: MeasurementUnit }[];
  /** yyyy-MM-ddTHH:mm, as a datetime-local input writes it. */
  evaluationDate: string;
  securementDate: string;
}

function reviewOf(fieldSheet: FieldSheet | undefined): Review {
  return {
    documentType: fieldSheet?.beneficiaryDocumentType ?? 'DNI',
    documentNumber: fieldSheet?.beneficiaryDocumentNumber ?? '',
    supplies: (fieldSheet?.usedSupplies ?? []).map(({ name, amount, unit }) => ({ name, amount, unit })),
    evaluationDate: fieldSheet?.evaluationDate?.slice(0, 16) ?? '',
    securementDate: fieldSheet?.securementDate?.slice(0, 16) ?? '',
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
  imports: [DatePipe, FieldSheetStatusBadge, FormField, NgOptimizedImage, RouterLink, TranslocoPipe],
  host: { class: 'flex min-h-full flex-col gap-lg bg-bg-page p-2xl' },
  template: `
    @if (fieldSheet.error()) {
      <p role="alert" class="rounded-md bg-status-error-subtle px-lg py-md text-body-sm text-status-error-text">
        {{ 'fieldSheetReview.loadFailed' | transloco }}
      </p>
      <a routerLink="/field-sheets" [class]="secondaryButton + ' self-start'">{{ 'fieldSheetReview.back' | transloco }}</a>
    } @else if (fieldSheet.value(); as sheet) {
      <header class="flex flex-wrap items-center gap-md">
        <h1 class="text-h2 text-text-primary">
          {{ (reviewable() ? 'fieldSheetReview.validateTitle' : 'fieldSheetReview.title') | transloco: { code: sheet.code } }}
        </h1>
        <app-field-sheet-status-badge [status]="sheet.status" />
      </header>

      @switch (sheet.status) {
        @case ('APPROVED') {
          <p role="status" [class]="banner + ' border-status-success bg-status-success-subtle text-status-success-text'">
            {{ 'fieldSheetReview.approved' | transloco: { date: (sheet.reviewDate | date: 'yyyy-MM-dd HH:mm') } }}
          </p>
        }
        @case ('REJECTED') {
          <p role="status" [class]="banner + ' border-status-error bg-status-error-subtle text-status-error-text'">
            {{ 'fieldSheetReview.rejected' | transloco: { date: (sheet.reviewDate | date: 'yyyy-MM-dd HH:mm') } }}
          </p>
        }
        @case ('SUBMITTED') {
          <p role="status" [class]="banner + ' border-status-info bg-status-info-subtle text-status-info-text'">
            {{ 'fieldSheetReview.awaitingPoi' | transloco }}
          </p>
        }
        @case ('VOIDED') {
          <p role="status" [class]="banner + ' border-border-default bg-status-neutral-subtle text-status-neutral-text'">
            {{ 'fieldSheetReview.voided' | transloco }}
          </p>
        }
      }

      <div class="grid min-h-0 flex-1 gap-lg lg:grid-cols-2">
        <section class="flex flex-col gap-lg rounded-lg border border-border-default bg-bg-surface p-xl" aria-labelledby="review-data-title">
          <header class="flex flex-col gap-xs">
            <h2 id="review-data-title" class="text-h4 text-text-primary">{{ 'fieldSheetReview.data' | transloco }}</h2>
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

          @if (!reviewable()) {
            @if (sheet.evaluationDate) {
              <dl class="grid grid-cols-[auto_1fr] gap-x-lg gap-y-sm border-t border-border-default pt-lg text-body-sm">
                <dt class="text-text-secondary">{{ 'fieldSheetReview.beneficiaryDocument' | transloco }}</dt>
                <dd class="text-text-primary">
                  {{ 'createPlot.documentTypes.' + sheet.beneficiaryDocumentType | transloco }} {{ sheet.beneficiaryDocumentNumber }}
                </dd>
                <dt class="text-text-secondary">{{ 'fieldSheetReview.evaluationDate' | transloco }}</dt>
                <dd class="text-text-primary">{{ sheet.evaluationDate | date: 'yyyy-MM-dd HH:mm' }}</dd>
                <dt class="text-text-secondary">{{ 'fieldSheetReview.securementDate' | transloco }}</dt>
                <dd [class]="sheet.securementDate ? 'text-text-primary' : 'text-text-secondary'">
                  {{ sheet.securementDate ? (sheet.securementDate | date: 'yyyy-MM-dd HH:mm') : '—' }}
                </dd>
                <dt class="text-text-secondary">{{ 'fieldSheetReview.supplies' | transloco }}</dt>
                <dd class="text-text-primary">
                  @for (supply of sheet.usedSupplies; track $index) {
                    <span class="block">{{ supply.name }} · {{ supply.amount }} {{ 'fieldSheetReview.units.' + supply.unit | transloco }}</span>
                  } @empty {
                    <span class="text-text-secondary">{{ 'fieldSheetReview.noSuppliesUsed' | transloco }}</span>
                  }
                </dd>
                @if (sheet.reviewDate) {
                  <dt class="text-text-secondary">{{ 'fieldSheetReview.reviewDate' | transloco }}</dt>
                  <dd class="text-text-primary">{{ sheet.reviewDate | date: 'yyyy-MM-dd HH:mm' }}</dd>
                }
              </dl>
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
              <legend class="mb-xs text-label-md text-text-primary">{{ 'fieldSheetReview.beneficiaryDocument' | transloco }}</legend>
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
                <label for="review-evaluation-date" class="text-label-md text-text-primary">{{ 'fieldSheetReview.evaluationDate' | transloco }}</label>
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
                <label for="review-securement-date" class="text-label-md text-text-primary">{{ 'fieldSheetReview.securementDate' | transloco }}</label>
                <input id="review-securement-date" type="datetime-local" [class]="field" [formField]="reviewForm.securementDate" />
                <p class="text-caption text-text-secondary">{{ 'fieldSheetReview.optional' | transloco }}</p>
              </div>
            </fieldset>

            <fieldset class="flex flex-col gap-sm" [disabled]="!reviewable()">
              <legend class="mb-xs text-label-md text-text-primary">{{ 'fieldSheetReview.supplies' | transloco }}</legend>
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

        <section class="flex min-h-[32rem] flex-col gap-md rounded-lg border border-border-default bg-bg-surface p-xl" aria-labelledby="review-scan-title">
          <h2 id="review-scan-title" class="text-h4 text-text-primary">{{ 'fieldSheetReview.scan' | transloco }}</h2>
          @if (scan.error()) {
            <p role="alert" class="text-body-sm text-status-error-text">{{ 'fieldSheetReview.scanFailed' | transloco }}</p>
          } @else if (scan.value(); as url) {
            <iframe class="min-h-0 flex-1 rounded-md border border-border-default bg-bg-muted" [src]="url" [title]="'fieldSheetReview.scanTitle' | transloco: { code: sheet.code }"></iframe>
          } @else {
            <p class="text-body-sm text-text-secondary" role="status">{{ 'fieldSheetReview.scanLoading' | transloco }}</p>
          }
        </section>
      </div>

      @if (failure(); as reason) {
        <p role="alert" [class]="banner + ' border-status-error bg-status-error-subtle text-status-error-text'">
          {{ reason === true ? ('fieldSheetReview.reviewFailed' | transloco) : reason }}
        </p>
      }

      <footer class="flex flex-wrap justify-end gap-md">
        <a routerLink="/field-sheets" [class]="secondaryButton">{{ 'fieldSheetReview.back' | transloco }}</a>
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
      </footer>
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

  /** The field sheet's id, from the route. */
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id') ?? '')), {
    requireSync: true,
  });

  protected readonly field =
    'h-12 rounded-md border border-border-strong bg-bg-surface px-md text-body-md text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:bg-bg-disabled disabled:text-text-disabled';
  protected readonly secondaryButton =
    'inline-flex h-12 items-center rounded-md border border-brand-primary bg-bg-surface px-xl text-label-lg text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus';
  protected readonly banner = 'rounded-md border px-lg py-md text-body-sm';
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

  private readonly review = signal<Review>(reviewOf(undefined));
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
