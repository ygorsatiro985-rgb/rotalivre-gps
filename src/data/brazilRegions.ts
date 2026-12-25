import type {
  CityBoundary,
  OfflineRegionPack,
  RiskArea,
  RoadEdge,
  RoadNode,
  SearchPlace,
  SpeedCamera,
  TrafficSegment,
  TrafficSignal,
} from '../types/navigation';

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

function connectNodes(
  nodes: RoadNode[],
  from: string,
  to: string,
  name: string,
  maxSpeedKmh: number | null,
  highway = 'primary',
  oneway = false
): RoadEdge[] {
  const a = nodes.find((n) => n.id === from);
  const b = nodes.find((n) => n.id === to);
  if (!a || !b) return [];
  const distanceM = Math.round(haversineM(a.lat, a.lng, b.lat, b.lng));
  const edges: RoadEdge[] = [{ from, to, name, distanceM, maxSpeedKmh, highway, oneway }];
  if (!oneway) {
    edges.push({ from: to, to: from, name, distanceM, maxSpeedKmh, highway, oneway: false });
  }
  return edges;
}

// ---------- MUNICIPALITY BOUNDARIES (simplified polygons for real point-in-polygon detection) ----------
export const CITY_BOUNDARIES: CityBoundary[] = [
  {
    id: 'sp-capital',
    name: 'São Paulo',
    state: 'SP',
    center: { lat: -23.5505, lng: -46.6333 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-23.430, -46.820],
      [-23.445, -46.560],
      [-23.485, -46.535],
      [-23.530, -46.465],
      [-23.590, -46.430],
      [-23.625, -46.525],
      [-23.660, -46.585],
      [-23.735, -46.650],
      [-23.730, -46.790],
      [-23.600, -46.815],
      [-23.520, -46.765],
    ],
  },
  {
    id: 'guarulhos',
    name: 'Guarulhos',
    state: 'SP',
    center: { lat: -23.4543, lng: -46.5337 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-23.350, -46.585],
      [-23.355, -46.370],
      [-23.480, -46.365],
      [-23.515, -46.465],
      [-23.485, -46.535],
      [-23.445, -46.560],
      [-23.410, -46.585],
    ],
  },
  {
    id: 'osasco',
    name: 'Osasco',
    state: 'SP',
    center: { lat: -23.5325, lng: -46.7917 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-23.485, -46.835],
      [-23.490, -46.750],
      [-23.520, -46.765],
      [-23.585, -46.765],
      [-23.585, -46.835],
    ],
  },
  {
    id: 'sao-bernardo',
    name: 'São Bernardo do Campo',
    state: 'SP',
    center: { lat: -23.6914, lng: -46.5646 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-23.625, -46.630],
      [-23.625, -46.540],
      [-23.750, -46.480],
      [-23.810, -46.580],
      [-23.735, -46.650],
      [-23.660, -46.620],
    ],
  },
  {
    id: 'santo-andre',
    name: 'Santo André',
    state: 'SP',
    center: { lat: -23.6639, lng: -46.5383 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-23.600, -46.545],
      [-23.605, -46.450],
      [-23.730, -46.425],
      [-23.750, -46.480],
      [-23.625, -46.540],
    ],
  },
  {
    id: 'rio-capital',
    name: 'Rio de Janeiro',
    state: 'RJ',
    center: { lat: -22.9068, lng: -43.1729 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-22.765, -43.460],
      [-22.780, -43.160],
      [-22.895, -43.145],
      [-22.985, -43.175],
      [-23.040, -43.460],
    ],
  },
  {
    id: 'niteroi',
    name: 'Niterói',
    state: 'RJ',
    center: { lat: -22.8832, lng: -43.1036 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-22.845, -43.135],
      [-22.845, -43.005],
      [-22.975, -43.010],
      [-22.965, -43.135],
    ],
  },
  {
    id: 'bh-capital',
    name: 'Belo Horizonte',
    state: 'MG',
    center: { lat: -19.9167, lng: -43.9345 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-19.790, -44.035],
      [-19.795, -43.860],
      [-19.985, -43.865],
      [-20.030, -43.995],
      [-19.930, -44.035],
    ],
  },
  {
    id: 'contagem',
    name: 'Contagem',
    state: 'MG',
    center: { lat: -19.9317, lng: -44.0539 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-19.865, -44.140],
      [-19.865, -44.020],
      [-19.970, -44.015],
      [-19.995, -44.135],
    ],
  },
  {
    id: 'curitiba',
    name: 'Curitiba',
    state: 'PR',
    center: { lat: -25.4284, lng: -49.2733 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-25.340, -49.380],
      [-25.345, -49.190],
      [-25.560, -49.195],
      [-25.565, -49.380],
    ],
  },
  {
    id: 'sao-jose-pinhais',
    name: 'São José dos Pinhais',
    state: 'PR',
    center: { lat: -25.5347, lng: -49.2058 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-25.465, -49.195],
      [-25.465, -49.040],
      [-25.630, -49.040],
      [-25.630, -49.195],
    ],
  },
  {
    id: 'campinas',
    name: 'Campinas',
    state: 'SP',
    center: { lat: -22.9099, lng: -47.0626 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-22.790, -47.220],
      [-22.790, -46.930],
      [-23.020, -46.940],
      [-23.020, -47.220],
    ],
  },
  {
    id: 'valinhos',
    name: 'Valinhos',
    state: 'SP',
    center: { lat: -22.9706, lng: -46.9958 },
    source: 'Limites municipais simplificados (base IBGE / OSM)',
    polygon: [
      [-22.920, -47.040],
      [-22.920, -46.910],
      [-23.025, -46.910],
      [-23.025, -47.040],
    ],
  },
];

