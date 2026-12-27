import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Briefcase,
  Building2,
  Car,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  Flag,
  Fuel,
  History,
  Home,
  Info,
  Layers,
  LogIn,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  Moon,
  Navigation,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Route as RouteIcon,
  Search,
  ShieldAlert,
  Sun,
  ThumbsUp,
  Trash2,
  User as UserIcon,
  VolumeX,
  Check,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { NavigationMap } from './components/NavigationMap';
import { NavigationHUD } from './components/NavigationHUD';
import { ReportModal } from './components/ReportModal';
import { OfflinePanel } from './components/OfflinePanel';
import { AICopilotPanel, type CopilotMessage } from './components/AICopilotPanel';
import { LoginScreen } from './components/LoginScreen';
import {
  auth,
  clearTripsCloud,
  deleteFavoriteCloud,
  ensureAndLoadDriverCloudData,
  saveFavoriteCloud,
  saveTripCloud,
  syncDriverPreferencesCloud,
  testConnection,
} from './lib/firebase';
import {
  ALL_SEED_POIS,
  CITY_BOUNDARIES,
  CURATED_OFFLINE_REGIONS,
  RISK_AREAS,
  SEED_CAMERAS,
  SEED_SIGNALS,
} from './data/brazilRegions';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useHandsFreeCopilot } from './hooks/useHandsFreeCopilot';
import {
  computeOfflineGraphRoute,
  detectCity,
  detectRiskAreasAtPoint,
  distanceToPolylineM,
  enrichRouteMetadata,
  estimateIncidentCategoryLabel,
  findNearestRoadNameOffline,
  formatDistance,
  formatDuration,
  formatTimeClock,
  haversineDistanceM,
  interpolateAlongPolyline,
  isIncidentExpired,
  relativeMinutesAgo,
} from './lib/geo';
import {
  clearTileCache,
  deleteOfflineRegion,
  downloadTilesForBounds,
  downloadTilesForRoute,
  findMatchingSavedRoute,
  getAllOfflineRegions,
  getAllSavedRoutes,
  getCachedSnapshot,
  getPendingReports,
  getStorageEstimateMb,
  pruneAutoCacheRegions,
  queuePendingReport,
  removePendingReport,
  saveCachedSnapshot,
  saveOfflineRegion,
  saveOfflineRoute,
} from './lib/offlineDb';
import { voiceNav } from './lib/voice';
import { backgroundAudio } from './lib/backgroundAudio';
import { alertAudio, showLocalNotification } from './lib/alertAudio';
import { runOfflineCopilot } from './lib/offlineAI';
import {
  analyzeAccidentRisksOffline,
  bearingBetweenDeg,
  buildOfflineAccidentBriefing,
} from './lib/accidentAI';
import { apiFetch } from './lib/api';
import type { MapStyleId } from './lib/mapTiles';
import { VEHICLE_OPTIONS, getVehicleDataUri } from './lib/vehicleIcons';
import {
  getEnforcementSvg,
  getIncidentIconSvg,
  getPolicePostSvg,
  getRoadFeatureSvg,
  getSpeedCameraSvg,
  getTrafficBadgeSvg,
  getTrafficSignalSvg,
  svgToDataUri,
} from './lib/mapIcons';
import type {
  AccidentRiskAssessment,
  ActiveTab,
  BrazilianMunicipality,
  CityBoundary,
  CityTransitionEvent,
  DriverFavorites,
  FuelSettings,
  GpsStatus,
  IncidentCategory,
  IncidentReport,
  LatLng,
  LayerVisibility,
  LiveAlertScanResult,
  MapLabelItem,
  NavigationSettings,
  NearbyCategory,
  OfflineRegionPack,
  RiskArea,
  RoadFeature,
  RouteOption,
  SavedPlace,
  SearchPlace,
  SpeedCamera,
  StreetLocationInfo,
  TrafficSegment,
  TrafficSignal,
  TripHistoryItem,
  VehicleIconType,
} from './types/navigation';

const BRAZIL_CENTER: LatLng = { lat: -14.235, lng: -51.9253 };
const SETTINGS_KEY = 'rotalivre_settings_v1';
const NEARBY_CACHE_KEY = 'rotalivre_nearby_cache_v1';
const LAST_GPS_KEY = 'rotalivre_last_gps_v1';
const FAVORITES_KEY = 'rotalivre_driver_favorites_v1';
const RECENT_PLACES_KEY = 'rotalivre_recent_places_v1';
const FUEL_SETTINGS_KEY = 'rotalivre_fuel_settings_v1';
const TRIP_HISTORY_KEY = 'rotalivre_trip_history_v1';
const LIVE_SCAN_CACHE_KEY = 'rotalivre_live_scan_v1';
const ROAD_FEATURES_CACHE_KEY = 'rotalivre_road_features_v1';
const VEHICLE_TYPE_KEY = 'rotalivre_vehicle_type_v1';
const MAP_STYLE_KEY = 'rotalivre_map_style_v1';
const MAP_LABELS_CACHE_KEY = 'rotalivre_map_labels_v1';
const GUEST_MODE_KEY = 'rotalivre_guest_mode_v1';
const SEARCH_CACHE_KEY = 'rotalivre_search_cache_v1';

interface StoredGpsFix {
  lat: number;
  lng: number;
  accuracyM?: number | null;
  roadName?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  updatedAt: string;
}

const DEFAULT_FUEL_SETTINGS: FuelSettings = {
  kmPerLiter: 11.5,
  pricePerLiter: 6.19,
};

const NEARBY_CATEGORIES: Array<{ id: NearbyCategory; label: string }> = [
  { id: 'bar', label: 'Bares' },
  { id: 'mercado', label: 'Mercados' },
  { id: 'posto', label: 'Postos' },
  { id: 'farmacia', label: 'Farmácias' },
  { id: 'restaurante', label: 'Restaurantes' },
  { id: 'hospital', label: 'Hospitais' },
  { id: 'referencia', label: 'Referências' },
];

const DEFAULT_SETTINGS: NavigationSettings = {
  voiceEnabled: true,
  copilotActive: true,
  alwaysListen: true,
  speakOnlyWhenCalled: true,
  soundAlertsEnabled: true,
  localNotificationsEnabled: false,
  cameraAlertDistanceM: 400,
  announceTrafficSignals: false,
  announceCities: true,
  announceRiskAreas: true,
  avoidRiskAreas: true,
  simulateOffline: false,
  darkMode: false,
  speechRate: 1.05,
};

