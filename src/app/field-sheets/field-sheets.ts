import { DatePipe, NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormField, form } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Roles } from '../identity/roles';
import { FieldSheetStatusBadge } from './field-sheet-status-badge';
import { FIELD_SHEET_STATUSES, FieldSheet, FieldSheetFilters, FieldSheetsApi, FieldSheetsPage } from './field-sheets-api';
import { SubmittedNotice, submittedOnArrival } from './submitted-notice';

const PAGE_SIZES = [10, 20, 50] as const;
/** How many page numbers show either side of the current one. */
const PAGES_AROUND = 2;

function noFilters(): FieldSheetFilters {
  return { code: '', taskCode: '', status: '', submittedFrom: '', submittedTo: '' };
}

/**
 * Field sheets, a page at a time. A field agent hands new ones in from their follow-up visits, which
 * this page leads to; a general management assistant opens the delivered ones to review them.
 */
@Component({
  selector: 'app-field-sheets',
  imports: [DatePipe, FieldSheetStatusBadge, FormField, NgOptimizedImage, RouterLink, SubmittedNotice, TranslocoPipe],
  host: { class: 'flex min-h-full flex-col gap-xl bg-bg-page p-2xl' },
  template: `
    <header class="flex items-center gap-md">
      <h1 class="flex-1 text-h2 text-text-primary">{{ 'fieldSheets.title' | transloco }}</h1>
      @if (isFieldAgent()) {
        <a
          class="flex h-12 items-center gap-sm rounded-md bg-brand-primary px-xl text-label-lg text-text-on-primary hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-brand-primary-pressed"
          routerLink="/field-sheets/upload"
          [queryParams]="{ from: 'field-sheets' }"
        >
          <img ngSrc="/icons/upload.svg" width="20" height="20" alt="" class="brightness-0 invert" />
          {{ 'fieldSheets.upload' | transloco }}
        </a>
      }
    </header>

    @if (submitted(); as fieldSheet) {
      <app-submitted-notice [fieldSheet]="fieldSheet" (dismissed)="submitted.set(null)" />
    }

    <form class="flex flex-wrap items-end gap-md" role="search" novalidate (submit)="search($event)">
      <div class="flex w-44 flex-col gap-xs">
        <label for="filter-code" class="text-label-md text-text-primary">{{ 'fieldSheets.code' | transloco }}</label>
        <input id="filter-code" autocomplete="off" [class]="field" placeholder="FI-2026-0001" [formField]="filtersForm.code" />
      </div>
      <div class="flex w-56 flex-col gap-xs">
        <label for="filter-task" class="text-label-md text-text-primary">{{ 'fieldSheets.taskCode' | transloco }}</label>
        <input id="filter-task" autocomplete="off" [class]="field" placeholder="2026-2030-01-01-0001" [formField]="filtersForm.taskCode" />
      </div>
      <div class="flex w-44 flex-col gap-xs">
        <label for="filter-status" class="text-label-md text-text-primary">{{ 'fieldSheets.status' | transloco }}</label>
        <select id="filter-status" [class]="field" [formField]="filtersForm.status">
          <option value="">{{ 'fieldSheets.allStatuses' | transloco }}</option>
          @for (status of statuses; track status) {
            <option [value]="status">{{ 'fieldSheets.statuses.' + status | transloco }}</option>
          }
        </select>
      </div>
      <div class="flex w-40 flex-col gap-xs">
        <label for="filter-from" class="text-label-md text-text-primary">{{ 'fieldSheets.submittedFrom' | transloco }}</label>
        <input id="filter-from" type="date" [class]="field" [formField]="filtersForm.submittedFrom" />
      </div>
      <div class="flex w-40 flex-col gap-xs">
        <label for="filter-to" class="text-label-md text-text-primary">{{ 'fieldSheets.submittedTo' | transloco }}</label>
        <input id="filter-to" type="date" [class]="field" [formField]="filtersForm.submittedTo" />
      </div>
      <button
        type="submit"
        class="inline-flex h-12 items-center gap-sm rounded-md bg-brand-primary px-xl text-label-lg text-text-on-primary hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-brand-primary-pressed"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" stroke-width="2" />
          <path d="M13 13L17 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
        {{ 'fieldSheets.search' | transloco }}
      </button>
      <button
        type="button"
        class="grid size-12 place-items-center rounded-md border border-brand-primary bg-bg-surface text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
        [attr.aria-label]="'fieldSheets.clearFilters' | transloco"
        [title]="'fieldSheets.clearFilters' | transloco"
        (click)="clearFilters()"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M2.5 3.5H15.5L10.5 9.5V15L7.5 16.5V9.5L2.5 3.5Z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />
          <path d="M13.5 12.5L17.5 16.5M17.5 12.5L13.5 16.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        </svg>
      </button>
    </form>

    @if (fieldSheets.error()) {
      <p role="alert" class="rounded-md bg-status-error-subtle px-lg py-md text-body-sm text-status-error-text">
        {{ 'fieldSheets.loadFailed' | transloco }}
      </p>
    } @else if (shownPage(); as page) {
      @if (page.totalElements === 0) {
        <section class="flex flex-col items-start gap-md rounded-lg border border-border-default bg-bg-surface p-xl" aria-labelledby="no-field-sheets">
          <h2 id="no-field-sheets" class="text-h4 text-text-primary">{{ 'fieldSheets.emptyTitle' | transloco }}</h2>
          <p class="text-body-sm text-text-secondary">{{ 'fieldSheets.emptyMessage' | transloco }}</p>
          <button type="button" [class]="secondaryButton" (click)="clearFilters()">{{ 'fieldSheets.clearFilters' | transloco }}</button>
        </section>
      } @else {
        <div class="overflow-x-auto rounded-lg border border-border-default bg-bg-surface" [attr.aria-busy]="fieldSheets.isLoading()">
          <table class="w-full text-left text-body-sm">
            <caption class="sr-only">{{ 'fieldSheets.title' | transloco }}</caption>
            <thead class="bg-bg-muted text-caption text-text-secondary">
              <tr>
                <th scope="col" class="px-lg py-md font-normal">{{ 'fieldSheets.code' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'fieldSheets.taskCode' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'fieldSheets.submissionDate' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'fieldSheets.status' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'fieldSheets.action' | transloco }}</th>
              </tr>
            </thead>
            <tbody>
              @for (fieldSheet of page.content; track fieldSheet.id) {
                <tr class="border-t border-border-default text-text-primary">
                  <td class="px-lg py-md">{{ fieldSheet.code }}</td>
                  <td class="px-lg py-md">{{ fieldSheet.taskCode }}</td>
                  <td class="px-lg py-md">{{ fieldSheet.submissionDate | date: 'yyyy-MM-dd HH:mm' }}</td>
                  <td class="px-lg py-md"><app-field-sheet-status-badge [status]="fieldSheet.status" /></td>
                  <td class="px-lg py-sm">
                    @let reviewable = isAssistant() && fieldSheet.status === 'DELIVERED';
                    <a
                      class="inline-flex h-9 items-center gap-xs rounded-md border border-brand-primary px-md text-label-md text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
                      [routerLink]="['/field-sheets', fieldSheet.id]"
                      [attr.aria-label]="(reviewable ? 'fieldSheets.validateOne' : 'fieldSheets.viewOne') | transloco: { code: fieldSheet.code }"
                    >
                      {{ (reviewable ? 'fieldSheets.validate' : 'fieldSheets.view') | transloco }}
                    </a>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <nav class="flex flex-wrap items-center gap-md text-caption text-text-secondary" [attr.aria-label]="'fieldSheets.pagination' | transloco">
          <p class="flex-1">
            {{ 'fieldSheets.showing' | transloco: { from: page.actualPage * page.pageSize + 1, to: page.actualPage * page.pageSize + page.content.length, total: page.totalElements } }}
          </p>
          <label class="flex items-center gap-sm">
            {{ 'fieldSheets.rowsPerPage' | transloco }}
            <select
              class="rounded-md border border-border-default bg-bg-surface px-sm py-xs text-caption text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
              [value]="pageSize()"
              (change)="changePageSize($event)"
            >
              @for (size of pageSizes; track size) {
                <option [value]="size">{{ size }}</option>
              }
            </select>
          </label>
          <div class="flex items-center gap-xs">
            <button
              type="button"
              [class]="pageButton"
              [disabled]="pageIndex() === 0"
              [attr.aria-label]="'fieldSheets.previousPage' | transloco"
              (click)="pageIndex.set(pageIndex() - 1)"
            >
              ‹
            </button>
            @for (number of pageNumbers(); track number) {
              <button
                type="button"
                [class]="pageButton"
                [class.bg-brand-primary]="number === pageIndex()"
                [class.text-text-on-primary]="number === pageIndex()"
                [attr.aria-current]="number === pageIndex() ? 'page' : null"
                [attr.aria-label]="'fieldSheets.page' | transloco: { number: number + 1 }"
                (click)="pageIndex.set(number)"
              >
                {{ number + 1 }}
              </button>
            }
            <button
              type="button"
              [class]="pageButton"
              [disabled]="pageIndex() >= page.totalPages - 1"
              [attr.aria-label]="'fieldSheets.nextPage' | transloco"
              (click)="pageIndex.set(pageIndex() + 1)"
            >
              ›
            </button>
          </div>
        </nav>
      }
    } @else {
      <p class="flex items-center gap-sm text-body-md text-text-secondary" role="status">
        <span class="size-5 animate-spin rounded-full border-2 border-border-default border-t-brand-primary" aria-hidden="true"></span>
        {{ 'fieldSheets.loading' | transloco }}
      </p>
    }
  `,
})
export class FieldSheets {
  private readonly fieldSheetsApi = inject(FieldSheetsApi);
  private readonly roles = inject(Roles);

