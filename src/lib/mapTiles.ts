/**
 * CARTO basemap configuration for RotaLivre.
 *
 * Uses the user-provided scoped public CARTO basemap key for raster PNG tiles
 * so Leaflet live rendering and Cache API offline downloads share identical URLs.
 * Override at build time via VITE_CARTO_API_KEY if desired.
 */
const DEFAULT_PUBLIC_CARTO_KEY = 'cb1_5v52_1_8fc2a113a00102fb88a8d318';

export const CARTO_API_KEY: string =
  (import.meta.env.VITE_CARTO_API_KEY as string | undefined)?.trim() ||
  DEFAULT_PUBLIC_CARTO_KEY;

/**
 * Reference to the CARTO GL vector style JSON provided by the user.
 * RotaLivre uses the matching raster PNG tiles below so offline tile caching works in Leaflet.
 */
export const CARTO_VOYAGER_STYLE_URL = `https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json?key=${encodeURIComponent(
  CARTO_API_KEY
)}`;

export function getCartoTileTemplate(darkMode: boolean): string {
  const stylePath = darkMode ? 'dark_all' : 'rastertiles/voyager';
  return `https://{s}.basemaps.cartocdn.com/${stylePath}/{z}/{x}/{y}.png?key=${encodeURIComponent(
    CARTO_API_KEY
  )}`;
}

export function getOfflineTileUrl(
  subdomain: string,
  z: number,
  x: number,
  y: number,
  darkMode = false
): string {
  const stylePath = darkMode ? 'dark_all' : 'rastertiles/voyager';
  return `https://${subdomain}.basemaps.cartocdn.com/${stylePath}/${z}/${x}/${y}.png?key=${encodeURIComponent(
    CARTO_API_KEY
  )}`;
}
