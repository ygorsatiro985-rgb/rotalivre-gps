import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import type {
  CityBoundary,
  IncidentCategory,
  IncidentReport,
  LatLng,
  LayerVisibility,
  NearbyCategory,
  OfflineRegionPack,
  RiskArea,
  RoadFeature,
  RoadFeatureType,
  RouteOption,
  SearchPlace,
  SpeedCamera,
  TrafficSegment,
  TrafficSignal,
  VehicleIconType,
} from '../types/navigation';
import {
  estimateIncidentCategoryLabel,
  formatDistance,
  formatTimeClock,
  haversineDistanceM,
  relativeMinutesAgo,
} from '../lib/geo';
import { getCartoTileTemplate } from '../lib/mapTiles';
import { computeSmoothCumulativeHeading, getVehicleSvg } from '../lib/vehicleIcons';

interface NavigationMapProps {
  darkMode: boolean;
  isEffectivelyOffline: boolean;
  center: LatLng;
  zoom: number;
  driverLocation: LatLng;
  driverHeading: number;
  driverAccuracyM?: number | null;
  hasGpsFix?: boolean;
  driverSpeedKmh?: number;
  vehicleType?: VehicleIconType;
  origin: LatLng | null;
  destination: LatLng | null;
  routes: RouteOption[];
  selectedRouteId: string | null;
  traffic: TrafficSegment[];
  cameras: SpeedCamera[];
  signals: TrafficSignal[];
  roadFeatures?: RoadFeature[];
  incidents: IncidentReport[];
  riskAreas: RiskArea[];
  cities: CityBoundary[];
  offlineRegions: OfflineRegionPack[];
  nearbyPlaces?: SearchPlace[];
  layers: LayerVisibility;
  isNavigating: boolean;
  followDriver: boolean;
  onMapMove?: (center: LatLng, zoom: number, bounds: { south: number; west: number; north: number; east: number }) => void;
  onMapClick?: (latlng: LatLng) => void;
  onSelectRoute?: (routeId: string) => void;
  onVoteIncident?: (id: string, vote: 'confirm' | 'gone') => void;
  onNavigateToPlace?: (place: SearchPlace) => void;
  onUserPan?: () => void;
  flyToTarget?: { lat: number; lng: number; zoom?: number; ts: number } | null;
  fitBoundsTarget?: { bounds: [number, number][]; ts: number } | null;
}

const TRAFFIC_COLORS: Record<TrafficSegment['severity'], string> = {
  leve: '#10B981',
  moderado: '#F59E0B',
  intenso: '#EA580C',
  parado: '#B91C1C',
};

const INCIDENT_STYLE: Record<IncidentCategory, { bg: string; fg: string; glyph: string }> = {
  buraco: { bg: '#D97706', fg: '#FFFFFF', glyph: '!' },
  objeto: { bg: '#EA580C', fg: '#FFFFFF', glyph: '▲' },
  acidente: { bg: '#DC2626', fg: '#FFFFFF', glyph: '✕' },
  interdicao: { bg: '#991B1B', fg: '#FFFFFF', glyph: '⛔' },
  lentidao: { bg: '#B45309', fg: '#FFFFFF', glyph: '≈' },
  blitz: { bg: '#1D4ED8', fg: '#FFFFFF', glyph: 'B' },
};

