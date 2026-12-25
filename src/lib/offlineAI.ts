import type {
  IncidentCategory,
  IncidentReport,
  LatLng,
  NearbyCategory,
  OfflineRegionPack,
  RiskArea,
  RouteOption,
  SearchPlace,
  SpeedCamera,
  TrafficSegment,
  TrafficSignal,
} from '../types/navigation';
import {
  distanceToPolylineM,
  estimateIncidentCategoryLabel,
  formatDistance,
  formatDuration,
  formatTimeClock,
  haversineDistanceM,
} from './geo';

export interface AIContextSnapshot {
  isEffectivelyOffline: boolean;
  driverLocation: LatLng;
  currentCity: string | null;
  currentStreetName?: string | null;
  speedKmh: number;
  speedLimitKmh: number | null;
  speedLimitSource: string | null;
  activeRoute: RouteOption | null;
  remainingDistanceM: number;
  remainingDurationS: number;
  isNavigating: boolean;
  traffic: TrafficSegment[];
  trafficUpdatedAt: string | null;
  cameras: SpeedCamera[];
  signals: TrafficSignal[];
  incidents: IncidentReport[];
  riskAreas: RiskArea[];
  activeRiskArea: RiskArea | null;
  localPois: SearchPlace[];
  downloadedRegions: OfflineRegionPack[];
}

export type AIAction =
  | { type: 'none' }
  | { type: 'navigate_to'; place: SearchPlace }
  | { type: 'recalculate' }
  | { type: 'start_simulation' }
  | { type: 'end_navigation' }
  | { type: 'open_report'; category?: IncidentCategory }
  | { type: 'toggle_offline'; enabled: boolean }
  | { type: 'toggle_dark'; enabled: boolean }
  | { type: 'toggle_voice'; enabled: boolean }
  | { type: 'toggle_copilot'; enabled: boolean }
  | { type: 'search_nearby'; category: NearbyCategory };

export interface AIResponse {
  text: string;
  engine: 'offline-local' | 'gemini-online';
  intent: string;
  action: AIAction;
  confidence: number; // 0..1 for routing to online Gemini if low confidence while online
  speakable: string;
}

