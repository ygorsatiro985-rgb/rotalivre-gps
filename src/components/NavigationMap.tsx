import React, { memo, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type {
  CityBoundary,
  IncidentCategory,
  IncidentReport,
  LatLng,
  LayerVisibility,
  MapLabelItem,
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
import { getMapTileConfig, type MapStyleId } from '../lib/mapTiles';
import { computeSmoothCumulativeHeading, getVehicleSvg } from '../lib/vehicleIcons';
import {
  getEnforcementSvg,
  getIncidentIconSvg,
  getPolicePostSvg,
  getRoadFeatureSvg,
  getSpeedCameraSvg,
  getTrafficBadgeSvg,
  getTrafficSignalSvg,
} from '../lib/mapIcons';

export interface MapBoundsRect {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface NavigationMapProps {
  darkMode: boolean;
  mapStyle?: MapStyleId;
  mapLabels?: MapLabelItem[];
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
  onMapMove?: (center: LatLng, zoom: number, bounds: MapBoundsRect) => void;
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

const INCIDENT_ACCENT: Record<IncidentCategory, string> = {
  buraco: '#D97706',
  objeto: '#EA580C',
  acidente: '#DC2626',
  interdicao: '#991B1B',
  lentidao: '#D97706',
  blitz: '#1D4ED8',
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

const ROAD_FEATURE_META: Record<
  RoadFeatureType,
  { accent: string; label: string; minZoom: number; size: number; height: number; zIndex: number; priority: number }
> = {
  policia: {
    accent: '#1E3A8A',
    label: 'Posto Policial / PRF',
    minZoom: 10,
    size: 28,
    height: 30,
    zIndex: 320,
    priority: 1,
  },
  fiscalizacao: {
    accent: '#4338CA',
    label: 'Fiscalização / Controle',
    minZoom: 11,
    size: 28,
    height: 28,
    zIndex: 310,
    priority: 2,
  },
  pedagio: {
    accent: '#0D9488',
    label: 'Pedágio',
    minZoom: 11,
    size: 25,
    height: 25,
    zIndex: 230,
    priority: 3,
  },
  lombada: {
    accent: '#CA8A04',
    label: 'Lombada / Redutor',
    minZoom: 14,
    size: 22,
    height: 22,
    zIndex: 210,
    priority: 4,
  },
  pare: {
    accent: '#B91C1C',
    label: 'Placa de PARE',
    minZoom: 15,
    size: 21,
    height: 21,
    zIndex: 205,
    priority: 5,
  },
  faixa: {
    accent: '#334155',
    label: 'Faixa de pedestre',
    minZoom: 16,
    size: 20,
    height: 20,
    zIndex: 200,
    priority: 6,
  },
};

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function padBounds(b: MapBoundsRect, factor = 0.25): MapBoundsRect {
  const dLat = Math.max(0.005, (b.north - b.south) * factor);
  const dLng = Math.max(0.005, (b.east - b.west) * factor);
  return {
    south: b.south - dLat,
    west: b.west - dLng,
    north: b.north + dLat,
    east: b.east + dLng,
  };
}

function inBounds(lat: number, lng: number, b: MapBoundsRect): boolean {
  return lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;
}

const NavigationMapInner: React.FC<NavigationMapProps> = ({
  darkMode,
  mapStyle = 'voyager',
  mapLabels = [],
  isEffectivelyOffline,
  center,
  zoom,
  driverLocation,
  driverHeading,
  driverAccuracyM = null,
  hasGpsFix = false,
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
  const canvasRendererRef = useRef<L.Canvas | null>(null);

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
  const mapLabelsLayerRef = useRef<L.LayerGroup | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const smoothHeadingRef = useRef<number>(0);
  const renderedVehicleTypeRef = useRef<VehicleIconType | null>(null);
  const lastPanPosRef = useRef<LatLng | null>(null);
  const isUserZoomingRef = useRef<boolean>(false);

  // Local viewport state drives fast marker culling without forcing full App.tsx re-renders on drag
  const [viewport, setViewport] = useState<{ zoom: number; bounds: MapBoundsRect }>({
    zoom,
    bounds: {
      south: center.lat - 0.1,
      west: center.lng - 0.1,
      north: center.lat + 0.1,
      east: center.lng + 0.1,
    },
  });

  const driverLocationRef = useRef<LatLng>(driverLocation);
  driverLocationRef.current = driverLocation;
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
  const followDriverRef = useRef<boolean>(followDriver);
  followDriverRef.current = followDriver;

  // Initialize Leaflet map once with Canvas renderer for smooth 60 FPS pan/zoom
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const canvasRenderer = L.canvas({ padding: 0.3 });
    canvasRendererRef.current = canvasRenderer;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true,
      renderer: canvasRenderer,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
      inertia: true,
      inertiaDeceleration: 3000,
      wheelDebounceTime: 60,
      wheelPxPerZoomLevel: 90,
      tapTolerance: 15,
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
    mapLabelsLayerRef.current = L.layerGroup().addTo(map);
    pinsLayerRef.current = L.layerGroup().addTo(map);

    let moveEndTimer: number | null = null;
    const syncViewport = () => {
      const c = map.getCenter();
      const b = map.getBounds();
      const rect: MapBoundsRect = {
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      };
      const z = map.getZoom();
      setViewport({ zoom: z, bounds: rect });
      onMapMoveRef.current?.({ lat: c.lat, lng: c.lng }, z, rect);
    };

    map.on('zoomstart', () => {
      isUserZoomingRef.current = true;
    });

    map.on('zoomend', () => {
      isUserZoomingRef.current = false;
    });

    map.on('moveend', () => {
      if (moveEndTimer !== null) window.clearTimeout(moveEndTimer);
      moveEndTimer = window.setTimeout(syncViewport, 80);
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

      // Lazily fill live distance without rebuilding markers every GPS update
      const distSlot = el.querySelector<HTMLElement>('[data-dist-lat]');
      if (distSlot) {
        const lat = Number(distSlot.dataset.distLat);
        const lng = Number(distSlot.dataset.distLng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          distSlot.textContent = formatDistance(
            haversineDistanceM(driverLocationRef.current, { lat, lng })
          );
        }
      }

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
    syncViewport();

    return () => {
      if (moveEndTimer !== null) window.clearTimeout(moveEndTimer);
      map.remove();
      mapRef.current = null;
      canvasRendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tile layer switcher with smooth tile caching buffer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const cfg = getMapTileConfig(mapStyle, darkMode);

    tileLayerRef.current = L.tileLayer(cfg.url, {
      subdomains: cfg.subdomains,
      maxZoom: cfg.maxZoom,
      maxNativeZoom: Math.min(19, cfg.maxZoom),
      attribution: cfg.attribution,
      keepBuffer: 3,
      updateWhenZooming: false,
      updateWhenIdle: false,
      detectRetina: false,
    }).addTo(map);
  }, [darkMode, mapStyle]);

  const culledBounds = padBounds(viewport.bounds, 0.25);
  const vZoom = viewport.zoom;

  // Highway shields (RJ-140, BR-101) & place labels (culled to viewport, capped for 60 FPS)
  useEffect(() => {
    const layer = mapLabelsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!mapLabels.length) return;

    // CARTO Voyager & OSM Standard already render crisp city/neighborhood labels in tiles;
    // overlay OSM place names only in Night / Offline mode to prevent duplicate overlap & DOM lag.
    const showPlaceLabels = darkMode || mapStyle === 'noturno' || isEffectivelyOffline;
    const textColor = darkMode || mapStyle === 'noturno' ? '#F8FAFC' : '#1E293B';

    let count = 0;
    const MAX_LABELS = 24;

    for (const lbl of mapLabels) {
      if (count >= MAX_LABELS) break;
      if (!inBounds(lbl.lat, lbl.lng, culledBounds)) continue;

      if (lbl.kind === 'highway') {
        if (vZoom < 10) continue;
        const prefix = escapeHtml(lbl.statePrefix || '');
        const num = escapeHtml(lbl.roadNumber || lbl.text);
        const icon = L.divIcon({
          className: 'rotalivre-marker',
          html: `<div style="width:40px;height:36px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
            <svg viewBox="0 0 42 38" width="40" height="36" xmlns="http://www.w3.org/2000/svg">
              <path d="M21 2 L38 11 L36 33 Q21 37 6 33 L4 11 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.4" stroke-linejoin="round"/>
              <text x="21" y="15" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="9" font-weight="700" fill="#0F172A">${prefix}</text>
              <text x="21" y="29" text-anchor="middle" font-family="Outfit, sans-serif" font-size="13" font-weight="800" fill="#0F172A">${num}</text>
            </svg>
          </div>`,
          iconSize: [40, 36],
          iconAnchor: [20, 18],
        });
        L.marker([lbl.lat, lbl.lng], { icon, interactive: false, zIndexOffset: 120 }).addTo(layer);
        count += 1;
        continue;
      }

      if (!showPlaceLabels) continue;
      if (lbl.kind === 'city' && (vZoom < 8 || vZoom > 13)) continue;
      if (lbl.kind === 'town' && (vZoom < 10 || vZoom > 14)) continue;
      if (lbl.kind === 'suburb' && (vZoom < 13 || vZoom > 16)) continue;

      const fontSize = lbl.kind === 'city' ? 13 : lbl.kind === 'town' ? 12 : 11;
      const fontWeight = lbl.kind === 'city' ? 800 : 700;
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div class="rotalivre-map-label" style="font-size:${fontSize}px;font-weight:${fontWeight};color:${textColor};">${escapeHtml(
          lbl.text
        )}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([lbl.lat, lbl.lng], { icon, interactive: false, zIndexOffset: 80 }).addTo(layer);
      count += 1;
    }
  }, [mapLabels, mapStyle, darkMode, isEffectivelyOffline, vZoom, culledBounds.south, culledBounds.west, culledBounds.north, culledBounds.east]);

  // Downloaded offline vector road graph (rendered on fast Canvas)
  useEffect(() => {
    const layer = offlineGraphLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const renderer = canvasRendererRef.current ?? undefined;

    for (const region of offlineRegions) {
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
          renderer,
        }
      ).addTo(layer);

      if (isEffectivelyOffline) {
        const nodeMap = new Map(region.nodes.map((n) => [n.id, n]));
        const labeledRoads = new Set<string>();
        for (const edge of region.edges) {
          if (edge.from > edge.to && !edge.oneway) continue;
          const a = nodeMap.get(edge.from);
          const b = nodeMap.get(edge.to);
          if (!a || !b) continue;
          if (!inBounds(a.lat, a.lng, culledBounds) && !inBounds(b.lat, b.lng, culledBounds)) {
            continue;
          }
          const isHighway = edge.highway === 'motorway' || edge.highway === 'trunk';
          const isMajor = isHighway || edge.highway === 'primary';
          L.polyline(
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
              renderer,
            }
          ).addTo(layer);

          if (
            isMajor &&
            vZoom >= 13 &&
            edge.name &&
            edge.name !== 'Via sem nome' &&
            !labeledRoads.has(edge.name) &&
            labeledRoads.size < 18
          ) {
            labeledRoads.add(edge.name);
            const midLat = (a.lat + b.lat) / 2;
            const midLng = (a.lng + b.lng) / 2;
            const roadIcon = L.divIcon({
              className: 'rotalivre-marker',
              html: `<div style="font-size:9px;font-weight:700;white-space:nowrap;padding:1px 4px;border-radius:4px;background:${
                darkMode ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.9)'
              };color:${darkMode ? '#CBD5E1' : '#334155'};pointer-events:none;">${escapeHtml(edge.name)}</div>`,
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            });
            L.marker([midLat, midLng], { icon: roadIcon, interactive: false }).addTo(layer);
          }
        }
      }
    }
  }, [offlineRegions, isEffectivelyOffline, darkMode, vZoom, culledBounds.south, culledBounds.west, culledBounds.north, culledBounds.east]);

  // City boundary polygons (rendered on Canvas)
  useEffect(() => {
    const layer = citiesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.cityBorders) return;
    const renderer = canvasRendererRef.current ?? undefined;

    for (const city of cities) {
      L.polygon(city.polygon, {
        color: darkMode ? '#60A5FA' : '#2563EB',
        weight: 1.5,
        dashArray: '6 5',
        fillColor: darkMode ? '#1E3A8A' : '#3B82F6',
        fillOpacity: 0.03,
        interactive: false,
        renderer,
      }).addTo(layer);
    }
  }, [cities, layers.cityBorders, darkMode]);

  // Risk Areas (rendered on Canvas)
  useEffect(() => {
    const layer = riskLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.riskAreas) return;
    const renderer = canvasRendererRef.current ?? undefined;

    for (const area of riskAreas) {
      const color = area.level === 'alto' ? '#DC2626' : '#D97706';
      const poly = L.polygon(area.polygon, {
        color,
        weight: 2,
        dashArray: '5 4',
        fillColor: color,
        fillOpacity: darkMode ? 0.19 : 0.14,
        renderer,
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

  // Live traffic overlay (colored Canvas polylines + crisp car-queue icons along congested stretches)
  useEffect(() => {
    const layer = trafficLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.traffic) return;
    const renderer = canvasRendererRef.current ?? undefined;

    let badgeCount = 0;
    const MAX_TRAFFIC_BADGES = 44;

    for (const seg of traffic) {
      const color = TRAFFIC_COLORS[seg.severity];
      const line = L.polyline(seg.points, {
        color,
        weight: seg.severity === 'parado' ? 8 : 6,
        opacity: isEffectivelyOffline ? 0.45 : 0.88,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray: isEffectivelyOffline ? '6 8' : undefined,
        renderer,
      });
      const label =
        seg.severity === 'parado'
          ? 'Trânsito parado'
          : seg.severity === 'intenso'
          ? 'Lentidão intensa'
          : seg.severity === 'moderado'
          ? 'Fluxo moderado'
          : 'Fluxo livre';
      const popupHtml = `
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
        isEffectivelyOffline ? ' · <strong>Salvo offline</strong>' : ''
      }
          </div>
        </div>
      `;
      line.bindPopup(popupHtml);
      line.addTo(layer);

      // Show car/queue icons for real-time traffic (even from highway zoom for intenso/parado!)
      const minBadgeZoom =
        seg.severity === 'parado' || seg.severity === 'intenso'
          ? 10
          : seg.severity === 'moderado'
          ? 11
          : 13;

      if (badgeCount >= MAX_TRAFFIC_BADGES || seg.points.length === 0 || vZoom < minBadgeZoom) {
        continue;
      }

      // Distribute up to 3 car icons along longer heavy/stopped stretches, 1 at midpoint otherwise
      const midIdx = Math.floor(seg.points.length / 2);
      const anchorIndices: number[] =
        (seg.severity === 'parado' || seg.severity === 'intenso') && seg.points.length >= 6 && vZoom >= 12
          ? [Math.floor(seg.points.length * 0.25), midIdx, Math.floor(seg.points.length * 0.78)]
          : [midIdx];

      for (const idx of anchorIndices) {
        if (badgeCount >= MAX_TRAFFIC_BADGES) break;
        const pt = seg.points[idx];
        if (!pt || !inBounds(pt[0], pt[1], culledBounds)) continue;
        badgeCount += 1;

        const isMid = idx === midIdx;
        const showPill =
          isMid &&
          vZoom >= 12 &&
          (seg.severity === 'intenso' || seg.severity === 'parado' || seg.delayMin > 0);
        const iconSizePx = seg.severity === 'parado' ? 30 : seg.severity === 'intenso' ? 28 : 26;
        const pillText =
          seg.delayMin > 0 ? `+${seg.delayMin} min` : `${seg.avgSpeedKmh} km/h`;

        const badgeHtml = showPill
          ? `<div style="display:flex;align-items:center;gap:4px;background:#FFFFFF;border:2px solid ${color};border-radius:9999px;padding:1px 7px 1px 1px;white-space:nowrap;">
              ${getTrafficBadgeSvg(seg.severity, 26)}
              <span style="font-family:Outfit,Plus Jakarta Sans,sans-serif;font-size:10.5px;font-weight:800;color:${color};font-variant-numeric:tabular-nums;">${pillText}</span>
            </div>`
          : `<div style="width:${iconSizePx}px;height:${iconSizePx}px;display:flex;align-items:center;justify-content:center;">${getTrafficBadgeSvg(
              seg.severity,
              iconSizePx
            )}</div>`;

        const badgeIcon = L.divIcon({
          className: 'rotalivre-marker',
          html: badgeHtml,
          iconSize: showPill ? [78, 30] : [iconSizePx, iconSizePx],
          iconAnchor: showPill ? [39, 15] : [iconSizePx / 2, iconSizePx / 2],
        });
        const badgeMarker = L.marker([pt[0], pt[1]], {
          icon: badgeIcon,
          zIndexOffset:
            seg.severity === 'parado'
              ? 305
              : seg.severity === 'intenso'
              ? 295
              : seg.severity === 'moderado'
              ? 265
              : 245,
        });
        badgeMarker.bindPopup(popupHtml);
        badgeMarker.addTo(layer);
      }
    }
  }, [traffic, layers.traffic, isEffectivelyOffline, vZoom, culledBounds.south, culledBounds.west, culledBounds.north, culledBounds.east]);

  // Routes (rendered on Canvas)
  useEffect(() => {
    const layer = routesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const renderer = canvasRendererRef.current ?? undefined;

    const ordered = [...routes].sort((a, b) => (a.id === selectedRouteId ? 1 : b.id === selectedRouteId ? -1 : 0));
    for (const r of ordered) {
      const isSelected = r.id === selectedRouteId;
      if (!isSelected) {
        const alt = L.polyline(r.geometry, {
          color: darkMode ? '#64748B' : '#94A3B8',
          weight: 5,
          opacity: 0.72,
          dashArray: '8 6',
          renderer,
        });
        alt.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          onSelectRouteRef.current?.(r.id);
        });
        alt.addTo(layer);
      } else {
        L.polyline(r.geometry, {
          color: darkMode ? '#0F172A' : '#FFFFFF',
          weight: 11,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
          renderer,
        }).addTo(layer);
        L.polyline(r.geometry, {
          color: r.source === 'offline-graph' ? '#0D9488' : '#2563EB',
          weight: 7,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
          renderer,
        }).addTo(layer);
      }
    }
  }, [routes, selectedRouteId, darkMode]);

  // Traffic signals (culled to viewport, zoom >= 12, max 40 DOM nodes)
  useEffect(() => {
    const layer = signalsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.signals || vZoom < 12) return;

    const signalIcon = L.divIcon({
      className: 'rotalivre-marker',
      html: `<div style="width:22px;height:32px;display:flex;align-items:center;justify-content:center;">${getTrafficSignalSvg(
        22,
        32
      )}</div>`,
      iconSize: [22, 32],
      iconAnchor: [11, 16],
    });

    let count = 0;
    const MAX_SIGNALS = 40;
    for (const sig of signals) {
      if (count >= MAX_SIGNALS) break;
      if (!inBounds(sig.lat, sig.lng, culledBounds)) continue;
      count += 1;

      const marker = L.marker([sig.lat, sig.lng], { icon: signalIcon, zIndexOffset: 300 });
      marker.bindPopup(`
        <div style="min-width:190px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;">Semáforo cadastrado</div>
          <div style="margin-top:2px;">${escapeHtml(sig.name)}</div>
          <div style="font-size:11px;opacity:0.75;margin-top:4px;">Fonte: ${escapeHtml(sig.source)}</div>
          <div style="font-size:11px;margin-top:4px;padding:4px 6px;background:rgba(148,163,184,0.16);border-radius:6px;">
            Ponto cadastrado no OpenStreetMap. Fase ao vivo exige central semafórica municipal.
          </div>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [signals, layers.signals, vZoom, culledBounds.south, culledBounds.west, culledBounds.north, culledBounds.east]);

  // Speed cameras (culled to viewport, never rebuilt on driver movement — lazy distance on popupopen!)
  useEffect(() => {
    const layer = camerasLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.cameras || vZoom < 10) return;

    let count = 0;
    const MAX_CAMERAS = 45;
    for (const cam of cameras) {
      if (count >= MAX_CAMERAS) break;
      if (!inBounds(cam.lat, cam.lng, culledBounds)) continue;
      count += 1;

      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;">${getSpeedCameraSvg(
          cam.maxSpeedKmh,
          cam.reliableLimit,
          32
        )}</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      const marker = L.marker([cam.lat, cam.lng], { icon, zIndexOffset: 350 });
      marker.bindPopup(`
        <div style="min-width:195px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:#DC2626;">${escapeHtml(cam.name)}</div>
          <div style="font-weight:600;margin-top:2px;">${escapeHtml(cam.roadName)}</div>
          <div style="opacity:0.8;">${escapeHtml(cam.direction)} · <span data-dist-lat="${cam.lat}" data-dist-lng="${cam.lng}">—</span></div>
          <div style="margin-top:4px;">
            Limite: <strong>${cam.reliableLimit && cam.maxSpeedKmh ? `${cam.maxSpeedKmh} km/h` : 'Não informado / verifique placa'}</strong>
          </div>
          <div style="font-size:11px;opacity:0.7;margin-top:3px;">Fonte: ${escapeHtml(cam.source)}</div>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [cameras, layers.cameras, vZoom, culledBounds.south, culledBounds.west, culledBounds.north, culledBounds.east]);

  // Police posts, enforcement checkpoints & road safety features (culled, prioritized, capped at 70!)
  useEffect(() => {
    const layer = roadFeaturesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if ((!layers.police && !layers.enforcement && !layers.roadFeatures) || vZoom < 10) return;

    const visibleCandidates: RoadFeature[] = [];
    for (const rf of roadFeatures) {
      if (rf.type === 'policia' && !layers.police) continue;
      if (rf.type === 'fiscalizacao' && !layers.enforcement) continue;
      if (rf.type !== 'policia' && rf.type !== 'fiscalizacao' && !layers.roadFeatures) continue;

      const m = ROAD_FEATURE_META[rf.type];
      if (!m || vZoom < m.minZoom) continue;
      if (!inBounds(rf.lat, rf.lng, culledBounds)) continue;
      visibleCandidates.push(rf);
    }

    // Prioritize police posts & enforcement checkpoints so crosswalks/bumps never crowd them out
    visibleCandidates.sort((a, b) => ROAD_FEATURE_META[a.type].priority - ROAD_FEATURE_META[b.type].priority);

    const MAX_FEATURES = 70;
    const policeIcon = L.divIcon({
      className: 'rotalivre-marker',
      html: `<div style="width:28px;height:30px;display:flex;align-items:center;justify-content:center;">${getPolicePostSvg(
        28
      )}</div>`,
      iconSize: [28, 30],
      iconAnchor: [14, 15],
    });
    const enforcementIcon = L.divIcon({
      className: 'rotalivre-marker',
      html: `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;">${getEnforcementSvg(
        28
      )}</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    for (let i = 0; i < Math.min(MAX_FEATURES, visibleCandidates.length); i += 1) {
      const rf = visibleCandidates[i];
      const m = ROAD_FEATURE_META[rf.type];
      const icon =
        rf.type === 'policia'
          ? policeIcon
          : rf.type === 'fiscalizacao'
          ? enforcementIcon
          : L.divIcon({
              className: 'rotalivre-marker',
              html: `<div style="width:${m.size}px;height:${m.height}px;display:flex;align-items:center;justify-content:center;">${getRoadFeatureSvg(
                rf.type,
                m.size
              )}</div>`,
              iconSize: [m.size, m.height],
              iconAnchor: [m.size / 2, m.height / 2],
            });

      const marker = L.marker([rf.lat, rf.lng], { icon, zIndexOffset: m.zIndex });
      const hint =
        rf.type === 'policia'
          ? 'Unidade fixa cadastrada no OpenStreetMap (PRF, PM ou Polícia Civil).'
          : rf.type === 'fiscalizacao'
          ? 'Posto de fiscalização, balança ou controle viário cadastrado no OpenStreetMap.'
          : '';
      marker.bindPopup(`
        <div style="min-width:185px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:${m.accent};">${m.label}</div>
          <div style="font-weight:600;margin-top:2px;">${escapeHtml(rf.name)}</div>
          <div style="opacity:0.8;margin-top:2px;">Distância: <strong data-dist-lat="${rf.lat}" data-dist-lng="${rf.lng}">—</strong></div>
          ${rf.maxSpeedKmh ? `<div style="margin-top:3px;">Velocidade sugerida: <strong>${rf.maxSpeedKmh} km/h</strong></div>` : ''}
          ${hint ? `<div style="font-size:11px;margin-top:4px;padding:4px 6px;background:rgba(148,163,184,0.16);border-radius:6px;">${hint}</div>` : ''}
          <div style="font-size:11px;opacity:0.7;margin-top:3px;">Fonte: ${escapeHtml(rf.source)}</div>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [
    roadFeatures,
    layers.police,
    layers.enforcement,
    layers.roadFeatures,
    vZoom,
    culledBounds.south,
    culledBounds.west,
    culledBounds.north,
    culledBounds.east,
  ]);

  // Incidents (blitz, acidentes, buracos, objetos, interdições, lentidão — culled, lazy distance on popupopen)
  useEffect(() => {
    const layer = incidentsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!layers.incidents) return;

    let count = 0;
    const MAX_INCIDENTS = 50;
    for (const inc of incidents) {
      if (count >= MAX_INCIDENTS) break;
      if (!inBounds(inc.lat, inc.lng, culledBounds)) continue;
      count += 1;

      const accent = INCIDENT_ACCENT[inc.category];
      const isBlitz = inc.category === 'blitz';
      const w = isBlitz ? 32 : 30;
      const h = isBlitz ? 34 : 30;
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;">${getIncidentIconSvg(
          inc.category,
          w
        )}</div>`,
        iconSize: [w, h],
        iconAnchor: [w / 2, h / 2],
      });
      const marker = L.marker([inc.lat, inc.lng], {
        icon,
        zIndexOffset: isBlitz ? 410 : 380,
      });
      marker.bindPopup(`
        <div style="min-width:215px;font-size:12px;line-height:1.4;">
          <div style="font-weight:700;color:${accent};">${escapeHtml(estimateIncidentCategoryLabel(inc.category))}</div>
          <div style="font-weight:600;margin-top:2px;">${escapeHtml(inc.title)}</div>
          ${inc.description ? `<div style="opacity:0.85;margin-top:2px;">${escapeHtml(inc.description)}</div>` : ''}
          <div style="margin-top:5px;opacity:0.82;">
            ${escapeHtml(inc.roadName)} · ${escapeHtml(inc.direction)} · <strong data-dist-lat="${inc.lat}" data-dist-lng="${inc.lng}">—</strong>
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
  }, [incidents, layers.incidents, culledBounds.south, culledBounds.west, culledBounds.north, culledBounds.east]);

  // Nearby places (culled to viewport, lazy distance on popupopen)
  useEffect(() => {
    const layer = nearbyLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    let count = 0;
    const MAX_NEARBY = 40;
    for (const place of nearbyPlaces) {
      if (count >= MAX_NEARBY) break;
      if (!inBounds(place.lat, place.lng, culledBounds)) continue;
      count += 1;

      const cat: NearbyCategory =
        place.category && place.category in NEARBY_STYLE
          ? (place.category as NearbyCategory)
          : 'referencia';
      const style = NEARBY_STYLE[cat];
      const icon = L.divIcon({
        className: 'rotalivre-marker',
        html: `<div style="width:24px;height:24px;border-radius:9999px;background:${style.bg};color:#FFFFFF;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;">${style.glyph}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      const marker = L.marker([place.lat, place.lng], { icon });
      marker.bindPopup(`
        <div style="min-width:190px;font-size:12px;line-height:1.4;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:${style.bg};">${escapeHtml(style.label)}</div>
          <div style="font-weight:700;margin-top:2px;">${escapeHtml(place.name)}</div>
          <div style="opacity:0.8;margin-top:1px;">${escapeHtml(place.subtitle)}</div>
          <div style="opacity:0.75;margin-top:3px;font-variant-numeric:tabular-nums;">Distância: <strong data-dist-lat="${place.lat}" data-dist-lng="${place.lng}">—</strong></div>
          <button data-nav-place-id="${escapeHtml(place.id)}" style="margin-top:8px;width:100%;padding:7px 10px;border-radius:8px;border:none;background:#2563EB;color:#fff;font-size:11px;font-weight:700;cursor:pointer;">
            Ir para cá
          </button>
        </div>
      `);
      marker.addTo(layer);
    }
  }, [nearbyPlaces, culledBounds.south, culledBounds.west, culledBounds.north, culledBounds.east]);

  // Origin & Destination pins
  useEffect(() => {
    const layer = pinsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const renderer = canvasRendererRef.current ?? undefined;

    if (origin) {
      L.circleMarker([origin.lat, origin.lng], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#0F172A',
        fillOpacity: 1,
        renderer,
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

    // Subtle GPS accuracy halo — hide oversized circles when zoomed out or >350m
    const showHalo = vZoom >= 12 && (driverAccuracyM === null || driverAccuracyM <= 350);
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
          renderer: canvasRendererRef.current ?? undefined,
        }).addTo(map);
      } else {
        accuracyCircleRef.current.setLatLng([driverLocation.lat, driverLocation.lng]);
        accuracyCircleRef.current.setRadius(radiusM);
      }
    } else if (accuracyCircleRef.current) {
      map.removeLayer(accuracyCircleRef.current);
      accuracyCircleRef.current = null;
    }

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
  }, [driverLocation.lat, driverLocation.lng, driverHeading, driverAccuracyM, hasGpsFix, vehicleType, vZoom]);

  // Smooth follow pan decoupled from zoom so pinch-zooming never fights the GPS marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasGpsFix || !followDriverRef.current || isUserZoomingRef.current) return;
    const prev = lastPanPosRef.current;
    if (prev && haversineDistanceM(prev, driverLocation) < 4) return;
    lastPanPosRef.current = driverLocation;
    map.panTo([driverLocation.lat, driverLocation.lng], { animate: true, duration: 0.35 });
  }, [driverLocation.lat, driverLocation.lng, hasGpsFix, followDriver]);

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

export const NavigationMap = memo(NavigationMapInner);
