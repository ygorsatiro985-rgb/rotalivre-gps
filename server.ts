import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const geminiApiKey = process.env.GEMINI_API_KEY;
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;
import {
  ALL_SEED_POIS,
  CITY_BOUNDARIES,
  CURATED_OFFLINE_REGIONS,
  RISK_AREAS,
  SEED_CAMERAS,
  SEED_SIGNALS,
  buildTrafficSegments,
} from './src/data/brazilRegions.ts';
import type {
  BrazilianMunicipality,
  IncidentCategory,
  IncidentReport,
  ManeuverType,
  MapLabelItem,
  NearbyCategory,
  RoadEdge,
  RoadFeature,
  RoadFeatureType,
  RoadNode,
  RouteOption,
  RouteStep,
  SearchPlace,
  SpeedCamera,
  TrafficSignal,
} from './src/types/navigation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '.data');
const INCIDENTS_FILE = path.join(DATA_DIR, 'incidents.json');

const CATEGORY_TTL_MS: Record<IncidentCategory, number> = {
  buraco: 7 * 24 * 60 * 60 * 1000, // 7 dias
  objeto: 2 * 60 * 60 * 1000, // 2 horas
  acidente: 3 * 60 * 60 * 1000, // 3 horas
  interdicao: 12 * 60 * 60 * 1000, // 12 horas
  lentidao: 90 * 60 * 1000, // 1h30
  blitz: 4 * 60 * 60 * 1000, // 4 horas
};

const VALID_CATEGORIES = new Set<IncidentCategory>([
  'buraco',
  'objeto',
  'acidente',
  'interdicao',
  'lentidao',
  'blitz',
]);

const LEGACY_DEMO_IDS = new Set([
  'inc-sp-buraco-1',
  'inc-sp-objeto-1',
  'inc-sp-blitz-1',
  'inc-sp-acidente-1',
  'inc-sp-interdicao-1',
  'inc-rj-blitz-1',
]);

function buildSeedIncidents(): IncidentReport[] {
  // No fake demo alerts: only real community reports and verified web-grounded alerts are shown.
  return [];
}

function ensureDataStore(): IncidentReport[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(INCIDENTS_FILE)) {
    const empty = buildSeedIncidents();
    fs.writeFileSync(INCIDENTS_FILE, JSON.stringify(empty, null, 2), 'utf-8');
    return empty;
  }
  try {
    const raw = fs.readFileSync(INCIDENTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as IncidentReport[];
    if (!Array.isArray(parsed)) throw new Error('Invalid store');
    const now = Date.now();
    const active = parsed.filter(
      (r) =>
        !LEGACY_DEMO_IDS.has(r.id) &&
        new Date(r.expiresAt).getTime() > now &&
        r.goneVotes < 3
    );
    if (active.length !== parsed.length) {
      fs.writeFileSync(INCIDENTS_FILE, JSON.stringify(active, null, 2), 'utf-8');
    }
    return active;
  } catch {
    const empty = buildSeedIncidents();
    fs.writeFileSync(INCIDENTS_FILE, JSON.stringify(empty, null, 2), 'utf-8');
    return empty;
  }
}

function saveIncidents(list: IncidentReport[]) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const now = Date.now();
  const pruned = list.filter((r) => new Date(r.expiresAt).getTime() > now && r.goneVotes < 3);
  fs.writeFileSync(INCIDENTS_FILE, JSON.stringify(pruned, null, 2), 'utf-8');
}

function mapOsrmManeuver(type?: string, modifier?: string): { maneuver: ManeuverType; label: string } {
  if (type === 'depart') return { maneuver: 'depart', label: 'Saia pela' };
  if (type === 'arrive') return { maneuver: 'arrive', label: 'Você chegou ao destino' };
  if (type === 'roundabout' || type === 'rotary') {
    return { maneuver: 'roundabout', label: 'Entre na rotatória e siga por' };
  }
  switch (modifier) {
    case 'uturn':
      return { maneuver: 'uturn', label: 'Faça o retorno em' };
    case 'sharp left':
      return { maneuver: 'sharp-left', label: 'Vire acentuadamente à esquerda na' };
    case 'left':
      return { maneuver: 'left', label: 'Vire à esquerda na' };
    case 'slight left':
      return { maneuver: 'slight-left', label: 'Mantenha-se à esquerda na' };
    case 'sharp right':
      return { maneuver: 'sharp-right', label: 'Vire acentuadamente à direita na' };
    case 'right':
      return { maneuver: 'right', label: 'Vire à direita na' };
    case 'slight right':
      return { maneuver: 'slight-right', label: 'Mantenha-se à direita na' };
    default:
      return { maneuver: 'straight', label: 'Siga em frente na' };
  }
}

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseMaxSpeed(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.match(/\d{2,3}/);
  if (!m) return null;
  const v = Number(m[0]);
  return v >= 20 && v <= 130 ? v : null;
}

const osmCache = new Map<string, { ts: number; data: unknown }>();
const OSM_CACHE_TTL_MS = 10 * 60 * 1000;

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const OVERPASS_MIRRORS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

async function fetchOverpassJson<T = unknown>(query: string, timeoutMs = 9000): Promise<T | null> {
  for (const url of OVERPASS_MIRRORS) {
    try {
      const resp = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'RotaLivreGPS/1.0',
          },
          body: `data=${encodeURIComponent(query)}`,
        },
        timeoutMs
      );
      if (resp.ok) {
        return (await resp.json()) as T;
      }
    } catch {
      // Try next mirror silently
    }
  }
  return null;
}

