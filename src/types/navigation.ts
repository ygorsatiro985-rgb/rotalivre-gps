export type IncidentCategory =
  | 'buraco'
  | 'objeto'
  | 'acidente'
  | 'interdicao'
  | 'lentidao'
  | 'blitz';

export type TrafficSeverity = 'leve' | 'moderado' | 'intenso' | 'parado';

export type VehicleIconType = 'carro' | 'moto' | 'taxi' | 'suv';

export type RouteSource = 'osrm-online' | 'offline-graph' | 'fallback-corridor';

export type ManeuverType =
  | 'depart'
  | 'straight'
  | 'slight-left'
  | 'left'
  | 'sharp-left'
  | 'slight-right'
  | 'right'
  | 'sharp-right'
  | 'uturn'
  | 'roundabout'
  | 'arrive';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface SearchPlace {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  city: string;
  lat: number;
  lng: number;
  source: 'nominatim' | 'offline-poi';
}

export interface RouteStep {
  instruction: string;
  streetName: string;
  distanceM: number;
  durationS: number;
  maneuver: ManeuverType;
  location: LatLng;
  speedLimitKmh: number | null;
}

export interface RouteOption {
  id: string;
  label: string;
  geometry: [number, number][]; // [lat, lng]
  distanceM: number;
  durationS: number;
  trafficDelayS: number;
  steps: RouteStep[];
  source: RouteSource;
  calculatedAt: string;
  passesRiskAreas: string[];
  speedCamerasCount: number;
  trafficSignalsCount: number;
  citiesCrossed: string[];
}

export type AccidentRiskLevel = 'critico' | 'alto' | 'medio' | 'baixo';

export interface IncidentReport {
  id: string;
  category: IncidentCategory;
  title: string;
  description: string;
  direction: string; // e.g., "Sentido Centro"
  roadName: string;
  city: string;
  lat: number;
  lng: number;
  createdAt: string;
  expiresAt: string;
  confirmations: number;
  goneVotes: number;
  verifiedOfficial: boolean;
  sourceLabel: string;
  sourceUrl?: string;
  isGroundedWeb?: boolean;
  severity?: AccidentRiskLevel;
  pendingSync?: boolean;
}

export interface LiveAlertScanResult {
  city: string;
  state: string;
  summary: string;
  incidents: IncidentReport[];
  sources: Array<{ title?: string; url: string }>;
  scannedAt: string;
  engine: 'public-news-rss' | 'gemini-search-grounded';
}

export interface AccidentRiskAssessment {
  incident: IncidentReport;
  distanceM: number;
  bearingDeg: number;
  isAhead: boolean;
  onActiveRoute: boolean;
  riskLevel: AccidentRiskLevel;
  score: number;
  speakMessage: string;
  shortAdvice: string;
}

export interface TrafficSegment {
  id: string;
  roadName: string;
  direction: string;
  severity: TrafficSeverity;
  avgSpeedKmh: number;
  freeFlowSpeedKmh: number;
  delayMin: number;
  points: [number, number][]; // [lat, lng]
  updatedAt: string;
  source: string;
}

export interface SpeedCamera {
  id: string;
  name: string;
  roadName: string;
  city: string;
  lat: number;
  lng: number;
  maxSpeedKmh: number | null;
  direction: string;
  cameraType: 'fixo' | 'semaforico' | 'rodoviario' | 'lombada';
  source: string;
  reliableLimit: boolean;
}

export interface TrafficSignal {
  id: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  source: string;
}

export type RoadFeatureType = 'lombada' | 'faixa' | 'pare' | 'pedagio' | 'policia' | 'fiscalizacao';

export interface RoadFeature {
  id: string;
  type: RoadFeatureType;
  name: string;
  lat: number;
  lng: number;
  maxSpeedKmh?: number | null;
  source: string;
}

export interface MapLabelItem {
  id: string;
  kind: 'city' | 'town' | 'suburb' | 'highway';
  text: string;
  statePrefix?: string;
  roadNumber?: string;
  lat: number;
  lng: number;
}

export interface RiskArea {
  id: string;
  name: string;
  city: string;
  level: 'alto' | 'moderado';
  description: string;
  source: string;
  referenceDate: string;
  disclaimer: string;
  polygon: [number, number][]; // [lat, lng]
}

export interface CityBoundary {
  id: string;
  name: string;
  state: string;
  center: LatLng;
  polygon: [number, number][]; // [lat, lng]
  source: string;
}

export interface RoadNode {
  id: string;
  lat: number;
  lng: number;
}

export interface RoadEdge {
  from: string;
  to: string;
  name: string;
  distanceM: number;
  maxSpeedKmh: number | null;
  highway: string;
  oneway?: boolean;
}

export interface OfflineRegionPack {
  id: string;
  name: string;
  state: string;
  description: string;
  bounds: {
    south: number;
    west: number;
    north: number;
    east: number;
  };
  center: LatLng;
  zoomRange: [number, number];
  estimatedMb: number;
  downloadedAt?: string;
  tilesCached?: number;
  source: 'curated' | 'custom-osm' | 'auto-cache';
  nodes: RoadNode[];
  edges: RoadEdge[];
  pois: SearchPlace[];
  cameras: SpeedCamera[];
  signals: TrafficSignal[];
  roadFeatures?: RoadFeature[];
  cities: CityBoundary[];
}

export interface LayerVisibility {
  traffic: boolean;
  cameras: boolean;
  signals: boolean;
  police: boolean;
  enforcement: boolean;
  roadFeatures: boolean;
  incidents: boolean;
  riskAreas: boolean;
  cityBorders: boolean;
}

export interface NavigationSettings {
  voiceEnabled: boolean;
  copilotActive: boolean;
  alwaysListen: boolean;
  speakOnlyWhenCalled: boolean;
  soundAlertsEnabled: boolean;
  localNotificationsEnabled: boolean;
  cameraAlertDistanceM: number;
  announceTrafficSignals: boolean;
  announceCities: boolean;
  announceRiskAreas: boolean;
  avoidRiskAreas: boolean;
  simulateOffline: boolean;
  darkMode: boolean;
  speechRate: number;
}

export interface StreetLocationInfo {
  roadName: string;
  neighborhood: string;
  city: string;
  state: string;
  source: 'nominatim-live' | 'offline-graph' | 'city-polygon';
  updatedAt: string;
}

export interface BrazilianMunicipality {
  id: number;
  name: string;
  state: string;
  region: string;
}

export type NearbyCategory =
  | 'bar'
  | 'mercado'
  | 'posto'
  | 'farmacia'
  | 'restaurante'
  | 'hospital'
  | 'referencia';

export interface CityTransitionEvent {
  id: string;
  exitedCity: string | null;
  enteredCity: string;
  timestamp: string;
}

export type ActiveTab = 'explorar' | 'rota' | 'ia' | 'alertas' | 'offline';

export type GpsStatus =
  | 'searching'
  | 'live'
  | 'last-known'
  | 'denied'
  | 'error'
  | 'unsupported';

export interface SavedPlace {
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  city?: string;
}

export interface DriverFavorites {
  casa: SavedPlace | null;
  trabalho: SavedPlace | null;
}

export interface FuelSettings {
  kmPerLiter: number;
  pricePerLiter: number;
}

export interface TripHistoryItem {
  id: string;
  originLabel: string;
  destinationLabel: string;
  distanceM: number;
  durationS: number;
  estimatedFuelCostBrl: number;
  finishedAt: string;
  source: RouteSource;
}

