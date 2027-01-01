import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { crmFetch } from '@/lib/crmFetch';
import {
  clearCrmSessionToken,
  getCrmSessionToken,
  setCrmSessionToken,
} from '@/lib/crmSession';
import {
  clearMiniAppLoginTicket,
  getMiniAppLoginTicket,
  isTelegramMiniApp,
  useCrmSession,
  waitForTelegramInitData,
} from '@/lib/crmMiniApp';

export default function CrmAuthGate({ children }) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [telegramMiniApp, setTelegramMiniApp] = useState(() => isTelegramMiniApp());
  const [telegramLoading, setTelegramLoading] = useState(() => isTelegramMiniApp());
  const [telegramError, setTelegramError] = useState('');

  const { data, isLoading, isError, refetch } = useCrmSession();

  useEffect(() => {
    const webApp = window?.Telegram?.WebApp;
    if (webApp) {
      try {
        webApp.ready();
        webApp.expand();
      } catch {
        /* ignore */
      }
    }

    if (isTelegramMiniApp()) {
      setTelegramMiniApp(true);
      setTelegramLoading(true);
    }
  }, []);

  useEffect(() => {
    if (!telegramMiniApp) {
      setTelegramLoading(false);
      return undefined;
    }

    let cancelled = false;

    (async () => {
      try {
        setTelegramLoading(true);
        setTelegramError('');
        const ticket = getMiniAppLoginTicket();
        let response;
        if (ticket) {
          response = await crmFetch('/crm/auth/miniapp-ticket/redeem', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticket }),
          });
        } else {
          const initData = await waitForTelegramInitData();
          if (!initData) {
            throw new Error(
              'Не удалось получить данные Telegram. Закройте окно и нажмите «Дашборд» ещё раз.'
            );
          }
          response = await crmFetch('/crm/auth/telegram', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData }),
          });
        }

        const result = await response.json().catch(() => ({}));
        if (!response.ok || result?.ok === false) {
          throw new Error(
            result?.error === 'CRM_TELEGRAM_ACCESS_DENIED'
              ? 'Нет доступа к CRM этой точки'
              : result?.error === 'INVALID_TELEGRAM_INIT_DATA'
                ? 'Не удалось подтвердить вход через Telegram'
                : result?.error === 'INVALID_CRM_MINIAPP_TICKET'
                  ? 'Ссылка входа устарела. Нажмите «Дашборд» ещё раз.'
                  : result?.error || 'TELEGRAM_LOGIN_FAILED'
          );
        }
        clearMiniAppLoginTicket();
        if (result?.sessionToken) {
          setCrmSessionToken(result.sessionToken);
        }
        if (!cancelled) {
          await queryClient.invalidateQueries({ queryKey: ['crm-auth-session'] });
          await refetch();
        }
      } catch (error) {
        if (!cancelled) {
          clearCrmSessionToken();
          setTelegramError(error?.message || 'Не удалось войти через Telegram');
        }
      } finally {
        if (!cancelled) setTelegramLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [queryClient, refetch, telegramMiniApp]);

  useEffect(() => {
    if (data?.authenticated === false && getCrmSessionToken()) {
      clearCrmSessionToken();
    }
  }, [data?.authenticated]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setLoginError('');
    setLoginLoading(true);

    try {
      const response = await crmFetch('/crm/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok || result?.ok === false) {
        setLoginError(
          result?.error === 'INVALID_CRM_PASSWORD'
            ? 'Неверный пароль'
            : result?.error === 'CRM_ADMIN_PASSWORD_NOT_CONFIGURED'
              ? 'На сервере не задан CRM_ADMIN_PASSWORD'
              : result?.error === 'CRM_SESSION_SECRET_NOT_CONFIGURED'
                ? 'На сервере не задан CRM_SESSION_SECRET'
                : result?.error || 'Ошибка входа'
        );
        return;
      }

      if (result?.sessionToken) {
        setCrmSessionToken(result.sessionToken);
      }

      setPassword('');
      await queryClient.invalidateQueries({ queryKey: ['crm-auth-session'] });
      await refetch();
    } catch {
      setLoginError('Не удалось подключиться к API');
    } finally {
      setLoginLoading(false);
    }
  };

  const hasSessionToken = Boolean(getCrmSessionToken());
  const inTelegramMiniApp = telegramMiniApp || isTelegramMiniApp();

  if (telegramLoading || (isLoading && !hasSessionToken && !inTelegramMiniApp)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        {inTelegramMiniApp ? 'Входим через Telegram…' : 'Проверка доступа…'}
      </div>
    );
  }

  if (inTelegramMiniApp && (telegramError || isError || !data?.authenticated)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          {telegramError || 'Не удалось открыть CRM. Закройте окно и нажмите «Дашборд» ещё раз.'}
        </div>
      </div>
    );
  }

  if (!inTelegramMiniApp && !isLoading && (isError || !data?.authenticated)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-sm"
        >
          <h1 className="text-lg font-semibold text-foreground">ElfDuck CRM</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Введите пароль администратора для доступа к панели.
          </p>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-4 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            placeholder="Пароль CRM"
          />
          {loginError ? (
            <p className="mt-2 text-sm text-destructive">{loginError}</p>
          ) : null}
          <button
            type="submit"
            disabled={loginLoading || !password.trim()}
            className="mt-4 w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {loginLoading ? 'Вход…' : 'Войти'}
          </button>
        </form>
      </div>
    );
  }

  return children;
}