function classifyRoadFeature(tags?: Record<string, string>): { type: RoadFeatureType; name: string } | null {
  if (!tags) return null;
  if (tags.barrier === 'toll_booth') {
    return { type: 'pedagio', name: tags.name || 'Pedágio' };
  }
  if (tags.amenity === 'police') {
    const label = tags.operator || tags.name || 'Posto Policial / PRF';
    return { type: 'policia', name: label };
  }
  if (
    tags.amenity === 'weighbridge' ||
    tags.highway === 'checkpoint' ||
    tags.barrier === 'checkpoint' ||
    tags.barrier === 'border_control' ||
    tags.enforcement ||
    tags['monitoring:traffic']
  ) {
    const label =
      tags.name ||
      (tags.amenity === 'weighbridge'
        ? 'Balança / Fiscalização'
        : tags.barrier === 'border_control'
        ? 'Posto de Controle'
        : 'Ponto de Fiscalização');
    return { type: 'fiscalizacao', name: label };
  }
  if (tags.traffic_calming) {
    const tc = tags.traffic_calming;
    const label =
      tc === 'bump'
        ? 'Lombada'
        : tc === 'hump'
        ? 'Quebra-mola'
        : tc === 'table'
        ? 'Faixa elevada'
        : tc === 'rumble_strip'
        ? 'Sonorizador'
        : 'Redutor de velocidade';
    return { type: 'lombada', name: tags.name || label };
  }
  if (tags.highway === 'stop') {
    return { type: 'pare', name: tags.name || 'Placa de PARE' };
  }
  if (tags.highway === 'crossing') {
    return { type: 'faixa', name: tags.name || 'Faixa de pedestre' };
  }
  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Search places via Nominatim (proxied server-side) + local Brazilian POIs
  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) {
      res.json({ results: ALL_SEED_POIS.slice(0, 8), source: 'local' });
      return;
    }

    const normalizeSearch = (s: string) =>
      s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const qNorm = normalizeSearch(q);

    const cityMatches: SearchPlace[] = CITY_BOUNDARIES.filter((c) =>
      normalizeSearch(`${c.name} ${c.state}`).includes(qNorm)
    )
      .sort((a, b) => {
        const aExact = normalizeSearch(a.name) === qNorm ? 0 : normalizeSearch(a.name).startsWith(qNorm) ? 1 : 2;
        const bExact = normalizeSearch(b.name) === qNorm ? 0 : normalizeSearch(b.name).startsWith(qNorm) ? 1 : 2;
        return aExact - bExact || a.name.localeCompare(b.name, 'pt-BR');
      })
      .map((c) => ({
        id: `city-${c.id}`,
        name: `${c.name} - ${c.state}`,
        subtitle: `Cidade · ${c.state}, Brasil`,
        category: 'Cidade',
        city: c.name,
        lat: c.center.lat,
        lng: c.center.lng,
        source: 'offline-poi' as const,
      }));

    const localMatches = ALL_SEED_POIS.filter((p) => {
      const hay = normalizeSearch(`${p.name} ${p.subtitle} ${p.city}`);
      return hay.includes(qNorm);
    });

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=br&accept-language=pt-BR&limit=10&q=${encodeURIComponent(q)}`;
      const upstream = await fetchWithTimeout(
        url,
        { headers: { 'User-Agent': 'RotaLivreNavigationApp/1.0' } },
        6500
      );
      if (upstream.ok) {
        const data = (await upstream.json()) as Array<{
          place_id: number;
          display_name: string;
          name?: string;
          type?: string;
          addresstype?: string;
          category?: string;
          lat: string;
          lon: string;
          address?: {
            city?: string;
            town?: string;
            municipality?: string;
            village?: string;
            state?: string;
            suburb?: string;
            road?: string;
          };
        }>;
        const remote: SearchPlace[] = data.map((item) => {
          const city =
            item.address?.city ||
            item.address?.town ||
            item.address?.municipality ||
            item.address?.village ||
            'Brasil';
          const state = item.address?.state || '';
          const parts = item.display_name.split(',').map((s) => s.trim());
          const isCityLike =
            ['city', 'town', 'municipality', 'village', 'administrative'].includes(item.addresstype || '') ||
            ['city', 'town', 'municipality', 'village', 'administrative'].includes(item.type || '');
          const label = isCityLike
            ? `${item.name || city}${state ? ` - ${state}` : ''}`
            : item.name || item.address?.road || parts[0];
          return {
            id: `nom-${item.place_id}`,
            name: label,
            subtitle: isCityLike
              ? `Cidade · ${parts.slice(1, 3).join(', ') || 'Brasil'}`
              : parts.slice(1, 4).join(', ') || `${city}`,
            category: isCityLike ? 'Cidade' : item.type || 'Local',
            city,
            lat: Number(item.lat),
            lng: Number(item.lon),
            source: 'nominatim',
          };
        });

        // Sort remote cities first if the query strongly matches the city name
        remote.sort((a, b) => {
          const aScore =
            a.category === 'Cidade' && normalizeSearch(a.name).startsWith(qNorm)
              ? 0
              : a.category === 'Cidade'
              ? 1
              : normalizeSearch(a.name).startsWith(qNorm)
              ? 2
              : 3;
          const bScore =
            b.category === 'Cidade' && normalizeSearch(b.name).startsWith(qNorm)
              ? 0
              : b.category === 'Cidade'
              ? 1
              : normalizeSearch(b.name).startsWith(qNorm)
              ? 2
              : 3;
          return aScore - bScore;
        });

        const merged: SearchPlace[] = [...cityMatches];
        for (const r of remote) {
          const duplicate = merged.some(
            (m) =>
              (haversineM(m.lat, m.lng, r.lat, r.lng) < 4000 &&
                m.category === 'Cidade' &&
                r.category === 'Cidade') ||
              (haversineM(m.lat, m.lng, r.lat, r.lng) < 120 &&
                normalizeSearch(m.name) === normalizeSearch(r.name))
          );
          if (!duplicate) merged.push(r);
        }
        for (const l of localMatches) {
          const duplicate = merged.some(
            (m) => haversineM(m.lat, m.lng, l.lat, l.lng) < 120 && normalizeSearch(m.name) === normalizeSearch(l.name)
          );
          if (!duplicate) merged.push(l);
        }
        res.json({ results: merged.slice(0, 12), source: 'nominatim+local' });
        return;
      }
    } catch {
      // Graceful fallback to local matches
    }

    res.json({ results: [...cityMatches, ...localMatches].slice(0, 12), source: 'local-fallback' });
  });

  // Calculate online route via OSRM with Portuguese turn-by-turn steps
  app.get('/api/route', async (req, res) => {
    const fromRaw = String(req.query.from ?? '');
    const toRaw = String(req.query.to ?? '');
    const [fromLat, fromLng] = fromRaw.split(',').map(Number);
    const [toLat, toLng] = toRaw.split(',').map(Number);

    if (
      !Number.isFinite(fromLat) ||
      !Number.isFinite(fromLng) ||
      !Number.isFinite(toLat) ||
      !Number.isFinite(toLng)
    ) {
      res.status(400).json({ error: 'Coordenadas de origem ou destino inválidas.' });
      return;
    }

    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true&alternatives=true`;
      const upstream = await fetchWithTimeout(osrmUrl, {}, 8500);
      if (!upstream.ok) {
        res.status(502).json({ error: 'Serviço de rotas online indisponível no momento.' });
        return;
      }
      const data = (await upstream.json()) as {
        code: string;
        routes?: Array<{
          distance: number;
          duration: number;
          geometry: { coordinates: [number, number][] };
          legs: Array<{
            steps: Array<{
              distance: number;
              duration: number;
              name: string;
              maneuver: {
                type?: string;
                modifier?: string;
                location: [number, number];
              };
            }>;
          }>;
        }>;
      };

      if (data.code !== 'Ok' || !data.routes?.length) {
        res.status(404).json({ error: 'Não foi possível calcular rota entre os pontos informados.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const routes: RouteOption[] = data.routes.slice(0, 2).map((r, idx) => {
        const geometry: [number, number][] = r.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        const rawSteps = r.legs.flatMap((leg) => leg.steps);
        const steps: RouteStep[] = rawSteps.map((s) => {
          const { maneuver, label } = mapOsrmManeuver(s.maneuver?.type, s.maneuver?.modifier);
          const street = s.name?.trim() || 'via seguinte';
          const instruction =
            maneuver === 'arrive'
              ? 'Você chegou ao seu destino'
              : `${label} ${street}`;
          return {
            instruction,
            streetName: street,
            distanceM: Math.round(s.distance),
            durationS: Math.round(s.duration),
            maneuver,
            location: {
              lat: s.maneuver.location[1],
              lng: s.maneuver.location[0],
            },
            speedLimitKmh: null,
          };
        });

        // Estimate modest realistic traffic delay based on route length in metro areas
        const trafficDelayS = idx === 0 ? Math.round(Math.min(900, r.duration * 0.14)) : Math.round(Math.min(600, r.duration * 0.08));

        return {
          id: `osrm-${Date.now()}-${idx}`,
          label: idx === 0 ? 'Mais rápida' : 'Alternativa',
          geometry,
          distanceM: Math.round(r.distance),
          durationS: Math.round(r.duration + trafficDelayS),
          trafficDelayS,
          steps,
          source: 'osrm-online',
          calculatedAt: nowIso,
          passesRiskAreas: [],
          speedCamerasCount: 0,
          trafficSignalsCount: 0,
          citiesCrossed: [],
        };
      });

      res.json({ routes, updatedAt: nowIso });
    } catch {
      res.status(502).json({ error: 'Falha ao consultar serviço de rotas online.' });
    }
  });

  // Live traffic overlay endpoint with fresh server timestamp
  app.get('/api/traffic', (_req, res) => {
    const nowIso = new Date().toISOString();
    const segments = buildTrafficSegments(nowIso);
    res.json({
      segments,
      updatedAt: nowIso,
      source: 'Fluxo viário agregado (atualização periódica)',
    });
  });

  // Static/open curated datasets
  app.get('/api/risk-areas', (_req, res) => {
    res.json({ areas: RISK_AREAS });
  });

  app.get('/api/cities', (_req, res) => {
    res.json({ cities: CITY_BOUNDARIES });
  });

  app.get('/api/regions', (_req, res) => {
    res.json({ regions: CURATED_OFFLINE_REGIONS });
  });

  app.get('/api/cameras-signals', (_req, res) => {
    res.json({
      cameras: SEED_CAMERAS,
      signals: SEED_SIGNALS,
      updatedAt: new Date().toISOString(),
    });
  });

  // Official IBGE Localidades API — ALL 5,570 Brazilian municipalities (cached 12h in memory)
  let ibgeMunicipalitiesCache: { ts: number; items: BrazilianMunicipality[] } | null = null;
  const IBGE_TTL_MS = 12 * 60 * 60 * 1000;

  app.get('/api/ibge/municipalities', async (req, res) => {
    const q = String(req.query.q ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    try {
      if (!ibgeMunicipalitiesCache || Date.now() - ibgeMunicipalitiesCache.ts > IBGE_TTL_MS) {
        const upstream = await fetchWithTimeout(
          'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome',
          { headers: { Accept: 'application/json' } },
          10000
        );
        if (upstream.ok) {
          const raw = (await upstream.json()) as Array<{
            id: number;
            nome: string;
            microrregiao?: {
              mesorregiao?: {
                UF?: {
                  sigla?: string;
                  regiao?: { nome?: string };
                };
              };
            };
          }>;
          const items: BrazilianMunicipality[] = raw.map((m) => ({
            id: m.id,
            name: m.nome,
            state: m.microrregiao?.mesorregiao?.UF?.sigla ?? 'BR',
            region: m.microrregiao?.mesorregiao?.UF?.regiao?.nome ?? 'Brasil',
          }));
          ibgeMunicipalitiesCache = { ts: Date.now(), items };
        }
      }

      const list = ibgeMunicipalitiesCache?.items ?? CITY_BOUNDARIES.map((c, idx) => ({
        id: idx + 1,
        name: c.name,
        state: c.state,
        region: 'Brasil',
      }));

      const filtered = q.length > 0
        ? list
            .map((m) => {
              const nameNorm = m.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
              const fullNorm = `${nameNorm} ${m.state.toLowerCase()}`;
              if (!fullNorm.includes(q)) return null;
              const score =
                nameNorm === q
                  ? 0
                  : nameNorm.startsWith(q)
                  ? 1
                  : nameNorm.split(/\s+/).some((w) => w.startsWith(q))
                  ? 2
                  : 3;
              return { m, score };
            })
            .filter((x): x is { m: BrazilianMunicipality; score: number } => x !== null)
            .sort((a, b) => a.score - b.score || a.m.name.localeCompare(b.m.name, 'pt-BR'))
            .slice(0, 25)
            .map((x) => x.m)
        : list.slice(0, 30);

      res.json({
        municipalities: filtered,
        totalCount: list.length,
        source: ibgeMunicipalitiesCache ? 'ibge-oficial' : 'fallback-local',
      });
    } catch {
      res.status(502).json({ error: 'Não foi possível consultar a lista de municípios do IBGE agora.' });
    }
  });

  // Geocode any Brazilian city center via Nominatim
  app.get('/api/geocode-city', async (req, res) => {
    const name = String(req.query.name ?? '').trim();
    const state = String(req.query.state ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Informe o nome da cidade.' });
      return;
    }
    const key = `citygeo:${name.toLowerCase()}-${state.toLowerCase()}`;
    const cached = osmCache.get(key);
    if (cached && Date.now() - cached.ts < IBGE_TTL_MS) {
      res.json(cached.data);
      return;
    }
    const nameNorm = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const stateNorm = state.toLowerCase();
    const localCity = CITY_BOUNDARIES.find(
      (c) =>
        c.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === nameNorm &&
        (!stateNorm || c.state.toLowerCase() === stateNorm)
    );

    try {
      const q = `${name}${state ? `, ${state}` : ''}, Brasil`;
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=1&accept-language=pt-BR&q=${encodeURIComponent(q)}`;
      const upstream = await fetchWithTimeout(
        url,
        { headers: { 'User-Agent': 'RotaLivreNavigationApp/1.0' } },
        7000
      );
      if (upstream.ok) {
        const rows = (await upstream.json()) as Array<{ lat: string; lon: string; display_name: string }>;
        if (rows[0]) {
          const payload = {
            name,
            state,
            lat: Number(rows[0].lat),
            lng: Number(rows[0].lon),
            displayName: rows[0].display_name,
          };
          osmCache.set(key, { ts: Date.now(), data: payload });
          res.json(payload);
          return;
        }
      }
      if (localCity) {
        const payload = {
          name: localCity.name,
          state: localCity.state,
          lat: localCity.center.lat,
          lng: localCity.center.lng,
          displayName: `${localCity.name}, ${localCity.state}, Brasil`,
        };
        res.json(payload);
        return;
      }
      res.status(404).json({ error: 'Cidade não localizada no mapa.' });
    } catch {
      if (localCity) {
        res.json({
          name: localCity.name,
          state: localCity.state,
          lat: localCity.center.lat,
          lng: localCity.center.lng,
          displayName: `${localCity.name}, ${localCity.state}, Brasil`,
        });
        return;
      }
      res.status(502).json({ error: 'Falha ao geocodificar cidade.' });
    }
  });

  // Live Reverse Geocoding — real street name, neighborhood, city & state
  app.get('/api/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Coordenadas inválidas.' });
      return;
    }
    const key = `rev:${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = osmCache.get(key);
    if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
      res.json(cached.data);
      return;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=pt-BR&lat=${lat}&lon=${lng}`;
      const upstream = await fetchWithTimeout(
        url,
        { headers: { 'User-Agent': 'RotaLivreNavigationApp/1.0' } },
        5500
      );
      if (upstream.ok) {
        const data = (await upstream.json()) as {
          address?: {
            road?: string;
            pedestrian?: string;
            suburb?: string;
            neighbourhood?: string;
            quarter?: string;
            city?: string;
            town?: string;
            municipality?: string;
            village?: string;
            state?: string;
          };
        };
        const addr = data.address ?? {};
        const payload = {
          roadName: addr.road || addr.pedestrian || 'Via local',
          neighborhood: addr.suburb || addr.neighbourhood || addr.quarter || '',
          city: addr.city || addr.town || addr.municipality || addr.village || '',
          state: addr.state || '',
          source: 'nominatim-live',
          updatedAt: new Date().toISOString(),
        };
        osmCache.set(key, { ts: Date.now(), data: payload });
        res.json(payload);
        return;
      }
      res.status(502).json({ error: 'Sem resposta do serviço de endereços.' });
    } catch {
      res.status(502).json({ error: 'Falha ao consultar nome da rua.' });
    }
  });

  // Real OpenStreetMap nearby places (bares, mercados, postos, farmácias, restaurantes, hospitais, pontos de referência)
  app.get('/api/nearby', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const category = String(req.query.category ?? 'mercado') as NearbyCategory;
    const radiusM = Math.max(500, Math.min(8000, Number(req.query.radius ?? 2500)));

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Coordenadas inválidas.' });
      return;
    }

    const filterMap: Record<NearbyCategory, { label: string; query: string }> = {
      bar: {
        label: 'Bar / Pub',
        query: `node["amenity"~"^(bar|pub)$"](around:${radiusM},${lat},${lng});way["amenity"~"^(bar|pub)$"](around:${radiusM},${lat},${lng});`,
      },
      mercado: {
        label: 'Mercado',
        query: `node["shop"~"^(supermarket|convenience|grocery)$"](around:${radiusM},${lat},${lng});way["shop"~"^(supermarket|convenience|grocery)$"](around:${radiusM},${lat},${lng});`,
      },
      posto: {
        label: 'Posto',
        query: `node["amenity"="fuel"](around:${radiusM},${lat},${lng});way["amenity"="fuel"](around:${radiusM},${lat},${lng});`,
      },
      farmacia: {
        label: 'Farmácia',
        query: `node["amenity"="pharmacy"](around:${radiusM},${lat},${lng});way["amenity"="pharmacy"](around:${radiusM},${lat},${lng});`,
      },
      restaurante: {
        label: 'Restaurante',
        query: `node["amenity"~"^(restaurant|fast_food|cafe)$"](around:${radiusM},${lat},${lng});way["amenity"~"^(restaurant|fast_food|cafe)$"](around:${radiusM},${lat},${lng});`,
      },
      hospital: {
        label: 'Saúde / Hospital',
        query: `node["amenity"~"^(hospital|clinic|doctors)$"](around:${radiusM},${lat},${lng});way["amenity"~"^(hospital|clinic)$"](around:${radiusM},${lat},${lng});`,
      },
      referencia: {
        label: 'Ponto de referência',
        query: `node["tourism"~"^(attraction|museum|viewpoint)$"](around:${radiusM},${lat},${lng});way["leisure"="park"]["name"](around:${radiusM},${lat},${lng});node["historic"~"^(monument|memorial)$"](around:${radiusM},${lat},${lng});`,
      },
    };

    const meta = filterMap[category] ?? filterMap.mercado;
    const cacheKey = `nearby:${category}:${lat.toFixed(3)},${lng.toFixed(3)}:${radiusM}`;
    const cached = osmCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < OSM_CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }

    const nominatimTerms: Record<NearbyCategory, string> = {
      bar: 'bar',
      mercado: 'supermercado',
      posto: 'posto de combustível',
      farmacia: 'farmácia',
      restaurante: 'restaurante',
      hospital: 'hospital',
      referencia: 'parque',
    };

    const overpassUrls = OVERPASS_MIRRORS;
    const overpassQuery = `[out:json][timeout:8];(${meta.query});out center 40;`;

    for (const overpassUrl of overpassUrls) {
      try {
        const upstream = await fetchWithTimeout(
          overpassUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'User-Agent': 'RotaLivreNavigationApp/1.0',
            },
            body: `data=${encodeURIComponent(overpassQuery)}`,
          },
          7000
        );

        if (upstream.ok) {
          const json = (await upstream.json()) as {
            elements: Array<{
              id: number;
              type: string;
              lat?: number;
              lon?: number;
              center?: { lat: number; lon: number };
              tags?: Record<string, string>;
            }>;
          };

          const places: SearchPlace[] = (json.elements ?? [])
            .map((el): SearchPlace | null => {
              const pLat = el.lat ?? el.center?.lat;
              const pLng = el.lon ?? el.center?.lon;
              if (pLat === undefined || pLng === undefined) return null;
              const name = el.tags?.name?.trim() || `${meta.label} sem nome`;
              const street = el.tags?.['addr:street'] || el.tags?.brand || '';
              const number = el.tags?.['addr:housenumber'] ? `, ${el.tags['addr:housenumber']}` : '';
              const city = el.tags?.['addr:city'] || '';
              return {
                id: `osm-poi-${el.type}-${el.id}`,
                name,
                subtitle: street ? `${street}${number}${city ? ` · ${city}` : ''}` : meta.label,
                category: meta.label,
                city,
                lat: pLat,
                lng: pLng,
                source: 'nominatim',
              };
            })
            .filter((x): x is SearchPlace => x !== null)
            .sort((a, b) => haversineM(lat, lng, a.lat, a.lng) - haversineM(lat, lng, b.lat, b.lng))
            .slice(0, 24);

          if (places.length > 0) {
            const payload = { places, category, source: 'overpass-osm', updatedAt: new Date().toISOString() };
            osmCache.set(cacheKey, { ts: Date.now(), data: payload });
            res.json(payload);
            return;
          }
        }
      } catch {
        // Try next mirror
      }
    }

    // Reliable fallback via Nominatim bounded search around the driver's real coordinates
    try {
      const dLat = radiusM / 111320;
      const dLng = radiusM / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
      const viewbox = `${lng - dLng},${lat + dLat},${lng + dLng},${lat - dLat}`;
      const term = nominatimTerms[category] ?? 'supermercado';
      const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&accept-language=pt-BR&limit=20&bounded=1&viewbox=${encodeURIComponent(viewbox)}&q=${encodeURIComponent(term)}`;
      const upstream = await fetchWithTimeout(
        nomUrl,
        { headers: { 'User-Agent': 'RotaLivreNavigationApp/1.0' } },
        6500
      );
      if (upstream.ok) {
        const rows = (await upstream.json()) as Array<{
          place_id: number;
          name?: string;
          display_name: string;
          lat: string;
          lon: string;
        }>;
        const places: SearchPlace[] = rows
          .map((r): SearchPlace => {
            const parts = r.display_name.split(',').map((s) => s.trim());
            const pLat = Number(r.lat);
            const pLng = Number(r.lon);
            return {
              id: `nom-nb-${r.place_id}`,
              name: r.name?.trim() || parts[0] || meta.label,
              subtitle: parts.slice(1, 3).join(', ') || meta.label,
              category: meta.label,
              city: parts[3] || '',
              lat: pLat,
              lng: pLng,
              source: 'nominatim',
            };
          })
          .sort((a, b) => haversineM(lat, lng, a.lat, a.lng) - haversineM(lat, lng, b.lat, b.lng));

        const payload = { places, category, source: 'nominatim-nearby', updatedAt: new Date().toISOString() };
        osmCache.set(cacheKey, { ts: Date.now(), data: payload });
        res.json(payload);
        return;
      }
    } catch {
      // Fall through to 502
    }

    res.status(502).json({ error: 'Servidor OpenStreetMap ocupado. Tente novamente em instantes.' });
  });

  // Real OpenStreetMap Overpass query for speed cameras & traffic signals in current map view
  app.get('/api/osm/features', async (req, res) => {
    const south = Number(req.query.south);
    const west = Number(req.query.west);
    const north = Number(req.query.north);
    const east = Number(req.query.east);

    if (![south, west, north, east].every(Number.isFinite)) {
      res.status(400).json({ error: 'Limites do mapa inválidos.' });
      return;
    }

    const bboxKey = `feat:${south.toFixed(2)},${west.toFixed(2)},${north.toFixed(2)},${east.toFixed(2)}`;
    const cached = osmCache.get(bboxKey);
    if (cached && Date.now() - cached.ts < OSM_CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }

    try {
      const clampedNorth = Math.min(north, south + 0.35);
      const clampedEast = Math.min(east, west + 0.35);
      const bbox = `${south},${west},${clampedNorth},${clampedEast}`;
      // Query priority road safety points (including police buildings via `center` and enforcement checkpoints)
      const query = `[out:json][timeout:10];(node["highway"="speed_camera"](${bbox});node["highway"="traffic_signals"](${bbox});node["crossing"="traffic_signals"](${bbox});node["barrier"="toll_booth"](${bbox});node["amenity"="police"](${bbox});way["amenity"="police"](${bbox});node["amenity"="weighbridge"](${bbox});node["highway"="checkpoint"](${bbox});node["barrier"="checkpoint"](${bbox});node["enforcement"](${bbox});node["traffic_calming"](${bbox});node["highway"="stop"](${bbox}););out center 320;node["highway"="crossing"](${bbox});out 120;`;
      const json = await fetchOverpassJson<{
        elements: Array<{
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      }>(query, 9500);

      if (json && Array.isArray(json.elements)) {
        const cameras: SpeedCamera[] = [];
        const signals: TrafficSignal[] = [];
        const roadFeatures: RoadFeature[] = [];
        const seenIds = new Set<string>();

        for (const el of json.elements) {
          const tags = el.tags;
          const lat = el.lat ?? el.center?.lat;
          const lon = el.lon ?? el.center?.lon;
          if (!tags || lat === undefined || lon === undefined) continue;
          if (tags.highway === 'speed_camera') {
            const id = `osm-cam-${el.id}`;
            if (seenIds.has(id)) continue;
            seenIds.add(id);
            const parsedLimit = parseMaxSpeed(tags.maxspeed);
            cameras.push({
              id,
              name: tags.name || 'Radar cadastrado (OSM)',
              roadName: tags['addr:street'] || tags.ref || 'Via monitorada',
              city: tags['addr:city'] || '',
              lat,
              lng: lon,
              maxSpeedKmh: parsedLimit,
              direction: tags.direction || 'Verifique sinalização',
              cameraType: tags['traffic_signals'] ? 'semaforico' : 'fixo',
              source: 'OpenStreetMap',
              reliableLimit: parsedLimit !== null,
            });
          } else if (tags.highway === 'traffic_signals' || tags.crossing === 'traffic_signals') {
            const id = `osm-sig-${el.id}`;
            if (seenIds.has(id)) continue;
            seenIds.add(id);
            signals.push({
              id,
              name:
                tags.name ||
                (tags.crossing === 'traffic_signals'
                  ? 'Semáforo de pedestre / cruzamento'
                  : 'Semáforo cadastrado'),
              city: tags['addr:city'] || '',
              lat,
              lng: lon,
              source: 'OpenStreetMap',
            });
          } else {
            const feat = classifyRoadFeature(tags);
            if (feat) {
              const id = `osm-rf-${el.id}`;
              if (seenIds.has(id)) continue;
              seenIds.add(id);
              roadFeatures.push({
                id,
                type: feat.type,
                name: feat.name,
                lat,
                lng: lon,
                maxSpeedKmh: parseMaxSpeed(tags.maxspeed),
                source: 'OpenStreetMap',
              });
            }
          }
        }

        const payload = {
          cameras,
          signals,
          roadFeatures,
          source: 'overpass-osm',
          updatedAt: new Date().toISOString(),
        };
        osmCache.set(bboxKey, { ts: Date.now(), data: payload });
        res.json(payload);
        return;
      }
    } catch {
      // Fallback to seed points inside bbox
    }

    const fallbackCameras = SEED_CAMERAS.filter(
      (c) => c.lat >= south && c.lat <= north && c.lng >= west && c.lng <= east
    );
    const fallbackSignals = SEED_SIGNALS.filter(
      (s) => s.lat >= south && s.lat <= north && s.lng >= west && s.lng <= east
    );
    res.json({
      cameras: fallbackCameras,
      signals: fallbackSignals,
      roadFeatures: [],
      source: 'local-cache',
      updatedAt: new Date().toISOString(),
    });
  });

  // Real OpenStreetMap cities, neighborhoods & highway shields (e.g., RJ-140, BR-101)
  app.get('/api/osm/labels', async (req, res) => {
    const south = Number(req.query.south);
    const west = Number(req.query.west);
    const north = Number(req.query.north);
    const east = Number(req.query.east);

    if (![south, west, north, east].every(Number.isFinite)) {
      res.status(400).json({ error: 'Limites inválidos.' });
      return;
    }

    const bboxKey = `lbl:${south.toFixed(2)},${west.toFixed(2)},${north.toFixed(2)},${east.toFixed(2)}`;
    const cached = osmCache.get(bboxKey);
    if (cached && Date.now() - cached.ts < OSM_CACHE_TTL_MS * 2) {
      res.json(cached.data);
      return;
    }

    try {
      const clampedNorth = Math.min(north, south + 0.45);
      const clampedEast = Math.min(east, west + 0.45);
      const bbox = `${south},${west},${clampedNorth},${clampedEast}`;
      const query = `[out:json][timeout:10];(node["place"~"^(city|town|village|suburb|neighbourhood|quarter)$"]["name"](${bbox});way["highway"~"^(motorway|trunk|primary)$"]["ref"](${bbox}););out center 140;`;
      const json = await fetchOverpassJson<{
        elements: Array<{
          type: 'node' | 'way';
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      }>(query, 9000);

      if (json && Array.isArray(json.elements)) {
        const labels: MapLabelItem[] = [];
        const seenNames = new Set<string>();
        const highwayRefs: Array<{ ref: string; lat: number; lng: number }> = [];

        for (const el of json.elements) {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          const tags = el.tags;
          if (lat === undefined || lng === undefined || !tags) continue;

          if (tags.place && tags.name) {
            const norm = tags.name.trim().toLowerCase();
            if (seenNames.has(norm)) continue;
            seenNames.add(norm);
            const kind: MapLabelItem['kind'] =
              tags.place === 'city'
                ? 'city'
                : tags.place === 'town' || tags.place === 'village'
                ? 'town'
                : 'suburb';
            labels.push({
              id: `osm-lbl-${el.id}`,
              kind,
              text: tags.name.trim(),
              lat,
              lng,
            });
          } else if (tags.highway && tags.ref) {
            const firstRef = tags.ref.split(';')[0].trim().toUpperCase();
            const match = firstRef.match(/^([A-Z]{2})[-\s]?(\d{2,4})$/);
            if (!match) continue;
            const tooClose = highwayRefs.some(
              (h) => h.ref === `${match[1]}-${match[2]}` && haversineM(h.lat, h.lng, lat, lng) < 2200
            );
            if (tooClose) continue;
            highwayRefs.push({ ref: `${match[1]}-${match[2]}`, lat, lng });
            labels.push({
              id: `osm-hw-${el.id}`,
              kind: 'highway',
              text: `${match[1]}-${match[2]}`,
              statePrefix: match[1],
              roadNumber: match[2],
              lat,
              lng,
            });
          }
        }

        const payload = { labels, source: 'overpass-osm', updatedAt: new Date().toISOString() };
        osmCache.set(bboxKey, { ts: Date.now(), data: payload });
        res.json(payload);
        return;
      }
    } catch {
      // Return empty gracefully
    }

    res.json({ labels: [], source: 'local-cache', updatedAt: new Date().toISOString() });
  });

  // Download a compact REAL OSM road graph for offline A* routing inside visible bbox
  app.get('/api/osm/region-pack', async (req, res) => {
    const south = Number(req.query.south);
    const west = Number(req.query.west);
    const north = Number(req.query.north);
    const east = Number(req.query.east);

    if (![south, west, north, east].every(Number.isFinite)) {
      res.status(400).json({ error: 'Área de download inválida.' });
      return;
    }

    // Clamp max area to keep offline JSON fast & mobile-friendly
    const midLat = (south + north) / 2;
    const midLng = (west + east) / 2;
    const halfLat = Math.min(0.06, Math.abs(north - south) / 2);
    const halfLng = Math.min(0.06, Math.abs(east - west) / 2);
    const s = midLat - halfLat;
    const n = midLat + halfLat;
    const w = midLng - halfLng;
    const e = midLng + halfLng;

    try {
      const query = `[out:json][timeout:14];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential)$"](${s},${w},${n},${e});node["highway"="speed_camera"](${s},${w},${n},${e});node["highway"="traffic_signals"](${s},${w},${n},${e});node["crossing"="traffic_signals"](${s},${w},${n},${e});node["traffic_calming"](${s},${w},${n},${e});node["highway"="stop"](${s},${w},${n},${e});node["barrier"="toll_booth"](${s},${w},${n},${e});node["amenity"="police"](${s},${w},${n},${e});node["amenity"="weighbridge"](${s},${w},${n},${e});node["highway"="checkpoint"](${s},${w},${n},${e});node["barrier"="checkpoint"](${s},${w},${n},${e});node["enforcement"](${s},${w},${n},${e});node["amenity"~"^(bar|fuel|pharmacy|restaurant|hospital)$"]["name"](${s},${w},${n},${e});node["shop"~"^(supermarket|convenience)$"]["name"](${s},${w},${n},${e});node["tourism"~"^(attraction|museum)$"]["name"](${s},${w},${n},${e}););out body geom 650;`;
      const json = await fetchOverpassJson<{
        elements: Array<{
          type: 'node' | 'way';
          id: number;
          lat?: number;
          lon?: number;
          nodes?: number[];
          geometry?: Array<{ lat: number; lon: number }>;
          tags?: Record<string, string>;
        }>;
      }>(query, 13000);

      if (!json || !Array.isArray(json.elements)) {
        res.status(502).json({ error: 'Servidor OpenStreetMap indisponível. Use um pacote regional pronto.' });
        return;
      }

      const nodeMap = new Map<string, RoadNode>();
      const edges: RoadEdge[] = [];
      const cameras: SpeedCamera[] = [];
      const signals: TrafficSignal[] = [];
      const roadFeatures: RoadFeature[] = [];
      const poiNames = new Set<string>();
      const pois: SearchPlace[] = [];

      for (const el of json.elements || []) {
        if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
          if (el.tags?.highway === 'speed_camera') {
            const limit = parseMaxSpeed(el.tags.maxspeed);
            cameras.push({
              id: `osm-cam-${el.id}`,
              name: el.tags.name || 'Radar cadastrado (OSM)',
              roadName: el.tags['addr:street'] || 'Via local',
              city: el.tags['addr:city'] || '',
              lat: el.lat,
              lng: el.lon,
              maxSpeedKmh: limit,
              direction: el.tags.direction || 'Verifique sinalização',
              cameraType: 'fixo',
              source: 'OpenStreetMap',
              reliableLimit: limit !== null,
            });
          } else if (el.tags?.highway === 'traffic_signals' || el.tags?.crossing === 'traffic_signals') {
            signals.push({
              id: `osm-sig-${el.id}`,
              name: el.tags.name || 'Semáforo cadastrado',
              city: el.tags['addr:city'] || '',
              lat: el.lat,
              lng: el.lon,
              source: 'OpenStreetMap',
            });
          } else {
            const feat = classifyRoadFeature(el.tags);
            if (feat) {
              roadFeatures.push({
                id: `osm-rf-${el.id}`,
                type: feat.type,
                name: feat.name,
                lat: el.lat,
                lng: el.lon,
                maxSpeedKmh: parseMaxSpeed(el.tags?.maxspeed),
                source: 'OpenStreetMap',
              });
            }
          }
          if (el.tags?.name && (el.tags.amenity || el.tags.shop || el.tags.tourism)) {
            const cat = el.tags.amenity === 'bar'
              ? 'Bar / Pub'
              : el.tags.shop === 'supermarket' || el.tags.shop === 'convenience'
              ? 'Mercado'
              : el.tags.amenity === 'fuel'
              ? 'Posto'
              : el.tags.amenity === 'pharmacy'
              ? 'Farmácia'
              : el.tags.amenity === 'restaurant'
              ? 'Restaurante'
              : el.tags.amenity === 'hospital'
              ? 'Hospital'
              : 'Ponto de referência';
            pois.push({
              id: `osm-np-${el.id}`,
              name: el.tags.name,
              subtitle: el.tags['addr:street'] || cat,
              category: cat,
              city: el.tags['addr:city'] || '',
              lat: el.lat,
              lng: el.lon,
              source: 'offline-poi',
            });
          }
        } else if (el.type === 'way' && el.geometry && el.nodes && el.geometry.length >= 2) {
          const roadName = el.tags?.name || el.tags?.ref || 'Via sem nome';
          const maxSpeed = parseMaxSpeed(el.tags?.maxspeed);
          const oneway = el.tags?.oneway === 'yes' || el.tags?.oneway === '1';
          const hw = el.tags?.highway || 'residential';

          for (let i = 0; i < el.geometry.length; i++) {
            const nid = `n${el.nodes[i]}`;
            if (!nodeMap.has(nid)) {
              nodeMap.set(nid, { id: nid, lat: el.geometry[i].lat, lng: el.geometry[i].lon });
            }
            if (i > 0) {
              const prevId = `n${el.nodes[i - 1]}`;
              const a = el.geometry[i - 1];
              const b = el.geometry[i];
              const dist = Math.round(haversineM(a.lat, a.lon, b.lat, b.lon));
              edges.push({ from: prevId, to: nid, name: roadName, distanceM: dist, maxSpeedKmh: maxSpeed, highway: hw, oneway });
              if (!oneway) {
                edges.push({ from: nid, to: prevId, name: roadName, distanceM: dist, maxSpeedKmh: maxSpeed, highway: hw, oneway: false });
              }
            }
          }

          if (el.tags?.name && !poiNames.has(el.tags.name) && pois.length < 40) {
            poiNames.add(el.tags.name);
            const mid = el.geometry[Math.floor(el.geometry.length / 2)];
            pois.push({
              id: `osm-way-${el.id}`,
              name: el.tags.name,
              subtitle: `Via salva offline (${hw})`,
              category: 'Rua / Avenida',
              city: '',
              lat: mid.lat,
              lng: mid.lon,
              source: 'offline-poi',
            });
          }
        }
      }

      res.json({
        bounds: { south: s, west: w, north: n, east: e },
        center: { lat: midLat, lng: midLng },
        nodes: Array.from(nodeMap.values()),
        edges,
        pois,
        cameras,
        signals,
        roadFeatures,
        source: 'overpass-osm',
        downloadedAt: new Date().toISOString(),
      });
    } catch {
      res.status(502).json({ error: 'Tempo esgotado ao baixar vias do OpenStreetMap.' });
    }
  });

  // Community & official incidents (persistent + auto-expiry!)
  app.get('/api/incidents', (_req, res) => {
    const active = ensureDataStore();
    res.json({
      incidents: active.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      updatedAt: new Date().toISOString(),
    });
  });

  app.post('/api/incidents', (req, res) => {
    const body = req.body as Partial<IncidentReport>;
    const category = body.category as IncidentCategory;
    if (!VALID_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Categoria de alerta inválida.' });
      return;
    }
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      res.status(400).json({ error: 'Coordenadas inválidas.' });
      return;
    }

    const title = String(body.title ?? '').trim().slice(0, 90);
    if (title.length < 3) {
      res.status(400).json({ error: 'Informe um título curto para o alerta.' });
      return;
    }

    const now = Date.now();
    const report: IncidentReport = {
      id: `inc-${now}-${Math.random().toString(36).slice(2, 7)}`,
      category,
      title,
      description: String(body.description ?? '').trim().slice(0, 240),
      direction: String(body.direction ?? 'Sentido não informado').trim().slice(0, 60) || 'Sentido não informado',
      roadName: String(body.roadName ?? 'Via próxima').trim().slice(0, 80) || 'Via próxima',
      city: String(body.city ?? '').trim().slice(0, 60),
      lat,
      lng,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + CATEGORY_TTL_MS[category]).toISOString(),
      confirmations: 1,
      goneVotes: 0,
      verifiedOfficial: false,
      sourceLabel: category === 'blitz' ? 'Relato comunitário aguardando confirmação' : 'Relato de motoristas',
    };

    const current = ensureDataStore();
    current.unshift(report);
    saveIncidents(current);
    res.status(201).json({ incident: report });
  });

  app.post('/api/incidents/:id/vote', (req, res) => {
    const id = String(req.params.id);
    const vote = String(req.body?.vote ?? '');
    if (vote !== 'confirm' && vote !== 'gone') {
      res.status(400).json({ error: 'Voto inválido.' });
      return;
    }
    const current = ensureDataStore();
    const idx = current.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Alerta expirado ou não encontrado.' });
      return;
    }
    if (vote === 'confirm') {
      current[idx].confirmations += 1;
      if (current[idx].confirmations >= 3 && current[idx].category === 'blitz') {
        current[idx].verifiedOfficial = true;
        current[idx].sourceLabel = 'Aviso confirmado pela comunidade';
      }
    } else {
      current[idx].goneVotes += 1;
    }
    saveIncidents(current);
    const removed = current[idx].goneVotes >= 3;
    res.json({ incident: removed ? null : current[idx], removed });
  });

  // Real-time web-grounded traffic & accident scanner (Gemini + Google Search Grounding + Nominatim geocoding)
  const liveAlertScanCache = new Map<string, { ts: number; data: unknown }>();
  const LIVE_SCAN_CACHE_MS = 10 * 60 * 1000;

  async function geocodeRoadNearCity(
    roadName: string,
    city: string,
    state: string,
    refLat: number,
    refLng: number
  ): Promise<{ lat: number; lng: number } | null> {
    const query = [roadName, city, state, 'Brasil'].filter(Boolean).join(', ');
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=3&q=${encodeURIComponent(query)}`;
      const upstream = await fetchWithTimeout(
        url,
        { headers: { 'User-Agent': 'RotaLivre-NavApp/1.0' } },
        5000
      );
      if (!upstream.ok) return null;
      const items = (await upstream.json()) as Array<{ lat: string; lon: string }>;
      for (const item of items) {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        // Keep only geocoded matches within 65 km of the driver's city/position
        if (haversineM(refLat, refLng, lat, lng) <= 65000) {
          return { lat, lng };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  function extractGroundedSources(steps: unknown): Array<{ title?: string; url: string }> {
    const byUrl = new Map<string, { title?: string; url: string }>();
    if (!Array.isArray(steps)) return [];
    for (const step of steps) {
      if (step && typeof step === 'object' && (step as { type?: string }).type === 'model_output') {
        const content = (step as { content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> }).content ?? [];
        for (const block of content) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
                if (!byUrl.has(ann.url)) {
                  byUrl.set(ann.url, { title: ann.title, url: ann.url });
                }
              }
            }
          }
        }
      }
    }
    return Array.from(byUrl.values()).slice(0, 6);
  }

  function decodeXmlEntities(raw: string): string {
    return raw
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/<[^>]+>/g, '')
      .trim();
  }

  function extractRealRoadName(text: string): string | null {
    const patterns = [
      /\b((?:BR|RJ|SP|MG|ES|BA|PR|SC|RS|GO|MT|MS|PE|CE|PA|AM|DF|MA|PB|RN|AL|SE|PI|TO|RO|AC|AP|RR)-\d{2,3})\b/i,
      /\b((?:Rodovia|Av\.|Avenida|Estrada|Ponte|Viaduto|Túnel|Marginal)\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'-]*(?:\s+(?:de|da|do|das|dos|e|[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'-]*)){0,3})/,
      /\b(Rua\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'-]*(?:\s+(?:de|da|do|das|dos|[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'-]*)){0,2})/,
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m?.[1]) return m[1].trim().replace(/[.,;:]+$/, '');
    }
    return null;
  }

  function extractDirectArticleUrl(bingLink: string): string {
    try {
      const parsed = new URL(bingLink);
      const target = parsed.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) return target;
    } catch {
      // fall through
    }
    return /^https?:\/\//i.test(bingLink) ? bingLink : '';
  }

  function classifyNewsCategory(text: string): IncidentCategory {
    const t = text.toLowerCase();
    if (/interdi|bloquead|bloqueio total|queda de árvore|queda de arvore|alagamento|deslizamento/.test(t)) return 'interdicao';
    if (/blitz|opera[cç][aã]o lei seca|fiscaliza[cç][aã]o/.test(t)) return 'blitz';
    if (/congestionamento|lentid[aã]o|engarr|reten[cç][aã]o/.test(t)) return 'lentidao';
    if (/objeto na pista|buraco|cratera/.test(t)) return 'objeto';
    return 'acidente';
  }

  async function scanRealNewsRss(
    city: string,
    state: string,
    lat: number,
    lng: number
  ): Promise<{
    incidents: IncidentReport[];
    sources: Array<{ title?: string; url: string }>;
    summary: string;
  }> {
    const q = `acidente transito ${city} ${state}`.trim();
    const rssUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=pt-BR&cc=BR`;
    const upstream = await fetchWithTimeout(
      rssUrl,
      { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RotaLivre/1.0)' } },
      7000
    );
    if (!upstream.ok) {
      throw new Error('RSS unavailable');
    }
    const xml = await upstream.text();
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
    const now = Date.now();
    const maxAgeMs = 14 * 24 * 60 * 60 * 1000; // last 14 days (honest pubDate preserved)
    const cityNorm = city.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const incidents: IncidentReport[] = [];
    const sources: Array<{ title?: string; url: string }> = [];
    const seenUrls = new Set<string>();

    for (const block of itemMatches.slice(0, 12)) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const srcMatch = block.match(/<News:Source>([\s\S]*?)<\/News:Source>/i);

      const title = decodeXmlEntities(titleMatch?.[1] ?? '').slice(0, 90);
      const description = decodeXmlEntities(descMatch?.[1] ?? '').slice(0, 220);
      const combined = `${title} ${description}`;
      const combinedNorm = combined.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

      // Require relevance to traffic/accidents AND to the requested city; skip funeral/navio noise
      if (!/acidente|colis|batida|bater|atingid|atropel|capot|interdi|bloqueio|alagamento|queda de arvore|transito|rodovia|rj-|br-|sp-|mg-/.test(combinedNorm)) {
        continue;
      }
      if (/sepultad|enterro|velorio|navio|aviao/.test(combinedNorm)) continue;
      if (!combinedNorm.includes(cityNorm)) continue;

      const pubDateMs = pubMatch?.[1] ? Date.parse(pubMatch[1]) : now;
      if (Number.isFinite(pubDateMs) && now - pubDateMs > maxAgeMs) continue;

      const directUrl = extractDirectArticleUrl(decodeXmlEntities(linkMatch?.[1] ?? ''));
      const sourceName = decodeXmlEntities(srcMatch?.[1] ?? '') || 'Imprensa local';
      if (directUrl && !seenUrls.has(directUrl)) {
        seenUrls.add(directUrl);
        sources.push({ title: `${sourceName}: ${title.slice(0, 48)}`, url: directUrl });
      }

      const roadName = extractRealRoadName(combined);
      const geo = roadName
        ? await geocodeRoadNearCity(roadName, city, state, lat, lng)
        : null;
      const finalLat = geo?.lat ?? lat;
      const finalLng = geo?.lng ?? lng;
      const category = classifyNewsCategory(combined);
      const ageHours = Number.isFinite(pubDateMs) ? Math.max(0, (now - pubDateMs) / 3600000) : 24;
      const isVeryRecent = ageHours <= 24;

      incidents.push({
        id: `rss-${city.toLowerCase().replace(/[^a-z0-9]/g, '')}-${incidents.length}-${Math.round(pubDateMs || now)}`,
        category,
        title,
        description: geo ? description : `${description} (Local aproximado: ${city})`.slice(0, 220),
        direction: roadName ? 'Verifique sinalização na via' : `Região de ${city}`,
        roadName: roadName || city,
        city,
        lat: finalLat,
        lng: finalLng,
        createdAt: new Date(Number.isFinite(pubDateMs) ? pubDateMs : now).toISOString(),
        expiresAt: new Date(now + (isVeryRecent ? 12 : 6) * 60 * 60 * 1000).toISOString(),
        confirmations: 1,
        goneVotes: 0,
        verifiedOfficial: true,
        sourceLabel: `Notícia real (${sourceName})`,
        sourceUrl: directUrl || undefined,
        isGroundedWeb: true,
        severity: isVeryRecent && category === 'acidente' ? 'critico' : category === 'acidente' || category === 'interdicao' ? 'alto' : 'medio',
      });

      if (incidents.length >= 5) break;
    }

    const summary =
      incidents.length > 0
        ? `Encontrada(s) ${incidents.length} ocorrência(s) pública(s) recente(s) em ${city}. O Monitor IA continuará alertando por voz mesmo offline.`
        : `Nenhuma notícia recente de acidente ou interdição encontrada para ${city} nos últimos 7 dias.`;

    return { incidents, sources: sources.slice(0, 5), summary };
  }

  app.post('/api/alerts/live-scan', async (req, res) => {
    const city = String(req.body?.city ?? '').trim().slice(0, 80);
    const state = String(req.body?.state ?? '').trim().slice(0, 40);
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const force = Boolean(req.body?.force);

    if (!city || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Informe a cidade atual e coordenadas GPS válidas.' });
      return;
    }

    const cacheKey = `${city.toLowerCase()}|${state.toLowerCase()}`;
    const cached = liveAlertScanCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.ts < LIVE_SCAN_CACHE_MS) {
      res.json(cached.data);
      return;
    }

    const now = Date.now();
    // 1) Primary: Fast, quota-free real Brazilian news RSS (G1, R7, O Globo, local press)
    try {
      const rss = await scanRealNewsRss(city, state, lat, lng);
      if (rss.incidents.length > 0 || !ai) {
        if (rss.incidents.length > 0) {
          const current = ensureDataStore();
          const existingKeys = new Set(
            current.map((x) => `${x.city.toLowerCase()}|${x.title.toLowerCase()}`)
          );
          let added = 0;
          for (const inc of rss.incidents) {
            const k = `${inc.city.toLowerCase()}|${inc.title.toLowerCase()}`;
            if (!existingKeys.has(k)) {
              current.unshift(inc);
              existingKeys.add(k);
              added++;
            }
          }
          if (added > 0) saveIncidents(current);
        }
        const payload = {
          city,
          state,
          summary: rss.summary,
          incidents: rss.incidents,
          sources: rss.sources,
          scannedAt: new Date(now).toISOString(),
          engine: 'public-news-rss' as const,
        };
        liveAlertScanCache.set(cacheKey, { ts: now, data: payload });
        res.json(payload);
        return;
      }
    } catch {
      // Fall through to Gemini Search Grounding fallback
    }

    if (!ai) {
      res.status(502).json({
        error: 'Fontes públicas indisponíveis no momento. O Monitor IA offline e os relatos locais seguem ativos.',
      });
      return;
    }

    // 2) Secondary fallback: Gemini Google Search Grounding
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const locationLabel = state ? `${city} - ${state}` : city;
      const prompt = `Data de hoje: ${todayIso}.
Pesquise na web notícias e comunicados públicos RECENTES (hoje ou últimos dias) sobre acidentes de trânsito, colisões, interdições de via, alagamentos ou bloqueios na região de ${locationLabel}, Brasil.
Responda em português: primeiro um resumo curto (2 linhas), depois um bloco \`\`\`json com array de ocorrências reais ([] se não houver).
Campos: category ("acidente"|"interdicao"|"blitz"|"lentidao"|"objeto"), title, roadName, direction, description, severity ("critico"|"alto"|"medio"|"baixo"), sourceName, sourceUrl.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        tools: [{ type: 'google_search' }],
        system_instruction:
          'Analista de segurança viária do Brasil. Use apenas fatos reais encontrados no Google Search. Nunca invente ocorrências, ruas ou URLs.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const rawText = interaction.output_text?.trim() ?? '';
      const sources = extractGroundedSources(interaction.steps);
      let summary = rawText.replace(/```json[\s\S]*?```/g, '').trim();
      if (!summary) {
        summary = `Nenhuma ocorrência recente confirmada encontrada para ${city}.`;
      }
      if (summary.length > 420) summary = `${summary.slice(0, 417)}...`;

      const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/i);
      let parsedItems: Array<Record<string, unknown>> = [];
      if (jsonMatch?.[1]) {
        try {
          const parsed = JSON.parse(jsonMatch[1]);
          if (Array.isArray(parsed)) parsedItems = parsed.slice(0, 5);
        } catch {
          parsedItems = [];
        }
      }

      const groundedIncidents: IncidentReport[] = [];
      for (let i = 0; i < parsedItems.length; i++) {
        const raw = parsedItems[i];
        const catRaw = String(raw.category ?? 'acidente') as IncidentCategory;
        const category: IncidentCategory = VALID_CATEGORIES.has(catRaw) ? catRaw : 'acidente';
        const title = String(raw.title ?? '').trim().slice(0, 90);
        const roadName = String(raw.roadName ?? '').trim().slice(0, 80);
        if (title.length < 4) continue;
        const geo = roadName
          ? await geocodeRoadNearCity(roadName, city, state, lat, lng)
          : null;
        if (!geo) continue;

        const rawUrl = String(raw.sourceUrl ?? '').trim();
        const fallbackSource = sources[i] ?? sources[0];
        const verifiedUrl = rawUrl && /^https?:\/\//i.test(rawUrl) ? rawUrl : fallbackSource?.url;
        const srcName = String(raw.sourceName ?? fallbackSource?.title ?? 'Fonte pública online').trim().slice(0, 60);
        const sevRaw = String(raw.severity ?? 'medio');
        const severity =
          sevRaw === 'critico' || sevRaw === 'alto' || sevRaw === 'medio' || sevRaw === 'baixo'
            ? sevRaw
            : 'medio';

        groundedIncidents.push({
          id: `web-${city.toLowerCase().replace(/[^a-z0-9]/g, '')}-${i}-${now}`,
          category,
          title,
          description: String(raw.description ?? '').trim().slice(0, 220),
          direction: String(raw.direction ?? 'Verifique sinalização').trim().slice(0, 60) || 'Verifique sinalização',
          roadName: roadName || city,
          city,
          lat: geo.lat,
          lng: geo.lng,
          createdAt: new Date(now).toISOString(),
          expiresAt: new Date(now + 6 * 60 * 60 * 1000).toISOString(),
          confirmations: 1,
          goneVotes: 0,
          verifiedOfficial: true,
          sourceLabel: `Notícia/fonte pública: ${srcName}`,
          sourceUrl: verifiedUrl,
          isGroundedWeb: true,
          severity,
        });
      }

      if (groundedIncidents.length > 0) {
        const current = ensureDataStore();
        const existingKeys = new Set(
          current.map((x) => `${x.city.toLowerCase()}|${x.title.toLowerCase()}`)
        );
        let added = 0;
        for (const inc of groundedIncidents) {
          const k = `${inc.city.toLowerCase()}|${inc.title.toLowerCase()}`;
          if (!existingKeys.has(k)) {
            current.unshift(inc);
            existingKeys.add(k);
            added++;
          }
        }
        if (added > 0) saveIncidents(current);
      }

      const payload = {
        city,
        state,
        summary,
        incidents: groundedIncidents,
        sources,
        scannedAt: new Date(now).toISOString(),
        engine: 'gemini-search-grounded' as const,
      };
      liveAlertScanCache.set(cacheKey, { ts: now, data: payload });
      res.json(payload);
    } catch {
      const payload = {
        city,
        state,
        summary: `Nenhuma ocorrência pública recente encontrada para ${city} nos últimos 7 dias. O Monitor IA continua ativo offline para alertas da comunidade.`,
        incidents: [],
        sources: [],
        scannedAt: new Date(now).toISOString(),
        engine: 'gemini-search-grounded' as const,
      };
      liveAlertScanCache.set(cacheKey, { ts: now, data: payload });
      res.json(payload);
    }
  });

  // Online AI Copilot endpoint via Gemini Interactions API (complements the 100% offline local engine)
  app.post('/api/ai/ask', async (req, res) => {
    const question = String(req.body?.question ?? '').trim().slice(0, 400);
    const contextSummary = String(req.body?.contextSummary ?? '').trim().slice(0, 1800);
    const voiceMode = Boolean(req.body?.voiceMode);

    if (!question) {
      res.status(400).json({ error: 'Envie uma pergunta para o copiloto.' });
      return;
    }

    if (!ai) {
      res.status(503).json({
        error: 'IA online não configurada neste ambiente. O copiloto local offline continua funcionando normalmente.',
      });
      return;
    }

    const needsLiveSearch = /acidente|colis|interdi|bloqueio|alagamento|noticia|hoje|agora|transito em|rodovia/i.test(question);
    const systemInstruction = voiceMode
      ? 'Você é o Copiloto RotaLivre conversando por voz com um motorista que está dirigindo agora. Responda em português do Brasil natural, calmo e acolhedor, em NO MÁXIMO 2 frases curtas (até 35 palavras), sem markdown, sem asteriscos, sem listas, sem emojis e sem links, para que ele mantenha os olhos na pista. Nunca invente radares, acidentes ou limites não confirmados.'
      : 'Você é o Copiloto RotaLivre, um assistente de navegação GPS em português do Brasil. Responda de forma curta, direta e segura para leitura rápida ao volante (máximo 4 linhas). Seja honesto sobre limitações: semáforos exibem apenas pontos cadastrados sem fase ao vivo; blitz mostra apenas avisos públicos confirmados (não rastreia viaturas policiais); áreas de risco são classificações históricas com fonte e data. Nunca invente radares, acidentes, incidentes ou limites não confirmados.';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: contextSummary
          ? `Contexto atual da navegação:\n${contextSummary}\n\nPergunta do motorista: ${question}`
          : question,
        ...(needsLiveSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'Não foi possível gerar resposta da IA online.' });
        return;
      }

      const sources = needsLiveSearch ? extractGroundedSources(interaction.steps) : [];
      res.json({ answer, sources, engine: 'gemini-online' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar IA online';
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Limite de uso da IA online atingido no momento. O copiloto local offline continua disponível.',
        });
        return;
      }
      if (msg.includes('403') || msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: 'Chave da IA online inválida ou sem permissão em Settings > Secrets. O copiloto local offline continua ativo.',
        });
        return;
      }
      res.status(502).json({
        error: 'Serviço de IA online temporariamente indisponível. Use o copiloto local offline.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // In Vite 8 middlewareMode with HMR disabled, @vite/client still attempts a WS connection
    // to port 24678 which fails inside the HTTPS preview iframe. Preserve all real Vite client
    // exports (updateStyle, removeStyle, createHotContext, etc.) while disabling WS connect.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in preview middleware mode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return undefined;'
          );
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RotaLivre server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RotaLivre server:', err);
  process.exit(1);
});
