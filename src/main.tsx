import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Allow standalone Android APK builds to route relative /api/* calls to a hosted backend
// while still booting 100% locally and offline from dist/.
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
if (apiBaseUrl) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      return originalFetch(`${apiBaseUrl}${input}`, init);
    }
    return originalFetch(input, init);
  };
}

// Register service worker for real offline shell and cached map tiles
registerSW({
  immediate: true,
  onOfflineReady() {
    // Offline app shell is ready in Cache Storage
  },
});

createRoot(document.getElementById('root')!).render(<App />);
