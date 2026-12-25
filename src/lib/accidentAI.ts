import type {
  AccidentRiskAssessment,
  AccidentRiskLevel,
  IncidentReport,
  LatLng,
  RouteOption,
} from '../types/navigation';
import {
  distanceToPolylineM,
  estimateIncidentCategoryLabel,
  formatDistance,
  haversineDistanceM,
} from './geo';

/**
 * Bearing in degrees [0..360) from point A to point B.
 */
export function bearingBetweenDeg(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Smallest angle difference [0..180] between two headings in degrees.
 */
export function angularDiffDeg(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Speed-adaptive advance warning radius (100% local physics heuristic):
 * - Stationary / slow urban: 450 m
 * - Urban 50 km/h: ~650 m
 * - Expressway 80 km/h: ~1150 m
 * - Highway 110 km/h: ~1750 m
 */
export function computeDynamicAlertRadiusM(speedKmh: number, isSevereAccident: boolean): number {
  const base = Math.max(450, Math.min(1800, 320 + speedKmh * 12));
  return isSevereAccident ? Math.round(base * 1.35) : Math.round(base);
}

/**
 * 100% Offline AI Accident Risk Monitor.
 * Runs completely locally on the device (even in Airplane Mode) over cached real alerts:
 * - Filters out alerts already behind the driver when moving
 * - Prioritizes accidents & road closures directly on the active route polyline
 * - Scores risk combining severity, distance, freshness, confirmations, and approach speed
 * - Produces clear, concise Portuguese voice warnings for safe driving
 */
export function analyzeAccidentRisksOffline(params: {
  driverLocation: LatLng;
  driverHeadingDeg: number;
  speedKmh: number;
  incidents: IncidentReport[];
  activeRoute: RouteOption | null;
}): AccidentRiskAssessment[] {
  const { driverLocation, driverHeadingDeg, speedKmh, incidents, activeRoute } = params;
  const isMoving = speedKmh >= 8;
  const nowMs = Date.now();
  const assessments: AccidentRiskAssessment[] = [];

  for (const inc of incidents) {
    const distanceM = haversineDistanceM(driverLocation, inc);
    const isAccidentOrClosure = inc.category === 'acidente' || inc.category === 'interdicao';
    const maxRadiusM = computeDynamicAlertRadiusM(speedKmh, isAccidentOrClosure);
    if (distanceM > maxRadiusM) continue;

    const brg = bearingBetweenDeg(driverLocation, inc);
    const diffDeg = isMoving ? angularDiffDeg(driverHeadingDeg, brg) : 0;
    const isAhead = !isMoving || diffDeg <= 72 || distanceM <= 90;

    const onActiveRoute = activeRoute
      ? distanceToPolylineM(inc, activeRoute.geometry).distanceM <= 160
      : false;

    // Skip hazards clearly behind the driver (unless very close or directly on route)
    if (isMoving && !isAhead && !onActiveRoute && distanceM > 120) continue;

    const ageMin = Math.max(0, (nowMs - new Date(inc.createdAt).getTime()) / 60000);
    const freshnessBoost = ageMin <= 30 ? 22 : ageMin <= 90 ? 12 : 4;
    const confirmBoost = Math.min(20, inc.confirmations * 3) + (inc.verifiedOfficial ? 12 : 0);
    const categoryWeight =
      inc.category === 'acidente'
        ? 45
        : inc.category === 'interdicao'
        ? 36
        : inc.category === 'objeto'
        ? 28
        : inc.category === 'buraco'
        ? 22
        : inc.category === 'blitz'
        ? 18
        : 14;
    const proximityWeight = Math.max(0, 35 * (1 - distanceM / maxRadiusM));
    const routeBoost = onActiveRoute ? 25 : 0;
    const speedBoost = speedKmh >= 70 && isAccidentOrClosure ? 15 : speedKmh >= 45 ? 6 : 0;

    const score = Math.round(
      categoryWeight + proximityWeight + freshnessBoost + confirmBoost + routeBoost + speedBoost
    );

    let riskLevel: AccidentRiskLevel = 'baixo';
    if (score >= 110 || (inc.category === 'acidente' && distanceM <= 550 && (onActiveRoute || isAhead))) {
      riskLevel = 'critico';
    } else if (score >= 82) {
      riskLevel = 'alto';
    } else if (score >= 55) {
      riskLevel = 'medio';
    }

    const distRound = Math.max(50, Math.round(distanceM / 50) * 50);
    const catLabel = estimateIncidentCategoryLabel(inc.category);
    const roadTxt = inc.roadName && inc.roadName !== 'Via próxima' ? `na ${inc.roadName}` : 'à frente';
    const advice =
      inc.category === 'acidente'
        ? speedKmh >= 60
          ? 'Reduza a velocidade e prepare-se para desviar ou parar.'
          : 'Atenção redobrada ao passar pelo local.'
        : inc.category === 'interdicao'
        ? 'Avalie rota alternativa antes do bloqueio.'
        : inc.category === 'objeto'
        ? 'Mantenha distância do veículo da frente e evite mudança brusca.'
        : inc.category === 'buraco'
        ? 'Reduza a velocidade para proteger pneus e suspensão.'
        : 'Respeite a sinalização e reduza a velocidade.';

    const prefix =
      riskLevel === 'critico'
        ? 'Alerta crítico!'
        : riskLevel === 'alto'
        ? 'Atenção!'
        : 'Aviso:';
    const sourceSuffix = inc.isGroundedWeb ? ' (fonte pública online)' : '';
    const speakMessage = `${prefix} ${catLabel} ${roadTxt}, em ${distRound} metros, ${inc.direction}. ${advice}`;

    assessments.push({
      incident: inc,
      distanceM,
      bearingDeg: brg,
      isAhead,
      onActiveRoute,
      riskLevel,
      score,
      speakMessage,
      shortAdvice: `${advice}${sourceSuffix}`,
    });
  }

  return assessments.sort((a, b) => b.score - a.score);
}

/**
 * Generates an instant 100% offline accident safety briefing in Portuguese
 * from real cached/community alerts near the driver or along the active route.
 */
export function buildOfflineAccidentBriefing(params: {
  city: string | null;
  driverLocation: LatLng;
  incidents: IncidentReport[];
  activeRoute: RouteOption | null;
  isOffline: boolean;
}): string {
  const { city, driverLocation, incidents, activeRoute, isOffline } = params;
  const local = incidents
    .map((inc) => ({
      inc,
      dist: haversineDistanceM(driverLocation, inc),
      onRoute: activeRoute ? distanceToPolylineM(inc, activeRoute.geometry).distanceM <= 250 : false,
    }))
    .filter((x) => x.onRoute || x.dist <= 35000)
    .sort((a, b) => (a.onRoute === b.onRoute ? a.dist - b.dist : a.onRoute ? -1 : 1));

  const accidents = local.filter((x) => x.inc.category === 'acidente');
  const closures = local.filter((x) => x.inc.category === 'interdicao');

  if (local.length === 0) {
    return isOffline
      ? `Monitor IA offline ativo${city ? ` em ${city}` : ''}: nenhum acidente ou bloqueio salvo em até 35 km. Conecte-se para consultar notícias e ocorrências recentes.`
      : `Monitor IA ativo${city ? ` em ${city}` : ''}: nenhum acidente real registrado em até 35 km no momento. Toque em "Buscar acidentes reais (IA)" para checar ocorrências públicas recentes.`;
  }

  const head = `Monitor IA${isOffline ? ' (offline)' : ''}: ${accidents.length} acidente(s), ${closures.length} interdição(ões) e ${local.length - accidents.length - closures.length} outro(s) alerta(s) próximos.`;
  const top = local[0];
  const topLine = `Mais relevante: ${estimateIncidentCategoryLabel(top.inc.category)} — ${top.inc.title} (${formatDistance(top.dist)}, ${top.inc.roadName}).`;
  return `${head} ${topLine}`;
}
