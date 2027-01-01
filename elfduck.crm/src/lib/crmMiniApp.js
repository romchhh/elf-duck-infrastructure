import { useQuery } from '@tanstack/react-query';
import { crmFetch } from '@/lib/crmFetch';
import { groups, miniAppGroups } from '@/lib/navConfig';

export function isTelegramMiniApp() {
  return Boolean(String(window?.Telegram?.WebApp?.initData || '').trim());
}

export function getTelegramInitData() {
  return String(window?.Telegram?.WebApp?.initData || '').trim();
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