function normalize(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAny(norm: string, terms: string[]): boolean {
  return terms.some((t) => norm.includes(normalize(t)));
}

function findMentionedPlace(norm: string, pois: SearchPlace[]): SearchPlace | null {
  const cleanTokens = norm
    .replace(/\b(ir para|rota para|levar para|me leva para|navegar para|como chegar em|como chegar no|como chegar na|destino|quero ir|vai para)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanTokens.length < 3) return null;

  let best: { place: SearchPlace; score: number } | null = null;
  for (const p of pois) {
    const pNorm = normalize(`${p.name} ${p.city}`);
    let score = 0;
    if (pNorm.includes(cleanTokens)) score += 10;
    const words = cleanTokens.split(' ').filter((w) => w.length >= 3);
    for (const w of words) {
      if (pNorm.includes(w)) score += 3;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { place: p, score };
    }
  }
  return best && best.score >= 3 ? best.place : null;
}

/**
 * Real 100% local, zero-network Portuguese AI Copilot engine.
 * Answers navigation, radar, limit, city, risk, traffic, and alert queries directly
 * from IndexedDB-cached datasets and executes real in-app actions in Airplane Mode.
 */
export function runOfflineCopilot(rawInput: string, ctx: AIContextSnapshot): AIResponse {
  const norm = normalize(rawInput);

  if (!norm) {
    return {
      text: 'Pergunte algo como "qual o próximo radar?", "tem buraco ou blitz na rota?", "qual cidade estou?" ou "ir para Aeroporto GRU".',
      engine: 'offline-local',
      intent: 'empty',
      action: { type: 'none' },
      confidence: 1,
      speakable: 'Como posso ajudar na sua rota?',
    };
  }

  // --- ACTION COMMANDS (100% local & immediate) ---
  if (hasAny(norm, ['ativar modo aviao', 'simular modo aviao', 'ligar modo aviao', 'ficar offline'])) {
    return {
      text: 'Modo avião simulado ativado. Mapa, busca local, cálculo de rota, voz PT-BR e todos os avisos continuam funcionando offline.',
      engine: 'offline-local',
      intent: 'toggle_offline_on',
      action: { type: 'toggle_offline', enabled: true },
      confidence: 0.99,
      speakable: 'Modo avião simulado ativado. Avisos locais continuam ativos.',
    };
  }

  if (hasAny(norm, ['desativar modo aviao', 'sair do modo aviao', 'voltar online', 'desligar modo aviao', 'ficar online'])) {
    return {
      text: 'Simulação de modo avião desativada. O app voltará a sincronizar trânsito e ocorrências se houver internet.',
      engine: 'offline-local',
      intent: 'toggle_offline_off',
      action: { type: 'toggle_offline', enabled: false },
      confidence: 0.99,
      speakable: 'Simulação offline desativada.',
    };
  }

  if (hasAny(norm, ['modo noite', 'modo escuro', 'tema escuro', 'tema noite'])) {
    return {
      text: 'Mapa e painel alterados para o modo noite.',
      engine: 'offline-local',
      intent: 'theme_dark',
      action: { type: 'toggle_dark', enabled: true },
      confidence: 0.98,
      speakable: 'Modo noite ativado.',
    };
  }

  if (hasAny(norm, ['modo dia', 'modo claro', 'tema claro', 'tema dia'])) {
    return {
      text: 'Mapa e painel alterados para o modo dia.',
      engine: 'offline-local',
      intent: 'theme_light',
      action: { type: 'toggle_dark', enabled: false },
      confidence: 0.98,
      speakable: 'Modo dia ativado.',
    };
  }

  if (hasAny(norm, ['silenciar', 'mutar', 'desativar voz', 'desligar voz', 'sem voz'])) {
    return {
      text: 'Voz de navegação silenciada. Os avisos visuais e sonoros de alerta seguem configuráveis no painel.',
      engine: 'offline-local',
      intent: 'voice_off',
      action: { type: 'toggle_voice', enabled: false },
      confidence: 0.98,
      speakable: 'Voz silenciada.',
    };
  }

  if (hasAny(norm, ['ativar voz', 'ligar voz', 'com voz', 'falar avisos'])) {
    return {
      text: 'Voz em português ativada para instruções de rota, radares, alertas e troca de cidade.',
      engine: 'offline-local',
      intent: 'voice_on',
      action: { type: 'toggle_voice', enabled: true },
      confidence: 0.98,
      speakable: 'Voz em português ativada.',
    };
  }

  // Independent Copilot start / stop commands
  if (hasAny(norm, ['parar copiloto', 'parar ia', 'desligar copiloto', 'desligar ia', 'calar ia', 'silenciar copiloto', 'pausar copiloto', 'pausar ia', 'desativar copiloto'])) {
    return {
      text: 'Copiloto IA pausado. A navegação, o mapa, a rota e o velocímetro continuam ativos normalmente. Toque em "Iniciar IA" ou diga "iniciar copiloto" quando quiser ajuda de volta.',
      engine: 'offline-local',
      intent: 'copilot_off',
      action: { type: 'toggle_copilot', enabled: false },
      confidence: 0.99,
      speakable: 'Copiloto pausado.',
    };
  }

  if (hasAny(norm, ['iniciar copiloto', 'iniciar ia', 'ativar copiloto', 'ativar ia', 'ligar copiloto', 'ligar ia', 'voltar ia', 'retomar copiloto'])) {
    return {
      text: 'Copiloto IA RotaLivre reativado! Voltarei a auxiliar automaticamente com avisos de manobra, radares, buracos, blitz, limites e cidades.',
      engine: 'offline-local',
      intent: 'copilot_on',
      action: { type: 'toggle_copilot', enabled: true },
      confidence: 0.99,
      speakable: 'Copiloto RotaLivre reativado.',
    };
  }

  if (hasAny(norm, ['recalcular', 'nova rota', 'outro caminho', 'recalcula'])) {
    if (!ctx.activeRoute) {
      return {
        text: 'Nenhuma rota ativa no momento. Escolha um destino ou diga "ir para Aeroporto GRU".',
        engine: 'offline-local',
        intent: 'recalc_no_route',
        action: { type: 'none' },
        confidence: 0.92,
        speakable: 'Não há rota ativa para recalcular.',
      };
    }
    return {
      text: `Recalculando rota agora${ctx.isEffectivelyOffline ? ' usando o grafo offline baixado' : ''}...`,
      engine: 'offline-local',
      intent: 'recalculate',
      action: { type: 'recalculate' },
      confidence: 0.98,
      speakable: 'Recalculando rota agora.',
    };
  }

  if (hasAny(norm, ['simular', 'iniciar simulacao', 'comecar trajeto', 'iniciar rota'])) {
    if (!ctx.activeRoute) {
      return {
        text: 'Trace uma rota primeiro (por exemplo: "ir para Congonhas") para iniciar a simulação guiada.',
        engine: 'offline-local',
        intent: 'sim_no_route',
        action: { type: 'none' },
        confidence: 0.9,
        speakable: 'Trace uma rota primeiro para iniciar a simulação.',
      };
    }
    return {
      text: 'Iniciando simulação guiada com voz PT-BR e avisos de radares, alertas e cidades.',
      engine: 'offline-local',
      intent: 'start_simulation',
      action: { type: 'start_simulation' },
      confidence: 0.96,
      speakable: 'Iniciando simulação da rota.',
    };
  }

  if (hasAny(norm, ['encerrar navegacao', 'parar navegacao', 'sair da rota', 'cancelar rota'])) {
    return {
      text: 'Navegação encerrada. O monitoramento local de radares e alertas continua ativo no mapa.',
      engine: 'offline-local',
      intent: 'end_navigation',
      action: { type: 'end_navigation' },
      confidence: 0.95,
      speakable: 'Navegação encerrada.',
    };
  }

  // Report command
  if (hasAny(norm, ['relatar', 'reportar', 'avisar buraco', 'registrar', 'denunciar'])) {
    let cat: IncidentCategory | undefined;
    if (norm.includes('buraco')) cat = 'buraco';
    else if (norm.includes('objeto') || norm.includes('pneu') || norm.includes('galho')) cat = 'objeto';
    else if (norm.includes('acidente') || norm.includes('batida')) cat = 'acidente';
    else if (norm.includes('interdi') || norm.includes('obra')) cat = 'interdicao';
    else if (norm.includes('blitz') || norm.includes('bloqueio') || norm.includes('opera')) cat = 'blitz';
    else if (norm.includes('lentidao') || norm.includes('transito')) cat = 'lentidao';

    return {
      text: ctx.isEffectivelyOffline
        ? 'Abrindo o formulário de relato. Como você está offline, o aviso ficará salvo localmente e será enviado quando a conexão voltar.'
        : 'Abrindo o formulário para publicar seu relato na via atual.',
      engine: 'offline-local',
      intent: 'open_report',
      action: { type: 'open_report', category: cat },
      confidence: 0.95,
      speakable: 'Abrindo formulário de relato.',
    };
  }

  // Navigate to a local POI command
  if (hasAny(norm, ['ir para', 'rota para', 'me leva', 'navegar para', 'como chegar', 'destino '])) {
    const found = findMentionedPlace(norm, ctx.localPois);
    if (found) {
      return {
        text: `Traçando rota para ${found.name} (${found.subtitle})${ctx.isEffectivelyOffline ? ' usando seu mapa offline' : ''}.`,
        engine: 'offline-local',
        intent: 'navigate_to',
        action: { type: 'navigate_to', place: found },
        confidence: 0.95,
        speakable: `Traçando rota para ${found.name}.`,
      };
    }
    return {
      text: ctx.isEffectivelyOffline
        ? 'Não encontrei esse destino nos locais baixados offline. Baixe a região desejada na aba Offline ou escolha um local salvo (ex.: Aeroporto GRU, Congonhas, Osasco, Paulista).'
        : 'Não achei esse lugar na base local offline — posso consultar a busca online ou você pode digitar na aba Explorar.',
      engine: 'offline-local',
      intent: 'navigate_not_found',
      action: { type: 'none' },
      confidence: ctx.isEffectivelyOffline ? 0.85 : 0.4,
      speakable: 'Não encontrei esse destino na base local.',
    };
  }

  // --- CONTEXTUAL Q&A (100% offline from real cached datasets) ---
  // Speed cameras
  if (hasAny(norm, ['radar', 'pardal', 'velocimetro', 'lombada', 'fiscalizacao eletronica'])) {
    const sorted = [...ctx.cameras]
      .map((c) => ({
        cam: c,
        dist: haversineDistanceM(ctx.driverLocation, c),
        onRoute: ctx.activeRoute
          ? distanceToPolylineM(c, ctx.activeRoute.geometry).distanceM < 130
          : false,
      }))
      .sort((a, b) => a.dist - b.dist);

    const priority = ctx.activeRoute ? sorted.filter((x) => x.onRoute) : sorted;
    const list = (priority.length > 0 ? priority : sorted).slice(0, 3);
    if (list.length === 0) {
      return {
        text: 'Não há radares cadastrados nas proximidades da sua base offline atual.',
        engine: 'offline-local',
        intent: 'cameras',
        action: { type: 'none' },
        confidence: 0.95,
        speakable: 'Nenhum radar cadastrado por perto.',
      };
    }
    const first = list[0];
    const lines = list.map((x) => {
      const lim = x.cam.reliableLimit && x.cam.maxSpeedKmh ? `${x.cam.maxSpeedKmh} km/h` : 'limite não informado';
      return `• ${x.cam.name} — ${formatDistance(x.dist)} (${lim}, ${x.cam.direction})`;
    });
    const staleNote = ctx.isEffectivelyOffline ? '\nDados lidos da base offline salva no aparelho.' : '';
    return {
      text: `${ctx.activeRoute && priority.length > 0 ? 'Radares na sua rota' : 'Radares mais próximos'}:\n${lines.join('\n')}${staleNote}`,
      engine: 'offline-local',
      intent: 'cameras',
      action: { type: 'none' },
      confidence: 0.97,
      speakable: `O radar mais próximo é ${first.cam.name}, a ${formatDistance(first.dist)}${
        first.cam.reliableLimit && first.cam.maxSpeedKmh ? `, limite de ${first.cam.maxSpeedKmh} quilômetros por hora` : ''
      }.`,
    };
  }

  // Incidents: potholes, objects, accidents, blitz, closures
  if (hasAny(norm, ['buraco', 'objeto', 'acidente', 'interdi', 'obra', 'blitz', 'bloqueio', 'alerta', 'ocorrencia', 'perigo'])) {
    const filterBlitz = hasAny(norm, ['blitz', 'bloqueio', 'policia']);
    const pool = filterBlitz
      ? ctx.incidents.filter((i) => i.category === 'blitz')
      : ctx.incidents;

    const ranked = pool
      .map((inc) => ({
        inc,
        dist: haversineDistanceM(ctx.driverLocation, inc),
        onRoute: ctx.activeRoute
          ? distanceToPolylineM(inc, ctx.activeRoute.geometry).distanceM < 180
          : false,
      }))
      .sort((a, b) => (a.onRoute === b.onRoute ? a.dist - b.dist : a.onRoute ? -1 : 1))
      .slice(0, 4);

    if (ranked.length === 0) {
      return {
        text: filterBlitz
          ? 'Não há avisos públicos confirmados de operação/blitz na base atual. Lembrete: o app não rastreia viaturas em tempo real.'
          : 'Nenhuma ocorrência ativa registrada na base local.',
        engine: 'offline-local',
        intent: 'incidents',
        action: { type: 'none' },
        confidence: 0.94,
        speakable: 'Nenhum alerta ativo registrado no momento.',
      };
    }

    const lines = ranked.map(
      (r) =>
        `• ${estimateIncidentCategoryLabel(r.inc.category)}: ${r.inc.title} — ${formatDistance(r.dist)} (${r.inc.roadName}, ${r.inc.direction})`
    );
    const offlineNote = ctx.isEffectivelyOffline
      ? `\nModo offline: exibindo último cache salvo (alertas novos exigem conexão).`
      : '';
    const disclaimer = filterBlitz
      ? '\nApenas avisos públicos e bloqueios confirmados; sem rastreamento policial em tempo real.'
      : '';
    return {
      text: `Alertas encontrados (${ranked.length}):\n${lines.join('\n')}${offlineNote}${disclaimer}`,
      engine: 'offline-local',
      intent: 'incidents',
      action: { type: 'none' },
      confidence: 0.96,
      speakable: `Encontrei ${ranked.length} alertas. O mais próximo é ${estimateIncidentCategoryLabel(
        ranked[0].inc.category
      )}, a ${formatDistance(ranked[0].dist)}.`,
    };
  }

  // Current street name
  if (hasAny(norm, ['qual rua', 'nome da rua', 'que rua', 'em que rua', 'qual via', 'qual avenida', 'nome da avenida', 'meu endereco'])) {
    const street = ctx.currentStreetName;
    const city = ctx.currentCity;
    if (street) {
      return {
        text: `Você está na via **${street}**${city ? `, em **${city}**` : ''}.\n${
          ctx.isEffectivelyOffline
            ? 'Nome da rua obtido offline do grafo viário baixado neste aparelho.'
            : 'Nome da rua atualizado em tempo real pela sua posição GPS.'
        }`,
        engine: 'offline-local',
        intent: 'street_name',
        action: { type: 'none' },
        confidence: 0.98,
        speakable: `Você está na ${street}${city ? `, em ${city}` : ''}.`,
      };
    }
    return {
      text: `Ainda não identifiquei o nome exato da rua neste ponto${city ? ` (${city})` : ''}. Ative o rastreamento GPS ou baixe esta região na aba Offline para nomes de rua sem internet.`,
      engine: 'offline-local',
      intent: 'street_name_unknown',
      action: { type: 'none' },
      confidence: 0.92,
      speakable: 'Ainda não identifiquei o nome exato da rua neste ponto.',
    };
  }

  // Nearby places: bars, markets, fuel, pharmacy, restaurants, hospitals, landmarks
  const nearbyMap: Array<{ category: NearbyCategory; label: string; keywords: string[]; poiMatch: string[] }> = [
    { category: 'bar', label: 'bares', keywords: ['bar', 'bares', 'pub', 'boteco', 'cervejaria'], poiMatch: ['bar', 'pub', 'boteco', 'chopp', 'cervejaria'] },
    { category: 'mercado', label: 'mercados', keywords: ['mercado', 'supermercado', 'mercadao', 'conveniencia', 'hipermercado', 'padaria'], poiMatch: ['mercado', 'supermercado', 'padaria', 'empório', 'carrefour', 'pão de açúcar', 'extra', 'assai', 'atacadão'] },
    { category: 'posto', label: 'postos de combustível', keywords: ['posto', 'gasolina', 'combustivel', 'etanol', 'abastecer'], poiMatch: ['posto', 'shell', 'ipiranga', 'petrobras', 'br'] },
    { category: 'farmacia', label: 'farmácias', keywords: ['farmacia', 'drogaria', 'remedio'], poiMatch: ['farmácia', 'farmacia', 'drogaria', 'droga raia', 'drogasil'] },
    { category: 'restaurante', label: 'restaurantes e cafés', keywords: ['restaurante', 'comida', 'almocar', 'jantar', 'lanchonete', 'cafe', 'pizzaria'], poiMatch: ['restaurante', 'café', 'cafe', 'lanchonete', 'pizza', 'burger', 'churrascaria'] },
    { category: 'hospital', label: 'hospitais e atendimento', keywords: ['hospital', 'upa', 'pronto socorro', 'clinica', 'emergencia medica'], poiMatch: ['hospital', 'upa', 'clínica', 'clinica', 'maternidade', 'saúde'] },
    { category: 'referencia', label: 'pontos de referência', keywords: ['ponto de referencia', 'referencia', 'turismo', 'atracao', 'parque', 'praca', 'shopping', 'monumento'], poiMatch: ['parque', 'shopping', 'praça', 'praca', 'museu', 'teatro', 'mirante', 'mercado municipal', 'catedral', 'aeroporto', 'estação', 'estacao'] },
  ];

  const matchedNearby = nearbyMap.find((m) =>
    m.keywords.some((kw) => new RegExp(`\\b${normalize(kw)}\\b`).test(norm))
  );
  if (matchedNearby) {
    const localMatches = ctx.localPois
      .filter((p) => {
        const pText = normalize(`${p.name} ${p.subtitle} ${p.category ?? ''}`);
        return (
          p.category === matchedNearby.category ||
          matchedNearby.poiMatch.some((kw) => pText.includes(normalize(kw)))
        );
      })
      .map((p) => ({ p, d: haversineDistanceM(ctx.driverLocation, p) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);

    const listText = localMatches
      .map((m) => `• ${m.p.name} — ${formatDistance(m.d)} (${m.p.subtitle})`)
      .join('\n');

    return {
      text: ctx.isEffectivelyOffline
        ? localMatches.length > 0
          ? `${matchedNearby.label.charAt(0).toUpperCase() + matchedNearby.label.slice(1)} salvos offline por perto:\n${listText}`
          : `Não há ${matchedNearby.label} salvos na base offline desta área. Conecte-se à internet para buscar em tempo real no OpenStreetMap e salvar para uso offline.`
        : `Buscando ${matchedNearby.label} reais perto de você no mapa...${
            localMatches.length > 0 ? `\nJá disponíveis no cache local:\n${listText}` : ''
          }`,
      engine: 'offline-local',
      intent: `nearby_${matchedNearby.category}`,
      action: ctx.isEffectivelyOffline ? { type: 'none' } : { type: 'search_nearby', category: matchedNearby.category },
      confidence: 0.96,
      speakable:
        localMatches.length > 0
          ? `Encontrei ${localMatches[0].p.name} a ${formatDistance(localMatches[0].d)}.`
          : ctx.isEffectivelyOffline
          ? `Não há ${matchedNearby.label} salvos offline nesta região.`
          : `Buscando ${matchedNearby.label} próximos no mapa.`,
    };
  }

  // City & boundaries
  if (hasAny(norm, ['cidade', 'municipio', 'onde estou', 'que lugar'])) {
    const crossed = ctx.activeRoute?.citiesCrossed ?? [];
    const streetPrefix = ctx.currentStreetName ? `na **${ctx.currentStreetName}**, em ` : 'em ';
    const cityText = ctx.currentCity
      ? `Você está ${streetPrefix}**${ctx.currentCity}**.`
      : ctx.currentStreetName
      ? `Você está na **${ctx.currentStreetName}**.`
      : 'Sua posição está fora dos polígonos municipais simplificados.';
    const routeText =
      crossed.length > 1
        ? ` Sua rota atual cruza: ${crossed.join(' → ')}.`
        : '';
    return {
      text: `${cityText}${routeText}\nA detecção de entrada e saída de cidades funciona 100% offline usando polígonos geográficos salvos no app.`,
      engine: 'offline-local',
      intent: 'city',
      action: { type: 'none' },
      confidence: 0.96,
      speakable: ctx.currentCity
        ? `Você está ${ctx.currentStreetName ? `na ${ctx.currentStreetName}, ` : ''}em ${ctx.currentCity}.`
        : ctx.currentStreetName
        ? `Você está na ${ctx.currentStreetName}.`
        : 'Não identifiquei o município exato neste ponto.',
    };
  }

  // Speed limit
  if (hasAny(norm, ['limite', 'velocidade maxima', 'posso correr', 'rapido'])) {
    const limText =
      ctx.speedLimitKmh !== null
        ? `O limite confiável atual é de ${ctx.speedLimitKmh} km/h (fonte: ${ctx.speedLimitSource ?? 'cadastro local'}). Sua velocidade atual é ${Math.round(ctx.speedKmh)} km/h.`
        : `Não há dado confiável de limite para o trecho exato atual. Observe sempre a sinalização da via. Sua velocidade é ${Math.round(ctx.speedKmh)} km/h.`;
    return {
      text: limText,
      engine: 'offline-local',
      intent: 'speed_limit',
      action: { type: 'none' },
      confidence: 0.95,
      speakable:
        ctx.speedLimitKmh !== null
          ? `Limite de ${ctx.speedLimitKmh} quilômetros por hora.`
          : 'Sem dado confiável de limite neste trecho. Siga a sinalização.',
    };
  }

  // Risk areas
  if (hasAny(norm, ['risco', 'perigoso', 'area perigosa', 'seguro', 'seguranca'])) {
    if (ctx.activeRiskArea) {
      return {
        text: `Você está dentro de uma área de atenção histórica: ${ctx.activeRiskArea.name}.\nFonte: ${ctx.activeRiskArea.source} · Referência: ${ctx.activeRiskArea.referenceDate}.\n${ctx.activeRiskArea.disclaimer}`,
        engine: 'offline-local',
        intent: 'risk_area',
        action: { type: 'none' },
        confidence: 0.97,
        speakable: `Atenção: você está na área histórica ${ctx.activeRiskArea.name}.`,
      };
    }
    const routeRisks = ctx.activeRoute?.passesRiskAreas ?? [];
    if (routeRisks.length > 0) {
      return {
        text: `Fora de área de risco agora, mas sua rota cruza região(ões) com classificação histórica: ${routeRisks.join(', ')}. Consulte a aba Alertas para fonte e data de referência.`,
        engine: 'offline-local',
        intent: 'risk_area',
        action: { type: 'none' },
        confidence: 0.95,
        speakable: `Sua rota passa por ${routeRisks.length} área de atenção histórica.`,
      };
    }
    return {
      text: 'Você não está em nenhuma área de atenção histórica mapeada na base local atual.',
      engine: 'offline-local',
      intent: 'risk_area',
      action: { type: 'none' },
      confidence: 0.93,
      speakable: 'Você não está em área de atenção histórica mapeada.',
    };
  }

  // Traffic
  if (hasAny(norm, ['transito', 'congestionamento', 'lentidao', 'engarr'])) {
    const worst = [...ctx.traffic].sort((a, b) => b.delayMin - a.delayMin).slice(0, 3);
    const staleWarning = ctx.isEffectivelyOffline
      ? `\nAtenção: você está offline — dados salvos às ${ctx.trafficUpdatedAt ? formatTimeClock(ctx.trafficUpdatedAt) : '--:--'} estão DESATUALIZADOS.`
      : `\nAtualizado às ${ctx.trafficUpdatedAt ? formatTimeClock(ctx.trafficUpdatedAt) : '--:--'}.`;
    if (worst.length === 0) {
      return {
        text: `Sem dados de trânsito em cache no momento.${staleWarning}`,
        engine: 'offline-local',
        intent: 'traffic',
        action: { type: 'none' },
        confidence: 0.9,
        speakable: 'Sem dados de trânsito no momento.',
      };
    }
    const lines = worst.map(
      (s) => `• ${s.roadName} (${s.direction}): ${s.avgSpeedKmh} km/h · +${s.delayMin} min`
    );
    return {
      text: `Pontos mais lentos:\n${lines.join('\n')}${staleWarning}`,
      engine: 'offline-local',
      intent: 'traffic',
      action: { type: 'none' },
      confidence: 0.95,
      speakable: ctx.isEffectivelyOffline
        ? `Atenção, dados de trânsito desatualizados. Último registro mostra ${worst[0].roadName} com atraso de ${worst[0].delayMin} minutos.`
        : `${worst[0].roadName} tem atraso estimado de ${worst[0].delayMin} minutos.`,
    };
  }

  // Traffic signals
  if (hasAny(norm, ['semaforo', 'farol', 'sinal verde', 'sinal vermelho', 'sinaleira'])) {
    const nearest = [...ctx.signals]
      .map((s) => ({ s, d: haversineDistanceM(ctx.driverLocation, s) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    const info = nearest.map((x) => `• ${x.s.name} — ${formatDistance(x.d)}`).join('\n');
    return {
      text: `Semáforos cadastrados mais próximos:\n${info || 'Nenhum no recorte atual.'}\nNota: a fase do sinal ao vivo (verde/vermelho) exige integração direta com central semafórica municipal.`,
      engine: 'offline-local',
      intent: 'signals',
      action: { type: 'none' },
      confidence: 0.95,
      speakable: nearest[0]
        ? `Semáforo cadastrado mais próximo em ${nearest[0].s.name}, a ${formatDistance(nearest[0].d)}.`
        : 'Nenhum semáforo cadastrado por perto.',
    };
  }

  // Route summary
  if (hasAny(norm, ['resumo', 'quanto falta', 'chegada', 'tempo restante', 'distancia', 'minha rota', 'trajeto'])) {
    if (!ctx.activeRoute) {
      return {
        text: `Você está em ${ctx.currentCity ?? 'posição desconhecida'}. Nenhuma rota ativa. Peça por exemplo: "ir para Aeroporto GRU".`,
        engine: 'offline-local',
        intent: 'summary_no_route',
        action: { type: 'none' },
        confidence: 0.9,
        speakable: 'Nenhuma rota ativa no momento.',
      };
    }
    const remD = ctx.isNavigating ? ctx.remainingDistanceM : ctx.activeRoute.distanceM;
    const remT = ctx.isNavigating ? ctx.remainingDurationS : ctx.activeRoute.durationS;
    return {
      text: `Resumo da rota (${ctx.activeRoute.source === 'offline-graph' ? 'calculada offline' : 'OSRM online'}):\n• Distância: ${formatDistance(remD)}\n• Tempo estimado: ${formatDuration(remT)}\n• Radares: ${ctx.activeRoute.speedCamerasCount} · Semáforos: ${ctx.activeRoute.trafficSignalsCount}\n• Cidades: ${ctx.activeRoute.citiesCrossed.join(' → ') || ctx.currentCity || '—'}`,
      engine: 'offline-local',
      intent: 'summary',
      action: { type: 'none' },
      confidence: 0.97,
      speakable: `Faltam ${formatDistance(remD)}, tempo estimado de ${formatDuration(remT)}.`,
    };
  }

  // Offline capability / regions status
  if (hasAny(norm, ['offline', 'sem internet', 'baixada', 'regioes', 'como funciona'])) {
    const regNames = ctx.downloadedRegions.map((r) => r.name);
    return {
      text: `Status offline:\n• Regiões baixadas (${regNames.length}): ${regNames.join(', ') || 'nenhuma ainda'}\n• Base em cache: ${ctx.cameras.length} radares, ${ctx.signals.length} semáforos, ${ctx.incidents.length} alertas salvos.\n• O que funciona 100% offline: IA copiloto local, avisos sonoros e por voz PT-BR, mapa salvo, busca local, cálculo/recálculo de rota e limites de cidade.`,
      engine: 'offline-local',
      intent: 'offline_status',
      action: { type: 'none' },
      confidence: 0.97,
      speakable: `Você tem ${regNames.length} regiões baixadas. IA local, voz e avisos funcionam sem internet.`,
    };
  }

  // Low-confidence fallback (online can elevate to Gemini; offline still responds intelligently!)
  return {
    text: ctx.isEffectivelyOffline
      ? 'No modo offline, consigo responder sobre radares, limites, buracos, objetos, blitz, áreas de risco, cidades, trânsito salvo, resumo da rota e executar comandos (ex.: "ir para GRU", "relatar buraco", "modo noite", "recalcular rota").'
      : 'Entendi sua pergunta — vou consultar a IA online para dar uma resposta completa usando o contexto da sua rota.',
    engine: 'offline-local',
    intent: 'fallback',
    action: { type: 'none' },
    confidence: 0.35,
    speakable: ctx.isEffectivelyOffline
      ? 'Offline, pergunte sobre radares, alertas, limite, cidade ou comandos de rota.'
      : 'Consultando assistente online.',
  };
}
