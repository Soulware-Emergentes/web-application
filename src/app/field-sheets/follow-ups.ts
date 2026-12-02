import { DatePipe, NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FormField, form } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { of } from 'rxjs';
import { BeneficiariesApi, documentKey } from '../beneficiaries/beneficiaries-api';
import { Roles } from '../identity/roles';
import { FieldSheet } from './field-sheets-api';
import {
  BeneficiaryFollowUp,
  BeneficiaryFollowUpsPage,
  FollowUpFilters,
  PoiTasksApi,
  TASK_STATUSES,
  TaskStatus,
} from './poi-tasks-api';
import { NoResultsArt } from './no-results-art';
import { SubmittedNotice, submittedOnArrival } from './submitted-notice';

const PAGE_SIZES = [10, 20, 50] as const;
/** How many page numbers show either side of the current one. */
const PAGES_AROUND = 2;

const STATUS_TONES: Record<TaskStatus, string> = {
  PENDING: 'bg-status-warning-subtle text-status-warning-text',
  DELIVERED: 'bg-status-info-subtle text-status-info-text',
  COMPLETED: 'bg-status-success-subtle text-status-success-text',
};

/** A field agent's pending visits first, the ones still to hand in; every visit for an assistant. */
function initialFilters(isAssistant: boolean): FollowUpFilters {
  return { beneficiaryDocumentNumber: '', code: '', activityCode: '', status: isAssistant ? '' : 'PENDING' };
}

/**
 * The follow-up visits as poi plans them, a page at a time, with the name of each beneficiary from
 * the registry. A field agent sees the ones they are responsible for and hands a field sheet in from
 * the pending visit it is evidence for; an assistant sees every one, and reviews the field sheet
 * delivered for each.
 */
