import type { VehicleIconType } from '../types/navigation';

export interface VehicleOption {
  id: VehicleIconType;
  label: string;
}

export const VEHICLE_OPTIONS: VehicleOption[] = [
  { id: 'carro', label: 'Carro' },
  { id: 'suv', label: 'SUV / Van' },
  { id: 'taxi', label: 'Táxi / App' },
  { id: 'moto', label: 'Moto' },
];

/**
 * Returns a strictly symmetric, top-down vehicle SVG drawn facing STRAIGHT UP (0° = North).
 * Front headlights/windshield always point toward y = 0 so CSS `rotate(heading)` aligns
 * exactly with compass/road bearing without ever rendering sideways.
 */
export function getVehicleSvg(type: VehicleIconType, size = 48): string {
  switch (type) {
    case 'moto':
      return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="rlBeam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="#2563EB" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#2563EB" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="M24 22 L13 2 A20 20 0 0 1 35 2 Z" fill="url(#rlBeam)"/>
        <!-- Shadow -->
        <ellipse cx="24" cy="25" rx="6" ry="13" fill="rgba(15,23,42,0.28)"/>
        <!-- Rear tire -->
        <rect x="21.5" y="30" width="5" height="9" rx="2.5" fill="#1E293B"/>
        <!-- Front tire -->
        <rect x="21.8" y="9" width="4.4" height="8" rx="2.2" fill="#1E293B"/>
        <!-- Handlebars -->
        <rect x="14.5" y="15.5" width="19" height="2.8" rx="1.4" fill="#334155" stroke="#FFFFFF" stroke-width="0.7"/>
        <!-- Body fairing -->
        <path d="M24 12 C27 12 28.5 16 28 24 C27.8 29 26.5 34 24 34 C21.5 34 20.2 29 20 24 C19.5 16 21 12 24 12 Z" fill="#DC2626" stroke="#FFFFFF" stroke-width="1.2"/>
        <!-- Rider helmet -->
        <circle cx="24" cy="22.5" r="4.5" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.2"/>
        <path d="M21 20.5 Q24 18.5 27 20.5" stroke="#93C5FD" stroke-width="1.4" stroke-linecap="round"/>
        <!-- Headlight & taillight -->
        <rect x="22.2" y="11.5" width="3.6" height="1.8" rx="0.9" fill="#FEF08A"/>
        <rect x="22.5" y="33.2" width="3" height="1.4" rx="0.7" fill="#FCA5A5"/>
      </svg>`;

    case 'taxi':
      return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="rlBeam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="#2563EB" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#2563EB" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="M24 22 L11 1 A22 22 0 0 1 37 1 Z" fill="url(#rlBeam)"/>
        <!-- Shadow -->
        <rect x="14.5" y="10" width="19" height="30" rx="8" fill="rgba(15,23,42,0.32)"/>
        <!-- Side mirrors -->
        <rect x="12" y="18.2" width="3.5" height="2.4" rx="1" fill="#CA8A04"/>
        <rect x="32.5" y="18.2" width="3.5" height="2.4" rx="1" fill="#CA8A04"/>
        <!-- Chassis -->
        <rect x="15" y="9" width="18" height="30" rx="7" fill="#FACC15" stroke="#FFFFFF" stroke-width="1.4"/>
        <!-- Windshield (front = TOP) -->
        <path d="M17.2 17.8 Q24 14.2 30.8 17.8 L29.5 22 L18.5 22 Z" fill="#0F172A"/>
        <!-- Rear glass -->
        <path d="M18.6 31 L29.4 31 L30.3 34.4 Q24 36.2 17.7 34.4 Z" fill="#1E293B"/>
        <!-- Roof -->
        <rect x="18.2" y="21.8" width="11.6" height="9.4" rx="2.6" fill="#EAB308"/>
        <!-- Taxi roof sign -->
        <rect x="20.2" y="24.2" width="7.6" height="3.6" rx="1" fill="#0F172A" stroke="#FFFFFF" stroke-width="0.9"/>
        <circle cx="24" cy="26" r="1" fill="#FEF08A"/>
        <!-- Headlights (TOP) -->
        <rect x="16.8" y="9.4" width="4" height="1.8" rx="0.9" fill="#FEF9C3"/>
        <rect x="27.2" y="9.4" width="4" height="1.8" rx="0.9" fill="#FEF9C3"/>
        <!-- Taillights (BOTTOM) -->
        <rect x="16.8" y="37.2" width="4" height="1.6" rx="0.8" fill="#EF4444"/>
        <rect x="27.2" y="37.2" width="4" height="1.6" rx="0.8" fill="#EF4444"/>
      </svg>`;

    case 'suv':
      return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="rlBeam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="#2563EB" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#2563EB" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="M24 22 L10 1 A23 23 0 0 1 38 1 Z" fill="url(#rlBeam)"/>
        <!-- Shadow -->
        <rect x="13.5" y="9" width="21" height="32" rx="7" fill="rgba(15,23,42,0.34)"/>
        <!-- Side mirrors -->
        <rect x="11" y="16.8" width="3.5" height="2.6" rx="1" fill="#334155"/>
        <rect x="33.5" y="16.8" width="3.5" height="2.6" rx="1" fill="#334155"/>
        <!-- Body -->
        <rect x="14" y="8" width="20" height="32" rx="6" fill="#334155" stroke="#FFFFFF" stroke-width="1.5"/>
        <!-- Hood accent -->
        <path d="M16.5 11.5 L31.5 11.5 L30.8 15.8 L17.2 15.8 Z" fill="#475569"/>
        <!-- Windshield -->
        <path d="M16.4 16.5 Q24 13.8 31.6 16.5 L30.4 20.5 L17.6 20.5 Z" fill="#0F172A"/>
        <!-- Roof + Rails -->
        <rect x="17" y="20.4" width="14" height="14.5" rx="2.5" fill="#475569"/>
        <line x1="18.6" y1="21.4" x2="18.6" y2="34.2" stroke="#CBD5E1" stroke-width="1.2" stroke-linecap="round"/>
        <line x1="29.4" y1="21.4" x2="29.4" y2="34.2" stroke="#CBD5E1" stroke-width="1.2" stroke-linecap="round"/>
        <!-- Rear glass -->
        <rect x="17.8" y="34.8" width="12.4" height="2.8" rx="1" fill="#0F172A"/>
        <!-- Headlights (TOP) -->
        <rect x="15.8" y="8.6" width="4.4" height="1.9" rx="0.9" fill="#E0F2FE"/>
        <rect x="27.8" y="8.6" width="4.4" height="1.9" rx="0.9" fill="#E0F2FE"/>
        <!-- Taillights (BOTTOM) -->
        <rect x="15.8" y="38.2" width="4.4" height="1.6" rx="0.8" fill="#EF4444"/>
        <rect x="27.8" y="38.2" width="4.4" height="1.6" rx="0.8" fill="#EF4444"/>
      </svg>`;

    case 'carro':
    default:
      return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="rlBeam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="#2563EB" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#2563EB" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="rlCarBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#3B82F6"/>
            <stop offset="100%" stop-color="#1D4ED8"/>
          </linearGradient>
        </defs>
        <path d="M24 22 L11 1 A22 22 0 0 1 37 1 Z" fill="url(#rlBeam)"/>
        <!-- Shadow -->
        <rect x="14.5" y="10" width="19" height="30" rx="8" fill="rgba(15,23,42,0.34)"/>
        <!-- Side mirrors -->
        <rect x="12" y="18.2" width="3.5" height="2.4" rx="1" fill="#1E40AF"/>
        <rect x="32.5" y="18.2" width="3.5" height="2.4" rx="1" fill="#1E40AF"/>
        <!-- Body -->
        <rect x="15" y="9" width="18" height="30" rx="7.2" fill="url(#rlCarBody)" stroke="#FFFFFF" stroke-width="1.6"/>
        <!-- Front hood sheen (TOP) -->
        <path d="M18 11.4 Q24 10.2 30 11.4 L29.4 15.8 L18.6 15.8 Z" fill="#60A5FA" fill-opacity="0.45"/>
        <!-- Windshield (TOP = FRONT) -->
        <path d="M17.2 17.8 Q24 14.2 30.8 17.8 L29.4 22.1 L18.6 22.1 Z" fill="#0F172A"/>
        <!-- Roof -->
        <rect x="18.2" y="21.9" width="11.6" height="9.2" rx="2.6" fill="#2563EB" stroke="#93C5FD" stroke-width="0.6"/>
        <!-- Rear glass -->
        <path d="M18.6 31.1 L29.4 31.1 L30.3 34.4 Q24 36.1 17.7 34.4 Z" fill="#0F172A"/>
        <!-- Headlights (TOP) -->
        <rect x="16.8" y="9.4" width="4" height="1.9" rx="0.9" fill="#FEF9C3"/>
        <rect x="27.2" y="9.4" width="4" height="1.9" rx="0.9" fill="#FEF9C3"/>
        <!-- Taillights (BOTTOM) -->
        <rect x="16.8" y="37.2" width="4" height="1.6" rx="0.8" fill="#EF4444"/>
        <rect x="27.2" y="37.2" width="4" height="1.6" rx="0.8" fill="#EF4444"/>
      </svg>`;
  }
}

/**
 * Shortest-angle cumulative rotation helper so heading crossings like 359° -> 1°
 * rotate +2° smoothly instead of spinning 358° backwards.
 */
export function computeSmoothCumulativeHeading(previousCumulativeDeg: number, nextRawHeadingDeg: number): number {
  const normalizedTarget = ((nextRawHeadingDeg % 360) + 360) % 360;
  const currentMod = ((previousCumulativeDeg % 360) + 360) % 360;
  let delta = normalizedTarget - currentMod;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return previousCumulativeDeg + delta;
}

export function getVehicleDataUri(type: VehicleIconType, size = 40): string {
  const svg = getVehicleSvg(type, size);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