function loadSettings(): NavigationSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadCachedNearby(): SearchPlace[] {
  try {
    const raw = localStorage.getItem(NEARBY_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLastGps(): StoredGpsFix | null {
  try {
    const raw = localStorage.getItem(LAST_GPS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.lat === 'number' && typeof parsed?.lng === 'number') {
      return parsed as StoredGpsFix;
    }
    return null;
  } catch {
    return null;
  }
}

function saveLastGps(fix: StoredGpsFix) {
  try {
    localStorage.setItem(LAST_GPS_KEY, JSON.stringify(fix));
  } catch {
    // Ignore quota errors
  }
}

function loadFavorites(): DriverFavorites {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return { casa: null, trabalho: null };
    const parsed = JSON.parse(raw);
    return {
      casa: parsed?.casa && typeof parsed.casa.lat === 'number' ? parsed.casa : null,
      trabalho: parsed?.trabalho && typeof parsed.trabalho.lat === 'number' ? parsed.trabalho : null,
    };
  } catch {
    return { casa: null, trabalho: null };
  }
}

function loadRecentPlaces(): SavedPlace[] {
  try {
    const raw = localStorage.getItem(RECENT_PLACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function loadFuelSettings(): FuelSettings {
  try {
    const raw = localStorage.getItem(FUEL_SETTINGS_KEY);
    if (!raw) return DEFAULT_FUEL_SETTINGS;
    const parsed = JSON.parse(raw);
    const kmPerLiter = Number(parsed?.kmPerLiter);
    const pricePerLiter = Number(parsed?.pricePerLiter);
    return {
      kmPerLiter: Number.isFinite(kmPerLiter) && kmPerLiter > 0 ? kmPerLiter : DEFAULT_FUEL_SETTINGS.kmPerLiter,
      pricePerLiter: Number.isFinite(pricePerLiter) && pricePerLiter > 0 ? pricePerLiter : DEFAULT_FUEL_SETTINGS.pricePerLiter,
    };
  } catch {
    return DEFAULT_FUEL_SETTINGS;
  }
}

function loadTripHistory(): TripHistoryItem[] {
  try {
    const raw = localStorage.getItem(TRIP_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch {
    return [];
  }
}

function loadCachedLiveScan(): LiveAlertScanResult | null {
  try {
    const raw = localStorage.getItem(LIVE_SCAN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.summary === 'string' && typeof parsed.city === 'string') {
      return parsed as LiveAlertScanResult;
    }
    return null;
  } catch {
    return null;
  }
}

function estimateFuelCostBrl(distanceM: number, fuel: FuelSettings): number {
  const liters = distanceM / 1000 / Math.max(1, fuel.kmPerLiter);
  return liters * Math.max(0.1, fuel.pricePerLiter);
}

function formatBrl(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function App() {
  const isBrowserOnline = useOnlineStatus();
  const [settings, setSettings] = useState<NavigationSettings>(loadSettings);
  const isEffectivelyOffline = !isBrowserOnline || settings.simulateOffline;
  const initialGps = useMemo(() => loadLastGps(), []);
  const initialCoords: LatLng = initialGps
    ? { lat: initialGps.lat, lng: initialGps.lng }
    : BRAZIL_CENTER;

  const [activeTab, setActiveTab] = useState<ActiveTab>('explorar');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Firebase Auth state (login screen gate + optional local/offline guest mode)
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [guestMode, setGuestMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const cloudHydratedUidRef = useRef<string | null>(null);
  const skipNextPrefSyncRef = useRef(false);

  // Map & real-time GPS position state
  const [mapCenter, setMapCenter] = useState<LatLng>(initialCoords);
  const [mapZoom, setMapZoom] = useState(initialGps ? 15 : 5);
  const mapBoundsRef = useRef({
    south: initialCoords.lat - (initialGps ? 0.08 : 12),
    west: initialCoords.lng - (initialGps ? 0.08 : 15),
    north: initialCoords.lat + (initialGps ? 0.08 : 12),
    east: initialCoords.lng + (initialGps ? 0.08 : 15),
  });
  const [driverLocation, setDriverLocation] = useState<LatLng>(initialCoords);
  const [driverHeading, setDriverHeading] = useState(0);
  const [driverSpeedKmh, setDriverSpeedKmh] = useState(0);
  const [driverAccuracyM, setDriverAccuracyM] = useState<number | null>(initialGps?.accuracyM ?? null);
  const [hasGpsFix, setHasGpsFix] = useState<boolean>(Boolean(initialGps));
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>(
    initialGps ? 'last-known' : 'searching'
  );
  const [followDriver, setFollowDriver] = useState<boolean>(Boolean(initialGps));
  const [flyToTarget, setFlyToTarget] = useState<{ lat: number; lng: number; zoom?: number; ts: number } | null>(null);
  const [fitBoundsTarget, setFitBoundsTarget] = useState<{ bounds: [number, number][]; ts: number } | null>(null);

  // Data layers
  const [layers, setLayers] = useState<LayerVisibility>({
    traffic: true,
    cameras: true,
    signals: true,
    police: true,
    enforcement: true,
    roadFeatures: true,
    incidents: true,
    riskAreas: true,
    cityBorders: true,
  });
  const [traffic, setTraffic] = useState<TrafficSegment[]>([]);
  const [trafficUpdatedAt, setTrafficUpdatedAt] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<IncidentReport[]>([]);
  const [incidentsUpdatedAt, setIncidentsUpdatedAt] = useState<string | null>(null);
  const [cameras, setCameras] = useState<SpeedCamera[]>(SEED_CAMERAS);
  const [signals, setSignals] = useState<TrafficSignal[]>(SEED_SIGNALS);
  const [roadFeatures, setRoadFeatures] = useState<RoadFeature[]>(() => {
    try {
      const raw = localStorage.getItem(ROAD_FEATURES_CACHE_KEY);
      return raw ? (JSON.parse(raw) as RoadFeature[]) : [];
    } catch {
      return [];
    }
  });
  const [riskAreas, setRiskAreas] = useState<RiskArea[]>(RISK_AREAS);
  const [cities, setCities] = useState<CityBoundary[]>(CITY_BOUNDARIES);

  // Offline packs & sync queue
  const [availableRegions] = useState<OfflineRegionPack[]>(CURATED_OFFLINE_REGIONS);
  const [downloadedRegions, setDownloadedRegions] = useState<OfflineRegionPack[]>([]);
  const [downloadingRegionId, setDownloadingRegionId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{ done: number; total: number } | null>(null);
  const [storageStats, setStorageStats] = useState({ usedMb: 0, tileCount: 0 });
  const [savedRoutesCount, setSavedRoutesCount] = useState(0);
  const [pendingReports, setPendingReports] = useState<IncidentReport[]>([]);
  const autoCachedCellsRef = useRef<Set<string>>(new Set());
  const [cachedSearchPlaces, setCachedSearchPlaces] = useState<SearchPlace[]>(() => {
    try {
      const raw = localStorage.getItem(SEARCH_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as SearchPlace[]) : [];
    } catch {
      return [];
    }
  });

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchPlace[]>(ALL_SEED_POIS.slice(0, 6));
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchSource, setSearchSource] = useState<string>('local');

  // Routing & Navigation state
  const [origin, setOrigin] = useState<LatLng | null>(initialGps ? initialCoords : null);
  const [originLabel, setOriginLabel] = useState(
    initialGps
      ? initialGps.roadName
        ? `Última posição (${initialGps.roadName})`
        : 'Última localização salva'
      : 'Aguardando sinal GPS...'
  );
  const [destination, setDestination] = useState<LatLng | null>(null);
  const [destinationLabel, setDestinationLabel] = useState('');
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [calculatingRoute, setCalculatingRoute] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  // Driver essentials (persisted in localStorage)
  const [favorites, setFavorites] = useState<DriverFavorites>(loadFavorites);
  const [recentPlaces, setRecentPlaces] = useState<SavedPlace[]>(loadRecentPlaces);
  const [fuelSettings, setFuelSettings] = useState<FuelSettings>(loadFuelSettings);
  const [tripHistory, setTripHistory] = useState<TripHistoryItem[]>(loadTripHistory);
  const [showFuelEditor, setShowFuelEditor] = useState(false);

  const [isNavigating, setIsNavigating] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [liveTracking, setLiveTracking] = useState(false);
  const simProgressRef = useRef(0);
  const gpsWatchIdRef = useRef<number | null>(null);
  const liveTrackWatchIdRef = useRef<number | null>(null);
  const initialAutoFlyDoneRef = useRef(false);
  const isNavigatingRef = useRef(false);
  const hasGpsFixRef = useRef<boolean>(Boolean(initialGps));
  const offRouteCountRef = useRef(0);

  // Live street name & nearby POIs + all-Brazil IBGE cities
  const [currentStreet, setCurrentStreet] = useState<StreetLocationInfo | null>(
    initialGps?.roadName
      ? {
          roadName: initialGps.roadName,
          neighborhood: initialGps.neighborhood ?? '',
          city: initialGps.city ?? '',
          state: initialGps.state ?? '',
          source: 'nominatim-live',
          updatedAt: initialGps.updatedAt,
        }
      : null
  );
  const lastReversePosRef = useRef<LatLng | null>(null);
  const [nearbyCategory, setNearbyCategory] = useState<NearbyCategory | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<SearchPlace[]>(loadCachedNearby);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [citySearchQuery, setCitySearchQuery] = useState('');
  const [ibgeCities, setIbgeCities] = useState<BrazilianMunicipality[]>([]);
  const [ibgeTotalCount, setIbgeTotalCount] = useState<number>(0);
  const [ibgeLoading, setIbgeLoading] = useState(false);
  const [searchCityMatches, setSearchCityMatches] = useState<BrazilianMunicipality[]>([]);
  const [routingCityKey, setRoutingCityKey] = useState<string | null>(null);

  // City transition & live alerts
  const [currentCity, setCurrentCity] = useState<string | null>(initialGps?.city ?? null);
  const prevCityRef = useRef<string | null>(initialGps?.city ?? null);
  const [cityTransition, setCityTransition] = useState<CityTransitionEvent | null>(null);
  const [activeRiskArea, setActiveRiskArea] = useState<RiskArea | null>(null);
  const [nearbyCamera, setNearbyCamera] = useState<{ camera: SpeedCamera; distanceM: number } | null>(null);
  const [nearbyIncident, setNearbyIncident] = useState<{ incident: IncidentReport; distanceM: number } | null>(null);
  const [activeAccidentRisk, setActiveAccidentRisk] = useState<AccidentRiskAssessment | null>(null);
  const [liveScanResult, setLiveScanResult] = useState<LiveAlertScanResult | null>(loadCachedLiveScan);
  const [liveScanLoading, setLiveScanLoading] = useState(false);
  const [liveScanError, setLiveScanError] = useState<string | null>(null);
  const lastAutoScanCityRef = useRef<string | null>(null);
  const [activeSpeedLimit, setActiveSpeedLimit] = useState<{ value: number | null; source: string | null }>({
    value: null,
    source: null,
  });

  // UI feedback
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportLocation, setReportLocation] = useState<LatLng>(initialCoords);
  const [toast, setToast] = useState<string | null>(null);
  const [mapClickMode, setMapClickMode] = useState<'none' | 'destination' | 'report'>('none');
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [showLegendMenu, setShowLegendMenu] = useState(false);
  const [showVehicleMenu, setShowVehicleMenu] = useState(false);
  const [vehicleType, setVehicleType] = useState<VehicleIconType>(() => {
    try {
      const saved = localStorage.getItem(VEHICLE_TYPE_KEY);
      if (saved === 'carro' || saved === 'moto' || saved === 'taxi' || saved === 'suv') {
        return saved;
      }
    } catch {
      // Ignore
    }
    return 'carro';
  });
  const [mapStyle, setMapStyle] = useState<MapStyleId>(() => {
    try {
      const saved = localStorage.getItem(MAP_STYLE_KEY);
      if (saved === 'detalhado' || saved === 'voyager' || saved === 'noturno') return saved;
    } catch {
      // Ignore
    }
    return 'voyager';
  });
  const [mapLabels, setMapLabels] = useState<MapLabelItem[]>(() => {
    try {
      const raw = localStorage.getItem(MAP_LABELS_CACHE_KEY);
      return raw ? (JSON.parse(raw) as MapLabelItem[]) : [];
    } catch {
      return [];
    }
  });
  const prevRealGpsRef = useRef<LatLng | null>(null);
  const [alertFilter, setAlertFilter] = useState<'todos' | IncidentCategory>('todos');
  const [copilotThinking, setCopilotThinking] = useState(false);
  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome-ia',
      role: 'assistant',
      text: 'Olá! Sou o Copiloto IA RotaLivre. Sou independente: assim que você iniciar uma rota eu ajudo automaticamente, e você pode clicar em "Parar IA" ou "Iniciar IA" quando quiser. Funciono 100% offline para ruas, radares, limites, alertas, bares, mercados e cidades.',
      engine: 'offline-local',
      timestamp: formatTimeClock(new Date().toISOString()),
    },
  ]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const handleSelectVehicle = useCallback((type: VehicleIconType) => {
    setVehicleType(type);
    setShowVehicleMenu(false);
    try {
      localStorage.setItem(VEHICLE_TYPE_KEY, type);
    } catch {
      // Ignore
    }
    const label = VEHICLE_OPTIONS.find((v) => v.id === type)?.label ?? 'Veículo';
    showToast(`Ícone atualizado: ${label}.`);
  }, [showToast]);

  // Sync refs for async GPS callbacks
  useEffect(() => {
    isNavigatingRef.current = isNavigating;
  }, [isNavigating]);

  useEffect(() => {
    hasGpsFixRef.current = hasGpsFix;
  }, [hasGpsFix]);

  // Firebase startup connection test & Auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user) {
        setGuestMode(false);
        try {
          localStorage.removeItem(GUEST_MODE_KEY);
        } catch {
          // Ignore
        }
      } else {
        cloudHydratedUidRef.current = null;
      }
    });
    return unsub;
  }, []);

  // Load driver cloud profile, favorites & trip history once on login
  useEffect(() => {
    if (!authReady || !authUser) return;
    if (cloudHydratedUidRef.current === authUser.uid) return;
    cloudHydratedUidRef.current = authUser.uid;
    let cancelled = false;
    ensureAndLoadDriverCloudData(authUser, { vehicleType, fuelSettings })
      .then((cloud) => {
        if (cancelled) return;
        skipNextPrefSyncRef.current = true;
        if (cloud.vehicleType) {
          setVehicleType(cloud.vehicleType);
        }
        if (cloud.fuelSettings) {
          setFuelSettings(cloud.fuelSettings);
        }
        if (cloud.favorites.casa || cloud.favorites.trabalho) {
          setFavorites((prev) => ({
            casa: cloud.favorites.casa ?? prev.casa,
            trabalho: cloud.favorites.trabalho ?? prev.trabalho,
          }));
        }
        if (cloud.trips.length > 0) {
          setTripHistory((prev) => {
            const byId = new Map<string, TripHistoryItem>();
            for (const t of cloud.trips) byId.set(t.id, t);
            for (const t of prev) if (!byId.has(t.id)) byId.set(t.id, t);
            return Array.from(byId.values())
              .sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1))
              .slice(0, 30);
          });
        }
      })
      .catch(() => {
        // Error already logged cleanly via handleFirestoreError
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, authUser?.uid]);

  // Debounced sync of vehicle & fuel preferences when signed in
  useEffect(() => {
    if (!authUser || cloudHydratedUidRef.current !== authUser.uid) return;
    if (skipNextPrefSyncRef.current) {
      skipNextPrefSyncRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      syncDriverPreferencesCloud(authUser, vehicleType, fuelSettings).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [authUser, vehicleType, fuelSettings.kmPerLiter, fuelSettings.pricePerLiter]);

  const handleSkipToLocal = useCallback(() => {
    setGuestMode(true);
    try {
      localStorage.setItem(GUEST_MODE_KEY, 'true');
    } catch {
      // Ignore
    }
  }, []);

  const handleOpenLogin = useCallback(() => {
    setGuestMode(false);
    try {
      localStorage.removeItem(GUEST_MODE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      setGuestMode(false);
      try {
        localStorage.removeItem(GUEST_MODE_KEY);
      } catch {
        // Ignore
      }
      showToast('Você saiu da sua conta.');
    } catch {
      showToast('Não foi possível sair agora. Tente novamente.');
    }
  }, [showToast]);

  // Persist driver essentials in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // ignore quota errors
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_PLACES_KEY, JSON.stringify(recentPlaces.slice(0, 8)));
    } catch {
      // ignore quota errors
    }
  }, [recentPlaces]);

  useEffect(() => {
    try {
      localStorage.setItem(FUEL_SETTINGS_KEY, JSON.stringify(fuelSettings));
    } catch {
      // ignore quota errors
    }
  }, [fuelSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(TRIP_HISTORY_KEY, JSON.stringify(tripHistory.slice(0, 30)));
    } catch {
      // ignore quota errors
    }
  }, [tripHistory]);

  // Persist last real web-grounded accident scan locally for offline AI briefing
  useEffect(() => {
    if (!liveScanResult) return;
    try {
      localStorage.setItem(LIVE_SCAN_CACHE_KEY, JSON.stringify(liveScanResult));
    } catch {
      // ignore quota errors
    }
  }, [liveScanResult]);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.darkMode);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    voiceNav.setConfig(settings.voiceEnabled, settings.speechRate);
    alertAudio.setEnabled(settings.soundAlertsEnabled);
  }, [settings]);

  const updateSettings = useCallback((partial: Partial<NavigationSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleSelectMapStyle = useCallback(
    (style: MapStyleId) => {
      setMapStyle(style);
      try {
        localStorage.setItem(MAP_STYLE_KEY, style);
      } catch {
        // Ignore
      }
      if (style === 'noturno' && !settings.darkMode) {
        updateSettings({ darkMode: true });
      } else if (style !== 'noturno' && settings.darkMode) {
        updateSettings({ darkMode: false });
      }
      const names: Record<MapStyleId, string> = {
        detalhado: 'Ruas detalhadas (cidades, bairros e avenidas)',
        voyager: 'CARTO Voyager (com rótulos)',
        noturno: 'Modo noturno',
      };
      showToast(`Mapa: ${names[style]}.`);
    },
    [settings.darkMode, updateSettings, showToast]
  );

  // Load offline DB on mount
  useEffect(() => {
    (async () => {
      const [regions, snapshot, pending, stats, savedRoutes] = await Promise.all([
        getAllOfflineRegions(),
        getCachedSnapshot(),
        getPendingReports(),
        getStorageEstimateMb(),
        getAllSavedRoutes(),
      ]);
      setDownloadedRegions(regions);
      setPendingReports(pending);
      setStorageStats(stats);
      setSavedRoutesCount(savedRoutes.length);

      if (snapshot) {
        if (snapshot.traffic?.length) {
          setTraffic(snapshot.traffic);
          setTrafficUpdatedAt(snapshot.trafficUpdatedAt);
        }
        if (snapshot.incidents?.length) {
          setIncidents(snapshot.incidents.filter((i) => !isIncidentExpired(i)));
          setIncidentsUpdatedAt(snapshot.incidentsUpdatedAt);
        }
        if (snapshot.riskAreas?.length) setRiskAreas(snapshot.riskAreas);
        if (snapshot.cities?.length) setCities(snapshot.cities);
        if (snapshot.cameras?.length) setCameras(snapshot.cameras);
        if (snapshot.signals?.length) setSignals(snapshot.signals);
      }
    })();
  }, []);

  // Merge offline regions' cameras/signals/cities into active datasets
  const mergedCameras = useMemo(() => {
    const map = new Map<string, SpeedCamera>();
    for (const c of cameras) map.set(c.id, c);
    for (const r of downloadedRegions) {
      for (const c of r.cameras) map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [cameras, downloadedRegions]);

  const mergedSignals = useMemo(() => {
    const map = new Map<string, TrafficSignal>();
    for (const s of signals) map.set(s.id, s);
    for (const r of downloadedRegions) {
      for (const s of r.signals) map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [signals, downloadedRegions]);

  const mergedRoadFeatures = useMemo(() => {
    const map = new Map<string, RoadFeature>();
    for (const rf of roadFeatures) map.set(rf.id, rf);
    for (const r of downloadedRegions) {
      if (Array.isArray(r.roadFeatures)) {
        for (const rf of r.roadFeatures) map.set(rf.id, rf);
      }
    }
    return Array.from(map.values());
  }, [roadFeatures, downloadedRegions]);

  const featureCounts = useMemo(() => {
    let police = 0;
    let enforcement = 0;
    let others = 0;
    for (const rf of mergedRoadFeatures) {
      if (rf.type === 'policia') police += 1;
      else if (rf.type === 'fiscalizacao') enforcement += 1;
      else others += 1;
    }
    return { police, enforcement, others };
  }, [mergedRoadFeatures]);

  const legendIcons = useMemo(
    () => ({
      trafficLight: svgToDataUri(getTrafficBadgeSvg('leve', 24)),
      trafficModerate: svgToDataUri(getTrafficBadgeSvg('moderado', 24)),
      trafficHeavy: svgToDataUri(getTrafficBadgeSvg('intenso', 24)),
      trafficStopped: svgToDataUri(getTrafficBadgeSvg('parado', 24)),
      blitz: svgToDataUri(getIncidentIconSvg('blitz', 26)),
      signal: svgToDataUri(getTrafficSignalSvg(18, 26)),
      camera: svgToDataUri(getSpeedCameraSvg(60, true, 26)),
      cameraGeneric: svgToDataUri(getSpeedCameraSvg(null, false, 26)),
      enforcement: svgToDataUri(getEnforcementSvg(26)),
      police: svgToDataUri(getPolicePostSvg(26)),
      accident: svgToDataUri(getIncidentIconSvg('acidente', 24)),
      pothole: svgToDataUri(getIncidentIconSvg('buraco', 24)),
      closure: svgToDataUri(getIncidentIconSvg('interdicao', 24)),
      toll: svgToDataUri(getRoadFeatureSvg('pedagio', 24)),
      bump: svgToDataUri(getRoadFeatureSvg('lombada', 24)),
      stop: svgToDataUri(getRoadFeatureSvg('pare', 24)),
    }),
    []
  );

  const mergedCities = useMemo(() => {
    const map = new Map<string, CityBoundary>();
    for (const c of cities) map.set(c.id, c);
    for (const r of downloadedRegions) {
      for (const c of r.cities) map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [cities, downloadedRegions]);

  const mergedLocalPois = useMemo(() => {
    const map = new Map<string, SearchPlace>();
    for (const r of downloadedRegions) {
      for (const p of r.pois) map.set(p.id, p);
    }
    for (const p of cachedSearchPlaces) {
      map.set(p.id, p);
    }
    for (const p of nearbyPlaces) {
      map.set(p.id, p);
    }
    // Always keep curated seed POIs searchable locally as baseline
    for (const p of ALL_SEED_POIS) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [downloadedRegions, cachedSearchPlaces, nearbyPlaces]);

  const activeIncidents = useMemo(() => {
    const combined = [...pendingReports, ...incidents];
    const seen = new Set<string>();
    return combined
      .filter((inc) => {
        if (seen.has(inc.id)) return false;
        seen.add(inc.id);
        return !isIncidentExpired(inc);
      })
      .sort((a, b) => haversineDistanceM(driverLocation, a) - haversineDistanceM(driverLocation, b));
  }, [incidents, pendingReports, driverLocation.lat.toFixed(3), driverLocation.lng.toFixed(3)]);

  // Keep latest live datasets in a ref so partial fetch failures never wipe the offline snapshot
  const liveDataRef = useRef({
    traffic,
    trafficUpdatedAt,
    incidents,
    incidentsUpdatedAt,
    riskAreas,
    cities,
    cameras,
    signals,
  });
  liveDataRef.current = {
    traffic,
    trafficUpdatedAt,
    incidents,
    incidentsUpdatedAt,
    riskAreas,
    cities,
    cameras,
    signals,
  };

  // Fetch live traffic, incidents, risk areas, cities & cameras when online
  const refreshLiveData = useCallback(async () => {
    if (isEffectivelyOffline) return;
    try {
      const [trafRes, incRes, riskRes, cityRes, csRes] = await Promise.all([
        apiFetch('/api/traffic'),
        apiFetch('/api/incidents'),
        apiFetch('/api/risk-areas'),
        apiFetch('/api/cities'),
        apiFetch('/api/cameras-signals'),
      ]);

      const snap = liveDataRef.current;
      let nextTraffic = snap.traffic;
      let nextTrafficAt = snap.trafficUpdatedAt;
      let nextIncidents = snap.incidents;
      let nextIncAt = snap.incidentsUpdatedAt;
      let nextRisk = snap.riskAreas;
      let nextCities = snap.cities;
      let nextCams = snap.cameras;
      let nextSigs = snap.signals;

      if (trafRes.ok) {
        const d = await trafRes.json();
        nextTraffic = d.segments ?? [];
        nextTrafficAt = d.updatedAt ?? new Date().toISOString();
        setTraffic(nextTraffic);
        setTrafficUpdatedAt(nextTrafficAt);
      }
      if (incRes.ok) {
        const d = await incRes.json();
        nextIncidents = (d.incidents ?? []).filter((i: IncidentReport) => !isIncidentExpired(i));
        nextIncAt = d.updatedAt ?? new Date().toISOString();
        setIncidents(nextIncidents);
        setIncidentsUpdatedAt(nextIncAt);
      }
      if (riskRes.ok) {
        const d = await riskRes.json();
        nextRisk = d.areas ?? RISK_AREAS;
        setRiskAreas(nextRisk);
      }
      if (cityRes.ok) {
        const d = await cityRes.json();
        nextCities = d.cities ?? CITY_BOUNDARIES;
        setCities(nextCities);
      }
      if (csRes.ok) {
        const d = await csRes.json();
        nextCams = d.cameras ?? SEED_CAMERAS;
        nextSigs = d.signals ?? SEED_SIGNALS;
        setCameras(nextCams);
        setSignals(nextSigs);
      }

      await saveCachedSnapshot({
        key: 'live-snapshot',
        traffic: nextTraffic,
        trafficUpdatedAt: nextTrafficAt,
        incidents: nextIncidents,
        incidentsUpdatedAt: nextIncAt,
        riskAreas: nextRisk,
        cities: nextCities,
        cameras: nextCams,
        signals: nextSigs,
      });
    } catch {
      // Keep cached data silently when server temporarily unreachable
    }
  }, [isEffectivelyOffline]);

  useEffect(() => {
    if (isEffectivelyOffline) return;
    refreshLiveData();
    const timer = window.setInterval(refreshLiveData, 45000);
    return () => window.clearInterval(timer);
  }, [isEffectivelyOffline, refreshLiveData]);

  // Auto-sync pending offline reports when returning online
  const syncPendingReports = useCallback(async () => {
    if (isEffectivelyOffline) return;
    const pending = await getPendingReports();
    if (!pending.length) return;
    let synced = 0;
    for (const r of pending) {
      try {
        const res = await apiFetch('/api/incidents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(r),
        });
        if (res.ok) {
          await removePendingReport(r.id);
          synced += 1;
        }
      } catch {
        break;
      }
    }
    const remaining = await getPendingReports();
    setPendingReports(remaining);
    if (synced > 0) {
      showToast(`${synced} relato(s) offline sincronizado(s)!`);
      refreshLiveData();
    }
  }, [isEffectivelyOffline, refreshLiveData, showToast]);

  useEffect(() => {
    if (!isEffectivelyOffline && pendingReports.length > 0) {
      syncPendingReports();
    }
  }, [isEffectivelyOffline]);

  // Auto-prune expired incidents every 30s
  useEffect(() => {
    const t = window.setInterval(() => {
      setIncidents((prev) => prev.filter((i) => !isIncidentExpired(i)));
    }, 30000);
    return () => window.clearInterval(t);
  }, []);

  // Fetch real OSM speed cameras, traffic signals & road features (lombadas, pare, pedágio, polícia, faixas)
  const lastOsmFetchRef = useRef(0);
  const lastOsmCenterRef = useRef<LatLng | null>(null);
  const fetchOsmFeaturesForBounds = useCallback(
    (bounds: { south: number; west: number; north: number; east: number }) => {
      apiFetch(
        `/api/osm/features?south=${bounds.south}&west=${bounds.west}&north=${bounds.north}&east=${bounds.east}`
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          if (Array.isArray(data.cameras) && data.cameras.length > 0) {
            setCameras((prev) => {
              const map = new Map(prev.map((x) => [x.id, x]));
              for (const cam of data.cameras) map.set(cam.id, cam);
              return Array.from(map.values());
            });
          }
          if (Array.isArray(data.signals) && data.signals.length > 0) {
            setSignals((prev) => {
              const map = new Map(prev.map((x) => [x.id, x]));
              for (const sig of data.signals) map.set(sig.id, sig);
              return Array.from(map.values());
            });
          }
          if (Array.isArray(data.roadFeatures) && data.roadFeatures.length > 0) {
            setRoadFeatures((prev) => {
              const map = new Map(prev.map((x) => [x.id, x]));
              for (const rf of data.roadFeatures) map.set(rf.id, rf);
              return Array.from(map.values()).slice(-600);
            });
          }
        })
        .catch(() => {});

      apiFetch(
        `/api/osm/labels?south=${bounds.south}&west=${bounds.west}&north=${bounds.north}&east=${bounds.east}`
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !Array.isArray(data.labels) || data.labels.length === 0) return;
          setMapLabels((prev) => {
            const map = new Map(prev.map((x) => [x.id, x]));
            for (const lbl of data.labels as MapLabelItem[]) map.set(lbl.id, lbl);
            return Array.from(map.values()).slice(-400);
          });
        })
        .catch(() => {});
    },
    []
  );

  // Persist road features & map labels asynchronously (debounced, outside React state updaters)
  useEffect(() => {
    if (roadFeatures.length === 0) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(ROAD_FEATURES_CACHE_KEY, JSON.stringify(roadFeatures.slice(-450)));
      } catch {
        // Storage full — ignore
      }
    }, 1200);
    return () => window.clearTimeout(t);
  }, [roadFeatures]);

  useEffect(() => {
    if (mapLabels.length === 0) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(MAP_LABELS_CACHE_KEY, JSON.stringify(mapLabels.slice(-300)));
      } catch {
        // Storage full — ignore
      }
    }, 1200);
    return () => window.clearTimeout(t);
  }, [mapLabels]);

  // Automatically load signals, radars, road features & city/neighborhood/highway labels around GPS
  const lastGpsOsmKeyRef = useRef<string>('');
  useEffect(() => {
    if (!hasGpsFix || isEffectivelyOffline) return;
    const key = `${driverLocation.lat.toFixed(2)},${driverLocation.lng.toFixed(2)}`;
    if (lastGpsOsmKeyRef.current === key) return;
    lastGpsOsmKeyRef.current = key;
    const d = 0.065; // ~7 km radius around driver
    fetchOsmFeaturesForBounds({
      south: driverLocation.lat - d,
      west: driverLocation.lng - d,
      north: driverLocation.lat + d,
      east: driverLocation.lng + d,
    });
  }, [hasGpsFix, driverLocation.lat, driverLocation.lng, isEffectivelyOffline, fetchOsmFeaturesForBounds]);

  // Automatic zero-download background offline caching around driver GPS (tiles + local OSM road graph)
  useEffect(() => {
    if (!hasGpsFix || isEffectivelyOffline) return;
    const cellLat = Math.round(driverLocation.lat / 0.04) * 0.04;
    const cellLng = Math.round(driverLocation.lng / 0.04) * 0.04;
    const cellKey = `${cellLat.toFixed(2)},${cellLng.toFixed(2)}`;
    if (autoCachedCellsRef.current.has(cellKey)) return;
    autoCachedCellsRef.current.add(cellKey);

    const timer = window.setTimeout(async () => {
      const halfSpan = 0.032; // ~3.5 km radius around current position
      const bounds = {
        south: driverLocation.lat - halfSpan,
        west: driverLocation.lng - halfSpan,
        north: driverLocation.lat + halfSpan,
        east: driverLocation.lng + halfSpan,
      };
      try {
        // 1. Silently cache map tiles around current position (zoom 12–14)
        const tilesCached = await downloadTilesForBounds(
          bounds,
          [12, 14],
          36,
          undefined,
          mapStyle
        );

        // 2. Silently cache real local street graph for zero-download offline routing & street names
        const res = await apiFetch(
          `/api/osm/region-pack?south=${bounds.south}&west=${bounds.west}&north=${bounds.north}&east=${bounds.east}`
        );
        if (res.ok) {
          const data = await res.json();
          const detected = detectCity(data.center ?? driverLocation, mergedCities);
          const autoPack: OfflineRegionPack = {
            id: `auto-${cellKey}`,
            name: detected ? `Cache automático · ${detected.name}` : `Cache automático (${cellKey})`,
            state: detected?.state ?? 'BR',
            description: 'Ruas e pontos salvos automaticamente enquanto você usa o app online.',
            bounds: data.bounds ?? bounds,
            center: data.center ?? { lat: driverLocation.lat, lng: driverLocation.lng },
            zoomRange: [12, 14],
            estimatedMb: Number((0.2 + tilesCached * 0.025).toFixed(1)),
            downloadedAt: new Date().toISOString(),
            tilesCached,
            source: 'auto-cache',
            nodes: data.nodes ?? [],
            edges: data.edges ?? [],
            pois: data.pois ?? [],
            cameras: data.cameras ?? [],
            signals: data.signals ?? [],
            roadFeatures: data.roadFeatures ?? [],
            cities: detected ? [detected] : [],
          };
          await saveOfflineRegion(autoPack);
          await pruneAutoCacheRegions(6);
          setDownloadedRegions(await getAllOfflineRegions());
        }
        setStorageStats(await getStorageEstimateMb());
      } catch {
        // Allow retry if the driver revisits this cell later
        autoCachedCellsRef.current.delete(cellKey);
      }
    }, 2800);

    return () => window.clearTimeout(timer);
  }, [hasGpsFix, driverLocation.lat, driverLocation.lng, isEffectivelyOffline, mapStyle, mergedCities]);

  const handleMapMove = useCallback(
    (
      c: LatLng,
      z: number,
      bounds: { south: number; west: number; north: number; east: number }
    ) => {
      setMapCenter(c);
      setMapZoom(z);
      mapBoundsRef.current = bounds;

      if (isEffectivelyOffline || z < 11) return;
      const jumpedFar = lastOsmCenterRef.current
        ? haversineDistanceM(lastOsmCenterRef.current, c) > 3500
        : true;
      if (!jumpedFar && Date.now() - lastOsmFetchRef.current < 15000) return;
      lastOsmFetchRef.current = Date.now();
      lastOsmCenterRef.current = c;

      fetchOsmFeaturesForBounds(bounds);
    },
    [isEffectivelyOffline, fetchOsmFeaturesForBounds]
  );

  // Search places + Brazilian cities simultaneously (accent-insensitive, instant local fallback!)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(mergedLocalPois.slice(0, 8));
      setSearchCityMatches([]);
      setSearchSource(isEffectivelyOffline ? 'offline-local' : 'local');
      return;
    }

    const norm = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const qNorm = norm(q);

    // Instant local Brazilian city suggestions (0ms, works even offline!)
    const localCityMatches: BrazilianMunicipality[] = CITY_BOUNDARIES.filter((c) =>
      norm(`${c.name} ${c.state}`).includes(qNorm)
    )
      .sort((a, b) => {
        const aScore = norm(a.name) === qNorm ? 0 : norm(a.name).startsWith(qNorm) ? 1 : 2;
        const bScore = norm(b.name) === qNorm ? 0 : norm(b.name).startsWith(qNorm) ? 1 : 2;
        return aScore - bScore || a.name.localeCompare(b.name, 'pt-BR');
      })
      .slice(0, 6)
      .map((c, idx) => ({ id: -1000 - idx, name: c.name, state: c.state, region: 'Brasil' }));
    setSearchCityMatches(localCityMatches);

    const localMatches = mergedLocalPois.filter((p) =>
      norm(`${p.name} ${p.subtitle} ${p.city}`).includes(qNorm)
    );

    if (isEffectivelyOffline) {
      setSearchResults(localMatches);
      setSearchSource('offline-local');
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const [searchRes, cityRes] = await Promise.allSettled([
          apiFetch(`/api/search?q=${encodeURIComponent(q)}`),
          apiFetch(`/api/ibge/municipalities?q=${encodeURIComponent(q)}`),
        ]);

        if (cityRes.status === 'fulfilled' && cityRes.value.ok) {
          const cityData = await cityRes.value.json();
          const remoteCities: BrazilianMunicipality[] = Array.isArray(cityData.municipalities)
            ? cityData.municipalities.slice(0, 6)
            : [];
          if (remoteCities.length > 0) {
            setSearchCityMatches(remoteCities);
          }
        }

        if (searchRes.status === 'fulfilled' && searchRes.value.ok) {
          const data = await searchRes.value.json();
          const fetched: SearchPlace[] = data.results ?? localMatches;
          setSearchResults(fetched);
          setSearchSource(data.source ?? 'nominatim');
          if (fetched.length > 0) {
            setCachedSearchPlaces((prev) => {
              const map = new Map<string, SearchPlace>();
              for (const p of fetched) map.set(p.id, p);
              for (const p of prev) if (!map.has(p.id)) map.set(p.id, p);
              const merged = Array.from(map.values()).slice(0, 60);
              try {
                localStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(merged));
              } catch {
                // Ignore quota errors
              }
              return merged;
            });
          }
        } else {
          setSearchResults(localMatches);
          setSearchSource('local');
        }
      } catch {
        setSearchResults(localMatches);
        setSearchSource('offline-local');
      } finally {
        setSearchLoading(false);
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [searchQuery, isEffectivelyOffline, mergedLocalPois]);

  // Persist fetched nearby places locally so they remain accessible offline
  useEffect(() => {
    try {
      localStorage.setItem(NEARBY_CACHE_KEY, JSON.stringify(nearbyPlaces.slice(0, 60)));
    } catch {
      // Ignore quota errors
    }
  }, [nearbyPlaces]);

  // Fetch ALL 5,570 Brazilian municipalities from IBGE API (with search filter)
  useEffect(() => {
    if (isEffectivelyOffline) return;
    const timer = window.setTimeout(async () => {
      setIbgeLoading(true);
      try {
        const res = await apiFetch(`/api/ibge/municipalities?q=${encodeURIComponent(citySearchQuery.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setIbgeCities(data.municipalities ?? []);
          if (typeof data.totalCount === 'number') setIbgeTotalCount(data.totalCount);
        }
      } catch {
        // Keep previous results silently
      } finally {
        setIbgeLoading(false);
      }
    }, citySearchQuery.trim() ? 260 : 50);
    return () => window.clearTimeout(timer);
  }, [citySearchQuery, isEffectivelyOffline]);

  // Live street name resolver & dynamic city-transition detection for ALL 5,571 Brazilian cities
  const announceCityTransition = useCallback(
    (newCity: string) => {
      if (!newCity) return;
      if (prevCityRef.current && newCity !== prevCityRef.current) {
        const exited = prevCityRef.current;
        const ev: CityTransitionEvent = {
          id: `${Date.now()}`,
          exitedCity: exited,
          enteredCity: newCity,
          timestamp: new Date().toISOString(),
        };
        setCityTransition(ev);
        if (settings.announceCities && (isNavigating || liveTracking) && settings.copilotActive && !settings.speakOnlyWhenCalled) {
          alertAudio.play('city', `city-${newCity}`, 25000);
          voiceNav.speak(
            `Saindo de ${exited}. Entrando em ${newCity}.`,
            `city-${newCity}`,
            25000,
            true
          );
          if (settings.localNotificationsEnabled) {
            showLocalNotification(
              'Mudança de município',
              `Saindo de ${exited} · Entrando em ${newCity}`,
              `city-${newCity}`
            );
          }
        }
        window.setTimeout(() => {
          setCityTransition((curr) => (curr?.id === ev.id ? null : curr));
        }, 6500);
      }
      prevCityRef.current = newCity;
    },
    [settings.announceCities, settings.copilotActive, settings.speakOnlyWhenCalled, settings.localNotificationsEnabled, isNavigating, liveTracking]
  );

  useEffect(() => {
    if (!hasGpsFix && !isSimulating) return;
    const prev = lastReversePosRef.current;
    const movedM = prev ? haversineDistanceM(prev, driverLocation) : Infinity;
    if (movedM < 25) return;

    // Immediately clear stale road name when jumping to another neighborhood/city
    if (movedM > 250) {
      setCurrentStreet((curr) =>
        curr ? { ...curr, roadName: 'Identificando via...', neighborhood: '' } : null
      );
    }

    const timer = window.setTimeout(async () => {
      lastReversePosRef.current = driverLocation;
      const cityMatch = detectCity(driverLocation, mergedCities);

      const applyOfflineFallback = () => {
        const pool = downloadedRegions.length > 0 ? downloadedRegions : availableRegions;
        const nearest = findNearestRoadNameOffline(driverLocation, pool, 400);
        if (nearest) {
          setCurrentStreet({
            roadName: nearest.roadName,
            neighborhood: '',
            city: cityMatch?.name ?? '',
            state: cityMatch?.state ?? '',
            source: 'offline-graph',
            updatedAt: new Date().toISOString(),
          });
          if (nearest.maxSpeedKmh && !nearbyCamera) {
            setActiveSpeedLimit({
              value: nearest.maxSpeedKmh,
              source: 'Grafo viário offline',
            });
          }
        } else if (cityMatch) {
          setCurrentStreet({
            roadName: `Região de ${cityMatch.name}`,
            neighborhood: '',
            city: cityMatch.name,
            state: cityMatch.state,
            source: 'city-polygon',
            updatedAt: new Date().toISOString(),
          });
        }
      };

      if (isEffectivelyOffline) {
        applyOfflineFallback();
        return;
      }

      try {
        const res = await apiFetch(`/api/reverse?lat=${driverLocation.lat}&lng=${driverLocation.lng}`);
        if (res.ok) {
          const data = await res.json();
          const resolvedCity = data.city || cityMatch?.name || '';
          const resolvedState = data.state || cityMatch?.state || '';
          const resolvedRoad = data.roadName || 'Via local';
          const resolvedNeighborhood = data.neighborhood || '';
          const updatedAt = data.updatedAt || new Date().toISOString();

          setCurrentStreet({
            roadName: resolvedRoad,
            neighborhood: resolvedNeighborhood,
            city: resolvedCity,
            state: resolvedState,
            source: 'nominatim-live',
            updatedAt,
          });

          if (resolvedCity) {
            setCurrentCity(resolvedCity);
            announceCityTransition(resolvedCity);
          }

          if (!isSimulating) {
            saveLastGps({
              lat: driverLocation.lat,
              lng: driverLocation.lng,
              accuracyM: driverAccuracyM,
              roadName: resolvedRoad,
              neighborhood: resolvedNeighborhood,
              city: resolvedCity,
              state: resolvedState,
              updatedAt,
            });
            if (!isNavigatingRef.current) {
              setOriginLabel(
                resolvedCity
                  ? `Minha localização (${resolvedRoad} · ${resolvedCity})`
                  : `Minha localização (${resolvedRoad})`
              );
            }
          }
          return;
        }
      } catch {
        // Fall through to offline road graph lookup
      }
      applyOfflineFallback();
    }, movedM > 250 ? 150 : 900);

    return () => window.clearTimeout(timer);
  }, [
    driverLocation.lat,
    driverLocation.lng,
    hasGpsFix,
    isSimulating,
    isEffectivelyOffline,
    downloadedRegions,
    availableRegions,
    mergedCities,
    driverAccuracyM,
    announceCityTransition,
  ]);

  // Real OpenStreetMap nearby search (bares, mercados, postos, farmácias, restaurantes, hospitais, referências)
  const handleFetchNearby = useCallback(
    async (category: NearbyCategory) => {
      setNearbyCategory(category);
      const labelObj = NEARBY_CATEGORIES.find((c) => c.id === category);
      const catLabel = labelObj?.label ?? category;

      if (isEffectivelyOffline) {
        const kw = category.toLowerCase();
        const localMatches = mergedLocalPois.filter((p) => {
          const hay = `${p.category} ${p.name} ${p.subtitle}`.toLowerCase();
          return p.category === category || hay.includes(kw);
        });
        setNearbyPlaces(localMatches);
        showToast(
          localMatches.length > 0
            ? `Offline: ${localMatches.length} ${catLabel.toLowerCase()} em cache.`
            : `Offline: baixe a região ou conecte-se para buscar ${catLabel.toLowerCase()}.`
        );
        return;
      }

      setNearbyLoading(true);
      try {
        const res = await apiFetch(
          `/api/nearby?lat=${driverLocation.lat}&lng=${driverLocation.lng}&category=${category}&radius=3000`
        );
        if (res.ok) {
          const data = await res.json();
          const normalized: SearchPlace[] = (data.places ?? []).map((p: SearchPlace) => ({
            ...p,
            category, // Store category key so map markers render correct icon & color
          }));
          setNearbyPlaces(normalized);
          if (normalized.length > 0) {
            const first = normalized[0];
            setFlyToTarget({ lat: first.lat, lng: first.lng, zoom: 14, ts: Date.now() });
            showToast(`${normalized.length} ${catLabel.toLowerCase()} encontrados e salvos para offline.`);
          } else {
            showToast(`Nenhum resultado de ${catLabel.toLowerCase()} em 3 km.`);
          }
        } else {
          showToast('Servidor OpenStreetMap ocupado. Tente novamente.');
        }
      } catch {
        showToast('Erro ao buscar locais próximos.');
      } finally {
        setNearbyLoading(false);
      }
    },
    [isEffectivelyOffline, driverLocation, mergedLocalPois, showToast]
  );

  const handleJumpToCity = useCallback(
    async (city: BrazilianMunicipality) => {
      if (isEffectivelyOffline) {
        showToast('Conecte-se à internet para ir até outra cidade fora do cache.');
        return;
      }
      try {
        const res = await apiFetch(
          `/api/geocode-city?name=${encodeURIComponent(city.name)}&state=${encodeURIComponent(city.state)}`
        );
        if (res.ok) {
          const data = await res.json();
          setFlyToTarget({ lat: data.lat, lng: data.lng, zoom: 12, ts: Date.now() });
          setFollowDriver(false);
          setOrigin({ lat: data.lat, lng: data.lng });
          setOriginLabel(`${city.name} - ${city.state}`);
          setCurrentCity(city.name);
          setMobileSheetOpen(false);
          showToast(`${city.name} - ${city.state}: abra a aba Offline para baixar esta área.`);
        } else {
          showToast(`Não foi possível localizar ${city.name}.`);
        }
      } catch {
        showToast('Falha ao localizar cidade.');
      }
    },
    [isEffectivelyOffline, showToast]
  );

  // Route directly to any Brazilian city without overwriting the driver's real GPS origin!
  const handleRouteToCity = useCallback(
    async (city: BrazilianMunicipality) => {
      const key = `${city.name}-${city.state}`;
      setRoutingCityKey(key);
      const norm = (s: string) =>
        s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      const localBoundary = CITY_BOUNDARIES.find(
        (c) => norm(c.name) === norm(city.name) && (!city.state || c.state.toUpperCase() === city.state.toUpperCase())
      );

      let targetPt: LatLng | null = localBoundary ? localBoundary.center : null;

      if (!isEffectivelyOffline) {
        try {
          const res = await apiFetch(
            `/api/geocode-city?name=${encodeURIComponent(city.name)}&state=${encodeURIComponent(city.state)}`
          );
          if (res.ok) {
            const data = await res.json();
            if (Number.isFinite(Number(data.lat)) && Number.isFinite(Number(data.lng))) {
              targetPt = { lat: Number(data.lat), lng: Number(data.lng) };
            }
          }
        } catch {
          // Fallback to localBoundary if available
        }
      }

      setRoutingCityKey(null);
      if (!targetPt) {
        showToast(
          isEffectivelyOffline
            ? `Conecte-se à internet para traçar rota até ${city.name}.`
            : `Não foi possível localizar ${city.name} - ${city.state}.`
        );
        return;
      }

      const label = `${city.name} - ${city.state}`;
      setDestination(targetPt);
      setDestinationLabel(label);
      setRecentPlaces((prev) => {
        const filtered = prev.filter((p) => haversineDistanceM(p, targetPt!) > 200);
        return [
          {
            name: label,
            subtitle: `Cidade · ${city.state}, Brasil`,
            lat: targetPt!.lat,
            lng: targetPt!.lng,
            city: city.name,
          },
          ...filtered,
        ].slice(0, 8);
      });
      setActiveTab('rota');
      setMobileSheetOpen(true);
      setFlyToTarget({ lat: targetPt.lat, lng: targetPt.lng, zoom: 11, ts: Date.now() });
      const startPt = hasGpsFix ? driverLocation : origin ?? driverLocation;
      await calculateRoute(startPt, targetPt);
    },
    [isEffectivelyOffline, showToast, hasGpsFix, driverLocation, origin]
  );

  // Calculate route (online OSRM or real offline A* road graph!)
  const calculateRoute = useCallback(
    async (fromPt: LatLng, toPt: LatLng, isRecalc = false): Promise<RouteOption | null> => {
      setRouteError(null);
      if (isRecalc) setRecalculating(true);
      else setCalculatingRoute(true);

      try {
        if (!isEffectivelyOffline) {
          try {
            const res = await apiFetch(
              `/api/route?from=${fromPt.lat},${fromPt.lng}&to=${toPt.lat},${toPt.lng}`
            );
            if (res.ok) {
              const data = await res.json();
              const enriched: RouteOption[] = (data.routes ?? []).map((r: RouteOption) =>
                enrichRouteMetadata(r, mergedCameras, mergedSignals, riskAreas, mergedCities)
              );
              if (enriched.length > 0) {
                setRoutes(enriched);
                setSelectedRouteId(enriched[0].id);
                if (!isRecalc) {
                  setFitBoundsTarget({ bounds: enriched[0].geometry, ts: Date.now() });
                }
                // Silently save route & corridor tiles so navigating offline works seamlessly!
                const routeId = `${fromPt.lat.toFixed(3)},${fromPt.lng.toFixed(3)}->${toPt.lat.toFixed(3)},${toPt.lng.toFixed(3)}`;
                saveOfflineRoute({
                  id: routeId,
                  origin: fromPt,
                  destination: toPt,
                  destinationLabel: destinationLabel || 'Destino recente',
                  routes: enriched,
                  savedAt: new Date().toISOString(),
                })
                  .then(() => getAllSavedRoutes())
                  .then((all) => setSavedRoutesCount(all.length))
                  .catch(() => {});
                downloadTilesForRoute(enriched[0].geometry, [13, 14], 52, mapStyle)
                  .then(() => getStorageEstimateMb())
                  .then((st) => setStorageStats(st))
                  .catch(() => {});
                return enriched[0];
              }
            }
          } catch {
            // Fall through to saved route cache & offline A* road graph
          }
        }

        // 1. Check automatically saved routes first (exact full-geometry OSRM route, zero download required!)
        const savedMatch = await findMatchingSavedRoute(fromPt, toPt, 1500);
        if (savedMatch && savedMatch.routes.length > 0) {
          const restored = savedMatch.routes.map((r) =>
            enrichRouteMetadata(r, mergedCameras, mergedSignals, riskAreas, mergedCities)
          );
          setRoutes(restored);
          setSelectedRouteId(restored[0].id);
          if (!isRecalc) {
            setFitBoundsTarget({ bounds: restored[0].geometry, ts: Date.now() });
          }
          if (isEffectivelyOffline) {
            showToast('Rota carregada automaticamente do cache offline.');
          }
          return restored[0];
        }

        // 2. REAL offline A* / Dijkstra calculation over downloaded + auto-cached + built-in road graphs
        const poolRegions = [...downloadedRegions, ...availableRegions];

        const allNodes = poolRegions.flatMap((r) => r.nodes);
        const allEdges = poolRegions.flatMap((r) => r.edges);
        const offlineRoute = computeOfflineGraphRoute(
          fromPt,
          toPt,
          allNodes,
          allEdges,
          settings.avoidRiskAreas,
          riskAreas,
          isEffectivelyOffline ? 'Rota offline (cache automático)' : 'Rota local (fallback)'
        );

        if (!offlineRoute) {
          setRouteError(
            'Esta área ainda não foi visitada online. Abra o app conectado por alguns segundos ou calcule a rota antes de sair de cobertura.'
          );
          return null;
        }

        const enriched = enrichRouteMetadata(
          offlineRoute,
          mergedCameras,
          mergedSignals,
          riskAreas,
          mergedCities
        );
        setRoutes([enriched]);
        setSelectedRouteId(enriched.id);
        if (!isRecalc) {
          setFitBoundsTarget({ bounds: enriched.geometry, ts: Date.now() });
        }
        return enriched;
      } finally {
        setCalculatingRoute(false);
        setRecalculating(false);
      }
    },
    [
      isEffectivelyOffline,
      downloadedRegions,
      availableRegions,
      mergedCameras,
      mergedSignals,
      riskAreas,
      mergedCities,
      settings.avoidRiskAreas,
      destinationLabel,
      mapStyle,
      showToast,
    ]
  );

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null,
    [routes, selectedRouteId]
  );

  // Real-time web-grounded accident & traffic scanner (Gemini + Google Search Grounding)
  const runLiveAccidentScan = useCallback(
    async (force = false, silent = false) => {
      const targetCity = currentStreet?.city || currentCity || '';
      const targetState = currentStreet?.state || '';
      if (!targetCity) {
        if (!silent) {
          showToast('Aguarde o GPS identificar sua cidade para buscar acidentes reais.');
        }
        return;
      }
      if (isEffectivelyOffline) {
        if (!silent) {
          const msg = buildOfflineAccidentBriefing({
            city: targetCity,
            driverLocation,
            incidents: activeIncidents,
            activeRoute: selectedRoute,
            isOffline: true,
          });
          showToast('Modo offline: analisando alertas salvos localmente.');
          if (settings.voiceEnabled && settings.copilotActive) {
            voiceNav.speak(msg, 'offline-accident-brief', 4000, true);
          }
        }
        return;
      }

      setLiveScanLoading(true);
      setLiveScanError(null);
      try {
        const res = await apiFetch('/api/alerts/live-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            city: targetCity,
            state: targetState,
            lat: driverLocation.lat,
            lng: driverLocation.lng,
            force,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const errMsg =
            data.error ||
            'Não foi possível consultar ocorrências públicas online agora.';
          setLiveScanError(errMsg);
          if (!silent) showToast(errMsg);
          return;
        }
        const scan = data as LiveAlertScanResult;
        setLiveScanResult(scan);
        if (Array.isArray(scan.incidents) && scan.incidents.length > 0) {
          setIncidents((prev) => {
            const byId = new Map(prev.map((x) => [x.id, x]));
            for (const inc of scan.incidents) byId.set(inc.id, inc);
            return Array.from(byId.values());
          });
          if (!silent) {
            showToast(`${scan.incidents.length} ocorrência(s) pública(s) encontrada(s) em ${targetCity}.`);
          }
          if (settings.voiceEnabled && settings.copilotActive && !silent) {
            const first = scan.incidents[0];
            voiceNav.speak(
              `Encontrei ${scan.incidents.length} alerta real em ${targetCity}. ${first.title}, na ${first.roadName}.`,
              'scan-found',
              5000,
              true
            );
          }
        } else if (!silent) {
          showToast(`Nenhum acidente recente encontrado em fontes públicas para ${targetCity}.`);
        }
      } catch {
        const msg = 'Sem resposta da busca online. O Monitor IA offline segue ativo.';
        setLiveScanError(msg);
        if (!silent) showToast(msg);
      } finally {
        setLiveScanLoading(false);
      }
    },
    [
      currentStreet?.city,
      currentStreet?.state,
      currentCity,
      driverLocation,
      isEffectivelyOffline,
      activeIncidents,
      selectedRoute,
      settings.voiceEnabled,
      settings.copilotActive,
      showToast,
    ]
  );

  // Auto-run silent live accident scan once per real city when GPS locks online
  useEffect(() => {
    const cityKey = (currentStreet?.city || currentCity || '').trim().toLowerCase();
    if (!hasGpsFix || isEffectivelyOffline || !cityKey) return;
    if (lastAutoScanCityRef.current === cityKey) return;
    lastAutoScanCityRef.current = cityKey;
    const t = window.setTimeout(() => {
      runLiveAccidentScan(false, true);
    }, 1800);
    return () => window.clearTimeout(t);
  }, [hasGpsFix, isEffectivelyOffline, currentStreet?.city, currentCity, runLiveAccidentScan]);

  // Fresh refs for driver monitoring so alerts & off-route recalc never read stale state
  const monitorRefs = useRef({
    mergedCities,
    mergedCameras,
    mergedSignals,
    riskAreas,
    activeIncidents,
    selectedRoute,
    destination,
    driverSpeedKmh,
    driverHeading,
    recalculating,
    currentStreet,
    calculateRoute,
    announceCityTransition,
    localNotificationsEnabled: settings.localNotificationsEnabled,
  });
  monitorRefs.current = {
    mergedCities,
    mergedCameras,
    mergedSignals,
    riskAreas,
    activeIncidents,
    selectedRoute,
    destination,
    driverSpeedKmh,
    driverHeading,
    recalculating,
    currentStreet,
    calculateRoute,
    announceCityTransition,
    localNotificationsEnabled: settings.localNotificationsEnabled,
  };

  // Monitor driver location for city entry/exit, cameras, hazards, risk areas & speed limit
  useEffect(() => {
    const m = monitorRefs.current;
    const cityObj = detectCity(driverLocation, m.mergedCities);
    const cityName = cityObj?.name ?? null;
    if (cityName) {
      setCurrentCity(cityName);
      m.announceCityTransition(cityName);
    } else if (m.currentStreet?.source !== 'nominatim-live') {
      setCurrentCity(null);
    }

    // Risk area check (works 100% offline from cached polygons!)
    const inRisks = detectRiskAreasAtPoint(driverLocation, m.riskAreas);
    const topRisk = inRisks[0] ?? null;
    setActiveRiskArea(topRisk);
    if (topRisk && (isNavigating || liveTracking) && settings.announceRiskAreas && settings.copilotActive) {
      if (!settings.speakOnlyWhenCalled) {
        alertAudio.play('risk', `risk-${topRisk.id}`, 90000);
        voiceNav.speak(
          `Atenção: você está entrando em área de atenção histórica, ${topRisk.name}.`,
          `risk-${topRisk.id}`,
          90000
        );
      }
      if (m.localNotificationsEnabled) {
        showLocalNotification(
          'Área de atenção histórica',
          `${topRisk.name} · Ref.: ${topRisk.referenceDate}`,
          `risk-${topRisk.id}`
        );
      }
    }

    // Nearest camera within advance alert distance (offline audio + voice + notification!)
    let closestCam: { camera: SpeedCamera; distanceM: number } | null = null;
    for (const cam of m.mergedCameras) {
      const d = haversineDistanceM(driverLocation, cam);
      if (d <= settings.cameraAlertDistanceM && (!closestCam || d < closestCam.distanceM)) {
        closestCam = { camera: cam, distanceM: d };
      }
    }
    setNearbyCamera(closestCam);
    if (closestCam) {
      if (closestCam.camera.reliableLimit && closestCam.camera.maxSpeedKmh) {
        setActiveSpeedLimit({
          value: closestCam.camera.maxSpeedKmh,
          source: closestCam.camera.source,
        });
      }
      if ((isNavigating || liveTracking) && settings.copilotActive) {
        const isOverSpeed =
          closestCam.camera.reliableLimit &&
          closestCam.camera.maxSpeedKmh !== null &&
          m.driverSpeedKmh > closestCam.camera.maxSpeedKmh + 3;
        const distRound = Math.max(50, Math.round(closestCam.distanceM / 50) * 50);
        if (!settings.speakOnlyWhenCalled) {
          const limitPhrase =
            closestCam.camera.reliableLimit && closestCam.camera.maxSpeedKmh
              ? `de ${closestCam.camera.maxSpeedKmh} quilômetros por hora`
              : 'com limite não informado';
          alertAudio.play(
            isOverSpeed ? 'overspeed' : 'radar',
            `cam-${closestCam.camera.id}`,
            isOverSpeed ? 12000 : 45000
          );
          voiceNav.speak(
            isOverSpeed
              ? `Reduza a velocidade! Radar ${limitPhrase} a ${distRound} metros.`
              : `Atenção: radar ${limitPhrase} a ${distRound} metros.`,
            `cam-${closestCam.camera.id}`,
            45000
          );
        }
        if (m.localNotificationsEnabled) {
          showLocalNotification(
            isOverSpeed ? 'Acima do limite — Radar à frente' : 'Radar à frente',
            `${closestCam.camera.name} · ${distRound} m`,
            `cam-${closestCam.camera.id}`
          );
        }
      }
    } else if (m.selectedRoute && isNavigating) {
      const nearestStep = m.selectedRoute.steps.reduce(
        (best, s) => {
          const d = haversineDistanceM(driverLocation, s.location);
          return d < best.d ? { s, d } : best;
        },
        { s: m.selectedRoute.steps[0], d: Infinity }
      );
      if (nearestStep?.s?.speedLimitKmh) {
        setActiveSpeedLimit({
          value: nearestStep.s.speedLimitKmh,
          source: 'Via cadastrada',
        });
      } else {
        setActiveSpeedLimit({ value: null, source: null });
      }
    }

    // 100% Offline AI Accident Monitor (heading cone + speed-adaptive distance + route-polyline scoring)
    const assessments = analyzeAccidentRisksOffline({
      driverLocation,
      driverHeadingDeg: m.driverHeading,
      speedKmh: m.driverSpeedKmh,
      incidents: m.activeIncidents,
      activeRoute: m.selectedRoute,
    });
    const topAssessment = assessments[0] ?? null;
    setActiveAccidentRisk(topAssessment);
    setNearbyIncident(
      topAssessment ? { incident: topAssessment.incident, distanceM: topAssessment.distanceM } : null
    );
    if (topAssessment && (isNavigating || liveTracking) && settings.copilotActive) {
      const label = estimateIncidentCategoryLabel(topAssessment.incident.category);
      const distRound = Math.max(50, Math.round(topAssessment.distanceM / 50) * 50);
      const cooldownMs = topAssessment.riskLevel === 'critico' ? 28000 : 50000;
      if (!settings.speakOnlyWhenCalled) {
        alertAudio.play(
          topAssessment.riskLevel === 'critico' ? 'overspeed' : 'hazard',
          `inc-${topAssessment.incident.id}`,
          cooldownMs
        );
        voiceNav.speak(
          topAssessment.speakMessage,
          `inc-${topAssessment.incident.id}`,
          cooldownMs,
          topAssessment.riskLevel === 'critico'
        );
      }
      if (m.localNotificationsEnabled) {
        showLocalNotification(
          topAssessment.riskLevel === 'critico' ? `ALERTA CRÍTICO: ${label}` : label,
          `${topAssessment.incident.title} · ${distRound} m · ${topAssessment.shortAdvice}`,
          `inc-${topAssessment.incident.id}`
        );
      }
    }

    // Optional traffic signal voice alert
    if ((isNavigating || liveTracking) && settings.announceTrafficSignals && settings.copilotActive && !settings.speakOnlyWhenCalled) {
      for (const sig of m.mergedSignals) {
        const d = haversineDistanceM(driverLocation, sig);
        if (d <= 180) {
          alertAudio.play('info', `sig-${sig.id}`, 35000);
          voiceNav.speak('Semáforo cadastrado à frente.', `sig-${sig.id}`, 35000);
          break;
        }
      }
    }

    // Automatic off-route recalculation check during real GPS navigation
    if (isNavigating && !isSimulating && m.selectedRoute && m.destination) {
      const off = distanceToPolylineM(driverLocation, m.selectedRoute.geometry);
      if (off.distanceM > 55) {
        offRouteCountRef.current += 1;
        if (offRouteCountRef.current >= 2 && !m.recalculating) {
          offRouteCountRef.current = 0;
          if (!settings.speakOnlyWhenCalled) {
            voiceNav.speak('Você saiu da rota. Recalculando.', 'recalc', 15000, true);
          }
          showToast('Recalculando rota automaticamente...');
          void m.calculateRoute(driverLocation, m.destination, true);
        }
      } else {
        offRouteCountRef.current = 0;
      }
    }
  }, [
    driverLocation.lat,
    driverLocation.lng,
    isNavigating,
    liveTracking,
    isSimulating,
    settings.copilotActive,
    settings.speakOnlyWhenCalled,
    settings.announceCities,
    settings.announceRiskAreas,
    settings.announceTrafficSignals,
    settings.cameraAlertDistanceM,
    showToast,
  ]);

  // Determine current maneuver step & remaining stats
  const navMetrics = useMemo(() => {
    if (!selectedRoute || selectedRoute.geometry.length < 2) {
      return {
        currentStep: null,
        distanceToStepM: 0,
        remainingDistanceM: 0,
        remainingDurationS: 0,
      };
    }

    const pos = distanceToPolylineM(driverLocation, selectedRoute.geometry);
    let remDist = 0;
    for (let i = pos.nearestIndex; i < selectedRoute.geometry.length - 1; i++) {
      const a = { lat: selectedRoute.geometry[i][0], lng: selectedRoute.geometry[i][1] };
      const b = { lat: selectedRoute.geometry[i + 1][0], lng: selectedRoute.geometry[i + 1][1] };
      remDist += i === pos.nearestIndex ? haversineDistanceM(pos.nearestPoint, b) : haversineDistanceM(a, b);
    }

    const ratio = selectedRoute.distanceM > 0 ? Math.min(1, remDist / selectedRoute.distanceM) : 0;
    const remDur = selectedRoute.durationS * ratio;

    // Pick next upcoming step
    let bestStep = selectedRoute.steps[0] ?? null;
    let bestDist = Infinity;
    for (const s of selectedRoute.steps) {
      const d = haversineDistanceM(driverLocation, s.location);
      if (d < bestDist && s.maneuver !== 'depart') {
        bestDist = d;
        bestStep = s;
      }
    }
    if (bestStep && bestStep.maneuver === 'arrive' && remDist > 180) {
      bestStep = selectedRoute.steps[selectedRoute.steps.length - 2] ?? bestStep;
    }

    return {
      currentStep: bestStep,
      distanceToStepM: bestStep ? haversineDistanceM(driverLocation, bestStep.location) : remDist,
      remainingDistanceM: remDist,
      remainingDurationS: remDur,
    };
  }, [selectedRoute, driverLocation]);

  // Announce upcoming maneuver during active navigation (only when automatic voice alerts are enabled)
  useEffect(() => {
    if (!isNavigating || !navMetrics.currentStep || !settings.copilotActive || settings.speakOnlyWhenCalled) return;
    if (navMetrics.distanceToStepM <= 260 && navMetrics.distanceToStepM >= 40) {
      voiceNav.speak(
        `Em ${Math.round(navMetrics.distanceToStepM / 10) * 10} metros, ${navMetrics.currentStep.instruction}.`,
        `step-${navMetrics.currentStep.instruction}`,
        28000
      );
    }
  }, [isNavigating, settings.copilotActive, settings.speakOnlyWhenCalled, navMetrics.currentStep?.instruction, Math.floor(navMetrics.distanceToStepM / 50)]);

  // Record completed/ended driven trip into persistent local history
  const recordTrip = useCallback(
    (route: RouteOption, destLabel: string) => {
      const item: TripHistoryItem = {
        id: `trip-${Date.now()}`,
        originLabel: originLabel || 'Origem',
        destinationLabel: destLabel || 'Destino',
        distanceM: route.distanceM,
        durationS: route.durationS,
        estimatedFuelCostBrl: estimateFuelCostBrl(route.distanceM, fuelSettings),
        finishedAt: new Date().toISOString(),
        source: route.source,
      };
      setTripHistory((prev) => [item, ...prev].slice(0, 30));
      if (authUser && !isEffectivelyOffline) {
        saveTripCloud(authUser, item).catch(() => {});
      }
    },
    [originLabel, fuelSettings, authUser, isEffectivelyOffline]
  );

  // Simulation playback loop (real movement along the calculated route polyline!)
  useEffect(() => {
    if (!isNavigating || !isSimulating || isPaused || !selectedRoute) return;
    const speedMs = 24; // ~86 km/h simulated speed so city transitions & radar alerts play crisply
    const intervalMs = 250;

    const timer = window.setInterval(() => {
      simProgressRef.current += speedMs * (intervalMs / 1000);
      const sample = interpolateAlongPolyline(selectedRoute.geometry, simProgressRef.current);
      setDriverLocation(sample.point);
      setDriverHeading(sample.headingDeg);
      // Vary speed slightly near cameras or traffic
      const baseSpeed = activeSpeedLimit.value ? Math.min(activeSpeedLimit.value + 5, 72) : 64;
      setDriverSpeedKmh(sample.finished ? 0 : baseSpeed);

      if (sample.finished) {
        setIsPaused(true);
        recordTrip(selectedRoute, destinationLabel);
        if (!settings.speakOnlyWhenCalled) {
          voiceNav.speak('Você chegou ao seu destino.', 'arrive', 10000, true);
        }
        showToast('Destino alcançado! Viagem salva no histórico.');
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isNavigating, isSimulating, isPaused, selectedRoute, activeSpeedLimit.value, destinationLabel, recordTrip, showToast, settings.speakOnlyWhenCalled]);

  // Clean up real GPS watches on stop/unmount
  useEffect(() => {
    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
      if (liveTrackWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(liveTrackWatchIdRef.current);
      }
      voiceNav.stop();
    };
  }, []);

  const handleToggleCopilot = useCallback(
    (active: boolean) => {
      updateSettings({ copilotActive: active });
      if (!active) {
        voiceNav.stop();
      }
      setCopilotMessages((prev) => [
        ...prev,
        {
          id: `cp-${Date.now()}`,
          role: 'assistant',
          text: active
            ? 'Copiloto IA RotaLivre iniciado. Avisos de manobra, radares, buracos, blitz, limites e cidades ativados.'
            : 'Copiloto IA pausado. A rota, o mapa e o velocímetro continuam rodando normalmente.',
          engine: 'offline-local',
          timestamp: formatTimeClock(new Date().toISOString()),
        },
      ]);
      showToast(active ? 'Copiloto IA iniciado!' : 'Copiloto IA pausado.');
    },
    [updateSettings, showToast]
  );

  const startHandsFreeRef = useRef<(() => boolean) | null>(null);
  const stopHandsFreeRef = useRef<(() => void) | null>(null);
  const endConversationRef = useRef<(() => void) | null>(null);

  const speakRouteStartBriefing = useCallback(
    (route: RouteOption) => {
      if (!settings.copilotActive) return;
      const citiesTxt = route.citiesCrossed.length > 0 ? `Passando por ${route.citiesCrossed.join(', ')}. ` : '';
      const riskTxt =
        route.passesRiskAreas.length > 0
          ? `Atenção: cruza área histórica (${route.passesRiskAreas.join(', ')}). `
          : '';
      const msg = `Copiloto RotaLivre pronto! Rota de ${formatDistance(route.distanceM)} (${formatDuration(route.durationS)}). ${citiesTxt}${route.speedCamerasCount} radares e ${route.trafficSignalsCount} semáforos cadastrados. ${riskTxt}Diga "Ei IA" ou "Rota Livre" quando quiser conversar.`;
      setCopilotMessages((prev) => [
        ...prev,
        {
          id: `brief-${Date.now()}`,
          role: 'assistant',
          text: msg,
          engine: 'offline-local',
          timestamp: formatTimeClock(new Date().toISOString()),
        },
      ]);
      // Only speak route start automatically if the user opted in to automatic voice alerts
      if (!settings.speakOnlyWhenCalled) {
        const spokenStart = `Pronto, motorista! Rota de ${formatDistance(route.distanceM)} com ${route.speedCamerasCount} radares cadastrados. ${route.steps[0]?.instruction ?? 'Siga a rota destacada'}.`;
        voiceNav.speak(spokenStart, 'start-nav', 5000, true, () => {
          if (isNavigatingRef.current && settings.copilotActive && settings.voiceEnabled) {
            startHandsFreeRef.current?.();
          }
        });
      }
    },
    [settings.copilotActive, settings.voiceEnabled, settings.speakOnlyWhenCalled]
  );

  // Apply a real device GPS fix (Google Maps / Uber / 99 continuous tracking)
  const applyRealGpsPosition = useCallback(
    (pos: GeolocationPosition, forceFly = false) => {
      const pt: LatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
      setDriverLocation(pt);
      setDriverAccuracyM(acc);
      setHasGpsFix(true);
      setGpsStatus('live');
      setLiveTracking(true);
      const speedMs = pos.coords.speed !== null && Number.isFinite(pos.coords.speed) ? Math.max(0, pos.coords.speed) : null;
      const speedKmh = speedMs !== null ? speedMs * 3.6 : 0;
      if (speedMs !== null) {
        setDriverSpeedKmh(speedKmh);
      }

      // Stabilize heading: freeze when parked (< 2.5 km/h) and fall back to real movement bearing
      const prevPt = prevRealGpsRef.current;
      const movedM = prevPt ? haversineDistanceM(prevPt, pt) : 0;
      const rawHeading = pos.coords.heading;
      if (rawHeading !== null && Number.isFinite(rawHeading) && (speedKmh >= 2.5 || movedM >= 6)) {
        setDriverHeading(((rawHeading % 360) + 360) % 360);
        prevRealGpsRef.current = pt;
      } else if (prevPt && movedM >= 6) {
        const computedBearing = bearingBetweenDeg(prevPt, pt);
        if (Number.isFinite(computedBearing)) {
          setDriverHeading(computedBearing);
        }
        prevRealGpsRef.current = pt;
      } else if (!prevPt) {
        prevRealGpsRef.current = pt;
      }
      if (!isNavigatingRef.current) {
        setOrigin(pt);
        setOriginLabel((prev) =>
          prev.startsWith('Aguardando') || prev.startsWith('Última') ? 'Minha localização atual (GPS)' : prev
        );
      }
      saveLastGps({
        lat: pt.lat,
        lng: pt.lng,
        accuracyM: acc,
        updatedAt: new Date().toISOString(),
      });
      if (forceFly || !initialAutoFlyDoneRef.current) {
        initialAutoFlyDoneRef.current = true;
        setFollowDriver(true);
        setFlyToTarget({ lat: pt.lat, lng: pt.lng, zoom: 16, ts: Date.now() });
      }
    },
    []
  );

  const handleGpsError = useCallback(
    (err: GeolocationPositionError, notifyUser = false) => {
      if (err.code === 1) {
        setGpsStatus('denied');
        setLiveTracking(false);
        if (notifyUser) {
          showToast('Permissão de localização negada. Ative o GPS nas configurações do navegador.');
        }
      } else {
        setGpsStatus((curr) => (hasGpsFixRef.current ? 'last-known' : 'error'));
        if (notifyUser) {
          showToast('Sinal GPS indisponível agora. Tente novamente ao ar livre.');
        }
      }
    },
    [showToast]
  );

  const startAutoGpsWatch = useCallback(
    (forceFly = false, notifyOnError = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('unsupported');
        return;
      }
      if (liveTrackWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(liveTrackWatchIdRef.current);
        liveTrackWatchIdRef.current = null;
      }
      if (!hasGpsFixRef.current) {
        setGpsStatus('searching');
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => applyRealGpsPosition(pos, forceFly),
        (err) => handleGpsError(err, notifyOnError),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000 }
      );
      liveTrackWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => applyRealGpsPosition(pos, false),
        (err) => handleGpsError(err, false),
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
      );
    },
    [applyRealGpsPosition, handleGpsError]
  );

  // Auto-start real GPS once the driver enters the map (signed in or local mode)
  const hasEnteredApp = authReady && (Boolean(authUser) || guestMode);
  useEffect(() => {
    if (!hasEnteredApp) return;
    startAutoGpsWatch(false, false);
    let permStatus: PermissionStatus | null = null;
    const onPermChange = () => {
      if (permStatus?.state === 'granted') {
        startAutoGpsWatch(true, false);
      } else if (permStatus?.state === 'denied') {
        setGpsStatus('denied');
        setLiveTracking(false);
      }
    };
    if (typeof navigator !== 'undefined' && 'permissions' in navigator && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          permStatus = status;
          status.addEventListener('change', onPermChange);
        })
        .catch(() => {});
    }
    return () => {
      if (permStatus) {
        permStatus.removeEventListener('change', onPermChange);
      }
    };
  }, [hasEnteredApp, startAutoGpsWatch]);

  const toggleLiveTracking = useCallback(() => {
    if (liveTracking) {
      if (liveTrackWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(liveTrackWatchIdRef.current);
        liveTrackWatchIdRef.current = null;
      }
      setLiveTracking(false);
      setFollowDriver(false);
      setGpsStatus(hasGpsFixRef.current ? 'last-known' : 'searching');
      showToast('Rastreamento ao vivo pausado.');
      return;
    }

    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      showToast('GPS não disponível neste dispositivo.');
      return;
    }

    setFollowDriver(true);
    showToast('Ativando rastreamento GPS ao vivo...');
    startAutoGpsWatch(true, true);
  }, [liveTracking, startAutoGpsWatch, showToast]);

  const startSimulatedNavigation = () => {
    if (!selectedRoute) return;
    voiceNav.clearHistory();
    simProgressRef.current = 0;
    const startPt = { lat: selectedRoute.geometry[0][0], lng: selectedRoute.geometry[0][1] };
    setDriverLocation(startPt);
    setFollowDriver(true);
    setIsSimulating(true);
    setIsPaused(false);
    setIsNavigating(true);
    setMobileSheetOpen(false);
    speakRouteStartBriefing(selectedRoute);
  };

  const startRealGpsNavigation = () => {
    if (!selectedRoute) return;
    if (!navigator.geolocation) {
      showToast('GPS não disponível neste dispositivo. Use o modo Simular trajeto.');
      return;
    }
    voiceNav.clearHistory();
    setIsSimulating(false);
    setIsPaused(false);
    setFollowDriver(true);
    setIsNavigating(true);
    setMobileSheetOpen(false);
    speakRouteStartBriefing(selectedRoute);

    if (gpsWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
    }
    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => applyRealGpsPosition(pos, false),
      (err) => handleGpsError(err, true),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );
  };

  const endNavigation = () => {
    if (selectedRoute && !isPaused) {
      recordTrip(selectedRoute, destinationLabel);
    }
    setIsNavigating(false);
    setIsSimulating(false);
    setIsPaused(false);
    setFollowDriver(false);
    setDriverSpeedKmh(0);
    stopHandsFreeRef.current?.();
    voiceNav.stop();
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    if (isSimulating && hasGpsFixRef.current) {
      const last = loadLastGps();
      if (last) {
        setDriverLocation({ lat: last.lat, lng: last.lng });
      }
    }
  };

  // Deliberate detour trigger so users can verify automatic off-route recalculation + PT-BR voice!
  const handleSimulateDetour = async () => {
    if (!destination) return;
    const deviated: LatLng = {
      lat: driverLocation.lat + 0.0045,
      lng: driverLocation.lng - 0.0045,
    };
    setDriverLocation(deviated);
    if (!settings.speakOnlyWhenCalled) {
      voiceNav.speak('Você saiu da rota. Recalculando agora.', 'detour', 2000, true);
    }
    showToast('Desvio detectado — recalculando rota automaticamente...');
    const newRoute = await calculateRoute(deviated, destination, true);
    if (newRoute) {
      simProgressRef.current = 0;
    }
  };

  const locateMeOnce = () => {
    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      showToast('GPS não disponível neste dispositivo.');
      return;
    }
    if (hasGpsFix) {
      setFollowDriver(true);
      setFlyToTarget({ lat: driverLocation.lat, lng: driverLocation.lng, zoom: 16, ts: Date.now() });
    }
    startAutoGpsWatch(true, true);
  };

  const saveFavorite = (slot: 'casa' | 'trabalho', customPlace?: SavedPlace) => {
    const place: SavedPlace | null =
      customPlace ??
      (hasGpsFix
        ? {
            name: currentStreet?.roadName || (slot === 'casa' ? 'Minha Casa' : 'Meu Trabalho'),
            subtitle: [currentStreet?.neighborhood, currentStreet?.city || currentCity]
              .filter(Boolean)
              .join(' · ') || 'Localização atual',
            lat: driverLocation.lat,
            lng: driverLocation.lng,
            city: currentStreet?.city || currentCity || undefined,
          }
        : null);
    if (!place) {
      showToast('Aguarde o sinal GPS ou busque um endereço para salvar.');
      return;
    }
    setFavorites((prev) => ({ ...prev, [slot]: place }));
    if (authUser && !isEffectivelyOffline) {
      saveFavoriteCloud(authUser, slot, place).catch(() => {});
    }
    showToast(`${slot === 'casa' ? 'Casa' : 'Trabalho'} salvo: ${place.name}`);
  };

  const clearFavorite = (slot: 'casa' | 'trabalho') => {
    setFavorites((prev) => ({ ...prev, [slot]: null }));
    if (authUser && !isEffectivelyOffline) {
      deleteFavoriteCloud(authUser, slot).catch(() => {});
    }
    showToast(`${slot === 'casa' ? 'Casa' : 'Trabalho'} removido.`);
  };

  const handleSelectSavedPlace = async (place: SavedPlace) => {
    const pt = { lat: place.lat, lng: place.lng };
    setDestination(pt);
    setDestinationLabel(place.name);
    setRecentPlaces((prev) => {
      const filtered = prev.filter((p) => haversineDistanceM(p, pt) > 60);
      return [place, ...filtered].slice(0, 8);
    });
    setActiveTab('rota');
    setMobileSheetOpen(true);
    setFlyToTarget({ lat: pt.lat, lng: pt.lng, zoom: 14, ts: Date.now() });
    const startPt = hasGpsFix ? driverLocation : origin ?? driverLocation;
    await calculateRoute(startPt, pt);
  };

  const handleSelectPlace = async (place: SearchPlace) => {
    await handleSelectSavedPlace({
      name: place.name,
      subtitle: place.subtitle || place.city || '',
      lat: place.lat,
      lng: place.lng,
      city: place.city,
    });
  };

  const handleMapClick = async (latlng: LatLng) => {
    if (mapClickMode === 'report') {
      setReportLocation(latlng);
      setReportModalOpen(true);
      setMapClickMode('none');
      return;
    }
    if (mapClickMode === 'destination') {
      setDestination(latlng);
      setDestinationLabel(`Ponto no mapa (${latlng.lat.toFixed(3)}, ${latlng.lng.toFixed(3)})`);
      setMapClickMode('none');
      setActiveTab('rota');
      setMobileSheetOpen(true);
      const startPt = hasGpsFix ? driverLocation : origin ?? driverLocation;
      await calculateRoute(startPt, latlng);
    }
  };

  const handleSelectRouteCallback = useCallback((id: string) => {
    setSelectedRouteId(id);
  }, []);

  const handleUserPanCallback = useCallback(() => {
    setFollowDriver(false);
  }, []);

  const handleSubmitReport = async (data: {
    category: IncidentCategory;
    title: string;
    description: string;
    direction: string;
    roadName: string;
    city: string;
    lat: number;
    lng: number;
  }) => {
    if (!isEffectivelyOffline) {
      try {
        const res = await apiFetch('/api/incidents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (res.ok) {
          const json = await res.json();
          setIncidents((prev) => [json.incident, ...prev]);
          showToast('Alerta publicado para os motoristas!');
          return;
        }
      } catch {
        // Fall through to offline queue
      }
    }

    const now = Date.now();
    const offlineItem: IncidentReport = {
      id: `pending-${now}`,
      ...data,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 4 * 60 * 60 * 1000).toISOString(),
      confirmations: 1,
      goneVotes: 0,
      verifiedOfficial: false,
      sourceLabel: 'Salvo offline — aguardando envio',
      pendingSync: true,
    };
    await queuePendingReport(offlineItem);
    setPendingReports((prev) => [offlineItem, ...prev]);
    showToast('Sem conexão: relato salvo na fila offline.');
  };

  const handleVoteIncident = async (id: string, vote: 'confirm' | 'gone') => {
    if (isEffectivelyOffline) {
      showToast('Votação de ocorrências exige conexão com a internet.');
      return;
    }
    try {
      const res = await apiFetch(`/api/incidents/${id}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vote }),
      });
      if (res.ok) {
        const json = await res.json();
        setIncidents((prev) =>
          json.removed ? prev.filter((i) => i.id !== id) : prev.map((i) => (i.id === id ? json.incident : i))
        );
        showToast(json.removed ? 'Alerta encerrado e removido.' : 'Confirmação registrada!');
      }
    } catch {
      showToast('Não foi possível registrar voto agora.');
    }
  };

  // Download a pre-built regional pack (IndexedDB graph + real raster map tiles!)
  const handleDownloadRegion = async (region: OfflineRegionPack) => {
    setDownloadingRegionId(region.id);
    setDownloadProgress({ done: 0, total: 1 });
    try {
      let cachedTiles = 0;
      if (!isEffectivelyOffline) {
        cachedTiles = await downloadTilesForBounds(
          region.bounds,
          region.zoomRange,
          64,
          (done, total) => setDownloadProgress({ done, total }),
          mapStyle
        );
      }
      const savedPack: OfflineRegionPack = {
        ...region,
        downloadedAt: new Date().toISOString(),
        tilesCached: cachedTiles,
      };
      await saveOfflineRegion(savedPack);
      const all = await getAllOfflineRegions();
      setDownloadedRegions(all);
      setStorageStats(await getStorageEstimateMb());
      showToast(`${region.name} baixada para uso offline!`);
    } catch {
      showToast('Erro ao salvar região offline.');
    } finally {
      setDownloadingRegionId(null);
      setDownloadProgress(null);
    }
  };

  // Download visible map area from REAL OpenStreetMap Overpass API + real raster tiles!
  const handleDownloadVisibleArea = async () => {
    if (isEffectivelyOffline) {
      showToast('Conecte-se à internet para baixar novas áreas do mapa.');
      return;
    }
    const b = mapBoundsRef.current;
    setDownloadingRegionId('custom-visible');
    setDownloadProgress({ done: 0, total: 1 });
    try {
      const res = await apiFetch(
        `/api/osm/region-pack?south=${b.south}&west=${b.west}&north=${b.north}&east=${b.east}`
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Falha ao baixar vias do OpenStreetMap.');
        return;
      }
      const data = await res.json();
      const tilesCount = await downloadTilesForBounds(
        data.bounds,
        [Math.max(12, Math.min(14, mapZoom)), Math.min(15, mapZoom + 1)],
        54,
        (done, total) => setDownloadProgress({ done, total }),
        mapStyle
      );
      const detected = detectCity(data.center, mergedCities);
      const customPack: OfflineRegionPack = {
        id: `custom-${Date.now()}`,
        name: detected ? `Área de ${detected.name}` : `Área salva (${data.center.lat.toFixed(2)}, ${data.center.lng.toFixed(2)})`,
        state: detected?.state ?? 'BR',
        description: 'Recorte real baixado do OpenStreetMap para busca e roteamento offline.',
        bounds: data.bounds,
        center: data.center,
        zoomRange: [12, 14],
        estimatedMb: Number((0.4 + tilesCount * 0.025).toFixed(1)),
        downloadedAt: new Date().toISOString(),
        tilesCached: tilesCount,
        source: 'custom-osm',
        nodes: data.nodes ?? [],
        edges: data.edges ?? [],
        pois: data.pois ?? [],
        cameras: data.cameras ?? [],
        signals: data.signals ?? [],
        roadFeatures: data.roadFeatures ?? [],
        cities: detected ? [detected] : [],
      };
      await saveOfflineRegion(customPack);
      setDownloadedRegions(await getAllOfflineRegions());
      setStorageStats(await getStorageEstimateMb());
      showToast(`Área offline salva (${customPack.nodes.length} nós viários, ${tilesCount} tiles).`);
    } catch {
      showToast('Erro ao baixar área visível.');
    } finally {
      setDownloadingRegionId(null);
      setDownloadProgress(null);
    }
  };

  const handleDeleteRegion = async (id: string) => {
    await deleteOfflineRegion(id);
    setDownloadedRegions(await getAllOfflineRegions());
    setStorageStats(await getStorageEstimateMb());
    showToast('Região removida do armazenamento local.');
  };

  const handleClearCache = async () => {
    await clearTileCache();
    for (const r of downloadedRegions) {
      await deleteOfflineRegion(r.id);
    }
    setDownloadedRegions([]);
    setStorageStats(await getStorageEstimateMb());
    showToast('Cache offline limpo.');
  };

  const filteredIncidents = useMemo(
    () =>
      alertFilter === 'todos'
        ? activeIncidents
        : activeIncidents.filter((i) => i.category === alertFilter),
    [activeIncidents, alertFilter]
  );

  // Hybrid AI Copilot handler: runs 100% offline locally FIRST; optionally escalates low-confidence open questions to server-side Gemini when online
  const handleAskCopilot = useCallback(
    async (text: string, voiceMode = false) => {
      const normalizedVoice = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

      // Instant command: stop speaking right away and return to wake-word standby
      if (
        /^(para|parar|espera|pausa|chega|quieto|quieta|cala|obrigado|obrigada|valeu|tchau|encerrar|pode encerrar)$/.test(
          normalizedVoice.trim()
        ) ||
        /(para de falar|parar de falar|cala a boca|fica quieto|fica quieta|silencio|silenciar|chega de falar|parar voz|para a voz|pausa a voz|para ia|calar ia)/.test(
          normalizedVoice
        )
      ) {
        voiceNav.stop();
        endConversationRef.current?.();
        showToast('Em espera — diga "Ei IA" ou "Rota Livre" quando precisar.');
        setCopilotMessages((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text, timestamp: formatTimeClock(new Date().toISOString()) },
          {
            id: `a-${Date.now() + 1}`,
            role: 'assistant',
            text: 'Ok, fiquei em silêncio. Só me chame com "Ei IA" ou "Rota Livre" quando precisar.',
            engine: 'offline-local',
            timestamp: formatTimeClock(new Date().toISOString()),
          },
        ]);
        return;
      }

      // Instant command: resume voice guidance
      if (/(pode falar|volta a falar|ativa a voz|ativar voz|falar de novo|ligar voz)/.test(normalizedVoice)) {
        updateSettings({ voiceEnabled: true, copilotActive: true });
        const reply = 'Voz reativada. Pode perguntar o que precisar.';
        setCopilotMessages((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text, timestamp: formatTimeClock(new Date().toISOString()) },
          { id: `a-${Date.now() + 1}`, role: 'assistant', text: reply, engine: 'offline-local', timestamp: formatTimeClock(new Date().toISOString()) },
        ]);
        voiceNav.speak(reply, undefined, 0, true);
        return;
      }

      // Instant command: pause microphone listening
      if (
        voiceMode &&
        /(parar de ouvir|para de ouvir|desligar microfone|fechar microfone)/.test(normalizedVoice)
      ) {
        updateSettings({ alwaysListen: false });
        stopHandsFreeRef.current?.();
        const bye = 'Microfone pausado. Toque em Falar IA quando quiser voltar.';
        setCopilotMessages((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text, timestamp: formatTimeClock(new Date().toISOString()) },
          { id: `a-${Date.now() + 1}`, role: 'assistant', text: bye, engine: 'offline-local', timestamp: formatTimeClock(new Date().toISOString()) },
        ]);
        voiceNav.speak(bye, undefined, 0, true);
        return;
      }

      // Instant voice shortcut: navigate to saved Home / Work
      if (/(ir para casa|leva para casa|rota para casa|voltar para casa|ir pra casa)/.test(normalizedVoice)) {
        if (favorites.casa) {
          handleSelectSavedPlace(favorites.casa);
          const reply = `Traçando rota para casa, ${favorites.casa.name}.`;
          voiceNav.speak(reply, undefined, 0, true);
          return;
        }
        const reply = 'Você ainda não salvou o endereço de Casa. Abra a aba Rota para salvar.';
        voiceNav.speak(reply, undefined, 0, true);
        showToast(reply);
        return;
      }
      if (/(ir para o trabalho|leva para o trabalho|rota para o trabalho|ir pro trabalho)/.test(normalizedVoice)) {
        if (favorites.trabalho) {
          handleSelectSavedPlace(favorites.trabalho);
          const reply = `Traçando rota para o trabalho, ${favorites.trabalho.name}.`;
          voiceNav.speak(reply, undefined, 0, true);
          return;
        }
        const reply = 'Você ainda não salvou o endereço do Trabalho. Abra a aba Rota para salvar.';
        voiceNav.speak(reply, undefined, 0, true);
        showToast(reply);
        return;
      }

      const ts = formatTimeClock(new Date().toISOString());
      setCopilotMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text, timestamp: ts },
      ]);

      const localRes = runOfflineCopilot(text, {
        isEffectivelyOffline,
        driverLocation,
        currentCity,
        currentStreetName: currentStreet?.roadName ?? null,
        speedKmh: driverSpeedKmh,
        speedLimitKmh: activeSpeedLimit.value,
        speedLimitSource: activeSpeedLimit.source,
        activeRoute: selectedRoute,
        remainingDistanceM: navMetrics.remainingDistanceM,
        remainingDurationS: navMetrics.remainingDurationS,
        isNavigating,
        traffic,
        trafficUpdatedAt,
        cameras: mergedCameras,
        signals: mergedSignals,
        incidents: activeIncidents,
        riskAreas,
        activeRiskArea,
        localPois: mergedLocalPois,
        downloadedRegions,
      });

      // Execute local action immediately if matched
      switch (localRes.action.type) {
        case 'navigate_to':
          await handleSelectPlace(localRes.action.place);
          break;
        case 'recalculate':
          if (destination) await calculateRoute(driverLocation, destination, true);
          break;
        case 'start_simulation':
          startSimulatedNavigation();
          break;
        case 'end_navigation':
          endNavigation();
          break;
        case 'open_report':
          setReportLocation(driverLocation);
          setReportModalOpen(true);
          break;
        case 'toggle_offline':
          updateSettings({ simulateOffline: localRes.action.enabled });
          break;
        case 'toggle_dark':
          updateSettings({ darkMode: localRes.action.enabled });
          break;
        case 'toggle_voice':
          updateSettings({ voiceEnabled: localRes.action.enabled });
          break;
        case 'toggle_copilot':
          handleToggleCopilot(localRes.action.enabled);
          return;
        case 'search_nearby':
          await handleFetchNearby(localRes.action.category);
          break;
        default:
          break;
      }

      // If offline OR high-confidence local answer, reply instantaneously without network!
      if (isEffectivelyOffline || localRes.confidence >= 0.6) {
        setCopilotMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: localRes.text,
            engine: 'offline-local',
            timestamp: formatTimeClock(new Date().toISOString()),
          },
        ]);
        if (settings.voiceEnabled && (settings.copilotActive || voiceMode)) {
          voiceNav.speak(localRes.speakable, undefined, 0, true);
        }
        return;
      }

      // Online escalation to server-side Gemini Interactions API for open-ended questions
      setCopilotThinking(true);
      try {
        const contextSummary = [
          `Rua atual: ${currentStreet?.roadName ?? 'desconhecida'} | Bairro: ${currentStreet?.neighborhood ?? '—'}`,
          `Cidade atual: ${currentCity ?? 'desconhecida'}`,
          `Velocidade: ${Math.round(driverSpeedKmh)} km/h | Limite confiável: ${activeSpeedLimit.value ?? 'não informado'}`,
          `Rota ativa: ${selectedRoute ? `${formatDistance(navMetrics.remainingDistanceM)} / ${formatDuration(navMetrics.remainingDurationS)} (${selectedRoute.citiesCrossed.join(' → ')})` : 'nenhuma'}`,
          `Alertas próximos: ${activeIncidents.slice(0, 4).map((i) => `${estimateIncidentCategoryLabel(i.category)}: ${i.title} (${i.roadName}, ${i.direction})`).join('; ') || 'nenhum'}`,
          `Radares cadastrados: ${mergedCameras.length} | Semáforos cadastrados: ${mergedSignals.length}`,
          `Área de risco atual: ${activeRiskArea ? `${activeRiskArea.name} (ref: ${activeRiskArea.referenceDate})` : 'fora de área mapeada'}`,
        ].join('\n');

        const res = await apiFetch('/api/ai/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: text, contextSummary, voiceMode }),
        });

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.answer) {
          setCopilotMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: data.answer,
              engine: 'gemini-online',
              timestamp: formatTimeClock(new Date().toISOString()),
            },
          ]);
          if (settings.voiceEnabled || voiceMode) {
            voiceNav.speak(data.answer, undefined, 0, true);
          }
        } else {
          setCopilotMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: `${data.error || 'IA online indisponível no momento.'}\n\nDica: o motor local offline continua respondendo sobre radares, alertas, limites, cidades e comandos de rota.`,
              engine: 'offline-local',
              timestamp: formatTimeClock(new Date().toISOString()),
              error: true,
            },
          ]);
        }
      } catch {
        setCopilotMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: 'Sem resposta da IA online agora. O Copiloto local offline continua ativo para alertas, radares, rotas e cidades.',
            engine: 'offline-local',
            timestamp: formatTimeClock(new Date().toISOString()),
            error: true,
          },
        ]);
      } finally {
        setCopilotThinking(false);
      }
    },
    [
      isEffectivelyOffline,
      driverLocation,
      currentCity,
      currentStreet,
      driverSpeedKmh,
      activeSpeedLimit,
      selectedRoute,
      navMetrics,
      isNavigating,
      traffic,
      trafficUpdatedAt,
      mergedCameras,
      mergedSignals,
      activeIncidents,
      riskAreas,
      activeRiskArea,
      mergedLocalPois,
      downloadedRegions,
      destination,
      settings.voiceEnabled,
      settings.copilotActive,
      calculateRoute,
      updateSettings,
      handleToggleCopilot,
      handleFetchNearby,
      favorites.casa,
      favorites.trabalho,
      showToast,
    ]
  );

  // Gemini/ChatGPT-style wake-word assistant: stays silent until called ("Ei IA" / "Rota Livre")
  const handsFree = useHandsFreeCopilot({
    isNavigating,
    isThinking: copilotThinking,
    copilotActive: settings.copilotActive,
    voiceEnabled: settings.voiceEnabled,
    autoStart: settings.alwaysListen,
    requireWakeWord: true,
    allowOutsideNavigation: true,
    keepScreenAwake: true,
    onTranscript: (spokenText) => {
      void handleAskCopilot(spokenText, true);
    },
    onWakeDetected: () => {
      alertAudio.play('info', 'wake-chime', 800);
      if (settings.voiceEnabled) {
        voiceNav.speak('Oi, pode falar.', 'wake-ack', 1200, true);
      }
      showToast('Estou ouvindo — pode falar!');
    },
    onVoiceInterrupt: () => {
      showToast('Fala interrompida — diga "Ei IA" quando precisar.');
    },
  });
  startHandsFreeRef.current = handsFree.start;
  stopHandsFreeRef.current = handsFree.stop;
  endConversationRef.current = handsFree.endConversation;

  const handleStopSpeaking = useCallback(() => {
    handsFree.interruptSpeech(true);
    showToast('Fala interrompida — pode falar agora.');
  }, [handsFree, showToast]);

  const speakQuickBriefing = useCallback(() => {
    const camText = nearbyCamera
      ? `Radar a ${formatDistance(nearbyCamera.distanceM)}, limite ${
          nearbyCamera.camera.reliableLimit && nearbyCamera.camera.maxSpeedKmh
            ? `${nearbyCamera.camera.maxSpeedKmh} quilômetros por hora`
            : 'não informado'
        }.`
      : 'Sem radar imediato à frente.';
    const incText = nearbyIncident
      ? `${estimateIncidentCategoryLabel(nearbyIncident.incident.category)} em ${formatDistance(
          nearbyIncident.distanceM
        )}.`
      : 'Sem ocorrências imediatas.';
    const streetText = currentStreet?.roadName ? `Na ${currentStreet.roadName}. ` : '';
    const remText = isNavigating
      ? ` Restam ${formatDistance(navMetrics.remainingDistanceM)}.`
      : '';
    const msg = `${streetText}${currentCity ? `Em ${currentCity}. ` : ''}${camText} ${incText}${remText}`;
    if (!settings.voiceEnabled) updateSettings({ voiceEnabled: true });
    alertAudio.play('info', 'ai-brief', 1000);
    voiceNav.speak(msg, undefined, 0, true);
    showToast(msg);
  }, [
    nearbyCamera,
    nearbyIncident,
    currentStreet?.roadName,
    currentCity,
    isNavigating,
    navMetrics.remainingDistanceM,
    settings.voiceEnabled,
    updateSettings,
    showToast,
  ]);

  // Lock-screen & Bluetooth steering wheel Media Session controls for screen-off driving
  useEffect(() => {
    backgroundAudio.setCallbacks({
      onPause: () => {
        voiceNav.stop();
      },
      onStop: () => {
        voiceNav.stop();
      },
      onPlay: () => {
        if (!settings.voiceEnabled) updateSettings({ voiceEnabled: true });
        if (isNavigating && navMetrics.currentStep) {
          voiceNav.speak(
            `${navMetrics.currentStep.instruction} em ${formatDistance(navMetrics.distanceToStepM)}.`,
            undefined,
            0,
            true
          );
        } else {
          speakQuickBriefing();
        }
      },
      onNextTrack: () => {
        speakQuickBriefing();
      },
    });
  }, [isNavigating, navMetrics.currentStep, navMetrics.distanceToStepM, settings.voiceEnabled, updateSettings, speakQuickBriefing]);

  // Update lock-screen metadata while navigating or listening hands-free
  useEffect(() => {
    if (!isNavigating && !handsFree.enabled) return;
    if (isNavigating && selectedRoute) {
      const title = navMetrics.currentStep?.instruction ?? 'Siga a rota destacada';
      const artist = `${formatDistance(navMetrics.distanceToStepM)} · Restam ${formatDistance(
        navMetrics.remainingDistanceM
      )}`;
      backgroundAudio.updateMetadata(title, artist, `RotaLivre · ${currentCity ?? 'GPS'}`);
    } else {
      backgroundAudio.updateMetadata(
        handsFree.state === 'listening' ? 'IA ouvindo você' : 'Em espera — diga "Ei IA"',
        currentStreet?.roadName ? `${currentStreet.roadName} · ${currentCity ?? ''}` : 'Chame com "Ei IA" ou "Rota Livre"',
        'RotaLivre GPS'
      );
    }
  }, [
    isNavigating,
    handsFree.enabled,
    selectedRoute,
    navMetrics.currentStep?.instruction,
    navMetrics.distanceToStepM,
    navMetrics.remainingDistanceM,
    currentCity,
    currentStreet?.roadName,
  ]);

  const handleToggleVoiceConversation = useCallback(() => {
    if (!handsFree.supported) {
      showToast('Reconhecimento de voz não disponível neste navegador. Use o botão IA para resumo falado.');
      return;
    }
    if (handsFree.isAiSpeaking) {
      handsFree.interruptSpeech(false);
      showToast('Fala interrompida — em espera.');
      return;
    }
    if (!handsFree.enabled) {
      updateSettings({ copilotActive: true, voiceEnabled: true, alwaysListen: true });
      handsFree.activateConversation();
      alertAudio.play('info', 'wake-chime', 500);
      showToast('Pode falar! Depois é só dizer "Ei IA" ou "Rota Livre".');
      return;
    }
    if (handsFree.state === 'listening') {
      handsFree.endConversation();
      showToast('Em espera — diga "Ei IA" ou "Rota Livre" para chamar.');
    } else {
      handsFree.activateConversation();
      alertAudio.play('info', 'wake-chime', 500);
      showToast('Pode falar agora!');
    }
  }, [handsFree, updateSettings, showToast]);

  // Panel inner content shared between Desktop Left Rail and Mobile Bottom Sheet
  const renderPanelContent = () => {
    if (activeTab === 'ia') {
      return (
        <AICopilotPanel
          messages={copilotMessages}
          isEffectivelyOffline={isEffectivelyOffline}
          isThinking={copilotThinking}
          copilotActive={settings.copilotActive}
          notificationsEnabled={settings.localNotificationsEnabled}
          soundAlertsEnabled={settings.soundAlertsEnabled}
          onSend={handleAskCopilot}
          onSpeakText={(t) => voiceNav.speak(t, undefined, 0, true)}
          onToggleCopilot={handleToggleCopilot}
          onToggleSoundAlerts={(enabled) => updateSettings({ soundAlertsEnabled: enabled })}
          onToggleNotifications={(enabled) => updateSettings({ localNotificationsEnabled: enabled })}
        />
      );
    }

    if (activeTab === 'explorar') {
      return (
        <div className="space-y-5 pb-6">
          {/* Account card (signed in or local guest mode) */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {authUser?.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName || 'Motorista'}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                  <UserIcon className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {authUser ? authUser.displayName || 'Motorista' : 'Modo local (sem login)'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {authUser ? authUser.email : 'Entre para salvar favoritos e histórico na nuvem'}
                </div>
              </div>
            </div>
            {authUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenLogin}
                className="min-h-[34px] px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar</span>
              </button>
            )}
          </div>

          {/* Search input */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (searchCityMatches.length > 0 && searchResults[0]?.category !== 'Cidade') {
                      void handleRouteToCity(searchCityMatches[0]);
                    } else if (searchResults.length > 0) {
                      void handleSelectPlace(searchResults[0]);
                    } else if (searchCityMatches.length > 0) {
                      void handleRouteToCity(searchCityMatches[0]);
                    }
                  }
                }}
                placeholder={isEffectivelyOffline ? 'Digite cidade ou endereço offline...' : 'Para onde vamos? (cidade, rua, local)'}
                className="w-full h-12 pl-10 pr-10 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-600"
                  aria-label="Limpar busca"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Instant City & Address Suggestions directly under the search box */}
            {searchQuery.trim().length >= 2 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                {searchCityMatches.length > 0 && (
                  <div>
                    <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Cidades do Brasil</span>
                      <span>Toque para traçar rota</span>
                    </div>
                    {searchCityMatches.slice(0, 5).map((city) => {
                      const cityKey = `${city.name}-${city.state}`;
                      const isLoadingCity = routingCityKey === cityKey;
                      return (
                        <button
                          key={`sc-${city.id}-${cityKey}`}
                          type="button"
                          onClick={() => void handleRouteToCity(city)}
                          className="w-full px-3 py-2.5 flex items-center gap-2.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                        >
                          <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                            {isLoadingCity ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Building2 className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {city.name} - {city.state}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Cidade · {city.region}
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-1 rounded-lg whitespace-nowrap shrink-0">
                            Rota
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div>
                    <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Endereços e locais
                    </div>
                    {searchResults.slice(0, 6).map((place) => {
                      const dist = formatDistance(haversineDistanceM(driverLocation, place));
                      return (
                        <button
                          key={`inst-${place.id}`}
                          type="button"
                          onClick={() => void handleSelectPlace(place)}
                          className="w-full px-3 py-2.5 flex items-center gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {place.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {place.subtitle}
                            </div>
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                            {dist}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchLoading && searchResults.length === 0 && searchCityMatches.length === 0 && (
                  <div className="px-3 py-3 text-xs text-slate-500 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Buscando cidades e endereços...</span>
                  </div>
                )}

                {!searchLoading && searchResults.length === 0 && searchCityMatches.length === 0 && (
                  <div className="px-3 py-3 text-xs text-slate-500">
                    Nenhuma cidade ou local encontrado para &ldquo;{searchQuery}&rdquo;.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live street & GPS tracking card (works offline!) */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    gpsStatus === 'live'
                      ? 'bg-emerald-500 animate-pulse'
                      : gpsStatus === 'searching'
                      ? 'bg-blue-500 animate-pulse'
                      : gpsStatus === 'denied' || gpsStatus === 'error'
                      ? 'bg-red-500'
                      : 'bg-amber-500'
                  }`}
                />
                <span className="truncate">
                  {gpsStatus === 'live'
                    ? `GPS ao vivo${driverAccuracyM ? ` · ±${Math.round(driverAccuracyM)} m` : ''}`
                    : gpsStatus === 'searching'
                    ? 'Buscando sinal GPS...'
                    : gpsStatus === 'denied'
                    ? 'Permissão bloqueada'
                    : gpsStatus === 'error'
                    ? 'Sem sinal GPS'
                    : gpsStatus === 'unsupported'
                    ? 'GPS indisponível'
                    : 'Última posição salva'}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                {currentStreet?.roadName ??
                  (gpsStatus === 'searching'
                    ? 'Aguardando localização do aparelho...'
                    : gpsStatus === 'denied'
                    ? 'Ative a localização do navegador'
                    : 'Posição ainda não obtida')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {[currentStreet?.neighborhood, currentStreet?.city || currentCity, currentStreet?.state]
                  .filter(Boolean)
                  .join(' · ') || 'Brasil'}
              </div>
            </div>
            <button
              type="button"
              onClick={gpsStatus === 'denied' || gpsStatus === 'error' ? locateMeOnce : toggleLiveTracking}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors ${
                gpsStatus === 'live'
                  ? 'bg-emerald-600 text-white'
                  : gpsStatus === 'denied' || gpsStatus === 'error'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>
                {gpsStatus === 'live'
                  ? 'Parar GPS'
                  : gpsStatus === 'denied' || gpsStatus === 'error'
                  ? 'Ativar GPS'
                  : 'Rastrear'}
              </span>
            </button>
          </div>

          {/* Driver Favorites: Casa & Trabalho */}
          <div className="grid grid-cols-2 gap-2">
            {(['casa', 'trabalho'] as const).map((slot) => {
              const saved = favorites[slot];
              const Icon = slot === 'casa' ? Home : Briefcase;
              const label = slot === 'casa' ? 'Casa' : 'Trabalho';
              return (
                <div
                  key={slot}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 flex items-center gap-2 min-w-0"
                >
                  <button
                    type="button"
                    onClick={() => (saved ? handleSelectSavedPlace(saved) : saveFavorite(slot))}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {saved ? saved.name : 'Salvar atual'}
                      </div>
                    </div>
                  </button>
                  {saved && (
                    <button
                      type="button"
                      onClick={() => clearFavorite(slot)}
                      className="p-1 text-slate-400 hover:text-red-500 shrink-0"
                      aria-label={`Remover ${label}`}
                      title={`Remover ${label}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Recent destinations */}
          {recentPlaces.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Destinos recentes
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scroll">
                {recentPlaces.slice(0, 6).map((rp, i) => (
                  <button
                    key={`${rp.name}-${i}`}
                    type="button"
                    onClick={() => handleSelectSavedPlace(rp)}
                    className="min-h-[34px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 max-w-[180px] truncate"
                  >
                    {rp.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Search mode metadata */}
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
            <span>
              {searchLoading
                ? 'Buscando endereços...'
                : searchSource === 'offline-local'
                ? 'Busca local offline (regiões salvas)'
                : searchSource.includes('nominatim')
                ? 'Resultados OpenStreetMap + locais'
                : 'Locais rápidos em memória'}
            </span>
            {currentCity && <span>{currentCity}</span>}
          </div>

          {/* Nearby categories strip (bares, mercados, postos, farmácias, etc.) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Por perto no mapa
              </h3>
              {nearbyCategory && (
                <button
                  type="button"
                  onClick={() => {
                    setNearbyCategory(null);
                    setNearbyPlaces([]);
                  }}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Limpar pinos
                </button>
              )}
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scroll">
              {NEARBY_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleFetchNearby(cat.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    nearbyCategory === cat.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            {nearbyLoading && (
              <div className="text-[11px] text-blue-600 dark:text-blue-400">
                Buscando locais reais próximos...
              </div>
            )}
            {nearbyCategory && !nearbyLoading && nearbyPlaces.length > 0 && (
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 custom-scroll rounded-xl border border-slate-100 dark:border-slate-800 px-2.5">
                {nearbyPlaces.slice(0, 12).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPlace(p)}
                    className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {p.subtitle}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums shrink-0">
                      {formatDistance(haversineDistanceM(driverLocation, p))}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Search results */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {searchResults.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum local encontrado. {isEffectivelyOffline && 'Baixe a região desejada na aba Offline.'}
              </div>
            ) : (
              searchResults.map((place) => {
                const dist = formatDistance(haversineDistanceM(driverLocation, place));
                return (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => handleSelectPlace(place)}
                    className="w-full py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg px-1.5 -mx-1.5 transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {place.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {place.subtitle} · {place.category}
                      </div>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {dist}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* ALL 5,570 BRAZILIAN CITIES (IBGE OFFICIAL API) */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Cidades do Brasil</span>
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {ibgeTotalCount > 0 ? `${ibgeTotalCount.toLocaleString('pt-BR')} municípios` : 'IBGE oficial'}
              </span>
            </div>
            <input
              type="text"
              value={citySearchQuery}
              onChange={(e) => setCitySearchQuery(e.target.value)}
              placeholder={isEffectivelyOffline ? 'Offline — conecte p/ buscar outras cidades' : 'Buscar qualquer cidade do Brasil (ex: Recife, Manaus...)'}
              disabled={isEffectivelyOffline}
              className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {!isEffectivelyOffline && (
              <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1.5 custom-scroll">
                {ibgeLoading && ibgeCities.length === 0 ? (
                  <span className="text-[11px] text-slate-500">Carregando municípios do IBGE...</span>
                ) : (
                  ibgeCities.slice(0, 20).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => void handleRouteToCity(c)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 transition-colors flex items-center gap-1"
                    >
                      <span>{c.name} · {c.state}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Quick traffic summary (filtered by driver proximity) */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Trânsito nas vias próximas
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {trafficUpdatedAt
                  ? `${isEffectivelyOffline ? 'Salvo ' : ''}${formatTimeClock(trafficUpdatedAt)}`
                  : 'Carregando...'}
              </span>
            </div>
            {(() => {
              const nearbyTraffic = hasGpsFix
                ? traffic.filter((seg) => {
                    const mid = seg.points[Math.floor(seg.points.length / 2)];
                    return mid && haversineDistanceM(driverLocation, { lat: mid[0], lng: mid[1] }) <= 120000;
                  })
                : traffic;
              if (nearbyTraffic.length === 0) {
                return (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Sem corredores de fluxo ao vivo cadastrados a até 120 km de {currentCity || 'sua posição'}. Os alertas da comunidade e os radares locais funcionam normalmente.
                  </p>
                );
              }
              return nearbyTraffic.slice(0, 4).map((seg) => {
                const colorCls =
                  seg.severity === 'parado'
                    ? 'text-red-700 dark:text-red-400'
                    : seg.severity === 'intenso'
                    ? 'text-orange-700 dark:text-orange-400'
                    : seg.severity === 'moderado'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400';
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => {
                      const mid = seg.points[Math.floor(seg.points.length / 2)];
                      setFlyToTarget({ lat: mid[0], lng: mid[1], zoom: 13, ts: Date.now() });
                      setFollowDriver(false);
                      setMobileSheetOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 py-2 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {seg.roadName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {seg.direction} · {seg.avgSpeedKmh} km/h
                      </div>
                    </div>
                    <div className={`text-xs font-semibold tabular-nums whitespace-nowrap ${colorCls}`}>
                      {seg.delayMin > 0 ? `+${seg.delayMin} min` : 'Livre'}
                    </div>
                  </button>
                );
              });
            })()}
          </div>

          {/* Transparent layer notes */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed space-y-1">
            <p>
              <strong className="text-slate-700 dark:text-slate-300">Semáforos:</strong> exibe pontos cadastrados no OpenStreetMap. A fase do sinal ao vivo exige fonte municipal dedicada.
            </p>
            <p>
              <strong className="text-slate-700 dark:text-slate-300">Blitz e fiscalização:</strong> apenas avisos públicos e bloqueios confirmados; sem rastreamento policial em tempo real.
            </p>
          </div>
        </div>
      );
    }

    if (activeTab === 'rota') {
      return (
        <div className="space-y-4 pb-6">
          {/* Origin & Destination selectors */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
              <div className="w-2.5 h-2.5 rounded-full bg-slate-900 dark:bg-white shrink-0 ml-1" />
              <input
                type="text"
                readOnly
                value={originLabel}
                className="flex-1 bg-transparent text-xs font-medium text-slate-800 dark:text-slate-200 truncate focus:outline-none"
              />
              <button
                type="button"
                onClick={locateMeOnce}
                className="text-xs text-blue-600 dark:text-blue-400 font-medium px-2 py-1 hover:underline whitespace-nowrap"
              >
                GPS
              </button>
            </div>

            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80">
              <Flag className="w-3.5 h-3.5 text-red-600 shrink-0 ml-0.5" />
              <button
                type="button"
                onClick={() => setActiveTab('explorar')}
                className="flex-1 text-left text-xs font-medium text-slate-900 dark:text-slate-100 truncate"
              >
                {destinationLabel || 'Toque para digitar cidade ou destino'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('explorar')}
                className="text-xs text-blue-600 dark:text-blue-400 font-semibold px-2 py-1 hover:underline whitespace-nowrap"
              >
                Buscar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMapClickMode('destination');
                  setMobileSheetOpen(false);
                  showToast('Toque no mapa para definir o destino.');
                }}
                className="text-xs text-slate-600 dark:text-slate-300 font-medium px-2 py-1 hover:underline whitespace-nowrap"
              >
                Mapa
              </button>
            </div>

            {/* Quick driver shortcuts: Casa, Trabalho & Recentes */}
            <div className="flex gap-1.5 flex-wrap pt-0.5">
              {favorites.casa && (
                <button
                  type="button"
                  onClick={() => handleSelectSavedPlace(favorites.casa!)}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Home className="w-3 h-3" />
                  Casa
                </button>
              )}
              {favorites.trabalho && (
                <button
                  type="button"
                  onClick={() => handleSelectSavedPlace(favorites.trabalho!)}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Briefcase className="w-3 h-3" />
                  Trabalho
                </button>
              )}
              {recentPlaces.slice(0, 3).map((rp, i) => (
                <button
                  key={`rq-${rp.name}-${i}`}
                  type="button"
                  onClick={() => handleSelectSavedPlace(rp)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 transition-colors max-w-[160px] truncate"
                >
                  {rp.name}
                </button>
              ))}
              {!favorites.casa && !favorites.trabalho && recentPlaces.length === 0 && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Busque um endereço na aba Explorar, toque no mapa ou salve Casa/Trabalho.
                </span>
              )}
            </div>

            {/* Compact fuel cost calculator toggle */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowFuelEditor((v) => !v)}
                className="text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1.5 tabular-nums"
              >
                <Fuel className="w-3.5 h-3.5" />
                <span>
                  Custo estimado: {fuelSettings.kmPerLiter.toFixed(1)} km/L · {formatBrl(fuelSettings.pricePerLiter)}/L
                </span>
              </button>
              {showFuelEditor && (
                <div className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-2 gap-2">
                  <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Consumo (km/L)
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      max="60"
                      value={fuelSettings.kmPerLiter}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v > 0) {
                          setFuelSettings((prev) => ({ ...prev, kmPerLiter: v }));
                        }
                      }}
                      className="mt-1 w-full h-9 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </label>
                  <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Combustível (R$/L)
                    <input
                      type="number"
                      step="0.05"
                      min="0.5"
                      max="25"
                      value={fuelSettings.pricePerLiter}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v > 0) {
                          setFuelSettings((prev) => ({ ...prev, pricePerLiter: v }));
                        }
                      }}
                      className="mt-1 w-full h-9 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {calculatingRoute && (
            <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-300 py-3">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Calculando melhor rota{isEffectivelyOffline ? ' offline (grafo local)...' : '...'}</span>
            </div>
          )}

          {routeError && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {routeError}
            </div>
          )}

          {/* Route options */}
          {routes.length > 0 && (
            <div className="space-y-3">
              <div className="space-y-2">
                {routes.map((r) => {
                  const selected = r.id === (selectedRoute?.id ?? '');
                  const fuelCost = estimateFuelCostBrl(r.distanceM, fuelSettings);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedRouteId(r.id);
                        setFitBoundsTarget({ bounds: r.geometry, ts: Date.now() });
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatDuration(r.durationS)}
                        </span>
                        <div className="flex items-center gap-2 tabular-nums">
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatBrl(fuelCost)}
                          </span>
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            {formatDistance(r.distanceM)}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        {r.label} · {r.source === 'offline-graph' ? 'Calculada offline' : 'OSRM online'}
                        {r.trafficDelayS > 0 ? ` · +${Math.round(r.trafficDelayS / 60)} min trânsito` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        {r.speedCamerasCount} radares · {r.trafficSignalsCount} semáforos
                        {r.citiesCrossed.length > 1 ? ` · ${r.citiesCrossed.join(' → ')}` : r.citiesCrossed[0] ? ` · ${r.citiesCrossed[0]}` : ''}
                      </div>
                      {r.passesRiskAreas.length > 0 && (
                        <div className="mt-1.5 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Atenção histórica: {r.passesRiskAreas.join(', ')}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Primary Start Route Action (Real GPS turn-by-turn) + Optional Simulate */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={startRealGpsNavigation}
                  className="flex-1 min-h-[54px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold flex items-center justify-center gap-2 shadow-lg transition-colors"
                >
                  <Navigation className="w-5 h-5" />
                  <span>Iniciar rota</span>
                </button>
                <button
                  type="button"
                  onClick={startSimulatedNavigation}
                  className="min-h-[54px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  title="Testar o trajeto simulando o carro na rota"
                >
                  <Play className="w-4 h-4" />
                  <span>Simular</span>
                </button>
              </div>

              {/* Turn-by-turn steps list */}
              {selectedRoute && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    Instruções passo a passo ({selectedRoute.steps.length})
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto custom-scroll">
                    {selectedRoute.steps.map((s, idx) => (
                      <div key={idx} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div className="flex items-start gap-2 min-w-0">
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span className="text-slate-800 dark:text-slate-200 leading-snug">
                            {s.instruction}
                          </span>
                        </div>
                        {s.distanceM > 0 && (
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                            {formatDistance(s.distanceM)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Persistent Trip History */}
          {tripHistory.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Histórico de viagens ({tripHistory.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const ids = tripHistory.map((t) => t.id);
                    setTripHistory([]);
                    if (authUser && !isEffectivelyOffline) {
                      clearTripsCloud(authUser, ids).catch(() => {});
                    }
                    showToast('Histórico limpo.');
                  }}
                  className="text-[11px] text-slate-500 hover:text-red-500 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Limpar
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto custom-scroll">
                {tripHistory.slice(0, 8).map((item) => (
                  <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.destinationLabel}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        {formatDistance(item.distanceM)} · {formatDuration(item.durationS)} · {formatTimeClock(item.finishedAt)}
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                      {formatBrl(item.estimatedFuelCostBrl)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (activeTab === 'alertas') {
      return (
        <div className="space-y-4 pb-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ocorrências ativas ({filteredIncidents.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {incidentsUpdatedAt
                  ? `${isEffectivelyOffline ? 'Dados salvos de ' : 'Atualizado às '}${formatTimeClock(incidentsUpdatedAt)}`
                  : 'Alertas vencidos são removidos automaticamente'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setReportLocation(driverLocation);
                setReportModalOpen(true);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Relatar
            </button>
          </div>

          {/* Filter controls */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scroll">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'blitz', label: 'Operação / Blitz' },
                { id: 'buraco', label: 'Buracos' },
                { id: 'objeto', label: 'Objetos' },
                { id: 'acidente', label: 'Acidentes' },
                { id: 'interdicao', label: 'Interdições' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAlertFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  alertFilter === f.id
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Real-time AI Accident Monitor (online grounded web check + 100% offline local engine) */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Monitor IA de Acidentes</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {isEffectivelyOffline
                    ? 'Modo offline: avisa por voz usando direção, velocidade e alertas salvos.'
                    : 'Busca ocorrências reais em fontes públicas e continua avisando offline.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => runLiveAccidentScan(true, false)}
                disabled={liveScanLoading}
                className="min-h-[36px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[11px] font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${liveScanLoading ? 'animate-spin' : ''}`} />
                <span>{isEffectivelyOffline ? 'Briefing IA' : liveScanLoading ? 'Buscando...' : 'Buscar reais'}</span>
              </button>
            </div>

            {liveScanError && (
              <div className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                {liveScanError}
              </div>
            )}

            {liveScanResult && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{liveScanResult.city}{liveScanResult.state ? ` · ${liveScanResult.state}` : ''}</span>
                  <span>
                    {isEffectivelyOffline ? 'Salvo às ' : 'Verificado às '}
                    {formatTimeClock(liveScanResult.scannedAt)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                  {liveScanResult.summary}
                </p>
                {liveScanResult.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {liveScanResult.sources.slice(0, 3).map((src, idx) => (
                      <a
                        key={`${src.url}-${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-blue-700 dark:text-blue-400 hover:underline max-w-[200px] truncate"
                      >
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{src.title || 'Fonte pública'}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!liveScanResult && !liveScanError && (
              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                {buildOfflineAccidentBriefing({
                  city: currentStreet?.city || currentCity,
                  driverLocation,
                  incidents: activeIncidents,
                  activeRoute: selectedRoute,
                  isOffline: isEffectivelyOffline,
                })}
              </div>
            )}
          </div>

          {/* Incident rows */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredIncidents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center leading-relaxed">
                Nenhum alerta real ativo neste filtro.
                <br />
                Sem dados fictícios: toque em <strong>Buscar reais</strong> ou <strong>Relatar</strong>.
              </p>
            ) : (
              filteredIncidents.map((inc) => {
                const dist = formatDistance(haversineDistanceM(driverLocation, inc));
                const safeUrl =
                  inc.sourceUrl && /^https?:\/\//i.test(inc.sourceUrl) ? inc.sourceUrl : null;
                return (
                  <div key={inc.id} className="py-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFlyToTarget({ lat: inc.lat, lng: inc.lng, zoom: 15, ts: Date.now() });
                          setFollowDriver(false);
                          setMobileSheetOpen(false);
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {estimateIncidentCategoryLabel(inc.category)} · {inc.title}
                          </span>
                          {inc.severity === 'critico' && (
                            <span className="text-[10px] font-bold text-red-700 dark:text-red-400">
                              Crítico
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {inc.roadName} · {inc.direction} · {dist} · {relativeMinutesAgo(inc.createdAt)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {inc.sourceLabel}
                          {inc.pendingSync ? ' · Pendente envio' : ''}
                        </div>
                      </button>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pt-0.5">
                      {!inc.pendingSync && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleVoteIncident(inc.id, 'confirm')}
                            className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-[11px] font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1 tabular-nums"
                          >
                            <ThumbsUp className="w-3 h-3" />
                            Ainda lá ({inc.confirmations})
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVoteIncident(inc.id, 'gone')}
                            className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1 tabular-nums"
                          >
                            <Check className="w-3 h-3" />
                            Liberado ({inc.goneVotes})
                          </button>
                        </>
                      )}
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[32px] px-2.5 rounded-lg border border-blue-200 dark:border-blue-800 text-[11px] font-medium text-blue-700 dark:text-blue-400 inline-flex items-center gap-1 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Fonte
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Risk areas with explicit source & date */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Áreas de atenção histórica ({riskAreas.length})
            </h3>
            {riskAreas.map((area) => (
              <button
                key={area.id}
                type="button"
                onClick={() => {
                  const pt = area.polygon[0];
                  setFlyToTarget({ lat: pt[0], lng: pt[1], zoom: 13, ts: Date.now() });
                  setMobileSheetOpen(false);
                }}
                className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {area.name}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                  Fonte: {area.source} · Ref.: {area.referenceDate}
                </div>
                <div className="text-[11px] text-amber-800 dark:text-amber-300 mt-1">
                  {area.disclaimer}
                </div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    return (
      <OfflinePanel
        availableRegions={availableRegions}
        downloadedRegions={downloadedRegions}
        downloadingRegionId={downloadingRegionId}
        downloadProgress={downloadProgress}
        storageStats={storageStats}
        autoCachedAreasCount={downloadedRegions.length}
        savedRoutesCount={savedRoutesCount}
        pendingReports={pendingReports}
        isBrowserOnline={isBrowserOnline}
        settings={settings}
        lastSyncedAt={trafficUpdatedAt}
        onDownloadRegion={handleDownloadRegion}
        onDownloadVisibleArea={handleDownloadVisibleArea}
        onDeleteRegion={handleDeleteRegion}
        onFocusRegion={(reg) => {
          setFlyToTarget({ lat: reg.center.lat, lng: reg.center.lng, zoom: 11, ts: Date.now() });
          setMobileSheetOpen(false);
        }}
        onSyncPending={syncPendingReports}
        onClearCache={handleClearCache}
        onUpdateSettings={updateSettings}
        onTestVoice={() => voiceNav.testVoice()}
      />
    );
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-slate-950 text-white gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
        <span className="font-display text-sm font-semibold tracking-wide text-slate-300">
          Carregando RotaLivre...
        </span>
      </div>
    );
  }

  if (!authUser && !guestMode) {
    return <LoginScreen darkMode={settings.darkMode} onSkipToLocal={handleSkipToLocal} />;
  }

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* FULL-VIEWPORT MAP */}
      <NavigationMap
        darkMode={settings.darkMode}
        mapStyle={mapStyle}
        mapLabels={mapLabels}
        isEffectivelyOffline={isEffectivelyOffline}
        center={mapCenter}
        zoom={mapZoom}
        driverLocation={driverLocation}
        driverHeading={driverHeading}
        driverAccuracyM={driverAccuracyM}
        hasGpsFix={hasGpsFix}
        driverSpeedKmh={driverSpeedKmh}
        vehicleType={vehicleType}
        origin={origin}
        destination={destination}
        routes={routes}
        selectedRouteId={selectedRouteId}
        traffic={traffic}
        cameras={mergedCameras}
        signals={mergedSignals}
        roadFeatures={mergedRoadFeatures}
        incidents={activeIncidents}
        riskAreas={riskAreas}
        cities={mergedCities}
        offlineRegions={downloadedRegions}
        nearbyPlaces={nearbyPlaces}
        layers={layers}
        isNavigating={isNavigating}
        followDriver={followDriver}
        onMapMove={handleMapMove}
        onMapClick={handleMapClick}
        onSelectRoute={handleSelectRouteCallback}
        onVoteIncident={handleVoteIncident}
        onNavigateToPlace={handleSelectPlace}
        onUserPan={handleUserPanCallback}
        flyToTarget={flyToTarget}
        fitBoundsTarget={fitBoundsTarget}
      />

      {/* FLOATING ROUTE PREVIEW & ONE-TAP "INICIAR ROTA" BAR (when a route is calculated) */}
      {!isNavigating && !mobileSheetOpen && selectedRoute && (
        <div className="fixed bottom-[76px] lg:bottom-5 left-3 right-16 lg:right-auto lg:left-[404px] z-20 lg:w-[400px] rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-2xl backdrop-blur-md p-3 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                {formatDuration(selectedRoute.durationS)}
              </span>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                · {formatDistance(selectedRoute.distanceM)}
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {destinationLabel || 'Destino selecionado'}
            </div>
          </div>
          <button
            type="button"
            onClick={startRealGpsNavigation}
            className="min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center gap-1.5 shadow-md whitespace-nowrap shrink-0 transition-colors"
          >
            <Navigation className="w-4 h-4" />
            <span>Iniciar rota</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRoutes([]);
              setSelectedRouteId(null);
              setDestination(null);
              setDestinationLabel('');
            }}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            aria-label="Cancelar rota"
            title="Cancelar rota"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* COMPACT LIVE STREET & COPILOT STRIP ON MAP (when not navigating and no route preview) */}
      {!isNavigating && !mobileSheetOpen && !selectedRoute && currentStreet && (
        <div className="fixed bottom-[76px] lg:bottom-5 left-3 lg:left-[404px] z-20 max-w-[68vw] sm:max-w-sm rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-lg backdrop-blur-md px-3.5 py-2 flex items-center gap-2.5">
          <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {currentStreet.roadName}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {[
                currentStreet.city || currentCity,
                gpsStatus === 'live'
                  ? driverAccuracyM
                    ? `GPS ±${Math.round(driverAccuracyM)} m`
                    : 'GPS ao vivo'
                  : currentStreet.source === 'offline-graph'
                  ? 'offline'
                  : 'última posição',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleToggleCopilot(!settings.copilotActive)}
            className={`min-h-[30px] px-2.5 rounded-lg text-[10px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap ${
              settings.copilotActive
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                : 'bg-emerald-600 text-white'
            }`}
            title={settings.copilotActive ? 'Parar Copiloto IA' : 'Iniciar Copiloto IA'}
          >
            {settings.copilotActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{settings.copilotActive ? 'Parar IA' : 'Iniciar IA'}</span>
          </button>
        </div>
      )}

      {/* NON-INTRUSIVE GPS STATUS BANNER (only when searching/denied/error & not navigating) */}
      {!isNavigating &&
        (gpsStatus === 'searching' || gpsStatus === 'denied' || gpsStatus === 'error') && (
          <div
            className={`fixed ${
              isEffectivelyOffline
                ? handsFree.isAiSpeaking || favorites.casa || favorites.trabalho
                  ? 'top-[156px] lg:top-12'
                  : 'top-[112px] lg:top-12'
                : handsFree.isAiSpeaking || favorites.casa || favorites.trabalho
                ? 'top-[116px] lg:top-3'
                : 'top-[72px] lg:top-3'
            } left-1/2 -translate-x-1/2 lg:left-[calc(50%+190px)] z-30 max-w-[92vw] px-3.5 py-2 rounded-xl shadow-lg flex items-center gap-2.5 text-xs font-medium ${
              gpsStatus === 'denied' || gpsStatus === 'error'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                : 'bg-blue-600 text-white'
            }`}
          >
            <Crosshair className={`w-4 h-4 shrink-0 ${gpsStatus === 'searching' ? 'animate-pulse' : ''}`} />
            <span className="truncate">
              {gpsStatus === 'searching'
                ? 'Buscando sua localização real via GPS...'
                : gpsStatus === 'denied'
                ? 'Permissão de localização negada pelo navegador.'
                : 'Não foi possível obter sinal GPS agora.'}
            </span>
            <button
              type="button"
              onClick={locateMeOnce}
              className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-[11px] font-semibold whitespace-nowrap shrink-0"
            >
              {gpsStatus === 'searching' ? 'Tentar' : 'Ativar GPS'}
            </button>
          </div>
        )}

      {/* REAL OFFLINE STALE DATA NOTICE (only shown when offline!) */}
      {isEffectivelyOffline && !isNavigating && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-40 lg:left-[calc(50%+190px)] max-w-[92vw] px-3.5 py-2 rounded-xl bg-amber-600 text-white shadow-lg flex items-center gap-2 text-xs font-medium">
          <CloudOff className="w-4 h-4 shrink-0" />
          <span className="truncate">
            Offline automático · mapa e rotas salvas{trafficUpdatedAt ? ` (trânsito ${formatTimeClock(trafficUpdatedAt)})` : ''}
          </span>
        </div>
      )}

      {/* TOAST FEEDBACK */}
      {toast && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 lg:left-[calc(50%+190px)] z-50 max-w-[90vw] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}

      {/* ACTIVE NAVIGATION HUD */}
      {isNavigating && selectedRoute && (
        <NavigationHUD
          route={selectedRoute}
          currentStep={navMetrics.currentStep}
          distanceToStepM={navMetrics.distanceToStepM}
          remainingDistanceM={navMetrics.remainingDistanceM}
          remainingDurationS={navMetrics.remainingDurationS}
          speedKmh={driverSpeedKmh}
          speedLimitKmh={activeSpeedLimit.value}
          speedLimitSource={activeSpeedLimit.source}
          currentCity={currentCity}
          currentStreetName={currentStreet?.roadName ?? null}
          cityTransition={cityTransition}
          nearbyCamera={nearbyCamera}
          nearbyIncident={nearbyIncident}
          activeAccidentRisk={activeAccidentRisk}
          activeRiskArea={activeRiskArea}
          isSimulating={isSimulating}
          isPaused={isPaused}
          voiceEnabled={settings.voiceEnabled}
          copilotActive={settings.copilotActive}
          recalculating={recalculating}
          voiceConvState={handsFree.state}
          voiceConvEnabled={handsFree.enabled}
          voiceConvSupported={handsFree.supported}
          isAiSpeaking={handsFree.isAiSpeaking}
          heardTranscript={handsFree.heardTranscript}
          onToggleVoiceConversation={handleToggleVoiceConversation}
          onStopSpeaking={handleStopSpeaking}
          onToggleVoice={() => {
            const next = !settings.voiceEnabled;
            updateSettings({ voiceEnabled: next });
            if (!next) voiceNav.stop();
          }}
          onToggleCopilot={() => handleToggleCopilot(!settings.copilotActive)}
          onTogglePause={() => setIsPaused((p) => !p)}
          onSimulateDetour={handleSimulateDetour}
          onRecalculate={() => destination && calculateRoute(driverLocation, destination, true)}
          onEndNavigation={endNavigation}
          onOpenReport={() => {
            setReportLocation(driverLocation);
            setReportModalOpen(true);
          }}
          onQuickAISummary={speakQuickBriefing}
        />
      )}

      {/* DESKTOP LEFT SIDEBAR */}
      {!isNavigating && (
        <aside className="hidden lg:flex flex-col fixed top-0 left-0 bottom-0 w-[380px] z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-r border-slate-200 dark:border-slate-800 shadow-xl">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              RotaLivre
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => updateSettings({ darkMode: !settings.darkMode })}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Alternar tema dia/noite"
                title={settings.darkMode ? 'Modo dia' : 'Modo noite'}
              >
                {settings.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReportLocation(driverLocation);
                  setReportModalOpen(true);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Relatar
              </button>
            </div>
          </div>

          {/* Dedicated Voice IA Bar inside sidebar (never overlaps the map or street card) */}
          <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleVoiceConversation}
                className={`flex-1 min-h-[42px] px-3.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                  handsFree.isAiSpeaking
                    ? 'bg-blue-600 hover:bg-blue-700 text-white ring-2 ring-blue-300'
                    : handsFree.state === 'listening'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-2 ring-emerald-300 animate-pulse'
                    : handsFree.state === 'standby'
                    ? 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 shadow-sm'
                    : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100'
                }`}
                aria-label={handsFree.state === 'listening' ? 'Encerrar conversa com IA' : 'Chamar IA por voz'}
              >
                {handsFree.enabled ? <Mic className="w-4 h-4 shrink-0" /> : <MicOff className="w-4 h-4 shrink-0" />}
                <span>
                  {handsFree.isAiSpeaking
                    ? 'Parar IA'
                    : handsFree.state === 'listening'
                    ? 'Ouvindo você...'
                    : handsFree.state === 'thinking'
                    ? 'Pensando...'
                    : handsFree.state === 'standby'
                    ? 'Diga "Ei IA"'
                    : 'Falar IA'}
                </span>
              </button>

              {handsFree.isAiSpeaking && (
                <button
                  type="button"
                  onClick={handleStopSpeaking}
                  className="min-h-[42px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  aria-label="Parar a fala da IA"
                >
                  <VolumeX className="w-4 h-4 shrink-0" />
                  <span>Parar fala</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span
                className={`truncate font-medium ${
                  handsFree.state === 'listening'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : handsFree.state === 'denied'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {handsFree.state === 'denied'
                  ? 'Permita o microfone uma vez.'
                  : handsFree.isAiSpeaking
                  ? 'Diga "para" para silenciar.'
                  : handsFree.state === 'listening'
                  ? 'Pode falar agora...'
                  : 'Só responde quando chamar ("Ei IA").'}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateSettings({ speakOnlyWhenCalled: !settings.speakOnlyWhenCalled })
                }
                className={`px-2 py-0.5 rounded-md font-semibold shrink-0 transition-colors ${
                  settings.speakOnlyWhenCalled
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                }`}
                title="Alternar se a IA também lê alertas de trânsito e radares automaticamente"
              >
                {settings.speakOnlyWhenCalled ? 'Alertas: mudo' : 'Alertas: voz'}
              </button>
            </div>

            {(favorites.casa || favorites.trabalho) && (
              <div className="flex items-center gap-2">
                {favorites.casa && (
                  <button
                    type="button"
                    onClick={() => handleSelectSavedPlace(favorites.casa!)}
                    className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-xs hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Home className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>Casa</span>
                  </button>
                )}
                {favorites.trabalho && (
                  <button
                    type="button"
                    onClick={() => handleSelectSavedPlace(favorites.trabalho!)}
                    className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium text-xs hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Briefcase className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Trabalho</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Primary Segmented Tabs */}
          <nav className="grid grid-cols-5 gap-1 p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
            {(
              [
                { id: 'explorar', label: 'Explorar', icon: Compass },
                { id: 'rota', label: 'Rota', icon: RouteIcon },
                { id: 'ia', label: 'IA', icon: Bot },
                { id: 'alertas', label: 'Alertas', icon: AlertTriangle },
                { id: 'offline', label: 'Offline', icon: Download },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-5 pt-4 custom-scroll">
            {renderPanelContent()}
          </div>
        </aside>
      )}

      {/* MAP FLOATING ACTION CONTROLS (Right side) */}
      <div className={`fixed right-3 z-20 flex flex-col gap-2 ${isNavigating ? 'bottom-44' : 'bottom-24 lg:bottom-6'}`}>
        {/* Legend button & visual icon reference */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowLegendMenu((v) => !v);
              setShowLayerMenu(false);
              setShowVehicleMenu(false);
            }}
            className={`w-11 h-11 rounded-2xl border shadow-lg flex items-center justify-center transition-colors backdrop-blur-md ${
              showLegendMenu
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                : 'bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
            aria-label="Legenda dos ícones do mapa"
            title="Legenda dos ícones"
          >
            <Info className="w-5 h-5" />
          </button>

          {showLegendMenu && (
            <div className="absolute right-14 bottom-0 w-72 max-h-[70dvh] overflow-y-auto custom-scroll rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-2xl p-3.5 space-y-3 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>Legenda do mapa</span>
                <button
                  type="button"
                  onClick={() => setShowLegendMenu(false)}
                  className="text-slate-400 hover:text-slate-600"
                  aria-label="Fechar legenda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Traffic flow scale with real car-queue icons */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Trânsito nas vias (ícones de carro)
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px] font-semibold text-center">
                  <div className="flex flex-col items-center gap-1">
                    <img src={legendIcons.trafficLight} alt="Livre" className="w-6 h-6 object-contain" />
                    <div className="w-full h-1.5 rounded-full bg-emerald-500" />
                    <span className="text-slate-600 dark:text-slate-300">Livre</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <img src={legendIcons.trafficModerate} alt="Moderado" className="w-6 h-6 object-contain" />
                    <div className="w-full h-1.5 rounded-full bg-amber-500" />
                    <span className="text-slate-600 dark:text-slate-300">Moderado</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <img src={legendIcons.trafficHeavy} alt="Intenso" className="w-6 h-6 object-contain" />
                    <div className="w-full h-1.5 rounded-full bg-orange-600" />
                    <span className="text-slate-600 dark:text-slate-300">Intenso</span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <img src={legendIcons.trafficStopped} alt="Parado" className="w-6 h-6 object-contain" />
                    <div className="w-full h-1.5 rounded-full bg-red-700" />
                    <span className="text-slate-600 dark:text-slate-300">Parado</span>
                  </div>
                </div>
              </div>

              {/* Core driver icons */}
              <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Fiscalização e alertas
                </div>
                <div className="grid grid-cols-1 gap-1.5 text-[11px] text-slate-700 dark:text-slate-200">
                  {[
                    { icon: legendIcons.trafficHeavy, label: 'Trânsito / lentidão', hint: 'Faixa e ícone de atraso' },
                    { icon: legendIcons.blitz, label: 'Blitz / operação', hint: 'Relatos e fontes públicas' },
                    { icon: legendIcons.signal, label: 'Semáforo', hint: 'Cadastrado no mapa' },
                    { icon: legendIcons.camera, label: 'Radar / velocidade', hint: 'Limite sinalizado' },
                    { icon: legendIcons.enforcement, label: 'Fiscalização / balança', hint: 'Postos de controle' },
                    { icon: legendIcons.police, label: 'Posto policial / PRF', hint: 'Unidades fixas' },
                  ].map((entry) => (
                    <div key={entry.label} className="flex items-center gap-2.5">
                      <img
                        src={entry.icon}
                        alt={entry.label}
                        className="w-6 h-6 shrink-0 object-contain pointer-events-none"
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="font-semibold truncate">{entry.label}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{entry.hint}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Road incidents & safety */}
              <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Ocorrências e sinalização
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[10px] font-medium text-slate-700 dark:text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <img src={legendIcons.accident} alt="Acidente" className="w-5 h-5 shrink-0 object-contain" />
                    <span>Acidente</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <img src={legendIcons.pothole} alt="Buraco" className="w-5 h-5 shrink-0 object-contain" />
                    <span>Buraco</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <img src={legendIcons.closure} alt="Interdição" className="w-5 h-5 shrink-0 object-contain" />
                    <span>Interdição</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <img src={legendIcons.toll} alt="Pedágio" className="w-5 h-5 shrink-0 object-contain" />
                    <span>Pedágio</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <img src={legendIcons.bump} alt="Lombada" className="w-5 h-5 shrink-0 object-contain" />
                    <span>Lombada</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <img src={legendIcons.stop} alt="PARE" className="w-5 h-5 shrink-0 object-contain" />
                    <span>Placa PARE</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowLegendMenu(false);
                  setReportLocation(driverLocation);
                  setReportModalOpen(true);
                }}
                className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Relatar blitz ou trânsito</span>
              </button>
            </div>
          )}
        </div>

        {/* Vehicle type selector */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowVehicleMenu((v) => !v);
              setShowLayerMenu(false);
              setShowLegendMenu(false);
            }}
            className="w-11 h-11 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white border border-blue-500 shadow-lg flex items-center justify-center transition-colors backdrop-blur-md"
            aria-label="Selecionar tipo de veículo"
            title="Selecionar tipo de veículo"
          >
            <Car className="w-5 h-5" />
          </button>

          {showVehicleMenu && (
            <div className="absolute right-14 bottom-0 w-56 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-2xl p-3 space-y-2.5 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100 pb-1 border-b border-slate-100 dark:border-slate-800">
                <span>Tipo de veículo</span>
                <button
                  type="button"
                  onClick={() => setShowVehicleMenu(false)}
                  className="text-slate-400 hover:text-slate-600"
                  aria-label="Fechar seletor de veículo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {VEHICLE_OPTIONS.map((opt) => {
                  const selected = vehicleType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectVehicle(opt.id)}
                      className={`flex flex-col items-center justify-center gap-1 p-2 rounded-xl border text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-300'
                      }`}
                    >
                      <img
                        src={getVehicleDataUri(opt.id, 40)}
                        alt={opt.label}
                        className="w-10 h-10 object-contain pointer-events-none"
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Layer selector */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowLayerMenu((v) => !v);
              setShowVehicleMenu(false);
              setShowLegendMenu(false);
            }}
            className="w-11 h-11 rounded-2xl bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors backdrop-blur-md"
            aria-label="Camadas do mapa"
            title="Camadas do mapa"
          >
            <Layers className="w-5 h-5" />
          </button>

          {showLayerMenu && (
            <div className="absolute right-14 bottom-0 w-72 max-h-[70dvh] overflow-y-auto custom-scroll rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-2xl p-3 space-y-2 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100 pb-1 border-b border-slate-100 dark:border-slate-800">
                <span>Camadas e estilo</span>
                <button
                  type="button"
                  onClick={() => setShowLayerMenu(false)}
                  className="text-slate-400 hover:text-slate-600"
                  aria-label="Fechar camadas"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                  Estilo do mapa
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'detalhado', label: 'Ruas' },
                      { id: 'voyager', label: 'CARTO' },
                      { id: 'noturno', label: 'Noite' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleSelectMapStyle(st.id)}
                      className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        mapStyle === st.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-300'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                {(
                  [
                    { key: 'traffic', label: 'Trânsito ao vivo', icon: legendIcons.trafficHeavy, count: traffic.length },
                    { key: 'incidents', label: 'Blitz, acidentes e buracos', icon: legendIcons.blitz, count: activeIncidents.length },
                    { key: 'cameras', label: 'Radares e limites', icon: legendIcons.camera, count: mergedCameras.length },
                    { key: 'signals', label: 'Semáforos cadastrados', icon: legendIcons.signal, count: mergedSignals.length },
                    { key: 'police', label: 'Postos policiais / PRF', icon: legendIcons.police, count: featureCounts.police },
                    { key: 'enforcement', label: 'Fiscalização e balanças', icon: legendIcons.enforcement, count: featureCounts.enforcement },
                    { key: 'roadFeatures', label: 'Pedágio, lombada e pare', icon: legendIcons.bump, count: featureCounts.others },
                    { key: 'riskAreas', label: 'Áreas de atenção histórica', icon: null, count: riskAreas.length },
                    { key: 'cityBorders', label: 'Limites de município', icon: null, count: mergedCities.length },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-2 text-xs py-1 px-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0 text-slate-700 dark:text-slate-200">
                      {item.icon ? (
                        <img
                          src={item.icon}
                          alt=""
                          className="w-5 h-5 shrink-0 object-contain pointer-events-none"
                        />
                      ) : (
                        <span
                          className={`w-5 h-5 shrink-0 rounded-md border flex items-center justify-center ${
                            item.key === 'riskAreas'
                              ? 'bg-red-500/15 border-red-500/50 text-red-600 dark:text-red-400'
                              : 'bg-blue-500/15 border-blue-500/50 border-dashed text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {item.key === 'riskAreas' ? (
                            <ShieldAlert className="w-3 h-3" />
                          ) : (
                            <MapPin className="w-3 h-3" />
                          )}
                        </span>
                      )}
                      <span className="truncate font-medium">{item.label}</span>
                      {item.count > 0 && (
                        <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                          {item.count}
                        </span>
                      )}
                    </span>
                    <input
                      type="checkbox"
                      checked={layers[item.key]}
                      onChange={(e) =>
                        setLayers((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="w-4 h-4 accent-blue-600 shrink-0"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={locateMeOnce}
          className={`w-11 h-11 rounded-2xl border shadow-lg flex items-center justify-center transition-colors backdrop-blur-md ${
            hasGpsFix && !followDriver
              ? 'bg-blue-600 text-white border-blue-500 hover:bg-blue-700'
              : 'bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
          aria-label="Centralizar na minha localização"
          title={hasGpsFix && !followDriver ? 'Centralizar no meu GPS' : 'Minha localização'}
        >
          <Crosshair className="w-5 h-5" />
        </button>

        {!isNavigating && (
          <button
            type="button"
            onClick={() => updateSettings({ darkMode: !settings.darkMode })}
            className="lg:hidden w-11 h-11 rounded-2xl bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center justify-center backdrop-blur-md"
            aria-label="Alternar tema dia/noite"
          >
            {settings.darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        )}
      </div>

      {/* MOBILE COMPACT TOP BAR (Includes Falar IA cleanly without overlapping the street card) */}
      {!isNavigating && !mobileSheetOpen && (
        <div
          className={`lg:hidden fixed ${
            isEffectivelyOffline ? 'top-12' : 'top-3'
          } left-3 right-3 z-20 pt-safe flex flex-col gap-2 pointer-events-none`}
        >
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab('explorar');
                setMobileSheetOpen(true);
              }}
              className="flex-1 min-w-0 h-12 px-3.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-lg backdrop-blur-md flex items-center gap-2 text-left"
            >
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-sm text-slate-600 dark:text-slate-300 truncate">
                {destinationLabel || 'Para onde vamos?'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleToggleVoiceConversation}
              className={`h-12 px-3.5 rounded-2xl font-bold text-xs shadow-lg flex items-center gap-1.5 shrink-0 transition-all whitespace-nowrap ${
                handsFree.isAiSpeaking
                  ? 'bg-blue-600 text-white ring-2 ring-blue-300'
                  : handsFree.state === 'listening'
                  ? 'bg-emerald-600 text-white ring-2 ring-emerald-300 animate-pulse'
                  : 'bg-slate-900/95 hover:bg-slate-800 text-white border border-white/20'
              }`}
              aria-label={handsFree.state === 'listening' ? 'Encerrar conversa com IA' : 'Chamar IA por voz'}
            >
              {handsFree.enabled ? <Mic className="w-4 h-4 shrink-0" /> : <MicOff className="w-4 h-4 shrink-0" />}
              <span>
                {handsFree.isAiSpeaking
                  ? 'Parar'
                  : handsFree.state === 'listening'
                  ? 'Ouvindo'
                  : handsFree.state === 'thinking'
                  ? '...'
                  : handsFree.state === 'standby'
                  ? 'Ei IA'
                  : 'Falar IA'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setReportLocation(driverLocation);
                setReportModalOpen(true);
              }}
              className="h-12 w-12 sm:w-auto sm:px-3.5 rounded-2xl bg-amber-500 text-slate-950 font-semibold text-xs shadow-lg flex items-center justify-center gap-1.5 shrink-0"
              aria-label="Relatar trânsito ou blitz"
              title="Relatar trânsito ou blitz"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Relatar</span>
            </button>
          </div>

          {(handsFree.isAiSpeaking || favorites.casa || favorites.trabalho) && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pointer-events-auto">
              {handsFree.isAiSpeaking && (
                <button
                  type="button"
                  onClick={handleStopSpeaking}
                  className="min-h-[38px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-lg ring-2 ring-red-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  aria-label="Parar a fala da IA"
                >
                  <VolumeX className="w-4 h-4 shrink-0" />
                  <span>Parar fala</span>
                </button>
              )}
              {favorites.casa && (
                <button
                  type="button"
                  onClick={() => handleSelectSavedPlace(favorites.casa!)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-semibold text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0 backdrop-blur-md"
                >
                  <Home className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Casa</span>
                </button>
              )}
              {favorites.trabalho && (
                <button
                  type="button"
                  onClick={() => handleSelectSavedPlace(favorites.trabalho!)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-semibold text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0 backdrop-blur-md"
                >
                  <Briefcase className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Trabalho</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* MOBILE SLIDE-UP SHEET */}
      {!isNavigating && mobileSheetOpen && (
        <div className="lg:hidden fixed inset-x-0 bottom-16 z-30 max-h-[72dvh] bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 rounded-t-3xl shadow-2xl flex flex-col">
          <button
            type="button"
            onClick={() => setMobileSheetOpen(false)}
            className="w-full py-2.5 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800"
          >
            <ChevronDown className="w-4 h-4" />
            <span>Recolher painel</span>
          </button>
          <div className="flex-1 overflow-y-auto px-4 pt-3 custom-scroll">
            {renderPanelContent()}
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM TAB BAR */}
      {!isNavigating && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center">
          {(
            [
              { id: 'explorar', label: 'Explorar', icon: Compass },
              { id: 'rota', label: 'Rota', icon: RouteIcon },
              { id: 'ia', label: 'IA', icon: Bot },
              { id: 'alertas', label: 'Alertas', icon: AlertTriangle },
              { id: 'offline', label: 'Offline', icon: Download },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id && mobileSheetOpen;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (activeTab === t.id) {
                    setMobileSheetOpen((v) => !v);
                  } else {
                    setActiveTab(t.id);
                    setMobileSheetOpen(true);
                  }
                }}
                className={`h-full flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                  active || activeTab === t.id
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="flex items-center gap-0.5">
                  {t.label}
                  {activeTab === t.id && !mobileSheetOpen && <ChevronUp className="w-3 h-3" />}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* REPORT MODAL */}
      <ReportModal
        isOpen={reportModalOpen}
        location={reportLocation}
        cityName={currentCity ?? ''}
        isEffectivelyOffline={isEffectivelyOffline}
        onClose={() => setReportModalOpen(false)}
        onSubmit={handleSubmitReport}
      />
    </div>
  );
}