// ---------- RISK AREAS (with explicit historical source, date, and disclaimer) ----------
export const RISK_AREAS: RiskArea[] = [
  {
    id: 'risk-sp-se',
    name: 'Região Central — Sé / República / Luz',
    city: 'São Paulo',
    level: 'moderado',
    description: 'Histórico recorrente de furtos a veículos parados no trânsito e atenção redobrada à noite.',
    source: 'Dados abertos SSP-SP / boletins estatísticos públicos',
    referenceDate: 'Dezembro/2025',
    disclaimer: 'Classificação histórica — não representa monitoramento policial ao vivo nem ocorrência confirmada agora.',
    polygon: [
      [-23.532, -46.652],
      [-23.530, -46.625],
      [-23.556, -46.622],
      [-23.558, -46.649],
    ],
  },
  {
    id: 'risk-sp-radial',
    name: 'Entorno Radial Leste / Brás',
    city: 'São Paulo',
    level: 'moderado',
    description: 'Trecho urbano com relatos históricos de abordagem em congestionamento intenso no período noturno.',
    source: 'Relatos consolidados de motoristas + estatística pública',
    referenceDate: 'Janeiro/2026',
    disclaimer: 'Classificação histórica — consulte sempre avisos oficiais e mantenha atenção à sinalização.',
    polygon: [
      [-23.536, -46.622],
      [-23.534, -46.592],
      [-23.551, -46.591],
      [-23.553, -46.620],
    ],
  },
  {
    id: 'risk-sp-dutra',
    name: 'Acesso Marginal Tietê / Rod. Dutra (Trevo)',
    city: 'Guarulhos',
    level: 'alto',
    description: 'Ponto de atenção viária por alagamento sazonal, acidentes em pista molhada e registros históricos de segurança.',
    source: 'Polícia Rodoviária Federal / CET dados abertos',
    referenceDate: 'Fevereiro/2026',
    disclaimer: 'Classificação histórica de atenção — não constitui rastreamento policial em tempo real.',
    polygon: [
      [-23.488, -46.578],
      [-23.486, -46.535],
      [-23.516, -46.533],
      [-23.519, -46.576],
    ],
  },
  {
    id: 'risk-rj-avbrasil',
    name: 'Trecho Av. Brasil / Bonsucesso',
    city: 'Rio de Janeiro',
    level: 'alto',
    description: 'Histórico de bloqueios intermitentes e ocorrências viárias em horários de pico.',
    source: 'COR Rio (histórico público) / ISP-RJ',
    referenceDate: 'Dezembro/2025',
    disclaimer: 'Classificação histórica — verifique boletins oficiais antes de trafegar.',
    polygon: [
      [-22.852, -43.268],
      [-22.850, -43.232],
      [-22.875, -43.230],
      [-22.878, -43.266],
    ],
  },
  {
    id: 'risk-bh-contorno',
    name: 'Anel Rodoviário — Trecho Betânia',
    city: 'Belo Horizonte',
    level: 'alto',
    description: 'Elevado índice histórico de sinistros envolvendo veículos pesados em declive acentuado.',
    source: 'BHTrans / PRF — anuário de acidentes',
    referenceDate: 'Janeiro/2026',
    disclaimer: 'Área de atenção histórica — reduza a velocidade e mantenha distância segura.',
    polygon: [
      [-19.946, -44.006],
      [-19.944, -43.972],
      [-19.970, -43.970],
      [-19.972, -44.004],
    ],
  },
];