  protected readonly field =
    'h-12 rounded-md border border-border-strong bg-bg-surface px-md text-body-md text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus';
  protected readonly secondaryButton =
    'h-12 rounded-md border border-brand-primary bg-bg-surface px-xl text-label-lg text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus';
  protected readonly pageButton =
    'grid size-8 place-items-center rounded-md border border-border-default bg-bg-surface text-caption text-text-primary hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:cursor-not-allowed disabled:opacity-50';

  protected readonly statuses = FIELD_SHEET_STATUSES;
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly isFieldAgent = computed(() => this.roles.active() === 'field-agent');
  protected readonly isAssistant = computed(() => this.roles.active() === 'general-management-assistant');
  /** The field sheet the field agent just handed in, until they dismiss the notice. */
  protected readonly submitted = signal<FieldSheet | null>(submittedOnArrival());

  /** The filters as being edited, applied only when searched. */
  private readonly filters = signal<FieldSheetFilters>(noFilters());
  protected readonly filtersForm = form(this.filters);
  private readonly appliedFilters = signal<FieldSheetFilters>(noFilters());
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal<number>(PAGE_SIZES[0]);

  protected readonly fieldSheets = rxResource({
    params: () => ({ filters: this.appliedFilters(), page: this.pageIndex(), size: this.pageSize() }),
    stream: ({ params: { filters, page, size } }) => this.fieldSheetsApi.page(filters, page, size),
  });

  /** The page last loaded, kept on screen while the next one loads. */
  protected readonly shownPage = linkedSignal<FieldSheetsPage | undefined, FieldSheetsPage | undefined>({
    source: () => (this.fieldSheets.hasValue() ? this.fieldSheets.value() : undefined),
    computation: (page, previous) => page ?? previous?.value,
  });

  protected readonly pageNumbers = computed(() => {
    const totalPages = this.shownPage()?.totalPages ?? 0;
    const current = this.pageIndex();
    const first = Math.max(0, current - PAGES_AROUND);
    const last = Math.min(totalPages - 1, current + PAGES_AROUND);
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
  });

  protected search(event: SubmitEvent): void {
    event.preventDefault();
    this.appliedFilters.set({ ...this.filters() });
    this.pageIndex.set(0);
  }

  protected clearFilters(): void {
    this.filters.set(noFilters());
    this.appliedFilters.set(noFilters());
    this.pageIndex.set(0);
  }

  protected changePageSize(event: Event): void {
    this.pageSize.set(Number((event.target as HTMLSelectElement).value));
    this.pageIndex.set(0);
  }

}
