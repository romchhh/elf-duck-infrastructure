import { useQuery } from '@tanstack/react-query';
import { crmFetch } from '@/lib/crmFetch';
import { groups, miniAppGroups } from '@/lib/navConfig';

const INIT_DATA_STORAGE_KEY = 'elfduck.crm.tgInitData';

function stashTelegramInitData(initData) {
  const value = String(initData || '').trim();
  if (!value) return;
  try {
    sessionStorage.setItem(INIT_DATA_STORAGE_KEY, value);
  } catch {
    /* ignore */
  }
}

function readStashedTelegramInitData() {
  try {
    return String(sessionStorage.getItem(INIT_DATA_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

function readInitDataFromBlob(raw) {
  const text = String(raw || '')
    .replace(/^#/, '')
    .replace(/^\?/, '')
    .trim();
  if (!text) return '';
  try {
    return String(new URLSearchParams(text).get('tgWebAppData') || '').trim();
  } catch {
    return '';
  }
}

function readInitDataFromLocation() {
  if (typeof window === 'undefined') return '';
  return (
    readInitDataFromBlob(window.location.hash) ||
    readInitDataFromBlob(window.location.search)
  );
}

function locationLooksLikeTelegramMiniApp() {
  if (typeof window === 'undefined') return false;
  const hash = String(window.location.hash || '');
  const search = String(window.location.search || '');
  return (
    hash.includes('tgWebAppData') ||
    search.includes('tgWebAppData') ||
    hash.includes('tgWebAppPlatform') ||
    search.includes('tgWebAppPlatform') ||
    hash.includes('tgWebAppVersion') ||
    search.includes('tgWebAppVersion')
  );
}

export function captureTelegramMiniAppLaunch() {
  const initData = getTelegramInitData();
  if (initData) stashTelegramInitData(initData);
  return initData;
}

export function getTelegramInitData() {
  const fromApp = String(window?.Telegram?.WebApp?.initData || '').trim();
  if (fromApp) {
    stashTelegramInitData(fromApp);
    return fromApp;
  }

  const fromLocation = readInitDataFromLocation();
  if (fromLocation) {
    stashTelegramInitData(fromLocation);
    return fromLocation;
  }

  return readStashedTelegramInitData();
}

export function isTelegramMiniApp() {
  if (getTelegramInitData()) return true;
  if (locationLooksLikeTelegramMiniApp()) return true;
  if (typeof window !== 'undefined' && window.TelegramWebviewProxy) return true;

  const platform = String(window?.Telegram?.WebApp?.platform || '')
    .trim()
    .toLowerCase();
  return Boolean(platform && platform !== 'unknown');
}

export async function waitForTelegramInitData({ timeoutMs = 2500 } = {}) {
  const started = Date.now();
  captureTelegramMiniAppLaunch();

  while (Date.now() - started < timeoutMs) {
    const initData = getTelegramInitData();
    if (initData) return initData;
    await new Promise((resolve) => {
      window.setTimeout(resolve, 50);
    });
  }

  return getTelegramInitData();
}

export function useCrmSession() {
  return useQuery({
    queryKey: ['crm-auth-session'],
    queryFn: async () => {
      const response = await crmFetch('/crm/auth/session');
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.ok === false) {
        throw new Error(result?.error || 'SESSION_CHECK_FAILED');
      }
      return result;
    },
    retry: false,
  });
}

export function isMiniAppSession(session) {
  return Boolean(session?.miniApp) || isTelegramMiniApp();
}

export function isPointScopedSession(session) {
  return Boolean(session?.pointScoped);
}

export function useCrmNavGroups() {
  const { data } = useCrmSession();
  return isMiniAppSession(data) ? miniAppGroups : groups;
}

export function isAllowedMiniAppPath(pathname) {
  const path = String(pathname || '');
  return (
    path === '/' ||
    path === '/sales/orders' ||
    path === '/sales/customers' ||
    path.startsWith('/sales/customers/')
  );
}