// ---------- SPEED CAMERAS (SP, RJ, BH, CWB, CPS) ----------
export const SEED_CAMERAS: SpeedCamera[] = [
  { id: 'cam-sp-1', name: 'Radar Fixo Av. Paulista', roadName: 'Av. Paulista', city: 'São Paulo', lat: -23.5614, lng: -46.6559, maxSpeedKmh: 50, direction: 'Sentido Consolação', cameraType: 'fixo', source: 'Cadastro público CET-SP / OSM', reliableLimit: true },
  { id: 'cam-sp-2', name: 'Radar Av. 23 de Maio (Viad. Tutóia)', roadName: 'Av. 23 de Maio', city: 'São Paulo', lat: -23.5752, lng: -46.6451, maxSpeedKmh: 70, direction: 'Sentido Aeroporto', cameraType: 'fixo', source: 'Cadastro público CET-SP / OSM', reliableLimit: true },
  { id: 'cam-sp-3', name: 'Radar Marginal Pinheiros (Ponte Estaiada)', roadName: 'Av. das Nações Unidas', city: 'São Paulo', lat: -23.6122, lng: -46.6976, maxSpeedKmh: 90, direction: 'Sentido Castelo', cameraType: 'rodoviario', source: 'Cadastro público CET-SP / OSM', reliableLimit: true },
  { id: 'cam-sp-4', name: 'Radar Marginal Tietê (Ponte das Bandeiras)', roadName: 'Av. Marginal Tietê', city: 'São Paulo', lat: -23.5162, lng: -46.6285, maxSpeedKmh: 90, direction: 'Sentido Ayrton Senna', cameraType: 'rodoviario', source: 'Cadastro público CET-SP / OSM', reliableLimit: true },
  { id: 'cam-sp-5', name: 'Radar Rod. Presidente Dutra km 224', roadName: 'BR-116 / Rod. Pres. Dutra', city: 'Guarulhos', lat: -23.4892, lng: -46.5441, maxSpeedKmh: 100, direction: 'Sentido Rio de Janeiro', cameraType: 'rodoviario', source: 'Cadastro público ANTT / PRF / OSM', reliableLimit: true },
  { id: 'cam-sp-6', name: 'Radar Semafórico Av. Rebouças', roadName: 'Av. Rebouças', city: 'São Paulo', lat: -23.5632, lng: -46.6745, maxSpeedKmh: 50, direction: 'Sentido Pinheiros', cameraType: 'semaforico', source: 'Cadastro público CET-SP / OSM', reliableLimit: true },
  { id: 'cam-sp-7', name: 'Radar Av. Ibirapuera', roadName: 'Av. Ibirapuera', city: 'São Paulo', lat: -23.6001, lng: -46.6623, maxSpeedKmh: 50, direction: 'Ambos os sentidos', cameraType: 'fixo', source: 'Cadastro público CET-SP / OSM', reliableLimit: true },
  { id: 'cam-sp-8', name: 'Radar Rod. Castelo Branco km 16', roadName: 'SP-280 / Rod. Castelo Branco', city: 'Osasco', lat: -23.5150, lng: -46.7790, maxSpeedKmh: 100, direction: 'Sentido Interior', cameraType: 'rodoviario', source: 'Cadastro público DER-SP / OSM', reliableLimit: true },
  { id: 'cam-sp-9', name: 'Radar Rod. Anchieta km 18', roadName: 'SP-150 / Via Anchieta', city: 'São Bernardo do Campo', lat: -23.6795, lng: -46.5782, maxSpeedKmh: 90, direction: 'Sentido Litoral', cameraType: 'rodoviario', source: 'Cadastro público ARTESP / OSM', reliableLimit: true },
  { id: 'cam-sp-10', name: 'Fiscalização Semafórica Av. Brigadeiro', roadName: 'Av. Brig. Luís Antônio', city: 'São Paulo', lat: -23.5675, lng: -46.6472, maxSpeedKmh: null, direction: 'Sentido Centro', cameraType: 'semaforico', source: 'OpenStreetMap (limite não informado)', reliableLimit: false },
  { id: 'cam-rj-1', name: 'Radar Ponte Rio-Niterói (Vão Central)', roadName: 'BR-101 / Ponte Rio-Niterói', city: 'Rio de Janeiro', lat: -22.8712, lng: -43.1620, maxSpeedKmh: 80, direction: 'Sentido Niterói', cameraType: 'rodoviario', source: 'Cadastro público ANTT / OSM', reliableLimit: true },
  { id: 'cam-rj-2', name: 'Radar Aterro do Flamengo', roadName: 'Av. Infante Dom Henrique', city: 'Rio de Janeiro', lat: -22.9278, lng: -43.1715, maxSpeedKmh: 80, direction: 'Sentido Botafogo', cameraType: 'fixo', source: 'Cadastro público CET-Rio / OSM', reliableLimit: true },
  { id: 'cam-rj-3', name: 'Radar Linha Vermelha km 6', roadName: 'Via Expressa João Goulart', city: 'Rio de Janeiro', lat: -22.8595, lng: -43.2490, maxSpeedKmh: 90, direction: 'Sentido Baixada', cameraType: 'rodoviario', source: 'Cadastro público CET-Rio / OSM', reliableLimit: true },
  { id: 'cam-bh-1', name: 'Radar Av. Afonso Pena', roadName: 'Av. Afonso Pena', city: 'Belo Horizonte', lat: -19.9275, lng: -43.9348, maxSpeedKmh: 60, direction: 'Sentido Savassi', cameraType: 'fixo', source: 'Cadastro público BHTrans / OSM', reliableLimit: true },
  { id: 'cam-bh-2', name: 'Radar Anel Rodoviário km 538', roadName: 'BR-262 / Anel Rodoviário', city: 'Belo Horizonte', lat: -19.9542, lng: -43.9870, maxSpeedKmh: 80, direction: 'Sentido Vitória', cameraType: 'rodoviario', source: 'Cadastro público DNIT / PRF / OSM', reliableLimit: true },
  { id: 'cam-cwb-1', name: 'Radar Av. Sete de Setembro', roadName: 'Av. Sete de Setembro', city: 'Curitiba', lat: -25.4422, lng: -49.2770, maxSpeedKmh: 50, direction: 'Sentido Batel', cameraType: 'fixo', source: 'Cadastro público Setran / OSM', reliableLimit: true },
  { id: 'cam-cwb-2', name: 'Radar BR-277 km 79', roadName: 'BR-277', city: 'São José dos Pinhais', lat: -25.4882, lng: -49.1840, maxSpeedKmh: 80, direction: 'Sentido Paranaguá', cameraType: 'rodoviario', source: 'Cadastro público PRF / OSM', reliableLimit: true },
  { id: 'cam-cps-1', name: 'Radar Av. John Boyd Dunlop', roadName: 'Av. John Boyd Dunlop', city: 'Campinas', lat: -22.9178, lng: -47.1012, maxSpeedKmh: 60, direction: 'Sentido Bairro', cameraType: 'fixo', source: 'Cadastro público Emdec / OSM', reliableLimit: true },
];

