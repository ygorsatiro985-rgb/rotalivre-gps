/**
 * Map tile configuration for RotaLivre.
 *
 * - 'detalhado' (default): OpenStreetMap Standard raster PNG tiles — rich street names,
 *   avenues, neighborhoods, cities, beaches, canals, lagoons and parks across all of Brazil.
 * - 'voyager': Authenticated CARTO Voyager PNG tiles using the user's scoped public key.
 * - 'noturno': Authenticated CARTO Dark Matter PNG tiles for night driving.
 */
export type MapStyleId = 'detalhado' | 'voyager' | 'noturno';

const DEFAULT_PUBLIC_CARTO_KEY = 'cb1_5v52_1_8fc2a113a00102fb88a8d318';

export const CARTO_API_KEY: string =
  (import.meta.env.VITE_CARTO_API_KEY as string | undefined)?.trim() ||
  DEFAULT_PUBLIC_CARTO_KEY;

export const CARTO_VOYAGER_STYLE_URL = `https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json?key=${encodeURIComponent(
  CARTO_API_KEY
)}`;

export interface TileLayerConfig {
  url: string;
  subdomains: string;
  maxZoom: number;
  attribution: string;
  className?: string;
}

export function getMapTileConfig(style: MapStyleId, darkMode: boolean): TileLayerConfig {
  if (darkMode || style === 'noturno') {
    return {
      url: `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png?key=${encodeURIComponent(
        CARTO_API_KEY
      )}`,
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    };
  }
  if (style === 'voyager') {
    return {
      url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=${encodeURIComponent(
        CARTO_API_KEY
      )}`,
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    };
  }
  // 'detalhado' — crisp navigation-grade street, neighborhood, city, beach & park detail
  return {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    subdomains: 'abc',
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  };
}

export function getCartoTileTemplate(darkMode: boolean): string {
  return getMapTileConfig(darkMode ? 'noturno' : 'voyager', darkMode).url;
}

export function getOfflineTileUrl(
  subdomain: string,
  z: number,
  x: number,
  y: number,
  darkMode = false,
  style: MapStyleId = 'detalhado'
): string {
  if (darkMode || style === 'noturno') {
    return `https://${subdomain}.basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png?key=${encodeURIComponent(
      CARTO_API_KEY
    )}`;
  }
  if (style === 'voyager') {
    return `https://${subdomain}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png?key=${encodeURIComponent(
      CARTO_API_KEY
    )}`;
  }
  const osmSub = ['a', 'b', 'c'][(x + y) % 3];
  return `https://${osmSub}.tile.openstreetmap.org/${z}/${x}/${y}.png`;
}