const NEARBY_STYLE: Record<NearbyCategory, { bg: string; label: string; glyph: string }> = {
  bar: { bg: '#D97706', label: 'Bar / Pub', glyph: 'B' },
  mercado: { bg: '#059669', label: 'Mercado', glyph: 'M' },
  posto: { bg: '#2563EB', label: 'Posto', glyph: 'P' },
  farmacia: { bg: '#E11D48', label: 'Farmácia', glyph: '+' },
  restaurante: { bg: '#EA580C', label: 'Restaurante', glyph: 'R' },
  hospital: { bg: '#DC2626', label: 'Hospital', glyph: 'H' },
  referencia: { bg: '#4F46E5', label: 'Referência', glyph: '★' },
};

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const NavigationMap: React.FC<NavigationMapProps> = ({
  darkMode,
  isEffectivelyOffline,
  center,
  zoom,
  driverLocation,
  driverHeading,
  driverAccuracyM = null,
  hasGpsFix = false,
  driverSpeedKmh = 0,
  vehicleType = 'carro',
  origin,
  destination,
  routes,
  selectedRouteId,
  traffic,
  cameras,
  signals,
  roadFeatures = [],
  incidents,
  riskAreas,
  cities,
  offlineRegions,
  nearbyPlaces = [],
  layers,
  isNavigating,
  followDriver,
  onMapMove,
  onMapClick,
  onSelectRoute,
  onVoteIncident,
  onNavigateToPlace,
  onUserPan,
  flyToTarget,
  fitBoundsTarget,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  const offlineGraphLayerRef = useRef<L.LayerGroup | null>(null);
  const citiesLayerRef = useRef<L.LayerGroup | null>(null);
  const riskLayerRef = useRef<L.LayerGroup | null>(null);
  const trafficLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const signalsLayerRef = useRef<L.LayerGroup | null>(null);
  const camerasLayerRef = useRef<L.LayerGroup | null>(null);
  const roadFeaturesLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentsLayerRef = useRef<L.LayerGroup | null>(null);
  const nearbyLayerRef = useRef<L.LayerGroup | null>(null);
  const pinsLayerRef = useRef<L.LayerGroup | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const smoothHeadingRef = useRef<number>(0);
  const renderedVehicleTypeRef = useRef<VehicleIconType | null>(null);

  const onMapMoveRef = useRef(onMapMove);
  onMapMoveRef.current = onMapMove;
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;
  const onUserPanRef = useRef(onUserPan);
  onUserPanRef.current = onUserPan;
  const onVoteRef = useRef(onVoteIncident);
  onVoteRef.current = onVoteIncident;
  const onSelectRouteRef = useRef(onSelectRoute);
  onSelectRouteRef.current = onSelectRoute;
  const onNavigateToPlaceRef = useRef(onNavigateToPlace);
  onNavigateToPlaceRef.current = onNavigateToPlace;
  const nearbyPlacesRef = useRef<SearchPlace[]>(nearbyPlaces);
  nearbyPlacesRef.current = nearbyPlaces;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      zoomControl: false,
      attributionControl: true,
    });

    offlineGraphLayerRef.current = L.layerGroup().addTo(map);
    citiesLayerRef.current = L.layerGroup().addTo(map);
    riskLayerRef.current = L.layerGroup().addTo(map);
    trafficLayerRef.current = L.layerGroup().addTo(map);
    routesLayerRef.current = L.layerGroup().addTo(map);
    signalsLayerRef.current = L.layerGroup().addTo(map);
    camerasLayerRef.current = L.layerGroup().addTo(map);
    roadFeaturesLayerRef.current = L.layerGroup().addTo(map);
    incidentsLayerRef.current = L.layerGroup().addTo(map);
    nearbyLayerRef.current = L.layerGroup().addTo(map);
    pinsLayerRef.current = L.layerGroup().addTo(map);

    map.on('moveend', () => {
      const c = map.getCenter();
      const b = map.getBounds();
      onMapMoveRef.current?.(
        { lat: c.lat, lng: c.lng },
        map.getZoom(),
        {
          south: b.getSouth(),
          west: b.getWest(),
          north: b.getNorth(),
          east: b.getEast(),
        }
      );
    });

    map.on('dragstart', () => {
      onUserPanRef.current?.();
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    map.on('popupopen', (e: L.PopupEvent) => {
      const el = e.popup.getElement();
      if (!el) return;
      el.querySelectorAll<HTMLButtonElement>('[data-vote-id]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.voteId;
          const vote = btn.dataset.voteType as 'confirm' | 'gone';
          if (id && (vote === 'confirm' || vote === 'gone')) {
            onVoteRef.current?.(id, vote);
            map.closePopup();
          }
        };
      });
      el.querySelectorAll<HTMLButtonElement>('[data-nav-place-id]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.navPlaceId;
          const place = nearbyPlacesRef.current.find((p) => p.id === id);
          if (place) {
            onNavigateToPlaceRef.current?.(place);
            map.closePopup();
          }
        };
      });
    });

    mapRef.current = map;

    // Emit initial bounds
    const b = map.getBounds();
    onMapMoveRef.current?.(center, zoom, {
      south: b.getSouth(),
      west: b.getWest(),
      north: b.getNorth(),
      east: b.getEast(),
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Tile layer switcher (Day/Night)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const tileUrl = getCartoTileTemplate(darkMode);

    tileLayerRef.current = L.tileLayer(tileUrl, {
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    }).addTo(map);
  }, [darkMode]);

  // Render downloaded offline vector road graph as a guaranteed fallback in Airplane Mode
  useEffect(() => {
    const layer = offlineGraphLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const region of offlineRegions) {
      // Subtle downloaded region bounding frame
      L.rectangle(
        [
          [region.bounds.south, region.bounds.west],
          [region.bounds.north, region.bounds.east],
        ],
        {
          color: darkMode ? '#334155' : '#94A3B8',
          weight: 1,
          dashArray: '4 6',
          fillOpacity: isEffectivelyOffline ? 0.04 : 0.0,
          interactive: false,
        }
      ).addTo(layer);

      // Draw actual offline road network edges when offline (always crisp even without raster tiles!)
      if (isEffectivelyOffline) {
        const nodeMap = new Map(region.nodes.map((n) => [n.id, n]));
        const labeledRoads = new Set<string>();
        for (const edge of region.edges) {
          if (edge.from > edge.to && !edge.oneway) continue;
          const a = nodeMap.get(edge.from);
          const b = nodeMap.get(edge.to);
          if (!a || !b) continue;
          const isHighway = edge.highway === 'motorway' || edge.highway === 'trunk';
          const isMajor = isHighway || edge.highway === 'primary';
          const poly = L.polyline(
            [
              [a.lat, a.lng],
              [b.lat, b.lng],
            ],
            {
              color: isHighway
                ? darkMode
                  ? '#475569'
                  : '#64748B'
                : darkMode
                ? '#334155'
                : '#94A3B8',
              weight: isHighway ? 5 : 2.5,
              opacity: 0.72,
              interactive: false,
            }
          ).addTo(layer);

          // Render deduplicated offline street name labels on major roads
          if (
            isMajor &&
            edge.name &&
            edge.name !== 'Via sem nome' &&
            !labeledRoads.has(edge.name) &&
            labeledRoads.size < 28
          ) {
            labeledRoads.add(edge.name);
            const midLat = (a.lat + b.lat) / 2;
            const midLng = (a.lng + b.lng) / 2;
            const roadIcon = L.divIcon({
              className: 'rotalivre-marker',
              html: `<div style="font-size:9px;font-weight:700;white-space:nowrap;padding:1px 4px;border-radius:4px;background:${
                darkMode ? 'rgba(15,23,42,0.82)' : 'rgba(255,255,255,0.88)'
              };color:${darkMode ? '#CBD5E1' : '#334155'};border:1px solid ${
                darkMode ? 'rgba(71,85,105,0.5)' : 'rgba(148,163,184,0.45)'
              };pointer-events:none;">${escapeHtml(edge.name)}</div>`,
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            });
            L.marker([midLat, midLng], { icon: roadIcon, interactive: false }).addTo(layer);
            void poly;
          }
        }
      }
    }
  }, [offlineRegions, isEffectivelyOffline, darkMode]);

  // City boundary polygons
  useEffect(() => {
    const layer = citiesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.cityBorders) return;

    for (const city of cities) {
      L.polygon(city.polygon, {
        color: darkMode ? '#60A5FA' : '#2563EB',
        weight: 1.5,
        dashArray: '6 5',
        fillColor: darkMode ? '#1E3A8A' : '#3B82F6',
        fillOpacity: 0.03,
        interactive: false,
      }).addTo(layer);

      const labelIcon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;white-space:nowrap;color:${
          darkMode ? 'rgba(148,163,184,0.75)' : 'rgba(51,65,85,0.68)'
        };text-shadow:${darkMode ? '0 1px 2px #0f172a' : '0 1px 2px #fff'};">${escapeHtml(
          city.name
        )}</div>`,
        iconSize: [120, 16],
        iconAnchor: [60, 8],
      });
      L.marker([city.center.lat, city.center.lng], {
        icon: labelIcon,
        interactive: false,
      }).addTo(layer);
    }
  }, [cities, layers.cityBorders, darkMode]);

  // Risk Areas with explicit source, referenceDate & historical disclaimer
  useEffect(() => {
    const layer = riskLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.riskAreas) return;

    for (const area of riskAreas) {
      const color = area.level === 'alto' ? '#DC2626' : '#D97706';
      const poly = L.polygon(area.polygon, {
        color,
        weight: 2,
        dashArray: '5 4',
        fillColor: color,
        fillOpacity: darkMode ? 0.19 : 0.14,
      });
      poly.bindPopup(`
        <div style="min-width:210px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;font-size:13px;margin-bottom:3px;color:${color};">
            Área de atenção (${area.level === 'alto' ? 'Histórico alto' : 'Histórico moderado'})
          </div>
          <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(area.name)}</div>
          <div style="opacity:0.85;margin-bottom:6px;">${escapeHtml(area.description)}</div>
          <div style="font-size:11px;opacity:0.75;border-top:1px solid rgba(148,163,184,0.3);padding-top:5px;">
            <div><strong>Fonte:</strong> ${escapeHtml(area.source)}</div>
            <div><strong>Referência:</strong> ${escapeHtml(area.referenceDate)}</div>
            <div style="margin-top:4px;font-style:italic;">${escapeHtml(area.disclaimer)}</div>
          </div>
        </div>
      `);
      poly.addTo(layer);
    }
  }, [riskAreas, layers.riskAreas, darkMode]);

  // Live traffic overlay
  useEffect(() => {
    const layer = trafficLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.traffic) return;

    for (const seg of traffic) {
      const color = TRAFFIC_COLORS[seg.severity];
      const line = L.polyline(seg.points, {
        color,
        weight: seg.severity === 'parado' ? 8 : 6,
        opacity: isEffectivelyOffline ? 0.45 : 0.88,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: isEffectivelyOffline ? '6 8' : undefined,
      });
      const label =
        seg.severity === 'parado'
          ? 'Trânsito parado'
          : seg.severity === 'intenso'
          ? 'Lentidão intensa'
          : seg.severity === 'moderado'
          ? 'Fluxo moderado'
          : 'Fluxo livre';
      line.bindPopup(`
        <div style="min-width:190px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:${color};">${label}</div>
          <div style="font-weight:600;margin-top:2px;">${escapeHtml(seg.roadName)}</div>
          <div style="opacity:0.8;">${escapeHtml(seg.direction)}</div>
          <div style="margin-top:5px;font-variant-numeric:tabular-nums;">
            Velocidade média: <strong>${seg.avgSpeedKmh} km/h</strong> (via ${seg.freeFlowSpeedKmh} km/h)
          </div>
          ${seg.delayMin > 0 ? `<div>Atraso estimado: <strong>+${seg.delayMin} min</strong></div>` : ''}
          <div style="font-size:11px;opacity:0.7;margin-top:4px;">
            Atualizado às ${formatTimeClock(seg.updatedAt)}${
        isEffectivelyOffline ? ' · <strong>Desatualizado (offline)</strong>' : ''
      }
          </div>
        </div>
      `);
      line.addTo(layer);
    }
  }, [traffic, layers.traffic, isEffectivelyOffline]);

  // Routes (alternative first, active on top)
  useEffect(() => {
    const layer = routesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const ordered = [...routes].sort((a, b) => (a.id === selectedRouteId ? 1 : b.id === selectedRouteId ? -1 : 0));
    for (const r of ordered) {
      const isSelected = r.id === selectedRouteId;
      if (!isSelected) {
        const alt = L.polyline(r.geometry, {
          color: darkMode ? '#64748B' : '#94A3B8',
          weight: 5,
          opacity: 0.72,
          dashArray: '8 6',
        });
        alt.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          onSelectRouteRef.current?.(r.id);
        });
        alt.addTo(layer);
      } else {
        // High-contrast casing + primary route stroke
        L.polyline(r.geometry, {
          color: darkMode ? '#0F172A' : '#FFFFFF',
          weight: 11,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(layer);
        L.polyline(r.geometry, {
          color: r.source === 'offline-graph' ? '#0D9488' : '#2563EB',
          weight: 7,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(layer);
      }
    }
  }, [routes, selectedRouteId, darkMode]);

  // Traffic signals (registered OpenStreetMap points)
  useEffect(() => {
    const layer = signalsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.signals) return;

    for (const sig of signals) {
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:20px;height:30px;background:#0F172A;border:2px solid #FFFFFF;border-radius:7px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2.5px;box-shadow:0 3px 8px rgba(0,0,0,0.42);">
          <span style="width:5px;height:5px;border-radius:50%;background:#EF4444;box-shadow:0 0 4px #EF4444;"></span>
          <span style="width:5px;height:5px;border-radius:50%;background:#F59E0B;box-shadow:0 0 4px #F59E0B;"></span>
          <span style="width:5px;height:5px;border-radius:50%;background:#22C55E;box-shadow:0 0 4px #22C55E;"></span>
        </div>`,
        iconSize: [20, 30],
        iconAnchor: [10, 15],
      });
      const marker = L.marker([sig.lat, sig.lng], { icon, zIndexOffset: 300 });
      marker.bindPopup(`
        <div style="min-width:190px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:#0F172A;">Semáforo cadastrado</div>
          <div style="margin-top:2px;">${escapeHtml(sig.name)}</div>
          <div style="font-size:11px;opacity:0.75;margin-top:4px;">
            Fonte: ${escapeHtml(sig.source)}
          </div>
          <div style="font-size:11px;margin-top:4px;padding:4px 6px;background:rgba(148,163,184,0.16);border-radius:6px;">
            Exibe ponto cadastrado. A fase ao vivo do sinal exige integração com central semafórica municipal.
          </div>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [signals, layers.signals]);

  // Speed cameras
  useEffect(() => {
    const layer = camerasLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.cameras) return;

    for (const cam of cameras) {
      const limitText = cam.reliableLimit && cam.maxSpeedKmh ? String(cam.maxSpeedKmh) : '📷';
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:30px;height:30px;border-radius:50%;background:#FFFFFF;border:3.5px solid #DC2626;color:#0F172A;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${cam.reliableLimit && cam.maxSpeedKmh ? '11px' : '12px'};font-variant-numeric:tabular-nums;box-shadow:0 3px 10px rgba(15,23,42,0.42);">${limitText}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      const dist = formatDistance(haversineDistanceM(driverLocation, { lat: cam.lat, lng: cam.lng }));
      const marker = L.marker([cam.lat, cam.lng], { icon, zIndexOffset: 350 });
      marker.bindPopup(`
        <div style="min-width:195px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:#DC2626;">${escapeHtml(cam.name)}</div>
          <div style="font-weight:600;margin-top:2px;">${escapeHtml(cam.roadName)}</div>
          <div style="opacity:0.8;">${escapeHtml(cam.direction)} · ${dist}</div>
          <div style="margin-top:4px;">
            Limite: <strong>${cam.reliableLimit && cam.maxSpeedKmh ? `${cam.maxSpeedKmh} km/h` : 'Não informado / verifique placa'}</strong>
          </div>
          <div style="font-size:11px;opacity:0.7;margin-top:3px;">Fonte: ${escapeHtml(cam.source)}</div>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [cameras, layers.cameras, driverLocation.lat.toFixed(3), driverLocation.lng.toFixed(3)]);

  // Road safety features (lombadas, placas de PARE, pedágios, polícia/PRF, faixas de pedestre)
  useEffect(() => {
    const layer = roadFeaturesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.roadFeatures) return;

    const meta: Record<RoadFeatureType, { bg: string; fg: string; border: string; label: string; glyph: string; minZoom: number; size: number; radius: string }> = {
      pedagio: {
        bg: '#0D9488',
        fg: '#FFFFFF',
        border: '#FFFFFF',
        label: 'Pedágio',
        glyph: 'R$',
        minZoom: 11,
        size: 24,
        radius: '7px',
      },
      policia: {
        bg: '#1E40AF',
        fg: '#FFFFFF',
        border: '#FFFFFF',
        label: 'Polícia / PRF',
        glyph: '★',
        minZoom: 12,
        size: 24,
        radius: '7px',
      },
      lombada: {
        bg: '#F59E0B',
        fg: '#0F172A',
        border: '#FFFFFF',
        label: 'Lombada / Redutor',
        glyph: '⌒',
        minZoom: 14,
        size: 21,
        radius: '5px',
      },
      pare: {
        bg: '#B91C1C',
        fg: '#FFFFFF',
        border: '#FFFFFF',
        label: 'Placa de PARE',
        glyph: 'P',
        minZoom: 15,
        size: 19,
        radius: '4px',
      },
      faixa: {
        bg: '#475569',
        fg: '#FFFFFF',
        border: '#FFFFFF',
        label: 'Faixa de pedestre',
        glyph: '≡',
        minZoom: 15,
        size: 18,
        radius: '50%',
      },
    };

    for (const rf of roadFeatures) {
      const m = meta[rf.type];
      if (!m || zoom < m.minZoom) continue;
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:${m.size}px;height:${m.size}px;border-radius:${m.radius};background:${m.bg};color:${m.fg};border:1.5px solid ${m.border};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${rf.type === 'pedagio' ? '9px' : '12px'};box-shadow:0 2px 6px rgba(15,23,42,0.34);">${m.glyph}</div>`,
        iconSize: [m.size, m.size],
        iconAnchor: [m.size / 2, m.size / 2],
      });
      const marker = L.marker([rf.lat, rf.lng], { icon, zIndexOffset: 200 });
      marker.bindPopup(`
        <div style="min-width:170px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:${m.bg};">${m.label}</div>
          <div style="margin-top:2px;">${escapeHtml(rf.name)}</div>
          ${rf.maxSpeedKmh ? `<div style="margin-top:3px;">Velocidade sugerida: <strong>${rf.maxSpeedKmh} km/h</strong></div>` : ''}
          <div style="font-size:11px;opacity:0.7;margin-top:3px;">Fonte: ${escapeHtml(rf.source)}</div>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [roadFeatures, layers.roadFeatures, zoom]);

  // Incidents (buracos, objetos, acidentes, interdições, blitz confirmadas)
  useEffect(() => {
    const layer = incidentsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.incidents) return;

    for (const inc of incidents) {
      const style = INCIDENT_STYLE[inc.category];
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:28px;height:28px;border-radius:10px;background:${style.bg};color:${style.fg};border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;box-shadow:0 3px 10px rgba(15,23,42,0.38);">${style.glyph}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const dist = formatDistance(haversineDistanceM(driverLocation, { lat: inc.lat, lng: inc.lng }));
      const marker = L.marker([inc.lat, inc.lng], { icon });
      marker.bindPopup(`
        <div style="min-width:215px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:${style.bg};">${escapeHtml(estimateIncidentCategoryLabel(inc.category))}</div>
          <div style="font-weight:600;margin-top:2px;">${escapeHtml(inc.title)}</div>
          ${inc.description ? `<div style="opacity:0.85;margin-top:2px;">${escapeHtml(inc.description)}</div>` : ''}
          <div style="margin-top:5px;opacity:0.82;">
            ${escapeHtml(inc.roadName)} · ${escapeHtml(inc.direction)} · <strong>${dist}</strong>
          </div>
          <div style="font-size:11px;opacity:0.7;margin-top:3px;">
            ${relativeMinutesAgo(inc.createdAt)} · ${escapeHtml(inc.sourceLabel)}${
        inc.pendingSync ? ' · <strong>Pendente envio offline</strong>' : ''
      }
          </div>
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button data-vote-id="${escapeHtml(inc.id)}" data-vote-type="confirm" style="flex:1;padding:6px 8px;border-radius:8px;border:none;background:#1D4ED8;color:#fff;font-size:11px;font-weight:600;cursor:pointer;">
              Ainda lá (${inc.confirmations})
            </button>
            <button data-vote-id="${escapeHtml(inc.id)}" data-vote-type="gone" style="flex:1;padding:6px 8px;border-radius:8px;border:1px solid #cbd5e1;background:transparent;color:inherit;font-size:11px;font-weight:600;cursor:pointer;">
              Liberado (${inc.goneVotes})
            </button>
          </div>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [incidents, layers.incidents, driverLocation.lat.toFixed(3), driverLocation.lng.toFixed(3)]);

  // Nearby places (bares, mercados, postos, farmácias, restaurantes, hospitais, referências)
  useEffect(() => {
    const layer = nearbyLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const place of nearbyPlaces) {
      const cat: NearbyCategory =
        place.category && place.category in NEARBY_STYLE
          ? (place.category as NearbyCategory)
          : 'referencia';
      const style = NEARBY_STYLE[cat];
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:24px;height:24px;border-radius:9999px;background:${style.bg};color:#FFFFFF;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;box-shadow:0 2px 7px rgba(15,23,42,0.34);">${style.glyph}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      const dist = formatDistance(haversineDistanceM(driverLocation, { lat: place.lat, lng: place.lng }));
      const marker = L.marker([place.lat, place.lng], { icon });
      marker.bindPopup(`
        <div style="min-width:190px;font-size:12px;line-height:1.4;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:${style.bg};">${escapeHtml(style.label)}</div>
          <div style="font-weight:700;margin-top:2px;">${escapeHtml(place.name)}</div>
          <div style="opacity:0.8;margin-top:1px;">${escapeHtml(place.subtitle)}</div>
          <div style="opacity:0.75;margin-top:3px;font-variant-numeric:tabular-nums;">Distância: <strong>${dist}</strong></div>
          <button data-nav-place-id="${escapeHtml(place.id)}" style="margin-top:8px;width:100%;padding:7px 10px;border-radius:8px;border:none;background:#2563EB;color:#fff;font-size:11px;font-weight:700;cursor:pointer;">
            Ir para cá
          </button>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [nearbyPlaces, driverLocation.lat.toFixed(3), driverLocation.lng.toFixed(3)]);

  // Origin & Destination pins
  useEffect(() => {
    const layer = pinsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (origin) {
      L.circleMarker([origin.lat, origin.lng], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#0F172A',
        fillOpacity: 1,
      }).addTo(layer);
    }

    if (destination) {
      const destIcon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:28px;height:36px;display:flex;align-items:center;justify-content:center;">
          <svg viewBox="0 0 28 36" width="28" height="36" fill="none">
            <path d="M14 2C7.4 2 2 7.4 2 14c0 9 12 20 12 20s12-11 12-20C26 7.4 20.6 2 14 2z" fill="#DC2626" stroke="#FFFFFF" stroke-width="2.5"/>
            <circle cx="14" cy="14" r="5" fill="#FFFFFF"/>
          </svg>
        </div>`,
        iconSize: [28, 36],
        iconAnchor: [14, 34],
      });
      L.marker([destination.lat, destination.lng], { icon: destIcon }).addTo(layer);
    }
  }, [origin, destination]);

  // Driver vehicle marker (always top-down, strictly North-aligned SVG, shortest-angle rotation)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!hasGpsFix) {
      if (driverMarkerRef.current) {
        map.removeLayer(driverMarkerRef.current);
        driverMarkerRef.current = null;
        renderedVehicleTypeRef.current = null;
      }
      if (accuracyCircleRef.current) {
        map.removeLayer(accuracyCircleRef.current);
        accuracyCircleRef.current = null;
      }
      return;
    }

    // Subtle GPS accuracy halo — hide oversized cell-tower circles when zoomed out or >350m
    const showHalo = zoom >= 12 && (driverAccuracyM === null || driverAccuracyM <= 350);
    if (showHalo) {
      const radiusM = Math.max(10, Math.min(180, driverAccuracyM ?? 22));
      if (!accuracyCircleRef.current) {
        accuracyCircleRef.current = L.circle([driverLocation.lat, driverLocation.lng], {
          radius: radiusM,
          color: '#2563EB',
          weight: 1,
          opacity: 0.35,
          fillColor: '#3B82F6',
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(map);
      } else {
        accuracyCircleRef.current.setLatLng([driverLocation.lat, driverLocation.lng]);
        accuracyCircleRef.current.setRadius(radiusM);
      }
    } else if (accuracyCircleRef.current) {
      map.removeLayer(accuracyCircleRef.current);
      accuracyCircleRef.current = null;
    }

    // Smooth shortest-angle heading (avoids 359° -> 1° backwards spin and locks angle when stopped)
    if (Number.isFinite(driverHeading)) {
      smoothHeadingRef.current = computeSmoothCumulativeHeading(
        smoothHeadingRef.current,
        driverHeading
      );
    }

    const size = 50;
    const shouldRebuildIcon =
      !driverMarkerRef.current || renderedVehicleTypeRef.current !== vehicleType;

    if (shouldRebuildIcon) {
      const markerHtml = `<div class="rotalivre-vehicle-wrap" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
        <div class="rotalivre-vehicle-rotator" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;transform-origin:50% 50%;transform:rotate(${smoothHeadingRef.current.toFixed(
          1
        )}deg);transition:transform 0.32s cubic-bezier(0.22,1,0.36,1);will-change:transform;">
          ${getVehicleSvg(vehicleType, size)}
        </div>
      </div>`;
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: markerHtml,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      if (!driverMarkerRef.current) {
        driverMarkerRef.current = L.marker([driverLocation.lat, driverLocation.lng], {
          icon,
          zIndexOffset: 1000,
          interactive: false,
        }).addTo(map);
      } else {
        driverMarkerRef.current.setLatLng([driverLocation.lat, driverLocation.lng]);
        driverMarkerRef.current.setIcon(icon);
      }
      renderedVehicleTypeRef.current = vehicleType;
    } else if (driverMarkerRef.current) {
      driverMarkerRef.current.setLatLng([driverLocation.lat, driverLocation.lng]);
      const el = driverMarkerRef.current.getElement();
      const rotator = el?.querySelector<HTMLDivElement>('.rotalivre-vehicle-rotator');
      if (rotator) {
        rotator.style.transform = `rotate(${smoothHeadingRef.current.toFixed(1)}deg)`;
      }
    }

    if (followDriver) {
      map.panTo([driverLocation.lat, driverLocation.lng], { animate: true, duration: 0.35 });
    }
  }, [
    driverLocation.lat,
    driverLocation.lng,
    driverHeading,
    driverAccuracyM,
    hasGpsFix,
    vehicleType,
    zoom,
    driverSpeedKmh,
    isNavigating,
    followDriver,
  ]);

  // Imperative camera commands
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo([flyToTarget.lat, flyToTarget.lng], flyToTarget.zoom ?? Math.max(map.getZoom(), 14), {
      duration: 0.65,
    });
  }, [flyToTarget?.ts]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitBoundsTarget || fitBoundsTarget.bounds.length < 2) return;
    map.fitBounds(fitBoundsTarget.bounds, {
      paddingTopLeft: [40, 80],
      paddingBottomRight: [40, 120],
      maxZoom: 15,
      animate: true,
    });
  }, [fitBoundsTarget?.ts]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full relative z-0 select-none"
      aria-label="Mapa interativo de navegação"
    />
  );
};
