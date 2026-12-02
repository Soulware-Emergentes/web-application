import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { FormField, form, maxLength, required, submit, validate } from '@angular/forms/signals';
import { TranslocoPipe } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import {
  DOCUMENT_NUMBER_FORMATS,
  DOCUMENT_NUMBER_MAX_LENGTHS,
  LEGAL_DOCUMENT_TYPES,
  LegalDocument,
} from '../beneficiaries/legal-document';
import { PlotsApi, RegisteredPlot } from './plots-api';

/** How long an invalid number keeps the bar marked, as long as the notice telling why stays. */
const FLAG_MS = 4000;

/**
 * Finds the plot a beneficiary owns by their legal document. What goes wrong is told through
 * {@link notice}, as the translation key of a message, for the map to show.
 */
@Component({
  selector: 'app-plot-search',
  imports: [FormField, TranslocoPipe],
  host: { class: 'block w-90 max-w-[calc(100vw-1.25rem)]' },
  template: `
    <form
      role="search"
      novalidate
      class="flex h-11 items-center rounded-full border bg-bg-surface pr-1 pl-md shadow-md transition-[border-color] duration-700 motion-reduce:transition-none focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-border-focus"
      [class]="flagged() ? 'border-status-error' : 'border-transparent'"
      [attr.aria-label]="'plotSearch.label' | transloco"
      (submit)="search($event)"
    >
      <select
        class="shrink-0 bg-transparent py-sm text-label-md text-text-primary focus-visible:outline-none"
        [attr.aria-label]="'createPlot.documentType' | transloco"
        [formField]="searchForm.type"
      >
        @for (type of documentTypes; track type) {
          <option [value]="type">{{ 'plotSearch.documentTypes.' + type | transloco }}</option>
        }
      </select>
      <span class="mx-sm h-5 w-px shrink-0 bg-border-default" aria-hidden="true"></span>
      <input
        autocomplete="off"
        [attr.inputmode]="searchForm.type().value() === 'DNI' ? 'numeric' : 'text'"
        [attr.aria-label]="'plotSearch.number' | transloco"
        [attr.aria-invalid]="flagged()"
        class="h-full w-full min-w-0 flex-1 bg-transparent text-body-md placeholder:text-text-secondary focus-visible:outline-none"
        [placeholder]="'plotSearch.placeholder' | transloco"
        [formField]="searchForm.number"
      />
      <button
        type="submit"
        class="grid size-9 shrink-0 place-items-center rounded-full text-text-primary hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:text-text-disabled"
        [attr.aria-label]="'plotSearch.search' | transloco"
        [attr.aria-busy]="searching()"
        [disabled]="searching()"
      >
        @if (searching()) {
          <span class="size-5 animate-spin rounded-full border-2 border-border-default border-t-brand-primary" aria-hidden="true"></span>
        } @else {
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" stroke="currentColor" stroke-width="2" />
            <path d="M13 13L17 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        }
      </button>
    </form>
  `,
})
export class PlotSearch {
  private readonly plotsApi = inject(PlotsApi);

  readonly found = output<RegisteredPlot>();
  /** Why a search found nothing, as a message's translation key. */
  readonly notice = output<string>();

  protected readonly documentTypes = LEGAL_DOCUMENT_TYPES;
  private readonly document = signal<LegalDocument>({ type: 'DNI', number: '' });
  protected readonly searchForm = form(this.document, (path) => {
    required(path.number, { message: 'createPlot.errors.documentRequired' });
    // Also caps what the field takes, so a number cannot be typed longer than its type allows.
    maxLength(path.number, ({ valueOf }) => DOCUMENT_NUMBER_MAX_LENGTHS[valueOf(path.type)]);
    validate(path.number, ({ value, valueOf }) => {
      const type = valueOf(path.type);
      return value() === '' || DOCUMENT_NUMBER_FORMATS[type].test(value())
        ? null
        : { kind: 'documentFormat', message: `createPlot.errors.documentFormat.${type}` };
    });
  });
  protected readonly searching = signal(false);
  /** Whether the bar is marked for a number just refused. */
  protected readonly flagged = signal(false);
  private unflag: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.unflag));
  }

  protected async search(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    // A number too long also breaks its type's format, whose error is the one with a message.
    const invalid = this.searchForm.number().errors().find((error) => error.message);
    if (invalid) {
      clearTimeout(this.unflag);
      this.flagged.set(true);
      this.unflag = setTimeout(() => this.flagged.set(false), FLAG_MS);
      this.notice.emit(invalid.message ?? '');
      return;
    }
    await submit(this.searchForm, async () => {
      this.searching.set(true);
      try {
        this.found.emit(await firstValueFrom(this.plotsApi.ofOwner(this.document())));
      } catch (error) {
        const notFound = error instanceof HttpErrorResponse && error.status === 404;
        this.notice.emit(notFound ? 'plotSearch.notFound' : 'plotSearch.failed');
      } finally {
        this.searching.set(false);
      }
    });
  }
}
