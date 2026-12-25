import type {
  CityBoundary,
  IncidentReport,
  OfflineRegionPack,
  RiskArea,
  SpeedCamera,
  TrafficSegment,
  TrafficSignal,
} from '../types/navigation';
import { getOfflineTileUrl } from './mapTiles';

const DB_NAME = 'rotalivre-offline-db';
const DB_VERSION = 1;
const TILE_CACHE_NAME = 'offline-map-tiles-v1';

export interface CachedSnapshot {
  key: 'live-snapshot';
  traffic: TrafficSegment[];
  trafficUpdatedAt: string | null;
  incidents: IncidentReport[];
  incidentsUpdatedAt: string | null;
  riskAreas: RiskArea[];
  cities: CityBoundary[];
  cameras: SpeedCamera[];
  signals: TrafficSignal[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('regions')) {
        db.createObjectStore('regions', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('snapshots')) {
        db.createObjectStore('snapshots', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('pendingReports')) {
        db.createObjectStore('pendingReports', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllOfflineRegions(): Promise<OfflineRegionPack[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('regions', 'readonly');
      const req = tx.objectStore('regions').getAll();
      req.onsuccess = () => resolve((req.result as OfflineRegionPack[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveOfflineRegion(region: OfflineRegionPack): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('regions', 'readwrite');
    tx.objectStore('regions').put(region);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteOfflineRegion(regionId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('regions', 'readwrite');
    tx.objectStore('regions').delete(regionId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedSnapshot(): Promise<CachedSnapshot | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('snapshots', 'readonly');
      const req = tx.objectStore('snapshots').get('live-snapshot');
      req.onsuccess = () => resolve((req.result as CachedSnapshot) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveCachedSnapshot(snapshot: CachedSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('snapshots', 'readwrite');
      tx.objectStore('snapshots').put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export async function queuePendingReport(report: IncidentReport): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('pendingReports', 'readwrite');
    tx.objectStore('pendingReports').put({ ...report, pendingSync: true });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPendingReports(): Promise<IncidentReport[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('pendingReports', 'readonly');
      const req = tx.objectStore('pendingReports').getAll();
      req.onsuccess = () => resolve((req.result as IncidentReport[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removePendingReport(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('pendingReports', 'readwrite');
      tx.objectStore('pendingReports').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

function latLngToTile(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return { x, y };
}

/**
 * Generates XYZ tile URLs for Carto Voyager (light) within a bounding box and downloads them
 * into Cache API so Leaflet displays real raster map tiles offline in Airplane Mode.
 */
export async function downloadTilesForBounds(
  bounds: { south: number; west: number; north: number; east: number },
  zoomRange: [number, number],
  maxTiles = 72,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  if (typeof caches === 'undefined') return 0;

  const urls: string[] = [];
  const [minZ, maxZ] = zoomRange;
  for (let z = minZ; z <= maxZ; z++) {
    const nw = latLngToTile(bounds.north, bounds.west, z);
    const se = latLngToTile(bounds.south, bounds.east, z);
    for (let x = nw.x; x <= se.x; x++) {
      for (let y = nw.y; y <= se.y; y++) {
        if (urls.length >= maxTiles) break;
        const sub = ['a', 'b', 'c', 'd'][(x + y) % 4];
        urls.push(getOfflineTileUrl(sub, z, x, y, false));
      }
      if (urls.length >= maxTiles) break;
    }
    if (urls.length >= maxTiles) break;
  }

  const cache = await caches.open(TILE_CACHE_NAME);
  let cachedCount = 0;
  const batchSize = 6;

  for (let i = 0; i < urls.length; i += batchSize) {
    const slice = urls.slice(i, i + batchSize);
    await Promise.all(
      slice.map(async (url) => {
        try {
          const existing = await cache.match(url);
          if (existing) {
            cachedCount += 1;
            return;
          }
          const resp = await fetch(url, { mode: 'cors' });
          if (resp.ok) {
            await cache.put(url, resp.clone());
            cachedCount += 1;
          }
        } catch {
          // Skip unreachable tile gracefully
        }
      })
    );
    onProgress?.(Math.min(urls.length, i + batchSize), urls.length);
  }

  return cachedCount;
}

export async function getStorageEstimateMb(): Promise<{ usedMb: number; tileCount: number }> {
  let tileCount = 0;
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(TILE_CACHE_NAME);
      const keys = await cache.keys();
      tileCount = keys.length;
    }
  } catch {
    // Ignore
  }
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return {
        usedMb: Number(((est.usage ?? 0) / (1024 * 1024)).toFixed(2)),
        tileCount,
      };
    }
  } catch {
    // Ignore
  }
  return { usedMb: Number((tileCount * 0.025).toFixed(2)), tileCount };
}

export async function clearTileCache(): Promise<void> {
  if (typeof caches !== 'undefined') {
    await caches.delete(TILE_CACHE_NAME);
  }
}
