import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { NgOptimizedImage } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  Map as MapLibreMap,
  NavigationControl,
  StyleSpecification,
  setWorkerUrl,
} from 'maplibre-gl';
import { EMPTY, Subject, catchError, debounceTime, mergeMap, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoadedCells } from './loaded-cells';
import { Cell, cellsAround } from './plot-cells';
import { CreatePlotOutcome, DraftedPlot, perimeterOf, perimeterOfRegistered, samePerimeter } from './plot-draft';
import { MarkedPlots, addPlotLayers, markPlots, onPlotClick, selectPlot, showPlots } from './plot-layers';
import { PlotDetailPanel } from './plot-detail-panel';
import { addPlotPreviewLayer, flyToPlot, flyToPlotPreview, glideToPlotPreview, showPlotPreview } from './plot-preview-layer';
import { PlotsApi, RegisteredPlot } from './plots-api';
import { PlotSearch } from './plot-search';
import { CreatePlotDialog } from './create-plot-dialog';
import { PlotRegisteredDialog } from './plot-registered-dialog';

/**
 * MapLibre parses GeoJSON in a web worker loaded from its own file, which the build copies next to
 * the app (see angular.json) rather than bundling.
 */
setWorkerUrl(new URL('maplibre/maplibre-gl-worker.mjs', document.baseURI).href);

const PERU: [number, number] = [-75.0, -9.2];
const COUNTRY_ZOOM = 5;
/** How long the view has to rest before its plots are asked for, so a pan asks once, not per frame. */
const SETTLE_MS = 250;
const PARALLEL_REQUESTS = 6;
/** How long a plot just registered stays set apart from the rest. */
const REGISTERED_MARK_MS = 6000;
/** How long a notice stays over the map. */
const NOTICE_MS = 4000;
const NO_MARKED_PLOTS: MarkedPlots = { crossed: [], registered: [] };

/** Where the drafted plot is kept for the life of the tab. */
const DRAFT_KEY = 'sgt.drafted_plot';

type DraftCheck = 'NONE' | 'CLEAR' | 'CROSSING';
const DRAFT_LABELS: Record<DraftCheck, string> = {
  NONE: 'plotMap.createPlot',
  CLEAR: 'plotMap.draftClear',
  CROSSING: 'plotMap.draftCrossing',
};

/**
 * The plots around the view, drawn with MapLibre. Each time the view settles, what is already loaded
 * shows at once, and only the cells around it not loaded yet are asked from sgt.
 */
