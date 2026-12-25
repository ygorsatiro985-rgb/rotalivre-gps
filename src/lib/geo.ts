import type {
  CityBoundary,
  IncidentReport,
  LatLng,
  ManeuverType,
  OfflineRegionPack,
  RiskArea,
  RoadEdge,
  RoadNode,
  RouteOption,
  RouteStep,
  SpeedCamera,
  TrafficSignal,
} from '../types/navigation';

export function haversineDistanceM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function bearingDeg(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function normalizeAngleDelta(delta: number): number {
  let d = ((delta + 180) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '--';
  if (meters < 1000) {
    const rounded = meters < 100 ? Math.round(meters / 10) * 10 : Math.round(meters / 50) * 50;
    return `${Math.max(10, rounded)} m`;
  }
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h} h ${rem} min` : `${h} h`;
}

export function formatTimeClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '--:--';
  }
}

export function formatEtaTime(durationS: number): string {
  const eta = new Date(Date.now() + durationS * 1000);
  return eta.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function relativeMinutesAgo(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return 'agora';
  if (diffMin < 60) return `há ${diffMin} min`;
  const hours = Math.round(diffMin / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return `há ${days} d`;
}

/**
 * Ray-casting point-in-polygon check (polygon coords are [lat, lng]).
 */
export function pointInPolygon(point: LatLng, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const yi = polygon[i][0];
    const xi = polygon[i][1];
    const yj = polygon[j][0];
    const xj = polygon[j][1];
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function detectCity(point: LatLng, cities: CityBoundary[]): CityBoundary | null {
  for (const city of cities) {
    if (pointInPolygon(point, city.polygon)) {
      return city;
    }
  }
  return null;
}

export function detectRiskAreasAtPoint(point: LatLng, areas: RiskArea[]): RiskArea[] {
  return areas.filter((area) => pointInPolygon(point, area.polygon));
}

/**
 * Distance from a point to the nearest point on a polyline (in meters).
 */
export function distanceToPolylineM(
  point: LatLng,
  polyline: [number, number][]
): { distanceM: number; nearestIndex: number; nearestPoint: LatLng } {
  if (polyline.length === 0) {
    return { distanceM: Infinity, nearestIndex: 0, nearestPoint: point };
  }
  let bestDist = Infinity;
  let bestIdx = 0;
  let bestPt: LatLng = { lat: polyline[0][0], lng: polyline[0][1] };

  const cosLat = Math.cos((point.lat * Math.PI) / 180);
  const toXY = (lat: number, lng: number) => ({
    x: (lng - point.lng) * cosLat * 111320,
    y: (lat - point.lat) * 111320,
  });

  for (let i = 0; i < polyline.length - 1; i++) {
    const a = toXY(polyline[i][0], polyline[i][1]);
    const b = toXY(polyline[i + 1][0], polyline[i + 1][1]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : -(a.x * dx + a.y * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    const d = Math.hypot(px, py);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      bestPt = {
        lat: polyline[i][0] + t * (polyline[i + 1][0] - polyline[i][0]),
        lng: polyline[i][1] + t * (polyline[i + 1][1] - polyline[i][1]),
      };
    }
  }
  return { distanceM: bestDist, nearestIndex: bestIdx, nearestPoint: bestPt };
}

export function interpolateAlongPolyline(
  polyline: [number, number][],
  progressM: number
): { point: LatLng; headingDeg: number; segmentIndex: number; totalLengthM: number; finished: boolean } {
  if (polyline.length < 2) {
    return {
      point: { lat: polyline[0]?.[0] ?? 0, lng: polyline[0]?.[1] ?? 0 },
      headingDeg: 0,
      segmentIndex: 0,
      totalLengthM: 0,
      finished: true,
    };
  }
  let acc = 0;
  let total = 0;
  for (let i = 0; i < polyline.length - 1; i++) {
    total += haversineDistanceM(
      { lat: polyline[i][0], lng: polyline[i][1] },
      { lat: polyline[i + 1][0], lng: polyline[i + 1][1] }
    );
  }
  if (progressM >= total) {
    const prev = { lat: polyline[polyline.length - 2][0], lng: polyline[polyline.length - 2][1] };
    const last = { lat: polyline[polyline.length - 1][0], lng: polyline[polyline.length - 1][1] };
    return {
      point: last,
      headingDeg: bearingDeg(prev, last),
      segmentIndex: polyline.length - 2,
      totalLengthM: total,
      finished: true,
    };
  }
  for (let i = 0; i < polyline.length - 1; i++) {
    const a = { lat: polyline[i][0], lng: polyline[i][1] };
    const b = { lat: polyline[i + 1][0], lng: polyline[i + 1][1] };
    const segLen = haversineDistanceM(a, b);
    if (acc + segLen >= progressM && segLen > 0) {
      const t = (progressM - acc) / segLen;
      return {
        point: { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t },
        headingDeg: bearingDeg(a, b),
        segmentIndex: i,
        totalLengthM: total,
        finished: false,
      };
    }
    acc += segLen;
  }
  return {
    point: { lat: polyline[0][0], lng: polyline[0][1] },
    headingDeg: 0,
    segmentIndex: 0,
    totalLengthM: total,
    finished: false,
  };
}

export function classifyTurn(deltaDeg: number): { maneuver: ManeuverType; label: string } {
  const abs = Math.abs(deltaDeg);
  if (abs < 22) return { maneuver: 'straight', label: 'Siga em frente' };
  if (abs > 145) return { maneuver: 'uturn', label: 'Faça o retorno' };
  if (deltaDeg > 0) {
    if (abs < 50) return { maneuver: 'slight-right', label: 'Mantenha-se à direita' };
    if (abs < 120) return { maneuver: 'right', label: 'Vire à direita' };
    return { maneuver: 'sharp-right', label: 'Vire acentuadamente à direita' };
  } else {
    if (abs < 50) return { maneuver: 'slight-left', label: 'Mantenha-se à esquerda' };
    if (abs < 120) return { maneuver: 'left', label: 'Vire à esquerda' };
    return { maneuver: 'sharp-left', label: 'Vire acentuadamente à esquerda' };
  }
}

export function enrichRouteMetadata(
  route: RouteOption,
  cameras: SpeedCamera[],
  signals: TrafficSignal[],
  riskAreas: RiskArea[],
  cities: CityBoundary[]
): RouteOption {
  const sampled: LatLng[] = [];
  const step = Math.max(1, Math.floor(route.geometry.length / 40));
  for (let i = 0; i < route.geometry.length; i += step) {
    sampled.push({ lat: route.geometry[i][0], lng: route.geometry[i][1] });
  }
  if (route.geometry.length > 0) {
    const last = route.geometry[route.geometry.length - 1];
    sampled.push({ lat: last[0], lng: last[1] });
  }

  const citiesCrossed: string[] = [];
  const riskSet = new Set<string>();
  for (const pt of sampled) {
    const city = detectCity(pt, cities);
    if (city && citiesCrossed[citiesCrossed.length - 1] !== city.name) {
      citiesCrossed.push(city.name);
    }
    for (const area of riskAreas) {
      if (pointInPolygon(pt, area.polygon)) {
        riskSet.add(area.name);
      }
    }
  }

  const speedCamerasCount = cameras.filter(
    (c) => distanceToPolylineM({ lat: c.lat, lng: c.lng }, route.geometry).distanceM < 120
  ).length;
  const trafficSignalsCount = signals.filter(
    (s) => distanceToPolylineM({ lat: s.lat, lng: s.lng }, route.geometry).distanceM < 90
  ).length;

  return {
    ...route,
    citiesCrossed,
    passesRiskAreas: Array.from(riskSet),
    speedCamerasCount,
    trafficSignalsCount,
  };
}

/**
 * Real in-browser A* / Dijkstra router on downloaded offline road graph.
 * Completely independent of internet connection!
 */
export function computeOfflineGraphRoute(
  from: LatLng,
  to: LatLng,
  nodes: RoadNode[],
  edges: RoadEdge[],
  avoidRiskAreas: boolean,
  riskAreas: RiskArea[],
  label = 'Rota offline (grafo local)'
): RouteOption | null {
  if (nodes.length < 2 || edges.length === 0) return null;

  const nodeMap = new Map<string, RoadNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const adj = new Map<string, RoadEdge[]>();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from)!.push(e);
  }

  const findNearestNode = (pt: LatLng): { node: RoadNode; distM: number } => {
    let best = nodes[0];
    let bestD = Infinity;
    for (const n of nodes) {
      const d = haversineDistanceM(pt, n);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return { node: best, distM: bestD };
  };

  const startMatch = findNearestNode(from);
  const endMatch = findNearestNode(to);

  // Guard against points far outside any downloaded region (> 25 km)
  if (startMatch.distM > 25000 || endMatch.distM > 25000) {
    return null;
  }

  const startId = startMatch.node.id;
  const endId = endMatch.node.id;

  const gScore = new Map<string, number>();
  const fScore = new Map<string, number>();
  const cameFrom = new Map<string, { prevId: string; edge: RoadEdge }>();
  const openSet = new Set<string>([startId]);
  const closedSet = new Set<string>();

  const heuristic = (id: string) => {
    const n = nodeMap.get(id);
    if (!n) return 0;
    return haversineDistanceM(n, endMatch.node) / 27; // optimistic ~100 km/h
  };

  gScore.set(startId, 0);
  fScore.set(startId, heuristic(startId));

  while (openSet.size > 0) {
    let current = '';
    let lowestF = Infinity;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        current = id;
      }
    }
    if (!current) break;
    if (current === endId) {
      // Reconstruct path
      const edgePath: RoadEdge[] = [];
      let cur = endId;
      while (cameFrom.has(cur)) {
        const entry = cameFrom.get(cur)!;
        edgePath.unshift(entry.edge);
        cur = entry.prevId;
      }

      const geometry: [number, number][] = [];
      if (startMatch.distM > 35) geometry.push([from.lat, from.lng]);
      geometry.push([startMatch.node.lat, startMatch.node.lng]);
      for (const e of edgePath) {
        const target = nodeMap.get(e.to);
        if (target) geometry.push([target.lat, target.lng]);
      }
      if (endMatch.distM > 35) geometry.push([to.lat, to.lng]);

      // Build human-friendly PT-BR steps merging consecutive same-road edges
      const steps: RouteStep[] = [];
      let totalDistM = startMatch.distM + endMatch.distM;
      let totalDurS = (startMatch.distM + endMatch.distM) / 10;

      if (edgePath.length > 0) {
        steps.push({
          instruction: `Siga pela ${edgePath[0].name}`,
          streetName: edgePath[0].name,
          distanceM: edgePath[0].distanceM,
          durationS: edgePath[0].distanceM / ((edgePath[0].maxSpeedKmh ?? 50) / 3.6),
          maneuver: 'depart',
          location: { lat: startMatch.node.lat, lng: startMatch.node.lng },
          speedLimitKmh: edgePath[0].maxSpeedKmh,
        });
      }

      for (let i = 0; i < edgePath.length; i++) {
        const e = edgePath[i];
        const speedMs = Math.max(5.5, ((e.maxSpeedKmh ?? 50) * 0.82) / 3.6);
        const dur = e.distanceM / speedMs;
        totalDistM += e.distanceM;
        totalDurS += dur;

        if (i > 0) {
          const prevEdge = edgePath[i - 1];
          const prevNode = nodeMap.get(prevEdge.from)!;
          const midNode = nodeMap.get(e.from)!;
          const nextNode = nodeMap.get(e.to)!;

          if (prevEdge.name === e.name) {
            steps[steps.length - 1].distanceM += e.distanceM;
            steps[steps.length - 1].durationS += dur;
          } else {
            const b1 = bearingDeg(prevNode, midNode);
            const b2 = bearingDeg(midNode, nextNode);
            const { maneuver, label: turnLabel } = classifyTurn(normalizeAngleDelta(b2 - b1));
            steps.push({
              instruction: `${turnLabel} na ${e.name}`,
              streetName: e.name,
              distanceM: e.distanceM,
              durationS: dur,
              maneuver,
              location: { lat: midNode.lat, lng: midNode.lng },
              speedLimitKmh: e.maxSpeedKmh,
            });
          }
        }
      }

      steps.push({
        instruction: 'Você chegou ao seu destino',
        streetName: 'Destino',
        distanceM: 0,
        durationS: 0,
        maneuver: 'arrive',
        location: to,
        speedLimitKmh: null,
      });

      return {
        id: `offline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        geometry,
        distanceM: Math.round(totalDistM),
        durationS: Math.round(totalDurS),
        trafficDelayS: 0,
        steps,
        source: 'offline-graph',
        calculatedAt: new Date().toISOString(),
        passesRiskAreas: [],
        speedCamerasCount: 0,
        trafficSignalsCount: 0,
        citiesCrossed: [],
      };
    }

    openSet.delete(current);
    closedSet.add(current);

    for (const edge of adj.get(current) ?? []) {
      if (closedSet.has(edge.to)) continue;
      const targetNode = nodeMap.get(edge.to);
      if (!targetNode) continue;

      const speedMs = Math.max(5.5, ((edge.maxSpeedKmh ?? 50) * 0.85) / 3.6);
      let weight = edge.distanceM / speedMs;

      if (avoidRiskAreas && riskAreas.some((area) => pointInPolygon(targetNode, area.polygon))) {
        weight *= 2.8;
      }

      const tentativeG = (gScore.get(current) ?? Infinity) + weight;
      if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
        cameFrom.set(edge.to, { prevId: current, edge });
        gScore.set(edge.to, tentativeG);
        fScore.set(edge.to, tentativeG + heuristic(edge.to));
        openSet.add(edge.to);
      }
    }
  }

  return null;
}

