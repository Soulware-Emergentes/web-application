import { DatePipe, DecimalPipe, NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { BeneficiariesApi } from '../beneficiaries/beneficiaries-api';
import { LegalDocument, LegalDocumentType } from '../beneficiaries/legal-document';
import { areaInHectares } from './perimeter';
import { PlotsApi } from './plots-api';

/** A registered plot's details, read from sgt, with its owner's name from the beneficiary registry. */
@Component({
  selector: 'app-plot-detail-panel',
  imports: [DatePipe, DecimalPipe, NgOptimizedImage, TranslocoPipe],
  host: {
    role: 'region',
    '[attr.aria-labelledby]': 'titleId',
    class:
      'flex w-90 max-w-[calc(100vw-1.25rem)] flex-col gap-lg overflow-y-auto rounded-xl bg-bg-surface p-lg shadow-lg',
    '(keydown.escape)': 'closed.emit()',
  },
  template: `
    <header class="flex items-center gap-md">
      <h2 [id]="titleId" class="flex-1 text-h3 text-text-primary">{{ 'plotDetail.title' | transloco }}</h2>
      <button
        type="button"
        class="grid size-8 place-items-center rounded-md hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
        [attr.aria-label]="'plotDetail.close' | transloco"
        (click)="closed.emit()"
      >
        <img ngSrc="/icons/close.svg" width="14" height="14" alt="" />
      </button>
    </header>

    @if (plot.isLoading()) {
      <p class="flex items-center gap-sm text-body-md text-text-secondary" role="status">
        <span class="size-5 animate-spin rounded-full border-2 border-border-default border-t-brand-primary" aria-hidden="true"></span>
        {{ 'plotDetail.loading' | transloco }}
      </p>
    } @else if (plot.error()) {
      <p role="alert" class="text-body-md text-status-error-text">{{ 'plotDetail.loadFailed' | transloco }}</p>
    } @else if (plot.value(); as plot) {
      <dl class="grid grid-cols-[auto_1fr] gap-x-lg gap-y-sm text-body-md">
        <dt class="text-text-secondary">{{ 'plotDetail.beneficiary' | transloco }}</dt>
        <dd class="text-text-primary" aria-live="polite">
          @if (ownerName.isLoading()) {
            <span class="text-text-secondary">{{ 'plotDetail.beneficiaryLoading' | transloco }}</span>
          } @else if (ownerName.error()) {
            <span class="text-status-error-text">{{ 'plotDetail.beneficiaryUnavailable' | transloco }}</span>
          } @else if (ownerName.value(); as name) {
            {{ name }}
          } @else {
            <span class="text-text-secondary">{{ 'plotDetail.beneficiaryNotFound' | transloco }}</span>
          }
        </dd>

        <dt class="text-text-secondary">{{ 'createPlot.documentTypes.' + plot.ownerDocumentType | transloco }}</dt>
        <dd class="text-text-primary">{{ plot.ownerDocumentNumber }}</dd>

        <dt class="text-text-secondary">{{ 'plotDetail.ubigeo' | transloco }}</dt>
        <dd class="text-text-primary">{{ plot.ubigeo }}</dd>

        <dt class="text-text-secondary">{{ 'plotDetail.area' | transloco }}</dt>
        <dd class="text-text-primary">{{ area() | number: '1.2-2' }}</dd>

        <dt class="text-text-secondary">{{ 'plotDetail.registrationDate' | transloco }}</dt>
        <dd class="text-text-primary">{{ plot.registrationDate | date: 'yyyy-MM-dd HH:mm' }}</dd>
      </dl>

      <div class="flex flex-col gap-sm">
        <h3 class="text-label-md text-text-primary">{{ 'plotDetail.vertices' | transloco }}</h3>
        <div class="overflow-hidden rounded-md border border-border-default" role="table">
          <div class="flex items-center gap-md bg-bg-muted px-md py-2.5 text-caption text-text-secondary" role="row">
            <span class="w-6" role="columnheader">{{ 'createPlot.number' | transloco }}</span>
            <span class="flex-1" role="columnheader">{{ 'createPlot.easting' | transloco }}</span>
            <span class="flex-1" role="columnheader">{{ 'createPlot.northing' | transloco }}</span>
          </div>
          <div class="max-h-60 overflow-y-auto" role="rowgroup">
            @for (vertex of plot.boundary; track $index) {
              <div class="flex items-center gap-md border-t border-border-default px-md py-sm text-caption" role="row">
                <span class="w-6 text-text-secondary" role="cell">{{ $index + 1 }}</span>
                <span class="flex-1 text-text-primary" role="cell">{{ vertex.easting | number: '1.2-2' }}</span>
                <span class="flex-1 text-text-primary" role="cell">{{ vertex.northing | number: '1.2-2' }}</span>
              </div>
            }
          </div>
        </div>
        <p class="text-caption text-text-secondary">{{ 'createPlot.grid' | transloco: { zone: zone() } }}</p>
      </div>
    }
  `,
})
export class PlotDetailPanel {
  private readonly plotsApi = inject(PlotsApi);
  private readonly beneficiariesApi = inject(BeneficiariesApi);

  readonly plotId = input.required<string>();
  readonly closed = output<void>();

  protected readonly titleId = 'plot-detail-title';

  protected readonly plot = rxResource({
    params: () => this.plotId(),
    stream: ({ params: id }) => this.plotsApi.byId(id),
  });

  /** The owner's document, once the plot has loaded. */
  private readonly ownerDocument = computed((): LegalDocument | undefined => {
    const plot = this.plot.value();
    return plot ? { type: plot.ownerDocumentType as LegalDocumentType, number: plot.ownerDocumentNumber } : undefined;
  });
  /** Who holds the owner's document, as the beneficiary registry names them: null when nobody does. */
  protected readonly ownerName = rxResource({
    params: () => this.ownerDocument(),
    stream: ({ params: document }) => this.beneficiariesApi.nameOf(document),
  });

  protected readonly area = computed(() => {
    const plot = this.plot.value();
    return plot ? areaInHectares(plot.boundary) : null;
  });
  protected readonly zone = computed(() => this.plot.value()?.utmZone.replace('ZONE_', '') ?? '');
}
