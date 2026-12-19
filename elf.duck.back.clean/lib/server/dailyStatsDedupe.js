import DailyStatsDispatch from "../../models/DailyStatsDispatch.js";
import { addDays, warsawLocalToUtc } from "../crm/datetime.js";

function normalizeDedupeKey(dedupeKey) {
  return String(dedupeKey || "").trim();
}

function warsawDayStartUtc(dayKey) {
  const match = String(dayKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return warsawLocalToUtc({
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  });
}

/** Звіт о 00:00 належить уже закритій добі; claim до кінця dayKey — порожній/ранній. */
export function isMidnightCloseDispatchPremature(dispatch, dayKey) {
  const start = warsawDayStartUtc(dayKey);
  if (!start || !dispatch?.sentAt) return false;
  const dayEnd = addDays(start, 1);
  return new Date(dispatch.sentAt).getTime() < dayEnd.getTime();
}

export async function isDailyStatsDispatchRecorded(dedupeKey) {
  const key = normalizeDedupeKey(dedupeKey);
  if (!key) {
    return true;
  }

  const doc = await DailyStatsDispatch.findOne({ dedupeKey: key })
    .select("_id")
    .lean();

  return Boolean(doc);
}

/**
 * Як isDailyStatsDispatchRecorded, але для точок з sendTime 00:00
 * знімає claim, зроблений до кінця звітної доби (порожній північний send).
 */
export async function isDailyStatsDispatchBlocking(
  dedupeKey,
  { dayKey = "", midnightClose = false } = {}
) {
  const key = normalizeDedupeKey(dedupeKey);
  if (!key) {
    return true;
  }

  const doc = await DailyStatsDispatch.findOne({ dedupeKey: key }).lean();
  if (!doc) {
    return false;
  }

  const reportDayKey = String(dayKey || doc.dayKey || "").trim();
  if (midnightClose && isMidnightCloseDispatchPremature(doc, reportDayKey)) {
    console.warn("[DAILY STATS][PREMATURE DISPATCH RELEASE]", {
      dedupeKey: key,
      dayKey: reportDayKey,
      kind: doc.kind,
      sentAt: doc.sentAt,
    });
    await DailyStatsDispatch.deleteOne({ dedupeKey: key });
    return false;
  }

  return true;
}

/**
 * Атомарно «займає» слот відправки (унікальний dedupeKey у Mongo).
 * Повертає false, якщо за цей день/точку вже відправляли (в т.ч. після рестарту API).
 */
export async function claimDailyStatsDispatch(dedupeKey, meta = {}) {
  const key = normalizeDedupeKey(dedupeKey);
  if (!key) {
    return false;
  }

  try {
    await DailyStatsDispatch.create({
      dedupeKey: key,
      kind: String(meta.kind || "telegram"),
      dayKey: String(meta.dayKey || ""),
      pointKey: String(meta.pointKey || ""),
      sentAt: new Date(),
    });
    return true;
  } catch (error) {
    if (error?.code === 11000) {
      return false;
    }
    throw error;
  }
}

export async function releaseDailyStatsDispatch(dedupeKey) {
  const key = normalizeDedupeKey(dedupeKey);
  if (!key) {
    return;
  }

  await DailyStatsDispatch.deleteOne({ dedupeKey: key });
}