export function isIncidentExpired(incident: IncidentReport, nowMs = Date.now()): boolean {
  return new Date(incident.expiresAt).getTime() <= nowMs || incident.goneVotes >= 3;
}

export function estimateIncidentCategoryLabel(cat: IncidentReport['category']): string {
  switch (cat) {
    case 'buraco':
      return 'Buraco na pista';
    case 'objeto':
      return 'Objeto na via';
    case 'acidente':
      return 'Acidente';
    case 'interdicao':
      return 'Interdição / Obra';
    case 'lentidao':
      return 'Lentidão';
    case 'blitz':
      return 'Operação / Blitz confirmada';
  }
}

export function parseMaxSpeed(raw?: string): number | null {
  if (!raw) return null;
  const match = raw.match(/\d{2,3}/);
  if (!match) return null;
  const val = Number(match[0]);
  if (val >= 20 && val <= 130) return val;
  return null;
}

function pointToSegmentDistM(p: LatLng, a: LatLng, b: LatLng): number {
  const cosLat = Math.cos((p.lat * Math.PI) / 180);
  const toXY = (pt: LatLng) => ({
    x: pt.lng * 111320 * cosLat,
    y: pt.lat * 110540,
  });
  const P = toXY(p);
  const A = toXY(a);
  const B = toXY(b);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(P.x - A.x, P.y - A.y);
  const t = Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / lenSq));
  return Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy));
}

export function findNearestRoadNameOffline(
  point: LatLng,
  regions: OfflineRegionPack[],
  maxDistM = 350
): { roadName: string; maxSpeedKmh: number | null; distanceM: number } | null {
  let best: { roadName: string; maxSpeedKmh: number | null; distanceM: number } | null = null;

  for (const region of regions) {
    // Quick bounding box filter with ~0.005 deg buffer
    if (
      point.lat < region.bounds.south - 0.005 ||
      point.lat > region.bounds.north + 0.005 ||
      point.lng < region.bounds.west - 0.005 ||
      point.lng > region.bounds.east + 0.005
    ) {
      continue;
    }

    const nodeMap = new Map(region.nodes.map((n) => [n.id, n]));
    for (const edge of region.edges) {
      if (!edge.name || edge.name === 'Via sem nome') continue;
      const a = nodeMap.get(edge.from);
      const b = nodeMap.get(edge.to);
      if (!a || !b) continue;
      const d = pointToSegmentDistM(point, a, b);
      if (d <= maxDistM && (!best || d < best.distanceM)) {
        best = {
          roadName: edge.name,
          maxSpeedKmh: edge.maxSpeedKmh,
          distanceM: d,
        };
      }
    }
  }

  return best;
}

