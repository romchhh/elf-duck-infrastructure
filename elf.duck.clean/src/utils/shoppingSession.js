import { getDevTelegramIdFromBrowser, isInsideTelegramMiniApp } from "./telegramSession";
import { getOrCreateGuestSessionId } from "./guestLocalStore";
import { isTestAppMode } from "./appMode.js";

/** Browser visitor without Telegram initData (and without dev ?tgid= override). */
export function isGuestShopping() {
  if (isInsideTelegramMiniApp()) return false;
  if (getDevTelegramIdFromBrowser()) return false;
  return true;
}

export function getGuestSessionId() {
  if (!isGuestShopping()) return "";
  return getOrCreateGuestSessionId();
}

export function getGuestAuthHeaders() {
  const sessionId = getGuestSessionId();
  if (!sessionId) return {};
  return { "x-guest-session-id": sessionId };
}

export function buildApiHeaders(extra = {}) {
  const initData = String(window?.Telegram?.WebApp?.initData || "").trim();
  const devTelegramId = getDevTelegramIdFromBrowser();
  return {
    ...(initData ? { "x-telegram-init-data": initData } : {}),
    // Browser ?tgid= / DEV_TG_ID — allow-listed sandbox pickup visibility on API.
    ...(!initData && devTelegramId
      ? { "x-dev-telegram-id": String(devTelegramId) }
      : {}),
    ...getGuestAuthHeaders(),
    ...(isTestAppMode() ? { "x-elf-shop": "test" } : {}),
    ...extra,
  };
}
