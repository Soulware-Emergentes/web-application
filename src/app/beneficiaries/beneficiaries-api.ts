import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { LegalDocument } from './legal-document';

interface Beneficiary {
  legalDocument: LegalDocument;
  names: string;
  paternalSurname: string;
  maternalSurname: string;
}

interface LookupResponse {
  found: Beneficiary[];
  notFound: LegalDocument[];
}

/** The beneficiary registry, asked through the BFF with the person's own token for it. */
@Injectable({ providedIn: 'root' })
export class BeneficiariesApi {
  private readonly http = inject(HttpClient);

  /** @returns the full name of whoever holds the document, or null when nobody in the registry does */
  nameOf(document: LegalDocument): Observable<string | null> {
    const request = { legalDocuments: [document] };

    return this.http.post<LookupResponse>(`${environment.beneficiarios.api}/beneficiaries/lookup`, request).pipe(
      map(({ found }) => {
        const holder = found[0];
        return holder ? fullNameOf(holder) : null;
      }),
    );
  }

  /**
   * @returns the full name of whoever holds each document, keyed by {@link documentKey}; a document
   *          nobody in the registry holds is left out
   */
  namesOf(documents: LegalDocument[]): Observable<Map<string, string>> {
    const request = { legalDocuments: documents };

    return this.http.post<LookupResponse>(`${environment.beneficiarios.api}/beneficiaries/lookup`, request).pipe(
      map(({ found }) => new Map(found.map((holder) => [documentKey(holder.legalDocument), fullNameOf(holder)]))),
    );
  }
}

/** @returns one key per document, the same whichever way its number's letters are cased */
export function documentKey(document: LegalDocument): string {
  return `${document.type}:${document.number.toUpperCase()}`;
}

function fullNameOf(holder: Beneficiary): string {
  return `${holder.names} ${holder.paternalSurname} ${holder.maternalSurname}`;
}
