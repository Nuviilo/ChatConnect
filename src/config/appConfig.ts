import rawAppConfig from '../../app.config.json';

const BACKEND_OVERRIDE_KEY = 'chatconnect_backend_url';

export interface AppConfig {
  appName: string;
  appId: string;
  version: string;
}

export const appConfig: AppConfig = {
  appName:
    (import.meta.env.VITE_APP_NAME as string | undefined)?.trim() ||
    rawAppConfig.appName ||
    'ChatConnect',
  appId: rawAppConfig.appId || 'com.chatconnect.app',
  version: rawAppConfig.version || '1.0.0',
};

export function isPackagedDesktopOrMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  return (
    proto === 'file:' ||
    proto === 'capacitor:' ||
    (host === 'localhost' && window.location.port === '')
  );
}

export function getSavedBackendUrl(): string {
  try {
    return localStorage.getItem(BACKEND_OVERRIDE_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedBackendUrl(url: string): void {
  try {
    const cleaned = url.trim().replace(/\/+$/, '');
    if (cleaned) {
      localStorage.setItem(BACKEND_OVERRIDE_KEY, cleaned);
    } else {
      localStorage.removeItem(BACKEND_OVERRIDE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getBackendBaseUrl(): string {
  const saved = getSavedBackendUrl();
  if (saved) return saved;

  const envUrl = (import.meta.env.VITE_BACKEND_URL as string | undefined)?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');

  if (rawAppConfig.defaultBackendUrl) {
    return rawAppConfig.defaultBackendUrl.replace(/\/+$/, '');
  }

  if (typeof window !== 'undefined') {
    if (isPackagedDesktopOrMobile()) {
      return 'http://localhost:3000';
    }
    return window.location.origin;
  }

  return 'http://localhost:3000';
}

export function apiUrl(path: string): string {
  const base = getBackendBaseUrl();
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function wsUrl(token: string): string {
  const base = getBackendBaseUrl();
  const wsBase = base.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
}
