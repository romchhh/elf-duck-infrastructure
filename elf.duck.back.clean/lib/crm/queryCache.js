const store = new Map();
const inflight = new Map();
let bypassUntil = 0;

export function beginCrmCacheBypass(ms = 10_000) {
  bypassUntil = Date.now() + ms;
}

export function isCrmCacheBypass() {
  return Date.now() < bypassUntil;
}

function toMs(value) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

export function bucketMinute(value) {
  return Math.floor(toMs(value) / 60_000);
}

export function crmCacheTtlMs(to) {
  const toMsValue = toMs(to) || Date.now();
  if (Date.now() - toMsValue > 2 * 60_000) {
    return 30 * 60_000;
  }
  return 3 * 60_000;
}

export function hashCacheParts(parts = []) {
  return parts
    .map((part) => {
      if (part == null) return "";
      if (part instanceof Date) return String(bucketMinute(part));
      if (Array.isArray(part)) {
        return `${part.length}:${part.slice().sort().join(",")}`;
      }
      if (typeof part === "object") {
        return JSON.stringify(part);
      }
      return String(part);
    })
    .join("|");
}

export async function withCrmCache(key, loader, ttlMs = 180_000) {
  const cacheKey = String(key || "");
  const hit = store.get(cacheKey);
  if (!isCrmCacheBypass() && hit && hit.expiresAt > Date.now()) {
    return hit.value;
  }

  const pending = inflight.get(cacheKey);
  if (pending) {
    return pending;
  }

  const work = Promise.resolve()
    .then(loader)
    .then((value) => {
      store.set(cacheKey, {
        value,
        expiresAt: Date.now() + ttlMs,
      });
      if (store.size > 120) {
        const oldestKey = store.keys().next().value;
        store.delete(oldestKey);
      }
      return value;
    })
    .finally(() => {
      inflight.delete(cacheKey);
    });

  inflight.set(cacheKey, work);
  return work;
}

export function shouldBypassCrmCache(req) {
  const fresh = String(req?.query?.fresh || "").trim();
  return fresh === "1" || fresh === "true";
}
