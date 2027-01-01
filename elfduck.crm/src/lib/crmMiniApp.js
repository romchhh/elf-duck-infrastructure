import { useQuery } from '@tanstack/react-query';
import { crmFetch } from '@/lib/crmFetch';
import { groups, miniAppGroups } from '@/lib/navConfig';

const INIT_DATA_STORAGE_KEY = 'elfduck.crm.tgInitData';
const LOGIN_TICKET_STORAGE_KEY = 'elfduck.crm.loginTicket';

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

function decodeInitDataValue(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    return decodeURIComponent(value.replace(/\+/g, '%20')).trim();
  } catch {
    return value;
  }
}

function readInitDataFromBlob(raw) {
  const text = String(raw || '')
    .replace(/^#/, '')
    .replace(/^\?/, '')
    .trim();
  if (!text) return '';

  try {
    const fromParams = String(new URLSearchParams(text).get('tgWebAppData') || '').trim();
    if (fromParams) return fromParams;
  } catch {
    /* ignore */
  }

  const match = text.match(/(?:^|[&#?])tgWebAppData=([^&]*)/);
  return match ? decodeInitDataValue(match[1]) : '';
}

function readInitDataFromLocation() {
  if (typeof window === 'undefined') return '';
  return (
    readInitDataFromBlob(window.location.hash) ||
    readInitDataFromBlob(window.location.search)
  );
}

function readTelegramStoredInitParams() {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.sessionStorage.getItem('__telegram__initParams');
    const parsed = raw ? JSON.parse(raw) : null;
    return String(parsed?.tgWebAppData || '').trim();
  } catch {
    return '';
  }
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

function readLoginTicketFromLocation() {
  if (typeof window === 'undefined') return '';
  try {
    return String(new URLSearchParams(window.location.search).get('crm_ticket') || '').trim();
  } catch {
    return '';
  }
}

function stashLoginTicket(ticket) {
  const value = String(ticket || '').trim();
  if (!value) return;
  try {
    sessionStorage.setItem(LOGIN_TICKET_STORAGE_KEY, value);
  } catch {
    /* ignore */
  }
}

export function getMiniAppLoginTicket() {
  const fromLocation = readLoginTicketFromLocation();
  if (fromLocation) {
    stashLoginTicket(fromLocation);
    return fromLocation;
  }
  try {
    return String(sessionStorage.getItem(LOGIN_TICKET_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function clearMiniAppLoginTicket() {
  try {
    sessionStorage.removeItem(LOGIN_TICKET_STORAGE_KEY);
  } catch {
    /* ignore */
  }

  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('crm_ticket')) return;
    url.searchParams.delete('crm_ticket');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* ignore */
  }
}

export function captureTelegramMiniAppLaunch() {
  getMiniAppLoginTicket();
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

  const fromWebView = String(
    window?.Telegram?.WebView?.initParams?.tgWebAppData || ''
  ).trim();
  if (fromWebView) {
    stashTelegramInitData(fromWebView);
    return fromWebView;
  }

  const fromLocation = readInitDataFromLocation();
  if (fromLocation) {
    stashTelegramInitData(fromLocation);
    return fromLocation;
  }

  const fromTelegramStorage = readTelegramStoredInitParams();
  if (fromTelegramStorage) {
    stashTelegramInitData(fromTelegramStorage);
    return fromTelegramStorage;
  }

  return readStashedTelegramInitData();
}

export function isTelegramMiniApp() {
  if (getMiniAppLoginTicket()) return true;
  if (getTelegramInitData()) return true;
  if (locationLooksLikeTelegramMiniApp()) return true;
  if (typeof window !== 'undefined' && window.TelegramWebviewProxy) return true;

  const platform = String(window?.Telegram?.WebApp?.platform || '')
    .trim()
    .toLowerCase();
  return Boolean(platform && platform !== 'unknown');
}

export async function waitForTelegramInitData({ timeoutMs = 4000 } = {}) {
  const started = Date.now();
  captureTelegramMiniAppLaunch();

  try {
    window?.Telegram?.WebApp?.ready?.();
  } catch {
    /* ignore */
  }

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
    path.startsWith('/sales/orders/') ||
    path === '/sales/customers' ||
    path.startsWith('/sales/customers/')
  );
}