@Component({
  selector: 'app-follow-ups',
  imports: [DatePipe, FormField, NgOptimizedImage, NoResultsArt, RouterLink, SubmittedNotice, TranslocoPipe],
  host: { class: 'flex min-h-full flex-col gap-xl bg-bg-page p-2xl' },
  template: `
    <header class="flex flex-col gap-xs">
      <h1 class="text-h2 text-text-primary">{{ copy() + '.title' | transloco }}</h1>
      <p class="text-body-md text-text-secondary">{{ copy() + '.lead' | transloco }}</p>
    </header>

    @if (submitted(); as fieldSheet) {
      <app-submitted-notice [fieldSheet]="fieldSheet" (dismissed)="submitted.set(null)" />
    }

    <form class="flex flex-wrap items-end gap-md" role="search" novalidate (submit)="search($event)">
      <div class="flex w-56 flex-col gap-xs">
        <label for="follow-up-document" class="text-label-md text-text-primary">{{ 'followUps.document' | transloco }}</label>
        <input
          id="follow-up-document"
          autocomplete="off"
          [class]="field"
          [placeholder]="'followUps.documentPlaceholder' | transloco"
          [formField]="filtersForm.beneficiaryDocumentNumber"
        />
      </div>
      <div class="flex w-56 flex-col gap-xs">
        <label for="follow-up-code" class="text-label-md text-text-primary">{{ 'followUps.code' | transloco }}</label>
        <input id="follow-up-code" autocomplete="off" [class]="field" placeholder="2026-2030-01-01-0001" [formField]="filtersForm.code" />
      </div>
      @if (isAssistant()) {
        <div class="flex w-56 flex-col gap-xs">
          <label for="follow-up-activity" class="text-label-md text-text-primary">{{ 'followUps.activity' | transloco }}</label>
          <input id="follow-up-activity" autocomplete="off" [class]="field" placeholder="2026-2030-01-01" [formField]="filtersForm.activityCode" />
        </div>
      }
      <div class="flex w-44 flex-col gap-xs">
        <label for="follow-up-status" class="text-label-md text-text-primary">{{ 'followUps.status' | transloco }}</label>
        <select id="follow-up-status" [class]="field" [formField]="filtersForm.status">
          <option value="">{{ 'followUps.allStatuses' | transloco }}</option>
          @for (status of statuses; track status) {
            <option [value]="status">{{ 'followUps.statuses.' + status | transloco }}</option>
          }
        </select>
      </div>
      <button
        type="submit"
        class="inline-flex h-12 items-center gap-sm rounded-md bg-brand-primary px-xl text-label-lg text-text-on-primary hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-brand-primary-pressed"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" stroke-width="2" />
          <path d="M13 13L17 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
        {{ 'followUps.search' | transloco }}
      </button>
      <button
        type="button"
        class="grid size-12 place-items-center rounded-md border border-brand-primary bg-bg-surface text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
        [attr.aria-label]="'followUps.clearFilters' | transloco"
        [title]="'followUps.clearFilters' | transloco"
        (click)="clearFilters()"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M2.5 3.5H15.5L10.5 9.5V15L7.5 16.5V9.5L2.5 3.5Z" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" />
          <path d="M13.5 12.5L17.5 16.5M17.5 12.5L13.5 16.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        </svg>
      </button>
    </form>

    @if (followUps.error()) {
      <p role="alert" class="rounded-md bg-status-error-subtle px-lg py-md text-body-sm text-status-error-text">
        {{ copy() + '.loadFailed' | transloco }}
      </p>
    } @else if (shownPage(); as page) {
      @if (page.totalElements === 0) {
        <section class="flex flex-col items-center gap-md rounded-lg border border-border-default bg-bg-surface px-xl py-3xl text-center" aria-labelledby="no-follow-ups">
          <app-no-results-art class="h-44 w-64" />
          <h2 id="no-follow-ups" class="text-h3 text-text-primary">{{ copy() + '.emptyTitle' | transloco }}</h2>
          <p class="max-w-96 text-body-md text-text-secondary">{{ copy() + '.emptyMessage' | transloco }}</p>
          <button type="button" [class]="secondaryButton + ' mt-sm'" (click)="clearFilters()">{{ 'followUps.clearFilters' | transloco }}</button>
        </section>
      } @else {
        <div class="overflow-x-auto rounded-lg border border-border-default bg-bg-surface" [attr.aria-busy]="followUps.isLoading()">
          <table class="w-full min-w-240 table-fixed text-left text-body-sm">
            <caption class="sr-only">{{ copy() + '.title' | transloco }}</caption>
            <colgroup>
              <col class="w-64" />
              <col />
              <col class="w-56" />
              <col class="w-36" />
              <col class="w-32" />
              <col class="w-52" />
            </colgroup>
            <thead class="bg-bg-muted text-caption text-text-secondary">
              <tr>
                <th scope="col" class="px-lg py-md font-normal">{{ 'followUps.beneficiary' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'followUps.description' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'followUps.code' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'followUps.status' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'followUps.executionDate' | transloco }}</th>
                <th scope="col" class="px-lg py-md font-normal">{{ 'followUps.action' | transloco }}</th>
              </tr>
            </thead>
            <tbody>
              @for (followUp of page.content; track followUp.code) {
                @let name = nameOf(followUp);
                <tr class="border-t border-border-default text-text-primary">
                  <td class="px-lg py-md">
                    <div class="flex flex-col">
                      @if (name) {
                        <span class="text-label-md">{{ name }}</span>
                      } @else if (names.isLoading()) {
                        <span class="h-4 w-32 animate-pulse rounded-sm bg-bg-muted" aria-hidden="true"></span>
                      }
                      <span class="text-caption text-text-secondary">
                        {{ 'plotSearch.documentTypes.' + followUp.beneficiary.documentType | transloco }}
                        {{ followUp.beneficiary.documentNumber }}
                      </span>
                    </div>
                  </td>
                  <td class="px-lg py-md">{{ followUp.description }}</td>
                  <td class="px-lg py-md whitespace-nowrap">{{ followUp.code }}</td>
                  <td class="px-lg py-md">
                    <span class="inline-flex rounded-full px-sm py-2xs text-label-sm whitespace-nowrap" [class]="toneOf(followUp.status)">
                      {{ 'followUps.statuses.' + followUp.status | transloco }}
                    </span>
                  </td>
                  <td class="px-lg py-md whitespace-nowrap" [class]="followUp.executionDate ? 'text-text-primary' : 'text-text-secondary'">
                    {{ followUp.executionDate ? (followUp.executionDate | date: 'yyyy-MM-dd') : '—' }}
                  </td>
                  <td class="px-lg py-sm">
                    @if (followUp.status === 'PENDING' && !isAssistant()) {
                      <a
                        class="inline-flex h-9 items-center justify-center gap-xs rounded-md bg-brand-primary px-md text-label-md whitespace-nowrap text-text-on-primary hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:bg-brand-primary-pressed"
                        routerLink="/field-sheets/upload"
                        [queryParams]="{ task: followUp.code, from: 'follow-ups' }"
                        [attr.aria-label]="'followUps.uploadFor' | transloco: { code: followUp.code }"
                      >
                        <img ngSrc="/icons/upload.svg" width="16" height="16" alt="" class="brightness-0 invert" />
                        {{ 'followUps.upload' | transloco }}
                      </a>
                    } @else if (followUp.submissionId) {
                      <a
                        class="inline-flex h-9 items-center justify-center rounded-md border border-brand-primary bg-bg-surface px-md text-label-md whitespace-nowrap text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
                        [routerLink]="['/field-sheets', followUp.submissionId]"
                        [queryParams]="{ from: 'follow-ups' }"
                        [attr.aria-label]="copy() + '.reviewFor' | transloco: { code: followUp.code }"
                      >
                        {{ copy() + '.review' | transloco }}
                      </a>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (names.error()) {
          <p role="status" class="text-caption text-text-secondary">{{ 'followUps.namesUnavailable' | transloco }}</p>
        }

        <nav class="flex flex-wrap items-center gap-md text-caption text-text-secondary" [attr.aria-label]="copy() + '.pagination' | transloco">
          <p class="flex-1">
            {{ 'followUps.showing' | transloco: { from: page.actualPage * page.pageSize + 1, to: page.actualPage * page.pageSize + page.content.length, total: page.totalElements } }}
          </p>
          <label class="flex items-center gap-sm">
            {{ 'followUps.rowsPerPage' | transloco }}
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
              [attr.aria-label]="'followUps.previousPage' | transloco"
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
                [attr.aria-label]="'followUps.page' | transloco: { number: number + 1 }"
                (click)="pageIndex.set(number)"
              >
                {{ number + 1 }}
              </button>
            }
            <button
              type="button"
              [class]="pageButton"
              [disabled]="pageIndex() >= page.totalPages - 1"
              [attr.aria-label]="'followUps.nextPage' | transloco"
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
        {{ copy() + '.loading' | transloco }}
      </p>
    }
  `,
})
export class FollowUps {
  private readonly poiTasksApi = inject(PoiTasksApi);
  private readonly beneficiariesApi = inject(BeneficiariesApi);
  private readonly roles = inject(Roles);

