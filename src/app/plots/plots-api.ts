import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { FeatureCollection, Polygon } from 'geojson';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LegalDocument, LegalDocumentType } from '../beneficiaries/legal-document';
import { Cell, boundingBoxOf } from './plot-cells';

/** The plots a map view shows, as sgt answers them: GeoJSON on WGS84. */
export type PlotsInView = FeatureCollection<Polygon, { ubigeo: string }> & {
  /** More plots touch the view than sgt answers at once; zooming in shows them all. */
  truncated: boolean;
};

export type UtmZone = 'ZONE_17S' | 'ZONE_18S' | 'ZONE_19S';

/** A surveyed plot to register; sgt works out the district it lies in from the boundary. */
export interface PlotRegistration {
  ownerDocumentType: LegalDocumentType;
  ownerDocumentNumber: string;
  utmZone: UtmZone;
  boundary: { easting: number; northing: number }[];
}

export interface RegisteredPlot {
  id: string;
  ownerDocumentType: string;
  ownerDocumentNumber: string;
  ubigeo: string;
  utmZone: UtmZone;
  boundary: { easting: number; northing: number }[];
  registrationDate: string;
}

@Injectable({ providedIn: 'root' })
export class PlotsApi {
  private readonly http = inject(HttpClient);

  inCell(cell: Cell): Observable<PlotsInView> {
    return this.within(boundingBoxOf(cell));
  }

  /**
   * Never from the browser's cache, which nothing can empty once a plot is registered: the map
   * keeps the cells it loaded itself, and forgets them then.
   *
   * @param bbox west,south,east,north in degrees
   */
  within(bbox: string): Observable<PlotsInView> {
    return this.http.get<PlotsInView>(`${environment.sgt.api}/plots/within`, {
      params: { bbox },
      cache: 'no-store',
    });
  }

  byId(id: string): Observable<RegisteredPlot> {
    return this.http.get<RegisteredPlot>(`${environment.sgt.api}/plots/${encodeURIComponent(id)}`);
  }

  /** The plot the holder of a document owns; sgt answers 404 when they own none. */
  ofOwner(document: LegalDocument): Observable<RegisteredPlot> {
    return this.http.get<RegisteredPlot>(`${environment.sgt.api}/plots/owner`, {
      params: { documentType: document.type, documentNumber: document.number },
    });
  }

  register(plot: PlotRegistration): Observable<RegisteredPlot> {
    return this.http.post<RegisteredPlot>(`${environment.sgt.api}/plots`, plot);
  }
}
