import { StyleSpecification, setWorkerUrl } from 'maplibre-gl';
import { environment } from '../../environments/environment';

/**
 * MapLibre parses GeoJSON in a web worker loaded from its own file, which the build copies next to
 * the app (see angular.json) rather than bundling.
 */
setWorkerUrl(new URL('maplibre/maplibre-gl-worker.mjs', document.baseURI).href);

/** The raster basemap every map in the app draws plots over. */
export function basemap(): StyleSpecification {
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
export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