  protected readonly field =
    'h-12 rounded-md border border-border-strong bg-bg-surface px-md text-body-md text-text-primary placeholder:text-text-placeholder focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus';
  protected readonly secondaryButton =
    'h-12 rounded-md border border-brand-primary bg-bg-surface px-xl text-label-lg text-brand-primary hover:bg-brand-primary-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus';
  protected readonly pageButton =
    'grid size-8 place-items-center rounded-md border border-border-default bg-bg-surface text-caption text-text-primary hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:cursor-not-allowed disabled:opacity-50';

  protected readonly statuses = TASK_STATUSES;
  protected readonly pageSizes = PAGE_SIZES;

  /** Whether the list is every follow-up visit in POI, for an assistant to review, rather than a field agent's own. */
  protected readonly isAssistant = computed(() => this.roles.active() === 'general-management-assistant');
  /** The translations the view's wording is read from, by who it is for. */
  protected readonly copy = computed(() => (this.isAssistant() ? 'allFollowUps' : 'followUps'));

  /** The filters as being edited, applied only when searched. */
  private readonly filters = signal<FollowUpFilters>(initialFilters(this.isAssistant()));
  protected readonly filtersForm = form(this.filters);
  private readonly appliedFilters = signal<FollowUpFilters>(initialFilters(this.isAssistant()));
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal<number>(PAGE_SIZES[0]);

  protected readonly followUps = rxResource({
    params: () => ({ filters: this.appliedFilters(), page: this.pageIndex(), size: this.pageSize() }),
    stream: ({ params: { filters, page, size } }) => this.poiTasksApi.followUps(filters, page, size),
  });

  /** The page last loaded, kept on screen while the next one loads. */
  protected readonly shownPage = linkedSignal<BeneficiaryFollowUpsPage | undefined, BeneficiaryFollowUpsPage | undefined>({
    source: () => (this.followUps.hasValue() ? this.followUps.value() : undefined),
    computation: (page, previous) => page ?? previous?.value,
  });

  /** The beneficiaries' names on the page shown, asked of the registry in one go. */
  protected readonly names = rxResource({
    params: () => this.shownPage()?.content.map(({ beneficiary }) => ({ type: beneficiary.documentType, number: beneficiary.documentNumber })),
    stream: ({ params: documents }) => (documents.length ? this.beneficiariesApi.namesOf(documents) : of(new Map<string, string>())),
  });

  protected readonly pageNumbers = computed(() => {
    const totalPages = this.shownPage()?.totalPages ?? 0;
    const current = this.pageIndex();
    const first = Math.max(0, current - PAGES_AROUND);
    const last = Math.min(totalPages - 1, current + PAGES_AROUND);
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
  });

  /** The field sheet the field agent just handed in, until they dismiss the notice. */
  protected readonly submitted = signal<FieldSheet | null>(submittedOnArrival());

  protected nameOf({ beneficiary }: BeneficiaryFollowUp): string | null {
    const names = this.names.hasValue() ? this.names.value() : undefined;
    return names?.get(documentKey({ type: beneficiary.documentType, number: beneficiary.documentNumber })) ?? null;
  }

  protected toneOf(status: TaskStatus): string {
    return STATUS_TONES[status];
  }

  protected search(event: SubmitEvent): void {
    event.preventDefault();
    this.appliedFilters.set({ ...this.filters() });
    this.pageIndex.set(0);
  }

  protected clearFilters(): void {
    this.filters.set(initialFilters(this.isAssistant()));
    this.appliedFilters.set(initialFilters(this.isAssistant()));
    this.pageIndex.set(0);
  }

  protected changePageSize(event: Event): void {
    this.pageSize.set(Number((event.target as HTMLSelectElement).value));
    this.pageIndex.set(0);
  }

}