@Component({
  selector: 'app-plot-map',
  host: { class: 'block h-full' },
  imports: [NgOptimizedImage, PlotDetailPanel, PlotSearch, TranslocoPipe],
  template: `
    <main class="relative h-full w-full">
      <div #map class="h-full w-full"></div>

      <!-- Anything laid over the map goes here; only what it holds takes clicks, the rest reach the map. -->
      <div class="pointer-events-none absolute inset-0">
        <!-- The search, with the selected plot's details under it, never taller than the map. -->
        <div class="absolute top-[10px] left-[10px] flex max-h-[calc(100%-20px)] flex-col gap-sm">
          <app-plot-search class="pointer-events-auto shrink-0" (found)="showFoundPlot($event)" (notice)="showNotice($event)" />
          @if (selectedPlot(); as plotId) {
            <app-plot-detail-panel class="pointer-events-auto min-h-0" [plotId]="plotId" (closed)="selectedPlot.set(null)" />
          }
        </div>
        <!-- Always there, so screen readers hear each notice as it comes. -->
        <div class="absolute bottom-xl left-1/2 max-w-[calc(100%-2rem)] -translate-x-1/2" role="status" aria-live="polite">
          @if (notice(); as message) {
            <p class="rounded-md bg-bg-inverse px-lg py-sm text-body-sm text-text-on-inverse shadow-md">
              {{ message | transloco }}
            </p>
          }
        </div>
        @if (refusedFor(); as crossedPlots) {
          <div
            role="alert"
            class="pointer-events-auto absolute top-[10px] left-1/2 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-md rounded-md bg-status-error-subtle py-sm pr-sm pl-lg text-body-sm text-status-error-text shadow-md md:max-w-120"
          >
            <p class="min-w-0 flex-1">{{ 'plotMap.refused' | transloco: { count: crossedPlots } }}</p>
            <button
              type="button"
              class="grid size-8 shrink-0 place-items-center rounded-md hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
              [attr.aria-label]="'plotMap.dismissRefusal' | transloco"
              (click)="refusedFor.set(null)"
            >
              <img ngSrc="/icons/close.svg" width="14" height="14" alt="" />
            </button>
          </div>
        }
        <!-- Level with MapLibre's controls, which sit 10px in from the top and right and are 29px wide. -->
        <div class="absolute top-[10px] right-[49px] flex items-center gap-sm">
          @if (draftCheck() !== 'NONE') {
            <div class="group pointer-events-auto relative">
              <button
                type="button"
                [attr.aria-label]="'plotMap.goToDraft' | transloco"
                (click)="goToDraftedPlot()"
                class="grid size-10 place-items-center rounded-full bg-bg-surface text-text-primary shadow-md hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="10" cy="10" r="5.5" stroke="currentColor" stroke-width="1.75" />
                  <circle cx="10" cy="10" r="1.75" fill="currentColor" />
                  <path d="M10 1.5V4M10 16V18.5M1.5 10H4M16 10H18.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
                </svg>
              </button>
              <span
                aria-hidden="true"
                class="pointer-events-none absolute top-1/2 right-full mr-sm -translate-y-1/2 rounded-md bg-bg-inverse px-sm py-xs text-label-sm whitespace-nowrap text-text-on-inverse opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-has-focus-visible:opacity-100"
              >
                {{ 'plotMap.goToDraft' | transloco }}
              </span>
            </div>
          }
          <div class="group pointer-events-auto relative">
            @let check = draftCheck();
            @let label = draftLabel() | transloco;
            <button
              type="button"
              aria-haspopup="dialog"
              [attr.aria-label]="label"
              (click)="openCreatePlotDialog()"
              class="relative grid size-14 place-items-center rounded-full bg-bg-surface shadow-md transition-shadow hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
              [class.ring-3]="check !== 'NONE'"
              [class.ring-status-success]="check === 'CLEAR'"
              [class.ring-status-error]="check === 'CROSSING'"
            >
              <img ngSrc="/images/sgt-icon-centered.svg" width="40" height="40" alt="" />
              @if (check !== 'NONE') {
                <span
                  aria-hidden="true"
                  class="absolute -top-1 -right-1 grid size-6 place-items-center rounded-full text-text-on-inverse shadow-md ring-2 ring-bg-surface"
                  [class.bg-status-success]="check === 'CLEAR'"
                  [class.bg-status-error]="check === 'CROSSING'"
                >
                  @if (check === 'CLEAR') {
                    <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                      <path d="M4.5 10.5L8.25 14.25L15.5 6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  } @else {
                    <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                      <path d="M10 4.5V11" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
                      <circle cx="10" cy="15" r="1.5" fill="currentColor" />
                    </svg>
                  }
                </span>
              }
            </button>
            <span
              aria-hidden="true"
              class="pointer-events-none absolute top-1/2 right-full mr-sm -translate-y-1/2 rounded-md bg-bg-inverse px-sm py-xs text-label-sm whitespace-nowrap text-text-on-inverse opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-has-focus-visible:opacity-100"
            >
              {{ label }}
            </span>
          </div>
        </div>
      </div>
    </main>
  `,
})
export class PlotMap {
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('map');
  private readonly plotsApi = inject(PlotsApi);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);
  /** The map, once it has loaded and its layers can be drawn in. */
  private readonly loadedMap = signal<MapLibreMap | null>(null);
  private readonly cells = new LoadedCells();
  /** Each time the view comes to rest, or its plots have to be asked for again. */
  private readonly settledViews = new Subject<void>();
  private readonly markedPlots = signal<MarkedPlots>(NO_MARKED_PLOTS);
  /** The plot whose details show, by id. */
  protected readonly selectedPlot = signal<string | null>(null);
  /** How many registered plots sgt last refused the drafted plot for crossing; null once dismissed. */
  protected readonly refusedFor = signal<number | null>(null);
  private unmarkRegistered: ReturnType<typeof setTimeout> | undefined;
  /** A short message shown over the map, as its translation key. */
  protected readonly notice = signal<string | null>(null);
  private hideNotice: ReturnType<typeof setTimeout> | undefined;

  /**
   * The plot last looked at from the form, shown on the map until the form closes again with
   * another or with nothing. Kept for the life of the tab, so signing in again once the session
   * has ended, which leaves the page, does not lose it.
   */
  private readonly draftedPlot = signal<DraftedPlot | null>(restoredDraft());
  /** The drafted plot's perimeter, the same value for as long as its vertices stay the same. */
  private readonly preview = computed(
    () => {
      const drafted = this.draftedPlot();
      return drafted ? perimeterOf(drafted.plot) : null;
    },
    { equal: samePerimeter },
  );

  protected readonly draftCheck = computed<DraftCheck>(() => {
    const drafted = this.draftedPlot();
    if (!drafted) {
      return 'NONE';
    }
    return drafted.crossing ? 'CROSSING' : 'CLEAR';
  });
  protected readonly draftLabel = computed(() => DRAFT_LABELS[this.draftCheck()]);

  constructor() {
    effect(() => keepDraft(this.draftedPlot()));
    effect(() => {
      const map = this.loadedMap();
      if (map) {
        showPlotPreview(map, this.preview(), this.draftedPlot()?.crossing ?? false);
      }
    });
    effect(() => {
      const map = this.loadedMap();
      if (map) {
        flyToPlotPreview(map, this.preview());
      }
    });
    effect(() => {
      const map = this.loadedMap();
      if (map) {
        markPlots(map, this.markedPlots());
      }
    });
    effect(() => {
      const map = this.loadedMap();
      if (map) {
        selectPlot(map, this.selectedPlot());
      }
    });
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.unmarkRegistered);
      clearTimeout(this.hideNotice);
    });

    afterNextRender(() => {
      const map = new MapLibreMap({
        container: this.container().nativeElement,
        style: basemap(),
        center: PERU,
        zoom: COUNTRY_ZOOM,
      });
      map.addControl(new NavigationControl());
      this.destroyRef.onDestroy(() => map.remove());

      map.on('load', () => {
        addPlotLayers(map, {
          plot: token('--color-brand-primary'),
          label: token('--color-text-on-primary'),
          crossed: token('--color-status-error-pressed'),
          registered: token('--color-status-success'),
          selected: token('--color-map-terreno-seleccionado'),
          selectedFill: token('--color-map-relleno-seleccionado'),
        });
        addPlotPreviewLayer(map, {
          plot: token('--color-status-success'),
          crossing: token('--color-status-error'),
        });
        onPlotClick(map, (id) => this.selectedPlot.set(id));
        this.showPlotsInView(map);
        this.loadedMap.set(map);
      });
    });
  }

  protected goToDraftedPlot(): void {
    const map = this.loadedMap();
    const perimeter = this.preview();
    if (map && perimeter) {
      glideToPlotPreview(map, perimeter);
    }
  }

  /** Shows a short message over the map for a few seconds. */
  protected showNotice(message: string): void {
    clearTimeout(this.hideNotice);
    this.notice.set(message);
    this.hideNotice = setTimeout(() => this.notice.set(null), NOTICE_MS);
  }

  /** Brings the plot a search found into view and shows its details. */
  protected showFoundPlot(plot: RegisteredPlot): void {
    this.selectedPlot.set(plot.id);
    const map = this.loadedMap();
    if (map) {
      flyToPlot(map, perimeterOfRegistered(plot));
    }
  }

  protected openCreatePlotDialog(): void {
    this.dialog
      .open<CreatePlotOutcome, DraftedPlot | null>(CreatePlotDialog, {
        data: this.draftedPlot(),
        ariaLabelledBy: CreatePlotDialog.titleId,
        backdropClass: 'bg-overlay-scrim',
      })
      .closed.subscribe((outcome) => this.settle(outcome));
  }

  /**
   * Takes in how the form closed: what to show of the drafted plot, and which plots to set apart.
   * Dismissing the form leaves everything as it was.
   */
  private settle(outcome: CreatePlotOutcome | undefined): void {
    if (!outcome) {
      return;
    }
    clearTimeout(this.unmarkRegistered);
    this.refusedFor.set(outcome.kind === 'REFUSED' ? outcome.crossedPlots.length : null);
    switch (outcome.kind) {
      case 'DRAFTED':
        this.draftedPlot.set(outcome.drafted);
        this.markedPlots.set(NO_MARKED_PLOTS);
        break;
      case 'REFUSED':
        this.draftedPlot.set(outcome.drafted);
        this.markedPlots.set({ crossed: outcome.crossedPlots, registered: [] });
        break;
      case 'REGISTERED':
        this.draftedPlot.set(null);
        this.markedPlots.set(NO_MARKED_PLOTS);
        this.cells.forget();
        this.settledViews.next();
        this.dialog
          .open(PlotRegisteredDialog, {
            ariaLabelledBy: PlotRegisteredDialog.titleId,
            backdropClass: 'bg-overlay-scrim',
          })
          .closed.subscribe(() => this.markRegistered(outcome.registered.id));
        break;
      case 'DISCARDED':
        this.draftedPlot.set(null);
        this.markedPlots.set(NO_MARKED_PLOTS);
        break;
    }
  }

  /** Sets the plot just registered apart for a while, once nothing covers the map. */
  private markRegistered(id: string): void {
    clearTimeout(this.unmarkRegistered);
    this.markedPlots.set({ crossed: [], registered: [id] });
    this.unmarkRegistered = setTimeout(() => this.markedPlots.set(NO_MARKED_PLOTS), REGISTERED_MARK_MS);
  }

  private showPlotsInView(map: MapLibreMap): void {
    const cellsInView = () => cellsAround(map.getBounds(), map.getZoom());
    const drawLoadedPlots = () => showPlots(map, this.cells.plotsIn(cellsInView()));

    this.settledViews
      .pipe(
        debounceTime(SETTLE_MS),
        tap(drawLoadedPlots),
        mergeMap(() => this.cells.claimMissing(cellsInView())),
        mergeMap((cell) => this.load(cell, this.cells), PARALLEL_REQUESTS),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(drawLoadedPlots);

    map.on('moveend', () => this.settledViews.next());
    this.settledViews.next();
  }

  private load(cell: Cell, cells: LoadedCells) {
    return this.plotsApi.inCell(cell).pipe(
      tap((plots) => cells.store(cell, plots)),
      catchError(() => {
        cells.release(cell);
        return EMPTY;
      }),
    );
  }
}

function basemap(): StyleSpecification {
  const { basemapTiles, basemapAttribution, glyphs } = environment.map;

  return {
    version: 8,
    glyphs,
    sources: {
      basemap: {
        type: 'raster',
        tiles: [basemapTiles],
        tileSize: 256,
        maxzoom: 19,
        attribution: basemapAttribution,
      },
    },
    layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }],
  };
}

/** A design token's value, so the map takes the colours the rest of the app uses. */
function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** The plot this tab was drafting before it left the page, as to sign in again. */
function restoredDraft(): DraftedPlot | null {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null') as DraftedPlot | null;
  } catch {
    return null;
  }
}

function keepDraft(drafted: DraftedPlot | null): void {
  if (drafted) {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(drafted));
  } else {
    sessionStorage.removeItem(DRAFT_KEY);
  }
}
