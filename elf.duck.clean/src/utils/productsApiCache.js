import { enrichProductList } from "../lib/productImages.js";

/** Soft TTL — serve instantly; background refresh after this. */
const CACHE_MS = 30 * 60_000;
/** Hard TTL for sessionStorage — discard after this. */
const SESSION_HARD_MS = 6 * 60 * 60_000;
/** v6: bust clients that kept old catalog-art URLs after CRM photo replace. */
const SESSION_KEY_PREFIX = "elfduck_products_cache_v6::";

/** @type {Map<string, { at: number, data: unknown[] | null, promise: Promise<unknown[]> | null }>} */
const store = new Map();

/** @type {Map<string, Promise<unknown[]>>} */
const inflight = new Map();

function cacheKey(apiUrl, active) {
  return `${String(apiUrl || "").replace(/\/+$/, "")}::products::${active}`;
}

function sessionKey(key) {
  return `${SESSION_KEY_PREFIX}${key}`;
}

function readSessionCache(key, { allowStale = false } = {}) {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(sessionKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.data)) return null;
    const at = Number(parsed.at || 0);
    if (!at) return null;
    const age = Date.now() - at;
    if (age > SESSION_HARD_MS) return null;
    if (!allowStale && age > CACHE_MS) return null;
    return { at, data: parsed.data, stale: age > CACHE_MS };
  } catch {
    return null;
  }
}

function writeSessionCache(key, data) {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.setItem(
      sessionKey(key),
      JSON.stringify({ at: Date.now(), data })
    );
  } catch {
    // quota / private mode — ignore
  }
}

/**
 * Sync peek for instant UI hydrate on remount (Main ↔ Product).
 * Returns memory first, then session (including soft-stale).
 */
export function peekProductsCached(apiUrl, options = {}) {
  const active = String(options.active ?? "1");
  const key = cacheKey(apiUrl, active);
  const entry = store.get(key);
  if (entry?.data?.length) {
    return {
      data: entry.data,
      at: entry.at,
      stale: Date.now() - entry.at > CACHE_MS,
    };
  }
  const fromSession = readSessionCache(key, { allowStale: true });
  if (fromSession?.data?.length) {
    store.set(key, {
      at: fromSession.at,
      data: fromSession.data,
      promise: null,
    });
    return fromSession;
  }
  return null;
}

/**
 * Shared in-memory + sessionStorage cache for GET /products —
 * avoids duplicate full-catalog fetches (Main → Product → Main).
 */
export async function fetchProductsCached(apiUrl, options = {}) {
  const active = String(options.active ?? "1");
  const force = Boolean(options.force);
  /** Await network instead of returning soft-stale (product page / stock-sensitive UI). */
  const preferFresh = Boolean(options.preferFresh) || force;
  const key = cacheKey(apiUrl, active);
  const now = Date.now();

  if (force) {
    store.delete(key);
    try {
      sessionStorage.removeItem(sessionKey(key));
    } catch {
      /* ignore */
    }
  } else if (!preferFresh) {
    const entry = store.get(key);
    if (entry?.data && now - entry.at < CACHE_MS) {
      return entry.data;
    }

    const fromSession = readSessionCache(key);
    if (fromSession?.data) {
      store.set(key, {
        at: fromSession.at,
        data: fromSession.data,
        promise: null,
      });
      return fromSession.data;
    }

    // Soft-stale: return immediately, refresh in background once.
    const soft = readSessionCache(key, { allowStale: true });
    if (soft?.data?.length) {
      store.set(key, { at: soft.at, data: soft.data, promise: null });
      if (!inflight.has(key)) {
        void refreshProducts(apiUrl, active, key, { fresh: false }).catch(
          () => {}
        );
      }
      return soft.data;
    }
  }

  const pending = inflight.get(key);
  if (pending && !force) {
    return pending;
  }

  return refreshProducts(apiUrl, active, key, { fresh: preferFresh });
}

async function refreshProducts(apiUrl, active, key, { fresh = false } = {}) {
  const qs = new URLSearchParams({ active: String(active) });
  if (fresh) qs.set("fresh", "1");
  const url = `${String(apiUrl || "").replace(/\/+$/, "")}/products?${qs}`;

  const promise = fetch(url)
    .then(async (r) => {
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(data?.error || data?.message || `HTTP ${r.status}`);
      }
      const raw = Array.isArray(data) ? data : data?.products || [];
      const list = enrichProductList(raw);
      store.set(key, { at: Date.now(), data: list, promise: null });
      writeSessionCache(key, list);
      inflight.delete(key);
      return list;
    })
    .catch((error) => {
      inflight.delete(key);
      throw error;
    });

  inflight.set(key, promise);
  return promise;
}

export function invalidateProductsCache() {
  store.clear();
  inflight.clear();
  try {
    if (typeof sessionStorage === "undefined") return;
    const toRemove = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (
        k &&
        (k.startsWith(SESSION_KEY_PREFIX) ||
          k.startsWith("elfduck_products_cache_v1::") ||
          k.startsWith("elfduck_products_cache_v2::") ||
          k.startsWith("elfduck_products_cache_v3::") ||
          k.startsWith("elfduck_products_cache_v4::") ||
          k.startsWith("elfduck_products_cache_v5::"))
      ) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}
