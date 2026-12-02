import { Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LegalDocumentType } from '../beneficiaries/legal-document';
import { FieldSheetReading, MeasurementUnit } from './field-sheets-api';

/**
 * How a field's value relates to what the scan was read to say: taken from it as read, corrected by
 * the reviewer to something else, or neither when nothing was read for that field.
 */
export type ReadMark = 'read' | 'corrected' | null;

/** The fields a review confirms, as plain values a reading is compared against. */
export interface ReviewedValues {
  documentType: LegalDocumentType | null;
  documentNumber: string;
  supplies: { name: string; amount: number | null; unit: MeasurementUnit }[];
  /** yyyy-MM-ddTHH:mm, or empty. */
  evaluationDate: string;
  securementDate: string;
}

/** Per field, how the values stand against the reading. */
export interface ReadMarks {
  document: ReadMark;
  supplies: ReadMark;
  evaluationDate: ReadMark;
  securementDate: ReadMark;
}

/** @returns the reading as the values a review would confirm, empty where nothing was read */
export function valuesOf(reading: FieldSheetReading): ReviewedValues {
  return {
    documentType: reading.beneficiaryDocumentType,
    documentNumber: reading.beneficiaryDocumentNumber ?? '',
    supplies: reading.usedSupplies.map(({ name, amount, unit }) => ({ name, amount, unit })),
    evaluationDate: reading.evaluationDate?.slice(0, 16) ?? '',
    securementDate: reading.securementDate?.slice(0, 16) ?? '',
  };
}

/**
 * A field counts as corrected when the reviewer leaves it with a value other than the one read; one
 * nothing was read for is neither read nor corrected.
 */
export function marksOf(values: ReviewedValues, reading: FieldSheetReading | null): ReadMarks {
  if (!reading) {
    return { document: null, supplies: null, evaluationDate: null, securementDate: null };
  }
  const read = valuesOf(reading);
  return {
    document: markOf(
      read.documentNumber === '' ? '' : `${read.documentType} ${read.documentNumber}`,
      `${values.documentType} ${values.documentNumber.trim()}`,
    ),
    supplies: markOf(suppliesKey(read.supplies), suppliesKey(values.supplies)),
    evaluationDate: markOf(read.evaluationDate, values.evaluationDate),
    securementDate: markOf(read.securementDate, values.securementDate),
  };
}

function markOf(read: string, value: string): ReadMark {
  if (read === '') {
    return null;
  }
  return read === value ? 'read' : 'corrected';
}

function suppliesKey(supplies: ReviewedValues['supplies']): string {
  return supplies.length === 0
    ? ''
    : JSON.stringify(supplies.map(({ name, amount, unit }) => [name.trim().toLowerCase(), Number(amount), unit]));
}

/** Says beside a field whether its value is the one read off the scan or a correction of it. */
@Component({
  selector: 'app-reading-mark',
  imports: [TranslocoPipe],
  host: { class: 'contents' },
  template: `
    @switch (mark()) {
      @case ('read') {
        <span class="inline-flex items-center gap-2xs rounded-sm bg-brand-primary-subtle px-xs text-caption text-text-primary">
          <span aria-hidden="true">✦</span>{{ 'fieldSheetReview.readMark' | transloco }}
        </span>
      }
      @case ('corrected') {
        <span class="inline-flex items-center gap-2xs rounded-sm bg-status-warning-subtle px-xs text-caption text-status-warning-text">
          <span aria-hidden="true">✎</span>{{ 'fieldSheetReview.correctedMark' | transloco }}
        </span>
      }
    }
  `,
})
export class ReadingMark {
  readonly mark = input.required<ReadMark>();
}
