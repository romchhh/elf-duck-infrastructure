import PickupPoint from "../../models/PickupPoint.js";

let cache = { ids: new Set(), fetchedAt: 0 };

function collectFromEnvPools() {
  const ids = new Set();
  for (const pool of [
    process.env.SUPER_ADMIN_IDS,
    process.env.ADMIN_IDS,
    process.env.ADMIN_TELEGRAM_ID,
    process.env.GIVEAWAY_EXCLUDED_TELEGRAM_IDS,
  ]) {
    for (const part of String(pool || "").split(",")) {
      const id = String(part).trim();
      if (id) ids.add(id);
    }
  }
  return ids;
}

/** Менеджери точок + адміни (не беруть участь і не можуть виграти). */
export async function loadGiveawayExcludedTelegramIds() {
  const now = Date.now();
  if (cache.ids.size > 0 && now - cache.fetchedAt < 60_000) {
    return cache.ids;
  }

  const ids = collectFromEnvPools();
  const points = await PickupPoint.find({})
    .select({ allowedAdminTelegramIds: 1 })
    .lean();

  for (const point of points) {
    for (const raw of point.allowedAdminTelegramIds || []) {
      const id = String(raw || "").trim();
      if (id) ids.add(id);
    }
  }

  cache = { ids, fetchedAt: now };
  return ids;
}

export async function isGiveawayExcludedTelegramId(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return false;
  const excluded = await loadGiveawayExcludedTelegramIds();
  return excluded.has(id);
}

export function clearGiveawayExcludedTelegramIdsCache() {
  cache = { ids: new Set(), fetchedAt: 0 };
}