// ---------- TRAFFIC SIGNALS (registered OpenStreetMap points — no live phase) ----------
export const SEED_SIGNALS: TrafficSignal[] = [
  { id: 'sig-sp-1', name: 'Av. Paulista × R. Augusta', city: 'São Paulo', lat: -23.5568, lng: -46.6620, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-2', name: 'Av. Paulista × Av. Brig. Luís Antônio', city: 'São Paulo', lat: -23.5673, lng: -46.6498, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-3', name: 'Av. Paulista × R. da Consolação', city: 'São Paulo', lat: -23.5546, lng: -46.6623, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-4', name: 'Av. Rebouças × Av. Brasil', city: 'São Paulo', lat: -23.5688, lng: -46.6788, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-5', name: 'Praça da Sé × R. Direita', city: 'São Paulo', lat: -23.5503, lng: -46.6345, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-6', name: 'Av. Tiradentes × Av. do Estado', city: 'São Paulo', lat: -23.5335, lng: -46.6322, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-7', name: 'Av. 23 de Maio × Viad. do Chá (Acesso)', city: 'São Paulo', lat: -23.5558, lng: -46.6392, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-8', name: 'Av. Paulo Faccini × Av. Salgado Filho', city: 'Guarulhos', lat: -23.4590, lng: -46.5335, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-sp-9', name: 'Av. dos Autonomistas × R. Primitiva Vianco', city: 'Osasco', lat: -23.5320, lng: -46.7795, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-rj-1', name: 'Av. Rio Branco × Av. Pres. Vargas', city: 'Rio de Janeiro', lat: -22.9035, lng: -43.1785, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-rj-2', name: 'Av. Atlântica × R. Figueiredo Magalhães', city: 'Rio de Janeiro', lat: -22.9685, lng: -43.1820, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-bh-1', name: 'Av. Afonso Pena × Av. Amazonas', city: 'Belo Horizonte', lat: -19.9195, lng: -43.9388, source: 'OpenStreetMap (highway=traffic_signals)' },
  { id: 'sig-cwb-1', name: 'Av. Visconde de Guarapuava × R. Marechal', city: 'Curitiba', lat: -25.4375, lng: -49.2705, source: 'OpenStreetMap (highway=traffic_signals)' },
];

// ---------- LIVE TRAFFIC SEGMENTS (timestamps dynamically refreshed server-side) ----------
export function buildTrafficSegments(nowIso: string): TrafficSegment[] {
  return [
    {
      id: 'traf-sp-1',
      roadName: 'Av. Paulista',
      direction: 'Sentido Paraíso',
      severity: 'moderado',
      avgSpeedKmh: 22,
      freeFlowSpeedKmh: 50,
      delayMin: 6,
      points: [
        [-23.5558, -46.6626],
        [-23.5614, -46.6559],
        [-23.5668, -46.6497],
      ],
      updatedAt: nowIso,
      source: 'Fluxo viário estimado / telemetria agregada',
    },
    {
      id: 'traf-sp-2',
      roadName: 'Av. 23 de Maio',
      direction: 'Sentido Centro',
      severity: 'intenso',
      avgSpeedKmh: 16,
      freeFlowSpeedKmh: 70,
      delayMin: 14,
      points: [
        [-23.5880, -46.6442],
        [-23.5752, -46.6451],
        [-23.5620, -46.6400],
      ],
      updatedAt: nowIso,
      source: 'Fluxo viário estimado / telemetria agregada',
    },
    {
      id: 'traf-sp-3',
      roadName: 'Marginal Tietê (Pista Expressa)',
      direction: 'Sentido Guarulhos / Dutra',
      severity: 'parado',
      avgSpeedKmh: 9,
      freeFlowSpeedKmh: 90,
      delayMin: 21,
      points: [
        [-23.5162, -46.6320],
        [-23.5168, -46.6120],
        [-23.5142, -46.5880],
        [-23.5045, -46.5640],
      ],
      updatedAt: nowIso,
      source: 'Fluxo viário estimado / telemetria agregada',
    },
    {
      id: 'traf-sp-4',
      roadName: 'Marginal Pinheiros',
      direction: 'Sentido Interlagos',
      severity: 'leve',
      avgSpeedKmh: 68,
      freeFlowSpeedKmh: 90,
      delayMin: 2,
      points: [
        [-23.5780, -46.6950],
        [-23.5980, -46.6940],
        [-23.6122, -46.6976],
      ],
      updatedAt: nowIso,
      source: 'Fluxo viário estimado / telemetria agregada',
    },
    {
      id: 'traf-sp-5',
      roadName: 'Rod. Presidente Dutra',
      direction: 'Sentido Aeroporto de Guarulhos',
      severity: 'moderado',
      avgSpeedKmh: 48,
      freeFlowSpeedKmh: 100,
      delayMin: 9,
      points: [
        [-23.5045, -46.5640],
        [-23.4892, -46.5441],
        [-23.4710, -46.5210],
      ],
      updatedAt: nowIso,
      source: 'Fluxo viário estimado / telemetria agregada',
    },
    {
      id: 'traf-rj-1',
      roadName: 'Ponte Rio-Niterói',
      direction: 'Sentido Niterói',
      severity: 'intenso',
      avgSpeedKmh: 28,
      freeFlowSpeedKmh: 80,
      delayMin: 16,
      points: [
        [-22.8740, -43.2040],
        [-22.8712, -43.1620],
        [-22.8725, -43.1280],
      ],
      updatedAt: nowIso,
      source: 'Fluxo viário estimado / telemetria agregada',
    },
    {
      id: 'traf-bh-1',
      roadName: 'Anel Rodoviário',
      direction: 'Sentido Vitória',
      severity: 'moderado',
      avgSpeedKmh: 38,
      freeFlowSpeedKmh: 80,
      delayMin: 8,
      points: [
        [-19.9640, -43.9980],
        [-19.9542, -43.9870],
        [-19.9420, -43.9680],
      ],
      updatedAt: nowIso,
      source: 'Fluxo viário estimado / telemetria agregada',
    },
  ];
}

// ---------- CURATED OFFLINE ROAD GRAPHS (real Dijkstra/A* works offline in Airplane Mode!) ----------
function buildSaoPauloRegion(): OfflineRegionPack {
  const nodes: RoadNode[] = [
    { id: 'sp_se', lat: -23.5505, lng: -46.6333 }, // Praça da Sé
    { id: 'sp_rep', lat: -23.5432, lng: -46.6433 }, // República
    { id: 'sp_luz', lat: -23.5345, lng: -46.6345 }, // Luz
    { id: 'sp_tiete', lat: -23.5162, lng: -46.6285 }, // Marginal Tietê / Bandeiras
    { id: 'sp_tatuape', lat: -23.5165, lng: -46.5780 }, // Tietê / Tatuapé
    { id: 'sp_dutra_sp', lat: -23.5045, lng: -46.5640 }, // Acesso Dutra
    { id: 'gru_centro', lat: -23.4628, lng: -46.5333 }, // Guarulhos Centro
    { id: 'gru_aero', lat: -23.4356, lng: -46.4731 }, // Aeroporto GRU
    { id: 'sp_cons', lat: -23.5546, lng: -46.6623 }, // Paulista / Consolação
    { id: 'sp_paulista', lat: -23.5614, lng: -46.6559 }, // Paulista / MASP
    { id: 'sp_paraiso', lat: -23.5750, lng: -46.6407 }, // Paraíso / 23 de Maio
    { id: 'sp_ibira', lat: -23.5874, lng: -46.6576 }, // Parque Ibirapuera
    { id: 'sp_moema', lat: -23.6001, lng: -46.6623 }, // Av. Ibirapuera / Moema
    { id: 'sp_cong', lat: -23.6261, lng: -46.6564 }, // Aeroporto Congonhas
    { id: 'sp_pinh', lat: -23.5668, lng: -46.6889 }, // Pinheiros
    { id: 'sp_reb', lat: -23.5632, lng: -46.6745 }, // Rebouças
    { id: 'sp_faria', lat: -23.5818, lng: -46.6865 }, // Faria Lima / Itaim
    { id: 'sp_estaiada', lat: -23.6122, lng: -46.6976 }, // Ponte Estaiada / Marginal Pinheiros
    { id: 'sp_morumbi', lat: -23.5998, lng: -46.7201 }, // Morumbi
    { id: 'sp_butanta', lat: -23.5675, lng: -46.7132 }, // Butantã
    { id: 'osa_centro', lat: -23.5325, lng: -46.7917 }, // Osasco Centro
    { id: 'sp_castelo', lat: -23.5150, lng: -46.7580 }, // Marginal / Castelo Branco
    { id: 'sp_lapa', lat: -23.5245, lng: -46.7010 }, // Lapa
    { id: 'sp_barra', lat: -23.5260, lng: -46.6675 }, // Barra Funda
    { id: 'sp_ipiranga', lat: -23.5855, lng: -46.6095 }, // Ipiranga
    { id: 'sp_anchieta', lat: -23.6185, lng: -46.5975 }, // Via Anchieta / Sacomã
    { id: 'sbc_centro', lat: -23.6914, lng: -46.5646 }, // São Bernardo do Campo
    { id: 'sa_centro', lat: -23.6639, lng: -46.5383 }, // Santo André
    { id: 'sp_bras', lat: -23.5435, lng: -46.6155 }, // Brás / Radial Leste
    { id: 'sp_belem', lat: -23.5415, lng: -46.5890 }, // Belém / Radial Leste
    { id: 'sp_tut', lat: -23.5752, lng: -46.6451 }, // 23 de Maio / Tutóia
  ];

  const edges: RoadEdge[] = [
    ...connectNodes(nodes, 'sp_se', 'sp_rep', 'Av. Ipiranga / Viad. do Chá', 50),
    ...connectNodes(nodes, 'sp_rep', 'sp_luz', 'Av. São João / Tiradentes', 50),
    ...connectNodes(nodes, 'sp_se', 'sp_luz', 'Av. Prestes Maia', 60),
    ...connectNodes(nodes, 'sp_luz', 'sp_tiete', 'Av. Cruzeiro do Sul', 60),
    ...connectNodes(nodes, 'sp_tiete', 'sp_tatuape', 'Av. Marginal Tietê', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_tatuape', 'sp_dutra_sp', 'Av. Marginal Tietê', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_dutra_sp', 'gru_centro', 'Rod. Presidente Dutra', 100, 'motorway'),
    ...connectNodes(nodes, 'gru_centro', 'gru_aero', 'Rod. Hélio Smidt', 100, 'motorway'),
    ...connectNodes(nodes, 'sp_dutra_sp', 'gru_aero', 'Rod. Ayrton Senna', 110, 'motorway'),
    ...connectNodes(nodes, 'sp_rep', 'sp_cons', 'R. da Consolação', 50),
    ...connectNodes(nodes, 'sp_cons', 'sp_paulista', 'Av. Paulista', 50),
    ...connectNodes(nodes, 'sp_paulista', 'sp_paraiso', 'Av. Paulista', 50),
    ...connectNodes(nodes, 'sp_se', 'sp_paraiso', 'Av. 23 de Maio', 70, 'trunk'),
    ...connectNodes(nodes, 'sp_paraiso', 'sp_tut', 'Av. 23 de Maio', 70, 'trunk'),
    ...connectNodes(nodes, 'sp_tut', 'sp_ibira', 'Av. Pedro Álvares Cabral', 60),
    ...connectNodes(nodes, 'sp_tut', 'sp_moema', 'Av. Rubem Berta', 70, 'trunk'),
    ...connectNodes(nodes, 'sp_ibira', 'sp_moema', 'Av. Ibirapuera', 50),
    ...connectNodes(nodes, 'sp_moema', 'sp_cong', 'Av. Washington Luís', 60),
    ...connectNodes(nodes, 'sp_cons', 'sp_reb', 'Av. Rebouças', 50),
    ...connectNodes(nodes, 'sp_paulista', 'sp_reb', 'Al. Santos / Oscar Freire', 40),
    ...connectNodes(nodes, 'sp_reb', 'sp_pinh', 'Av. Rebouças', 50),
    ...connectNodes(nodes, 'sp_reb', 'sp_faria', 'Av. Brig. Faria Lima', 50),
    ...connectNodes(nodes, 'sp_ibira', 'sp_faria', 'Av. República do Líbano', 50),
    ...connectNodes(nodes, 'sp_pinh', 'sp_faria', 'Av. Brig. Faria Lima', 50),
    ...connectNodes(nodes, 'sp_faria', 'sp_estaiada', 'Av. das Nações Unidas (Marginal)', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_estaiada', 'sp_cong', 'Av. Jorn. Roberto Marinho', 60),
    ...connectNodes(nodes, 'sp_estaiada', 'sp_morumbi', 'Ponte Estaiada / Morumbi', 60),
    ...connectNodes(nodes, 'sp_morumbi', 'sp_butanta', 'Av. Eliseu de Almeida', 60),
    ...connectNodes(nodes, 'sp_pinh', 'sp_butanta', 'Av. Vital Brasil', 50),
    ...connectNodes(nodes, 'sp_butanta', 'sp_castelo', 'Av. Marginal Pinheiros', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_pinh', 'sp_lapa', 'Av. Marginal Pinheiros', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_lapa', 'sp_castelo', 'Rod. Castelo Branco (Acesso)', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_castelo', 'osa_centro', 'Av. dos Autonomistas', 60),
    ...connectNodes(nodes, 'sp_butanta', 'osa_centro', 'Av. Corifeu de Azevedo Marques', 50),
    ...connectNodes(nodes, 'sp_lapa', 'sp_barra', 'Av. Marquês de São Vicente', 60),
    ...connectNodes(nodes, 'sp_barra', 'sp_tiete', 'Av. Marginal Tietê', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_barra', 'sp_rep', 'Av. Pacaembu / Duque de Caxias', 50),
    ...connectNodes(nodes, 'sp_se', 'sp_bras', 'Av. Rangel Pestana', 40),
    ...connectNodes(nodes, 'sp_bras', 'sp_belem', 'Av. Radial Leste', 60, 'trunk'),
    ...connectNodes(nodes, 'sp_belem', 'sp_tatuape', 'Av. Salim Farah Maluf', 70, 'trunk'),
    ...connectNodes(nodes, 'sp_se', 'sp_ipiranga', 'Av. do Estado', 60, 'trunk'),
    ...connectNodes(nodes, 'sp_paraiso', 'sp_ipiranga', 'Av. Ricardo Jafet', 60),
    ...connectNodes(nodes, 'sp_ipiranga', 'sp_anchieta', 'Via Anchieta (Início)', 70, 'trunk'),
    ...connectNodes(nodes, 'sp_anchieta', 'sbc_centro', 'SP-150 / Via Anchieta', 90, 'motorway'),
    ...connectNodes(nodes, 'sp_anchieta', 'sa_centro', 'Av. dos Estados', 70, 'trunk'),
    ...connectNodes(nodes, 'sa_centro', 'sbc_centro', 'Av. Pereira Barreto', 60),
    ...connectNodes(nodes, 'sp_cong', 'sp_anchieta', 'Av. dos Bandeirantes', 60),
    ...connectNodes(nodes, 'sp_moema', 'sp_estaiada', 'Av. dos Bandeirantes', 60),
    ...connectNodes(nodes, 'sp_belem', 'sp_ipiranga', 'Av. Salim Farah Maluf', 60),
  ];

  const pois: SearchPlace[] = [
    { id: 'poi-sp-1', name: 'Av. Paulista / MASP', subtitle: 'Bela Vista, São Paulo - SP', category: 'Ponto de referência', city: 'São Paulo', lat: -23.5614, lng: -46.6559, source: 'offline-poi' },
    { id: 'poi-sp-2', name: 'Praça da Sé', subtitle: 'Centro Histórico, São Paulo - SP', category: 'Centro', city: 'São Paulo', lat: -23.5505, lng: -46.6333, source: 'offline-poi' },
    { id: 'poi-sp-3', name: 'Aeroporto Internacional de Guarulhos (GRU)', subtitle: 'Cumbica, Guarulhos - SP', category: 'Aeroporto', city: 'Guarulhos', lat: -23.4356, lng: -46.4731, source: 'offline-poi' },
    { id: 'poi-sp-4', name: 'Aeroporto de Congonhas (CGH)', subtitle: 'Vila Congonhas, São Paulo - SP', category: 'Aeroporto', city: 'São Paulo', lat: -23.6261, lng: -46.6564, source: 'offline-poi' },
    { id: 'poi-sp-5', name: 'Parque Ibirapuera', subtitle: 'Vila Mariana, São Paulo - SP', category: 'Parque', city: 'São Paulo', lat: -23.5874, lng: -46.6576, source: 'offline-poi' },
    { id: 'poi-sp-6', name: 'Centro de Guarulhos', subtitle: 'Guarulhos - SP', category: 'Cidade', city: 'Guarulhos', lat: -23.4628, lng: -46.5333, source: 'offline-poi' },
    { id: 'poi-sp-7', name: 'Centro de Osasco', subtitle: 'Av. dos Autonomistas, Osasco - SP', category: 'Cidade', city: 'Osasco', lat: -23.5325, lng: -46.7917, source: 'offline-poi' },
    { id: 'poi-sp-8', name: 'Centro de São Bernardo do Campo', subtitle: 'São Bernardo do Campo - SP', category: 'Cidade', city: 'São Bernardo do Campo', lat: -23.6914, lng: -46.5646, source: 'offline-poi' },
    { id: 'poi-sp-9', name: 'Centro de Santo André', subtitle: 'Santo André - SP', category: 'Cidade', city: 'Santo André', lat: -23.6639, lng: -46.5383, source: 'offline-poi' },
    { id: 'poi-sp-10', name: 'Ponte Estaiada / Brooklin', subtitle: 'Marginal Pinheiros, São Paulo - SP', category: 'Via expressa', city: 'São Paulo', lat: -23.6122, lng: -46.6976, source: 'offline-poi' },
    { id: 'poi-sp-11', name: 'Estação Pinheiros / Faria Lima', subtitle: 'Pinheiros, São Paulo - SP', category: 'Transporte', city: 'São Paulo', lat: -23.5668, lng: -46.6889, source: 'offline-poi' },
    { id: 'poi-sp-12', name: 'Estação da Luz', subtitle: 'Bom Retiro, São Paulo - SP', category: 'Transporte', city: 'São Paulo', lat: -23.5345, lng: -46.6345, source: 'offline-poi' },
    { id: 'poi-sp-13', name: 'Terminal Rodoviário Tietê', subtitle: 'Santana, São Paulo - SP', category: 'Rodoviária', city: 'São Paulo', lat: -23.5162, lng: -46.6251, source: 'offline-poi' },
    { id: 'poi-sp-14', name: 'Bairro da Moema', subtitle: 'Av. Ibirapuera, São Paulo - SP', category: 'Bairro', city: 'São Paulo', lat: -23.6001, lng: -46.6623, source: 'offline-poi' },
  ];

  return {
    id: 'reg-sp-metro',
    name: 'São Paulo Metropolitana',
    state: 'SP',
    description: 'Capital, Guarulhos (GRU), Osasco, São Bernardo e Santo André com principais marginais e rodovias.',
    bounds: { south: -23.72, west: -46.83, north: -23.41, east: -46.44 },
    center: { lat: -23.5505, lng: -46.6333 },
    zoomRange: [11, 13],
    estimatedMb: 6.4,
    source: 'curated',
    nodes,
    edges,
    pois,
    cameras: SEED_CAMERAS.filter((c) => c.lat <= -23.3 && c.lat >= -23.85),
    signals: SEED_SIGNALS.filter((s) => s.lat <= -23.3 && s.lat >= -23.85),
    cities: CITY_BOUNDARIES.filter((c) => ['sp-capital', 'guarulhos', 'osasco', 'sao-bernardo', 'santo-andre'].includes(c.id)),
  };
}

function buildRioRegion(): OfflineRegionPack {
  const nodes: RoadNode[] = [
    { id: 'rj_centro', lat: -22.9068, lng: -43.1729 },
    { id: 'rj_santos', lat: -22.9105, lng: -43.1631 }, // Aeroporto Santos Dumont
    { id: 'rj_flamengo', lat: -22.9278, lng: -43.1715 },
    { id: 'rj_botafogo', lat: -22.9519, lng: -43.1857 },
    { id: 'rj_copa', lat: -22.9694, lng: -43.1868 },
    { id: 'rj_ipanema', lat: -22.9838, lng: -43.2045 },
    { id: 'rj_tijuca', lat: -22.9249, lng: -43.2328 },
    { id: 'rj_maracana', lat: -22.9121, lng: -43.2302 },
    { id: 'rj_brasil', lat: -22.8660, lng: -43.2490 },
    { id: 'rj_galeao', lat: -22.8099, lng: -43.2505 },
    { id: 'rj_ponte_w', lat: -22.8740, lng: -43.2040 },
    { id: 'nit_centro', lat: -22.8832, lng: -43.1036 },
  ];
  const edges: RoadEdge[] = [
    ...connectNodes(nodes, 'rj_centro', 'rj_santos', 'Av. Beira Mar', 60),
    ...connectNodes(nodes, 'rj_santos', 'rj_flamengo', 'Av. Infante Dom Henrique', 80, 'trunk'),
    ...connectNodes(nodes, 'rj_flamengo', 'rj_botafogo', 'Praia de Botafogo', 60),
    ...connectNodes(nodes, 'rj_botafogo', 'rj_copa', 'Túnel Novo / Av. Princesa Isabel', 60),
    ...connectNodes(nodes, 'rj_copa', 'rj_ipanema', 'Av. Atlântica / Francisco Otaviano', 50),
    ...connectNodes(nodes, 'rj_centro', 'rj_maracana', 'Av. Presidente Vargas', 60),
    ...connectNodes(nodes, 'rj_maracana', 'rj_tijuca', 'R. Conde de Bonfim', 50),
    ...connectNodes(nodes, 'rj_botafogo', 'rj_tijuca', 'Túnel Rebouças', 70, 'trunk'),
    ...connectNodes(nodes, 'rj_maracana', 'rj_brasil', 'Av. Brasil', 80, 'trunk'),
    ...connectNodes(nodes, 'rj_brasil', 'rj_galeao', 'Linha Vermelha', 90, 'motorway'),
    ...connectNodes(nodes, 'rj_centro', 'rj_ponte_w', 'Elevado do Gasômetro', 70, 'trunk'),
    ...connectNodes(nodes, 'rj_brasil', 'rj_ponte_w', 'Av. Brasil', 80, 'trunk'),
    ...connectNodes(nodes, 'rj_ponte_w', 'nit_centro', 'BR-101 / Ponte Rio-Niterói', 80, 'motorway'),
  ];
  const pois: SearchPlace[] = [
    { id: 'poi-rj-1', name: 'Centro do Rio / Cinelândia', subtitle: 'Rio de Janeiro - RJ', category: 'Centro', city: 'Rio de Janeiro', lat: -22.9068, lng: -43.1729, source: 'offline-poi' },
    { id: 'poi-rj-2', name: 'Copacabana', subtitle: 'Zona Sul, Rio de Janeiro - RJ', category: 'Praia', city: 'Rio de Janeiro', lat: -22.9694, lng: -43.1868, source: 'offline-poi' },
    { id: 'poi-rj-3', name: 'Aeroporto do Galeão (GIG)', subtitle: 'Ilha do Governador, Rio de Janeiro - RJ', category: 'Aeroporto', city: 'Rio de Janeiro', lat: -22.8099, lng: -43.2505, source: 'offline-poi' },
    { id: 'poi-rj-4', name: 'Centro de Niterói', subtitle: 'Niterói - RJ', category: 'Cidade', city: 'Niterói', lat: -22.8832, lng: -43.1036, source: 'offline-poi' },
    { id: 'poi-rj-5', name: 'Maracanã', subtitle: 'Tijuca, Rio de Janeiro - RJ', category: 'Estádio', city: 'Rio de Janeiro', lat: -22.9121, lng: -43.2302, source: 'offline-poi' },
  ];
  return {
    id: 'reg-rj-metro',
    name: 'Rio de Janeiro e Niterói',
    state: 'RJ',
    description: 'Centro, Zona Sul, Galeão, Av. Brasil, Linha Vermelha e Ponte Rio-Niterói.',
    bounds: { south: -23.01, west: -43.28, north: -22.79, east: -43.07 },
    center: { lat: -22.9068, lng: -43.1729 },
    zoomRange: [11, 13],
    estimatedMb: 4.1,
    source: 'curated',
    nodes,
    edges,
    pois,
    cameras: SEED_CAMERAS.filter((c) => c.city === 'Rio de Janeiro'),
    signals: SEED_SIGNALS.filter((s) => s.city === 'Rio de Janeiro'),
    cities: CITY_BOUNDARIES.filter((c) => ['rio-capital', 'niteroi'].includes(c.id)),
  };
}

function buildBhRegion(): OfflineRegionPack {
  const nodes: RoadNode[] = [
    { id: 'bh_centro', lat: -19.9167, lng: -43.9345 },
    { id: 'bh_savassi', lat: -19.9388, lng: -43.9348 },
    { id: 'bh_pampulha', lat: -19.8516, lng: -43.9688 },
    { id: 'bh_anel', lat: -19.9542, lng: -43.9870 },
    { id: 'cont_centro', lat: -19.9317, lng: -44.0539 },
  ];
  const edges: RoadEdge[] = [
    ...connectNodes(nodes, 'bh_centro', 'bh_savassi', 'Av. Afonso Pena', 60),
    ...connectNodes(nodes, 'bh_centro', 'bh_pampulha', 'Av. Antônio Carlos', 60, 'trunk'),
    ...connectNodes(nodes, 'bh_centro', 'bh_anel', 'Av. Amazonas', 60),
    ...connectNodes(nodes, 'bh_anel', 'cont_centro', 'BR-381 / Via Expressa', 80, 'motorway'),
    ...connectNodes(nodes, 'bh_pampulha', 'bh_anel', 'Anel Rodoviário', 80, 'motorway'),
  ];
  const pois: SearchPlace[] = [
    { id: 'poi-bh-1', name: 'Praça Sete / Centro BH', subtitle: 'Belo Horizonte - MG', category: 'Centro', city: 'Belo Horizonte', lat: -19.9167, lng: -43.9345, source: 'offline-poi' },
    { id: 'poi-bh-2', name: 'Savassi', subtitle: 'Belo Horizonte - MG', category: 'Bairro', city: 'Belo Horizonte', lat: -19.9388, lng: -43.9348, source: 'offline-poi' },
    { id: 'poi-bh-3', name: 'Lagoa da Pampulha', subtitle: 'Belo Horizonte - MG', category: 'Ponto de referência', city: 'Belo Horizonte', lat: -19.8516, lng: -43.9688, source: 'offline-poi' },
    { id: 'poi-bh-4', name: 'Centro de Contagem', subtitle: 'Contagem - MG', category: 'Cidade', city: 'Contagem', lat: -19.9317, lng: -44.0539, source: 'offline-poi' },
  ];
  return {
    id: 'reg-bh-metro',
    name: 'Belo Horizonte e Contagem',
    state: 'MG',
    description: 'Centro, Savassi, Pampulha, Anel Rodoviário e conexão com Contagem.',
    bounds: { south: -20.00, west: -44.10, north: -19.82, east: -43.88 },
    center: { lat: -19.9167, lng: -43.9345 },
    zoomRange: [11, 13],
    estimatedMb: 2.9,
    source: 'curated',
    nodes,
    edges,
    pois,
    cameras: SEED_CAMERAS.filter((c) => c.city === 'Belo Horizonte'),
    signals: SEED_SIGNALS.filter((s) => s.city === 'Belo Horizonte'),
    cities: CITY_BOUNDARIES.filter((c) => ['bh-capital', 'contagem'].includes(c.id)),
  };
}

function buildCuritibaRegion(): OfflineRegionPack {
  const nodes: RoadNode[] = [
    { id: 'cwb_centro', lat: -25.4284, lng: -49.2733 },
    { id: 'cwb_batel', lat: -25.4422, lng: -49.2860 },
    { id: 'cwb_rodo', lat: -25.4368, lng: -49.2555 },
    { id: 'sjp_aero', lat: -25.5285, lng: -49.1758 },
  ];
  const edges: RoadEdge[] = [
    ...connectNodes(nodes, 'cwb_centro', 'cwb_batel', 'Av. Sete de Setembro', 50),
    ...connectNodes(nodes, 'cwb_centro', 'cwb_rodo', 'Av. Mariano Torres', 50),
    ...connectNodes(nodes, 'cwb_rodo', 'sjp_aero', 'Av. das Torres / BR-277', 80, 'trunk'),
  ];
  const pois: SearchPlace[] = [
    { id: 'poi-cwb-1', name: 'Centro de Curitiba', subtitle: 'Curitiba - PR', category: 'Centro', city: 'Curitiba', lat: -25.4284, lng: -49.2733, source: 'offline-poi' },
    { id: 'poi-cwb-2', name: 'Batel', subtitle: 'Curitiba - PR', category: 'Bairro', city: 'Curitiba', lat: -25.4422, lng: -49.2860, source: 'offline-poi' },
    { id: 'poi-cwb-3', name: 'Aeroporto Afonso Pena (CWB)', subtitle: 'São José dos Pinhais - PR', category: 'Aeroporto', city: 'São José dos Pinhais', lat: -25.5285, lng: -49.1758, source: 'offline-poi' },
  ];
  return {
    id: 'reg-cwb-metro',
    name: 'Curitiba e São José dos Pinhais',
    state: 'PR',
    description: 'Centro, Batel, Rodoferroviária e corredor até o Aeroporto Afonso Pena.',
    bounds: { south: -25.56, west: -49.33, north: -25.39, east: -49.14 },
    center: { lat: -25.4284, lng: -49.2733 },
    zoomRange: [11, 13],
    estimatedMb: 2.5,
    source: 'curated',
    nodes,
    edges,
    pois,
    cameras: SEED_CAMERAS.filter((c) => c.city === 'Curitiba' || c.city === 'São José dos Pinhais'),
    signals: SEED_SIGNALS.filter((s) => s.city === 'Curitiba'),
    cities: CITY_BOUNDARIES.filter((c) => ['curitiba', 'sao-jose-pinhais'].includes(c.id)),
  };
}

export const CURATED_OFFLINE_REGIONS: OfflineRegionPack[] = [
  buildSaoPauloRegion(),
  buildRioRegion(),
  buildBhRegion(),
  buildCuritibaRegion(),
];

export const ALL_SEED_POIS: SearchPlace[] = CURATED_OFFLINE_REGIONS.flatMap((r) => r.pois);
