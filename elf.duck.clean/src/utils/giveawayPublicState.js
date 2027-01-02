import { getCurrentLanguage } from "./i18n";

const API_URL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_CRM_API_URL ||
  "http://localhost:3000";

const CACHE_TTL_MS = 30_000;
const SESSION_TTL_MS = 5 * 60_000;
const SESSION_KEY = "elfduck_giveaway_current_v2";

/** @type {{ data: object | null, fetchedAt: number }} */
let cache = { data: null, fetchedAt: 0 };
/** @type {Promise<object> | null} */
let inflight = null;
/** @type {Set<(data: object) => void>} */
const listeners = new Set();

function readTelegramInitData() {
  return String(window?.Telegram?.WebApp?.initData || "").trim();
}

async function resolveTelegramInitData() {
  let value = readTelegramInitData();
  if (value) return value;

  const tg = window?.Telegram?.WebApp;
  const platform = String(tg?.platform || "")
    .trim()
    .toLowerCase();
  const maybeTelegram = Boolean(
    tg?.initDataUnsafe?.user?.id || (platform && platform !== "unknown")
  );
  if (!maybeTelegram) return "";

  for (let i = 0; i < 12; i += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    value = readTelegramInitData();
    if (value) return value;
  }
  return readTelegramInitData();
}

async function telegramHeaders() {
  return {
    "x-telegram-init-data": await resolveTelegramInitData(),
  };
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return { ok: false, error: "GIVEAWAY_JOIN_FAILED" };
  }
}

export function giveawayJoinErrorMessage(error) {
  const code = String(error || "").trim();
  const pl = getCurrentLanguage() === "pl";
  if (code === "INVALID_TELEGRAM_INIT_DATA") {
    return pl
      ? "Otwórz sklep z Telegrama i spróbuj ponownie."
      : "Откройте магазин из Telegram и попробуйте ещё раз.";
  }
  if (code === "GIVEAWAY_STAFF_EXCLUDED") {
    return pl
      ? "Pracownicy sklepu nie biorą udziału w losowaniu."
      : "Сотрудники магазина не участвуют в розыгрыше.";
  }
  if (code === "GIVEAWAY_CLOSED" || code === "GIVEAWAY_NOT_OPEN") {
    return pl
      ? "Udział w tym losowaniu jest już zamknięty."
      : "Участие в этом розыгрыше уже закрыто.";
  }
  return pl
    ? "Spróbuj ponownie za chwilę."
    : "Попробуйте ещё раз через минуту.";
}

function readSessionCache() {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.data?.ok) return null;
    const at = Number(parsed.at || 0);
    if (!at || Date.now() - at > SESSION_TTL_MS) return null;
    return { data: parsed.data, fetchedAt: at };
  } catch {
    return null;
  }
}

function writeSessionCache(data) {
  try {
    if (typeof sessionStorage === "undefined" || !data?.ok) return;
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ at: Date.now(), data })
    );
  } catch {
    // quota / private mode
  }
}

const sessionHit = readSessionCache();
if (sessionHit) {
  cache = sessionHit;
}

export function isGiveawayJoined(data) {
  return Boolean(data?.joined) || Boolean(data?.participated);
}

export function resolveGiveawayBannerVisible(data) {
  if (!data?.ok) return false;
  const phase = String(data.phase || "").trim();
  const participationOpen =
    Boolean(data.participationOpen) || phase === "active";
  if (
    isGiveawayJoined(data) &&
    participationOpen &&
    phase !== "results" &&
    phase !== "awaiting_draw" &&
    phase !== "waiting_next"
  ) {
    return false;
  }
  if (data.bannerVisible != null) {
    return Boolean(data.bannerVisible);
  }
  return Boolean(
    data.participationOpen ||
      data.phase === "awaiting_draw" ||
      data.phase === "results" ||
      data.phase === "waiting_next"
  );
}

export function getGiveawayCache() {
  return cache.data;
}

export function setGiveawayCache(data) {
  if (!data?.ok) return;
  cache = { data, fetchedAt: Date.now() };
  writeSessionCache(data);
  for (const listener of listeners) {
    listener(data);
  }
}

export function subscribeGiveaway(listener) {
  listeners.add(listener);
  if (cache.data) {
    listener(cache.data);
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Один in-flight запит на всі компоненти сторінки. */
export async function fetchGiveawayCurrent({ force = false } = {}) {
  const now = Date.now();
  if (force) {
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }
  if (!force && cache.data && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.data;
  }

  if (inflight) {
    return inflight;
  }

  inflight = telegramHeaders()
    .then((headers) =>
      fetch(`${API_URL}/giveaway/current`, {
        headers,
      })
    )
    .then((response) => readJson(response))
    .then((data) => {
      if (data?.ok) {
        setGiveawayCache(data);
      }
      return data;
    })
    .catch((error) => {
      console.error("giveaway load error", error);
      return cache.data || { ok: false };
    })
    .finally(() => {
      inflight = null;
    });

  return inflight;
}

export async function participateGiveaway() {
  const headers = await telegramHeaders();
  if (!headers["x-telegram-init-data"]) {
    return { ok: false, error: "INVALID_TELEGRAM_INIT_DATA" };
  }

  const response = await fetch(`${API_URL}/giveaway/participate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({}),
  });
  const data = await readJson(response);
  if (data?.ok) {
    setGiveawayCache(data);
    return data;
  }
  return {
    ok: false,
    error: data?.error || "GIVEAWAY_JOIN_FAILED",
  };
}

/** Відгук після участі в розіграші → CRM + Telegram-група відгуків. */
export async function submitGiveawayReview({
  rating,
  details = "",
  monthKey = "",
} = {}) {
  const response = await fetch(`${API_URL}/giveaway/review`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await telegramHeaders()),
    },
    body: JSON.stringify({
      rating,
      details,
      monthKey: monthKey || cache.data?.monthKey || "",
    }),
  });
  return response.json();
}
