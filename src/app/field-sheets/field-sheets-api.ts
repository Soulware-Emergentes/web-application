import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LegalDocumentType } from '../beneficiaries/legal-document';

/**
 * Where a field sheet stands: submitted until poi accepts it for its task, delivered once it has
 * and ready for review, then approved or rejected. One poi refuses is voided and never reviewed.
 */
export type FieldSheetStatus = 'SUBMITTED' | 'DELIVERED' | 'APPROVED' | 'REJECTED' | 'VOIDED';
export const FIELD_SHEET_STATUSES: readonly FieldSheetStatus[] = ['SUBMITTED', 'DELIVERED', 'APPROVED', 'REJECTED', 'VOIDED'];

export type MeasurementUnit = 'KILOGRAM' | 'LITER' | 'UNIT';
export const MEASUREMENT_UNITS: readonly MeasurementUnit[] = ['KILOGRAM', 'LITER', 'UNIT'];

export interface Supply {
  name: string;
  amount: number;
  unit: MeasurementUnit;
}

export interface FieldSheetSummary {
  id: string;
  code: string;
  taskCode: string;
  status: FieldSheetStatus;
  submittedBy: string;
  submissionDate: string;
}

/**
 * Where the automatic reading of a field sheet's scan stands: running its attempts, done, or failed
 * after every attempt until someone requests it again. Only a field sheet submitted before scans were
 * read on submission is never requested.
 */
export type ReadingStatus = 'NOT_REQUESTED' | 'STARTED' | 'DONE' | 'FAILED';

/**
 * What sgt read off a field sheet's scan with a vision model once POI accepted it. Whatever could not
 * be made out is null, or empty for the supplies.
 */
export interface FieldSheetReading {
  beneficiaryDocumentType: LegalDocumentType | null;
  beneficiaryDocumentNumber: string | null;
  usedSupplies: Supply[];
  evaluationDate: string | null;
  securementDate: string | null;
}

export interface FieldSheet extends FieldSheetSummary {
  beneficiaryDocumentType: LegalDocumentType | null;
  beneficiaryDocumentNumber: string | null;
  usedSupplies: Supply[];
  evaluationDate: string | null;
  securementDate: string | null;
  readingStatus: ReadingStatus;
  /** The tries made so far while the reading is STARTED, null otherwise. */
  readingAttempts: number | null;
  /** What the scan was read to say, as a suggestion for the review; present only once the reading is DONE. */
  reading: FieldSheetReading | null;
  reviewedBy: string | null;
  reviewDate: string | null;
}

export interface FieldSheetsPage {
  content: FieldSheetSummary[];
  totalPages: number;
  totalElements: number;
  actualPage: number;
  pageSize: number;
}

/** What a page of field sheets is filtered by; an empty filter matches every field sheet. */
export interface FieldSheetFilters {
  code: string;
  taskCode: string;
  status: FieldSheetStatus | '';
  /** Days as yyyy-MM-dd. */
  submittedFrom: string;
  submittedTo: string;
}

export interface FieldSheetApproval {
  beneficiaryDocumentType: LegalDocumentType;
  beneficiaryDocumentNumber: string;
  usedSupplies: Supply[];
  /** Local date and time, as yyyy-MM-ddTHH:mm. */
  evaluationDate: string;
  securementDate: string | null;
}

/** Where the anchoring of a scan's fingerprint stands: sent while its transaction waits to be mined, confirmed once mined. */
export type AnchoringStatus = 'SENT' | 'CONFIRMED';

/** The transaction that recorded a scan's fingerprint on the blockchain, as part of a batch. */
export interface Anchoring {
  status: AnchoringStatus;
  transactionHash: string;
  /** The chain it was sent to, such as 11155111 for Sepolia or 31337 for a local Anvil. */
  chainId: number;
  /** Null until CONFIRMED. */
  blockNumber: number | null;
  minedAt: string | null;
}

/** Whether a field sheet's scan is still the one submitted, and whether the blockchain vouches for it. */
export interface ScanIntegrity {
  /** Null for a field sheet submitted before scans were fingerprinted. */
  recordedFingerprint: string | null;
  currentFingerprint: string;
  /** Null when no fingerprint was recorded. */
  scanIntact: boolean | null;
  /** Null until a batch anchors the recorded fingerprint. */
  anchoring: Anchoring | null;
  /** Once the anchoring is CONFIRMED, whether the chain vouches for the recorded fingerprint; null until then. */
  anchorVerified: boolean | null;
}

/** A signed link to the object store, good until it expires. */
export interface ScanLink {
  key: string;
  url: string;
  expiresAt: string;
}

@Injectable({ providedIn: 'root' })
export class FieldSheetsApi {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.sgt.api}/field-sheets`;

  page(filters: FieldSheetFilters, page: number, size: number): Observable<FieldSheetsPage> {
    return this.http.get<FieldSheetsPage>(this.api, {
      params: { ...filters, page, size },
    });
  }

  byId(id: string): Observable<FieldSheet> {
    return this.http.get<FieldSheet>(`${this.api}/${encodeURIComponent(id)}`);
  }

  scan(id: string): Observable<ScanLink> {
    return this.http.get<ScanLink>(`${this.api}/${encodeURIComponent(id)}/scan`);
  }

  integrity(id: string): Observable<ScanIntegrity> {
    return this.http.get<ScanIntegrity>(`${this.api}/${encodeURIComponent(id)}/integrity`);
  }

  uploadSlot(): Observable<ScanLink> {
    return this.http.post<ScanLink>(`${this.api}/scan-uploads`, null);
  }

  submit(taskCode: string, scanKey: string): Observable<FieldSheet> {
    return this.http.post<FieldSheet>(this.api, { taskCode, scanKey });
  }

  approve(id: string, approval: FieldSheetApproval): Observable<FieldSheet> {
    return this.http.post<FieldSheet>(`${this.api}/${encodeURIComponent(id)}/approval`, approval);
  }

  reject(id: string): Observable<FieldSheet> {
    return this.http.post<FieldSheet>(`${this.api}/${encodeURIComponent(id)}/rejection`, null);
  }

  requestReading(id: string): Observable<FieldSheet> {
    return this.http.post<FieldSheet>(`${this.api}/${encodeURIComponent(id)}/reading`, null);
  }
}

/**
 * Puts a scan where an upload link points. Straight to the object store, not through the BFF, and
 * with nothing but the type the link was signed for.
 */
export async function uploadScan(link: ScanLink, file: File): Promise<void> {
  const response = await fetch(link.url, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file });
  if (!response.ok) {
    throw new Error(`The object store refused the scan: ${response.status}`);
  }
}

/** sgt's own message for a refusal it explains, or null for a failure it does not, such as no connection. */
export function refusalOf(error: unknown): string | null {
  const body = error instanceof HttpErrorResponse ? error.error : null;
  const message = typeof body === 'object' && body !== null ? (body as { message?: unknown }).message : null;
  return typeof message === 'string' ? message : null;
}
