import type { IncidentCategory, RoadFeatureType, TrafficSeverity } from '../types/navigation';

/**
 * Lightweight, crisp vector SVG icons for RotaLivre map markers and legend UI.
 * Avoids heavy CSS filters/box-shadows so hundreds of markers pan smoothly at 60 FPS.
 */

export function getTrafficSignalSvg(width = 22, height = 32): string {
  return `<svg viewBox="0 0 24 34" width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="1" width="20" height="32" rx="7" fill="#0F172A" stroke="#FFFFFF" stroke-width="2.2"/>
    <circle cx="12" cy="8.5" r="3.6" fill="#EF4444"/>
    <circle cx="12" cy="17" r="3.6" fill="#F59E0B"/>
    <circle cx="12" cy="25.5" r="3.6" fill="#22C55E"/>
  </svg>`;
}

export function getSpeedCameraSvg(speedLimitKmh: number | null, reliableLimit: boolean, size = 32): string {
  if (reliableLimit && speedLimitKmh) {
    return `<svg viewBox="0 0 36 36" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="18" cy="18" r="16" fill="#FFFFFF" stroke="#DC2626" stroke-width="4"/>
      <text x="18" y="22.5" text-anchor="middle" font-family="Outfit, Plus Jakarta Sans, sans-serif" font-size="${speedLimitKmh >= 100 ? '11.5' : '13'}" font-weight="800" fill="#0F172A">${speedLimitKmh}</text>
    </svg>`;
  }
  return `<svg viewBox="0 0 36 36" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="18" cy="18" r="16" fill="#FFFFFF" stroke="#DC2626" stroke-width="3.6"/>
    <rect x="9.5" y="13" width="17" height="11" rx="2.5" fill="#0F172A"/>
    <circle cx="18" cy="18.5" r="3.4" fill="#38BDF8" stroke="#FFFFFF" stroke-width="1.2"/>
    <rect x="13" y="10.5" width="6" height="2.6" rx="1" fill="#0F172A"/>
  </svg>`;
}

export function getPolicePostSvg(size = 30): string {
  return `<svg viewBox="0 0 32 34" width="${size}" height="${Math.round(size * 1.06)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M16 2 L28 6.5 V16 C28 24 22.5 29.2 16 32 C9.5 29.2 4 24 4 16 V6.5 Z" fill="#1E3A8A" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M16 5.5 L24.5 8.8 V15.8 C24.5 21.8 20.5 25.8 16 28 C11.5 25.8 7.5 21.8 7.5 15.8 V8.8 Z" fill="#1D4ED8"/>
    <polygon points="16,9.5 18,14 22.8,14.3 19.1,17.4 20.3,22 16,19.4 11.7,22 12.9,17.4 9.2,14.3 14,14" fill="#FACC15"/>
  </svg>`;
}

