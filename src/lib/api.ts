const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';
const normalizedApiBase = /^https?:\/\//i.test(rawBase) ? rawBase : '';

/**
 * Resolves a backend API path.
 * In web/dev builds this returns the relative `/api/*` path unchanged.
 * In standalone Android APK builds with `VITE_API_BASE_URL` configured,
 * it prefixes the configured HTTPS server origin without mutating `window.fetch`.
 */
export function apiUrl(path: string): string {
  if (!path.startsWith('/api/') || !normalizedApiBase) {
    return path;
  }
  if (typeof window !== 'undefined' && normalizedApiBase === window.location.origin) {
    return path;
  }
  return `${normalizedApiBase}${path}`;
}

export function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  return window.fetch(apiUrl(path), init);
}
