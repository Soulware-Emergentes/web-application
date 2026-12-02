import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, signal, viewChild } from '@angular/core';
import { GeoJSONSource, LngLatBounds, Map as MapLibreMap } from 'maplibre-gl';
import { basemap, token } from './basemap';
import { perimeterOfRegistered } from './plot-draft';
import { RegisteredPlot } from './plots-api';

const SOURCE = 'plot';
const FIT_PADDING_PIXELS = 24;
const FIT_MAX_ZOOM = 17;

/** One registered plot on a small, still map, framed to fit; for showing where it is, not exploring. */
@Component({
  selector: 'app-plot-thumbnail',
  host: { class: 'block overflow-hidden' },
  template: `<div #map class="h-full w-full"></div>`,
})
export class PlotThumbnail {
  readonly plot = input.required<RegisteredPlot>();

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('map');
  private readonly loadedMap = signal<MapLibreMap | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const map = new MapLibreMap({ container: this.container().nativeElement, style: basemap(), interactive: false });
      destroyRef.onDestroy(() => map.remove());

      map.on('load', () => {
        const colour = token('--color-brand-primary');
        map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({ id: 'plot-fill', type: 'fill', source: SOURCE, paint: { 'fill-color': colour, 'fill-opacity': 0.25 } });
        map.addLayer({ id: 'plot-outline', type: 'line', source: SOURCE, paint: { 'line-color': colour, 'line-width': 2.5 } });
        this.loadedMap.set(map);
      });
    });

    effect(() => {
      const map = this.loadedMap();
      if (!map) {
        return;
      }
      const perimeter = perimeterOfRegistered(this.plot());
      map.getSource<GeoJSONSource>(SOURCE)?.setData({ type: 'Feature', properties: {}, geometry: perimeter });
      const bounds = perimeter.coordinates[0].reduce(
        (box, [lng, lat]) => box.extend([lng, lat]),
        new LngLatBounds(perimeter.coordinates[0][0] as [number, number], perimeter.coordinates[0][0] as [number, number]),
      );
      map.fitBounds(bounds, { padding: FIT_PADDING_PIXELS, maxZoom: FIT_MAX_ZOOM, duration: 0 });
    });
  }
}