export function getEnforcementSvg(size = 28): string {
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="2" width="28" height="28" rx="9" fill="#4338CA" stroke="#FFFFFF" stroke-width="2.2"/>
    <path d="M9 12.5 H23 L21.2 18 H10.8 Z" fill="#FDE047"/>
    <circle cx="16" cy="15.2" r="2" fill="#1E1B4B"/>
    <rect x="11" y="20" width="10" height="2.4" rx="1.2" fill="#FFFFFF"/>
    <rect x="14.5" y="7.8" width="3" height="3.2" rx="1" fill="#FFFFFF"/>
  </svg>`;
}

export function getTrafficBadgeSvg(severity: TrafficSeverity, size = 28): string {
  if (severity === 'parado') {
    // 3-car bumper-to-bumper traffic jam (red)
    return `<svg viewBox="0 0 36 36" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="18" cy="18" r="16" fill="#B91C1C" stroke="#FFFFFF" stroke-width="2.4"/>
      <!-- Back left car -->
      <path d="M8.2 15.2 L9.4 11.4 H15.8 L17 15.2 Z" fill="#FCA5A5"/>
      <rect x="7.5" y="14.5" width="10.2" height="3.8" rx="1.4" fill="#FCA5A5"/>
      <!-- Back right car -->
      <path d="M19 15.2 L20.2 11.4 H26.6 L27.8 15.2 Z" fill="#FEE2E2"/>
      <rect x="18.3" y="14.5" width="10.2" height="3.8" rx="1.4" fill="#FEE2E2"/>
      <!-- Front main car -->
      <path d="M11 22.8 L12.8 17.4 H23.2 L25 22.8 Z" fill="#FFFFFF"/>
      <rect x="10.2" y="21.8" width="15.6" height="5.2" rx="2" fill="#FFFFFF"/>
      <rect x="13.4" y="18.6" width="9.2" height="2.8" rx="0.8" fill="#B91C1C"/>
      <circle cx="13.2" cy="27.2" r="1.9" fill="#0F172A"/>
      <circle cx="22.8" cy="27.2" r="1.9" fill="#0F172A"/>
    </svg>`;
  }

  if (severity === 'intenso') {
    // 2-car queue icon (orange)
    return `<svg viewBox="0 0 36 36" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="18" cy="18" r="16" fill="#EA580C" stroke="#FFFFFF" stroke-width="2.4"/>
      <!-- Rear car -->
      <path d="M14 15.5 L15.5 11 H24 L25.5 15.5 Z" fill="#FED7AA"/>
      <rect x="13.2" y="14.8" width="13.2" height="4.4" rx="1.5" fill="#FED7AA"/>
      <rect x="16.2" y="12.2" width="7.2" height="2.2" rx="0.6" fill="#EA580C"/>
      <!-- Front car -->
      <path d="M9.5 23 L11.4 17.2 H21.6 L23.5 23 Z" fill="#FFFFFF"/>
      <rect x="8.8" y="22" width="15.4" height="5" rx="2" fill="#FFFFFF"/>
      <rect x="12" y="18.4" width="9" height="2.7" rx="0.8" fill="#EA580C"/>
      <circle cx="11.8" cy="27.2" r="1.9" fill="#0F172A"/>
      <circle cx="21.2" cy="27.2" r="1.9" fill="#0F172A"/>
    </svg>`;
  }

  const color = severity === 'moderado' ? '#D97706' : '#059669';
  // Single clear car icon (amber for moderado, green for leve)
  return `<svg viewBox="0 0 36 36" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="18" cy="18" r="16" fill="${color}" stroke="#FFFFFF" stroke-width="2.4"/>
    <path d="M10.2 20.5 L12.4 13.8 H23.6 L25.8 20.5 Z" fill="#FFFFFF"/>
    <rect x="9.5" y="19.6" width="17" height="5.6" rx="2.2" fill="#FFFFFF"/>
    <circle cx="13" cy="25.6" r="2" fill="#0F172A"/>
    <circle cx="23" cy="25.6" r="2" fill="#0F172A"/>
    <rect x="13.2" y="15.2" width="9.6" height="3.2" rx="0.9" fill="${color}"/>
  </svg>`;
}

export function getIncidentIconSvg(category: IncidentCategory, size = 30): string {
  switch (category) {
    case 'blitz':
      return `<svg viewBox="0 0 32 34" width="${size}" height="${Math.round(size * 1.06)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M16 2 L28 6.5 V16 C28 24 22.5 29.2 16 32 C9.5 29.2 4 24 4 16 V6.5 Z" fill="#0F172A" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/>
        <rect x="9" y="11" width="7" height="5" rx="1.5" fill="#3B82F6"/>
        <rect x="16" y="11" width="7" height="5" rx="1.5" fill="#EF4444"/>
        <rect x="11" y="18.5" width="10" height="2.4" rx="1.2" fill="#FACC15"/>
        <rect x="13" y="22.5" width="6" height="2" rx="1" fill="#FFFFFF"/>
      </svg>`;
    case 'acidente':
      return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="9" fill="#DC2626" stroke="#FFFFFF" stroke-width="2.2"/>
        <path d="M16 7 L25 23 H7 Z" fill="#FFFFFF"/>
        <rect x="15" y="12" width="2" height="6" rx="1" fill="#DC2626"/>
        <circle cx="16" cy="20.4" r="1.2" fill="#DC2626"/>
      </svg>`;
    case 'buraco':
      return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="9" fill="#D97706" stroke="#FFFFFF" stroke-width="2.2"/>
        <ellipse cx="16" cy="20" rx="8.5" ry="4" fill="#0F172A"/>
        <path d="M13 10 L16 16 L19 10" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      </svg>`;
    case 'objeto':
      return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="9" fill="#EA580C" stroke="#FFFFFF" stroke-width="2.2"/>
        <path d="M16 7 L22 23 H10 Z" fill="#FFFFFF"/>
        <rect x="12.6" y="14" width="6.8" height="2.4" fill="#EA580C"/>
        <rect x="8.5" y="22.5" width="15" height="2.5" rx="1.2" fill="#FFFFFF"/>
      </svg>`;
    case 'interdicao':
      return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="16" cy="16" r="14" fill="#991B1B" stroke="#FFFFFF" stroke-width="2.2"/>
        <rect x="8" y="13.2" width="16" height="5.6" rx="2" fill="#FFFFFF"/>
      </svg>`;
    case 'lentidao':
    default:
      return getTrafficBadgeSvg('intenso', size);
  }
}

export function getRoadFeatureSvg(type: RoadFeatureType, size = 24): string {
  switch (type) {
    case 'policia':
      return getPolicePostSvg(size);
    case 'fiscalizacao':
      return getEnforcementSvg(size);
    case 'pedagio':
      return `<svg viewBox="0 0 28 28" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="2" y="2" width="24" height="24" rx="7" fill="#0D9488" stroke="#FFFFFF" stroke-width="2"/>
        <text x="14" y="18.2" text-anchor="middle" font-family="Outfit, Plus Jakarta Sans, sans-serif" font-size="10.5" font-weight="800" fill="#FFFFFF">R$</text>
      </svg>`;
    case 'lombada':
      return `<svg viewBox="0 0 28 28" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <polygon points="14,2 26,14 14,26 2,14" fill="#FACC15" stroke="#0F172A" stroke-width="2"/>
        <path d="M7.5 17.5 Q14 10 20.5 17.5 Z" fill="#0F172A"/>
      </svg>`;
    case 'pare':
      return `<svg viewBox="0 0 28 28" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <polygon points="9,2 19,2 26,9 26,19 19,26 9,26 2,19 2,9" fill="#B91C1C" stroke="#FFFFFF" stroke-width="2"/>
        <text x="14" y="16.8" text-anchor="middle" font-family="Outfit, Plus Jakarta Sans, sans-serif" font-size="6.4" font-weight="800" fill="#FFFFFF">PARE</text>
      </svg>`;
    case 'faixa':
    default:
      return `<svg viewBox="0 0 28 28" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="14" cy="14" r="12" fill="#334155" stroke="#FFFFFF" stroke-width="2"/>
        <rect x="7.5" y="9" width="13" height="2.2" rx="1" fill="#FFFFFF"/>
        <rect x="7.5" y="13" width="13" height="2.2" rx="1" fill="#FFFFFF"/>
        <rect x="7.5" y="17" width="13" height="2.2" rx="1" fill="#FFFFFF"/>
      </svg>`;
  }
}

export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
