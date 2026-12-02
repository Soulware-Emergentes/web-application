import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LegalDocumentType } from '../beneficiaries/legal-document';

/** Where a poi task stands: pending until a field sheet is delivered for it, completed once approved. */
export type TaskStatus = 'PENDING' | 'DELIVERED' | 'COMPLETED';
export const TASK_STATUSES: readonly TaskStatus[] = ['PENDING', 'DELIVERED', 'COMPLETED'];

/** A follow-up visit to one beneficiary the signed-in person is responsible for, as poi lists it. */
export interface BeneficiaryFollowUp {
  code: string;
  description: string;
  status: TaskStatus;
  /** The field sheet delivered for it, by its id in sgt; null while pending. */
  submissionId: string | null;
  executionDate: string | null;
  /** Who the visit was given to, by their id in staff. */
  responsibleId: string;
  beneficiary: { documentType: LegalDocumentType; documentNumber: string };
}

export interface BeneficiaryFollowUpsPage {
  content: BeneficiaryFollowUp[];
  totalPages: number;
  totalElements: number;
  actualPage: number;
  pageSize: number;
}

/** What the follow-ups are narrowed to; an empty value matches every follow-up. */
export interface FollowUpFilters {
  beneficiaryDocumentNumber: string;
  code: string;
  activityCode: string;
  status: TaskStatus | '';
}

@Service()
export class PoiTasksApi {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.poi.api}/beneficiary-follow-ups`;

  /** @returns the follow-up with that code; an analyst reads any, a member only their own */
  followUp(code: string): Observable<BeneficiaryFollowUp> {
    return this.http.get<BeneficiaryFollowUp>(`${this.api}/${encodeURIComponent(code)}`);
  }

  /** @returns a page of the signed-in person's follow-ups, in plan order; poi lists only theirs to a member */
  followUps(filters: FollowUpFilters, page: number, size: number): Observable<BeneficiaryFollowUpsPage> {
    const narrowed = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''));

    return this.http.get<BeneficiaryFollowUpsPage>(this.api, {
      params: { ...narrowed, sort: 'code', direction: 'asc', page, size },
    });
  }
}
