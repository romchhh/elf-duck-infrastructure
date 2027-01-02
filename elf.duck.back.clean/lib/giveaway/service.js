import mongoose from "mongoose";
import Order from "../../models/Order.js";
import User from "../../models/User.js";
import { getCompletedOrderMatch } from "../crm/sales.js";
import {
  getActiveGiveawayMonthKey,
  giveawayWinnersVisibleUntil,
  isGiveawayParticipationWindow,
  isGiveawayWinnersVisible,
  msUntilNextGiveawayMonth,
  nextGiveawayMonthKey,
  previousGiveawayMonthKeys,
  resolveGiveawayUiPhase,
} from "./schedule.js";
export { getActiveGiveawayMonthKey };
import {
  prizeAmountForPlace,
  resolveGiveawaySettings,
  resolveWinnerPhotoForLanguage,
  sumPrizePoolZl,
  getDefaultGiveawaySettings,
  normalizeGiveawaySettings,
  GIVEAWAY_WINNER_MESSAGE_PL,
  GIVEAWAY_WINNER_MESSAGE_RU,
  resolveGiveawayRulesText,
} from "./config.js";
import { pushMarkdownToHtml } from "../crm/pushMessageFormat.js";
import { getDefaultGiveawayWinnerBannerUrl } from "./winnerBannerMedia.js";
import { publicWinnerPhotoUrl } from "./winnerPhoto.js";
import {
  isGiveawayExcludedTelegramId,
  loadGiveawayExcludedTelegramIds,
} from "./excludedTelegramIds.js";
import { recalcUserCashbackBalanceFromLedger } from "../cashback/manualAdmin.js";
import {
  computeGiveawayMonthRevenue,
  loadGiveawayOrderEconomicsMap,
  sumNetForParticipantEntries,
} from "./economics.js";
import {
  computeGiveawayWinnerImpact,
  refreshFrozenImpactPrizeStats,
} from "./winnerImpact.js";

export const GIVEAWAY_MONTHS = "crm_giveaway_months";
export const GIVEAWAY_PARTICIPANTS = "crm_giveaway_participants";
export const GIVEAWAY_ENTRIES = "crm_giveaway_entries";
export const GIVEAWAY_WINNERS = "crm_giveaway_winners";

function monthsCol() {
  return mongoose.connection.collection(GIVEAWAY_MONTHS);
}

function participantsCol() {
  return mongoose.connection.collection(GIVEAWAY_PARTICIPANTS);
}

function entriesCol() {
  return mongoose.connection.collection(GIVEAWAY_ENTRIES);
}

function winnersCol() {
  return mongoose.connection.collection(GIVEAWAY_WINNERS);
}

export async function ensureGiveawayIndexes() {
  await monthsCol().createIndex({ monthKey: 1 }, { unique: true });
  await participantsCol().createIndex(
    { monthKey: 1, telegramId: 1 },
    { unique: true }
  );
  await entriesCol().createIndex({ orderId: 1 }, { unique: true });
  await entriesCol().createIndex({ monthKey: 1, telegramId: 1 });
  await entriesCol().createIndex({ monthKey: 1, createdAt: 1 });
  await winnersCol().createIndex({ monthKey: 1, place: 1 }, { unique: true });
  await winnersCol().createIndex({ monthKey: 1, telegramId: 1 });
}

export async function ensureGiveawayMonth(monthKey = getActiveGiveawayMonthKey()) {
  const key = String(monthKey || "").trim();
  if (!key) throw new Error("INVALID_MONTH_KEY");

  const now = new Date();
  const existing = await monthsCol().findOne({ monthKey: key });
  if (existing) {
    if (!existing.settings) {
      const settings = getDefaultGiveawaySettings();
      await monthsCol().updateOne(
        { monthKey: key },
        { $set: { settings, updatedAt: now } }
      );
      return { ...existing, settings };
    }
    return existing;
  }

  const doc = {
    monthKey: key,
    status: "open",
    createdAt: now,
    updatedAt: now,
    drawnAt: null,
    creditedAt: null,
    notifiedAt: null,
    drawnBy: null,
    settings: getDefaultGiveawaySettings(),
  };

  try {
    await monthsCol().insertOne(doc);
    return doc;
  } catch (error) {
    if (error?.code === 11000) {
      return monthsCol().findOne({ monthKey: key });
    }
    throw error;
  }
}

/** Учасники з ≥1 записом (замовленням) у розіграші — для CRM і публічної метрики. */
async function countParticipants(monthKey) {
  const key = String(monthKey || "").trim();
  if (!key) return 0;
  const rows = await entriesCol()
    .aggregate([
      { $match: { monthKey: key } },
      { $group: { _id: "$telegramId" } },
      { $count: "n" },
    ])
    .toArray();
  return Number(rows[0]?.n || 0);
}

async function countEntries(monthKey) {
  return entriesCol().countDocuments({ monthKey });
}

async function countUserEntries(monthKey, telegramId) {
  return entriesCol().countDocuments({
    monthKey,
    telegramId: String(telegramId || "").trim(),
  });
}

async function isParticipant(monthKey, telegramId) {
  const row = await participantsCol().findOne({
    monthKey,
    telegramId: String(telegramId || "").trim(),
  });
  return Boolean(row);
}

function isClosedGiveawayOrder(order) {
  const status = String(order?.status || "").trim().toLowerCase();
  return status === "canceled" || status === "annulled";
}

/** У розіграш потрапляють лише виконані замовлення: самовивіз/курʼєр completed, InPost shipped. */
export function isCompletedGiveawayOrder(order) {
  if (!order || isClosedGiveawayOrder(order)) return false;
  const status = String(order?.status || "").trim().toLowerCase();
  if (status === "completed" && order.completedAt) return true;
  if (status === "shipped" && order.shippedAt) return true;
  return false;
}

export function isGiveawayMonthLive(month, date = new Date()) {
  if (!month) return false;
  if (String(month.status || "open") !== "open") return false;
  if (String(month.monthKey || "") !== getActiveGiveawayMonthKey(date)) return false;
  // startedAt не продовжує участь після 25-го 22:00 Варшава.
  return isGiveawayParticipationWindow(date);
}

function orderFulfillmentAt(order) {
  const raw = order?.completedAt || order?.deliveredAt || order?.shippedAt || null;
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Замовлення в розіграші лише якщо «Участвовать» було до «заказ выдан». */
function joinedBeforeFulfillment(participant, order) {
  const joinedAt = participant?.joinedAt ? new Date(participant.joinedAt) : null;
  const fulfilledAt = orderFulfillmentAt(order);
  if (!joinedAt || !Number.isFinite(joinedAt.getTime()) || !fulfilledAt) return false;
  return joinedAt.getTime() <= fulfilledAt.getTime();
}

function orderCompletedInMonth(order, monthKey) {
  const at = order?.completedAt || order?.shippedAt || order?.paidAt;
  if (!at) return false;
  const d = new Date(at);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
  });
  const key = fmt.format(d).slice(0, 7);
  return key === monthKey;
}

export async function listQualifyingOrdersForUser(monthKey, telegramId) {
  const tg = String(telegramId || "").trim();
  if (!tg) return [];

  const orders = await Order.find({
    userTelegramId: tg,
    ...getCompletedOrderMatch(),
  })
    .select({
      _id: 1,
      status: 1,
      userTelegramId: 1,
      payment: 1,
      completedAt: 1,
      shippedAt: 1,
      paidAt: 1,
    })
    .lean();

  await ensureGiveawayMonth(monthKey);

  return orders.filter((order) => {
    if (!isCompletedGiveawayOrder(order)) return false;
    if (!orderCompletedInMonth(order, monthKey)) return false;
    const at = new Date(order.completedAt || order.shippedAt || order.paidAt);
    return isGiveawayParticipationWindow(at);
  });
}

export async function syncGiveawayEntriesForUser(monthKey, telegramId) {
  const tg = String(telegramId || "").trim();
  if (!tg) return { added: 0 };

  const participant = await participantsCol().findOne({
    monthKey,
    telegramId: tg,
  });
  if (!participant) return { added: 0 };

  const orders = (await listQualifyingOrdersForUser(monthKey, tg)).filter((order) =>
    joinedBeforeFulfillment(participant, order)
  );
  const qualifyingIds = new Set(orders.map((order) => String(order._id)));
  const existing = await entriesCol()
    .find({ monthKey, telegramId: tg })
    .toArray();

  for (const row of existing) {
    const orderId = String(row.orderId || "");
    if (orderId.startsWith("giveaway-test:")) continue;
    if (qualifyingIds.has(orderId)) continue;
    await entriesCol().deleteOne({ _id: row._id });
  }

  let added = 0;

  for (const order of orders) {
    const orderId = String(order._id);
    try {
      await entriesCol().insertOne({
        monthKey,
        telegramId: tg,
        orderId,
        createdAt: new Date(
          order.completedAt || order.shippedAt || order.paidAt || Date.now()
        ),
      });
      added += 1;
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }

  return { added };
}

export async function joinGiveaway(monthKey, telegramId) {
  const tg = String(telegramId || "").trim();
  if (!tg) throw new Error("TELEGRAM_ID_REQUIRED");
  if (await isGiveawayExcludedTelegramId(tg)) {
    throw new Error("GIVEAWAY_STAFF_EXCLUDED");
  }

  const month = await ensureGiveawayMonth(monthKey);
  if (!isGiveawayMonthLive(month)) {
    throw new Error("GIVEAWAY_CLOSED");
  }
  if (String(month.status || "") !== "open") {
    throw new Error("GIVEAWAY_NOT_OPEN");
  }

  const now = new Date();
  try {
    await participantsCol().insertOne({
      monthKey,
      telegramId: tg,
      joinedAt: now,
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }

  await syncGiveawayEntriesForUser(monthKey, tg);
  return getGiveawayPublicState({ telegramId: tg, monthKey });
}

export async function tryAddGiveawayEntryForOrder(order) {
  if (order?.isTestOrder === true) {
    return { added: false, skipped: "test_order" };
  }
  if (!isCompletedGiveawayOrder(order)) {
    return { added: false };
  }

  const tg = String(order.userTelegramId || "").trim();
  if (!tg) return { added: false };
  if (await isGiveawayExcludedTelegramId(tg)) {
    return { added: false, skipped: "staff_excluded" };
  }

  const monthKey = getActiveGiveawayMonthKey(
    new Date(order.completedAt || order.shippedAt || Date.now())
  );

  if (!orderCompletedInMonth(order, monthKey)) return { added: false };

  const month = await ensureGiveawayMonth(monthKey);
  if (!isGiveawayMonthLive(month)) return { added: false };
  if (String(month.status || "") !== "open") return { added: false };

  const participant = await participantsCol().findOne({
    monthKey,
    telegramId: tg,
  });
  if (!participant) return { added: false };
  if (!joinedBeforeFulfillment(participant, order)) return { added: false };

  try {
    await entriesCol().insertOne({
      monthKey,
      telegramId: tg,
      orderId: String(order._id),
      createdAt: new Date(),
    });
    return { added: true };
  } catch (error) {
    if (error?.code === 11000) return { added: false };
    throw error;
  }
}

/** Анульоване або скасоване замовлення зникає з розіграшу. */
export async function revokeGiveawayEntryForOrder(orderOrId) {
  const orderId = String(orderOrId?._id || orderOrId || "").trim();
  if (!orderId) return { removed: 0 };
  const result = await entriesCol().deleteMany({ orderId });
  return { removed: result.deletedCount || 0 };
}

export async function listWinners(monthKey) {
  const key = String(monthKey || "").trim();
  const rows = await winnersCol()
    .find({ monthKey: key })
    .sort({ place: 1 })
    .toArray();

  if (!rows.length) return [];

  const tgIds = [...new Set(rows.map((r) => String(r.telegramId || "").trim()))];
  const users = await User.find({ telegramId: { $in: tgIds } })
    .select({ telegramId: 1, username: 1, firstName: 1, lastName: 1, photoUrl: 1 })
    .lean();
  const userMap = new Map(users.map((u) => [String(u.telegramId), u]));

  const entryStats = await entriesCol()
    .aggregate([
      { $match: { monthKey: key, telegramId: { $in: tgIds } } },
      {
        $group: {
          _id: "$telegramId",
          entriesCount: { $sum: 1 },
          testEntriesCount: {
            $sum: {
              $cond: [{ $ifNull: ["$isTestEntry", false] }, 1, 0],
            },
          },
        },
      },
    ])
    .toArray();
  const statsMap = new Map(
    entryStats.map((row) => [
      String(row._id),
      {
        entriesCount: row.entriesCount || 0,
        testEntriesCount: row.testEntriesCount || 0,
      },
    ])
  );

  const participantRows = await participantsCol()
    .find({ monthKey: key, telegramId: { $in: tgIds } })
    .toArray();
  const joinedMap = new Map(
    participantRows.map((p) => [String(p.telegramId), p.joinedAt || null])
  );
  const testSeedMap = new Map(
    participantRows.map((p) => [String(p.telegramId), Boolean(p.testSeed)])
  );

  return rows.map((row) => {
    const tg = String(row.telegramId || "").trim();
    const user = userMap.get(tg) || {};
    const stats = statsMap.get(tg) || {
      entriesCount: 0,
      testEntriesCount: 0,
    };
    return {
      place: row.place,
      amountZl: row.amountZl,
      telegramId: tg,
      username: user.username || "",
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      photoUrl: String(user.photoUrl || "").trim(),
      entriesCount: stats.entriesCount,
      testEntriesCount: stats.testEntriesCount,
      joinedAt: joinedMap.get(tg) || null,
      winningOrderId: String(row.orderId || ""),
      creditedAt: row.creditedAt || null,
      notifiedAt: row.notifiedAt || null,
      testSeed: testSeedMap.get(tg) || false,
    };
  });
}

export async function getGiveawayPublicState({
  telegramId = "",
  monthKey = getActiveGiveawayMonthKey(),
} = {}) {
  const month = await ensureGiveawayMonth(monthKey);
  const tg = String(telegramId || "").trim();
  const phase = resolveGiveawayUiPhase(month);
  const joined = tg ? await isParticipant(monthKey, tg) : false;
  const myEntries = tg ? await countUserEntries(monthKey, tg) : 0;
  /**
   * participated = натиснув «Участвовать» (сумісність зі старим клієнтом).
   * activelyParticipating = є ≥1 замовлення → банер «Вы участвуете».
   */
  const participated = joined;
  const activelyParticipating = joined && myEntries > 0;

  const participationOpen = isGiveawayMonthLive(month);
  const showWinnersBanner = isGiveawayWinnersVisible(month);
  const winnersUntil = giveawayWinnersVisibleUntil(month.drawnAt);
  const includeWinnersList = showWinnersBanner;

  const isCurrentMonth =
    String(month.monthKey || "") === getActiveGiveawayMonthKey();
  const hideActiveJoinBanner = Boolean(joined) && participationOpen && phase === "active";
  const bannerVisible =
    isCurrentMonth &&
    !hideActiveJoinBanner &&
    (participationOpen ||
      showWinnersBanner ||
      phase === "awaiting_draw" ||
      phase === "waiting_next");

  const [participantsCount, entriesCount, winnersRaw] = await Promise.all([
    countParticipants(monthKey),
    countEntries(monthKey),
    includeWinnersList ? listWinners(monthKey) : Promise.resolve([]),
  ]);

  let countdownMs = msUntilNextGiveawayMonth();
  if (phase === "results" && winnersUntil) {
    countdownMs = Math.max(0, winnersUntil.getTime() - Date.now());
  }

  const excludedIds = await loadGiveawayExcludedTelegramIds();
  const staffExcluded = Boolean(tg && excludedIds.has(tg));

  /** Публічний список без сирих telegramId і без менеджерів. */
  const winners = (winnersRaw || [])
    .filter((row) => !excludedIds.has(String(row.telegramId || "").trim()))
    .map((row) => {
      const hasPhoto = Boolean(String(row.photoUrl || "").trim());
      return {
        place: row.place,
        amountZl: row.amountZl,
        username: row.username || "",
        firstName: row.firstName || "",
        lastName: row.lastName || "",
        photoUrl: publicWinnerPhotoUrl(monthKey, row.place, hasPhoto),
      };
    });

  const userLang =
    tg &&
    (await User.findOne({ telegramId: tg }).select({ language: 1 }).lean())
      ?.language;

  let settings = resolveGiveawaySettings(month);
  if (phase === "waiting_next") {
    const upcomingKey = nextGiveawayMonthKey(monthKey);
    if (upcomingKey) {
      const upcoming = await ensureGiveawayMonth(upcomingKey);
      settings = resolveGiveawaySettings(upcoming);
    } else {
      settings = resolveGiveawaySettings(getDefaultGiveawaySettings());
    }
  }
  const isPl = String(userLang || "").toLowerCase() === "pl";
  const rules = resolveGiveawayRulesText(settings, isPl ? "pl" : "ru");

  return {
    monthKey,
    phase,
    status: month.status,
    participationOpen,
    bannerVisible,
    settings: {
      winnerCount: settings.winnerCount,
      prizeTiers: settings.prizeTiers,
      prizePoolZl: sumPrizePoolZl(settings),
    },
    joined,
    participated,
    activelyParticipating,
    authenticated: Boolean(tg),
    staffExcluded,
    myEntries,
    participantsCount,
    entriesCount,
    winners,
    countdownMs,
    winnersVisibleUntil: winnersUntil ? winnersUntil.toISOString() : null,
    rulesRu: resolveGiveawayRulesText(settings, "ru"),
    rulesPl: resolveGiveawayRulesText(settings, "pl"),
    rules,
    drawnAt: month.drawnAt || null,
    creditedAt: month.creditedAt || null,
    notifiedAt: month.notifiedAt || null,
  };
}

export async function listGiveawayParticipantsAdmin(monthKey) {
  const key = String(monthKey || "").trim();
  if (!key) return [];

  const participants = await participantsCol()
    .find({ monthKey: key })
    .sort({ joinedAt: -1 })
    .toArray();

  const entryStats = await entriesCol()
    .aggregate([
      { $match: { monthKey: key } },
      {
        $group: {
          _id: "$telegramId",
          entriesCount: { $sum: 1 },
          testEntriesCount: {
            $sum: { $cond: [{ $ifNull: ["$isTestEntry", false] }, 1, 0] },
          },
        },
      },
    ])
    .toArray();

  const statsMap = new Map(
    entryStats.map((row) => [
      String(row._id),
      {
        entriesCount: row.entriesCount || 0,
        testEntriesCount: row.testEntriesCount || 0,
      },
    ])
  );

  const tgIds = participants.map((p) => String(p.telegramId));
  const users = tgIds.length
    ? await User.find({ telegramId: { $in: tgIds } })
        .select({ telegramId: 1, username: 1, firstName: 1, lastName: 1 })
        .lean()
    : [];
  const userMap = new Map(users.map((u) => [String(u.telegramId), u]));

  return participants
    .map((p) => {
      const tg = String(p.telegramId);
      const user = userMap.get(tg) || {};
      const stats = statsMap.get(tg) || {
        entriesCount: 0,
        testEntriesCount: 0,
      };
      return {
        telegramId: tg,
        username: user.username || "",
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        joinedAt: p.joinedAt || null,
        testSeed: Boolean(p.testSeed),
        entriesCount: stats.entriesCount,
        testEntriesCount: stats.testEntriesCount,
      };
    })
    .filter((row) => Number(row.entriesCount || 0) > 0);
}

export async function getGiveawayAdminState(monthKey = getActiveGiveawayMonthKey()) {
  const key = String(monthKey || getActiveGiveawayMonthKey()).trim();
  const month = await ensureGiveawayMonth(key);
  const useRevenueSnapshot =
    month?.revenueSnapshot &&
    month.status &&
    month.status !== "open";
  const [participantsCount, entriesCount, winners, participants, revenueLive, allEntries] =
    await Promise.all([
      countParticipants(key),
      countEntries(key),
      listWinners(key),
      listGiveawayParticipantsAdmin(key),
      useRevenueSnapshot
        ? Promise.resolve(null)
        : computeGiveawayMonthRevenue(key),
      entriesCol().find({ monthKey: key }).toArray(),
    ]);

  const revenue = useRevenueSnapshot ? month.revenueSnapshot : revenueLive;

  const economicsMap = await loadGiveawayOrderEconomicsMap(
    allEntries.map((row) => row.orderId)
  );

  const enrichWithEconomics = (row) => {
    const tg = String(row.telegramId || "").trim();
    const userEntries = allEntries.filter(
      (entry) => String(entry.telegramId || "").trim() === tg
    );
    const econ = sumNetForParticipantEntries(userEntries, economicsMap);
    return {
      ...row,
      ordersCount: econ.ordersCount,
      netEarnedZl: econ.netEarnedZl,
    };
  };

  const settings = resolveGiveawaySettings(month);
  const plannedPrizePoolZl = sumPrizePoolZl(settings);
  const winnersEnriched = winners.map(enrichWithEconomics);
  const impact = await resolveGiveawayImpact(month, winnersEnriched);

  return {
    month: {
      ...month,
      settings,
    },
    settings,
    phase: resolveGiveawayUiPhase(month),
    participantsCount,
    entriesCount,
    winners: winnersEnriched,
    participants: participants.map(enrichWithEconomics),
    revenue,
    revenueFixedAtDraw: Boolean(useRevenueSnapshot),
    impact,
    prizePreview: winners.length
      ? winners.reduce((s, w) => s + Number(w.amountZl || 0), 0)
      : plannedPrizePoolZl,
    plannedPrizePoolZl,
  };
}

/** Живий або зафіксований звіт 60 днів до/після визначення переможців. */
async function resolveGiveawayImpact(month, winners) {
  if (!month?.drawnAt) return null;
  if (month.impactSnapshot?.final) {
    // Вікно фіксуємо; призові spent/remaining — з живого ledger (Правка №1).
    return refreshFrozenImpactPrizeStats(
      month.impactSnapshot,
      winners,
      month.monthKey
    );
  }

  const impact = await computeGiveawayWinnerImpact({
    monthKey: month.monthKey,
    winners,
    drawnAt: month.drawnAt,
  });
  if (!impact) return null;

  if (impact.final) {
    const frozen = {
      ...impact,
      final: true,
      preliminary: false,
      frozenAt: new Date().toISOString(),
    };
    await monthsCol().updateOne(
      { monthKey: month.monthKey },
      { $set: { impactSnapshot: frozen, updatedAt: new Date() } }
    );
    return frozen;
  }

  return impact;
}

/** Оновити налаштування. Призи й правила — лише поки місяць open. Текст переможцям можна міняти завжди. */
export async function updateGiveawayMonthSettings(monthKey, rawSettings = {}) {
  const key = String(monthKey || "").trim();
  if (!key) throw new Error("INVALID_MONTH_KEY");

  const month = await ensureGiveawayMonth(key);
  const current = resolveGiveawaySettings(month);
  const open = String(month.status || "") === "open";
  const patch = { ...current };

  if (open) {
    if (rawSettings.winnerCount != null) patch.winnerCount = rawSettings.winnerCount;
    if (rawSettings.prizeTiers) patch.prizeTiers = rawSettings.prizeTiers;
    if (rawSettings.rulesRu !== undefined) patch.rulesRu = rawSettings.rulesRu;
    if (rawSettings.rulesPl !== undefined) patch.rulesPl = rawSettings.rulesPl;
  }

  if (rawSettings.winnerMessageRu !== undefined) {
    patch.winnerMessageRu = rawSettings.winnerMessageRu;
  }
  if (rawSettings.winnerMessagePl !== undefined) {
    patch.winnerMessagePl = rawSettings.winnerMessagePl;
  }
  if (rawSettings.winnerPhotoUrl !== undefined) {
    patch.winnerPhotoUrl = rawSettings.winnerPhotoUrl;
  }
  if (rawSettings.winnerPhotoFileId !== undefined) {
    patch.winnerPhotoFileId = rawSettings.winnerPhotoFileId;
  }
  if (rawSettings.winnerPhotoUrlRu !== undefined) {
    patch.winnerPhotoUrlRu = rawSettings.winnerPhotoUrlRu;
  }
  if (rawSettings.winnerPhotoUrlPl !== undefined) {
    patch.winnerPhotoUrlPl = rawSettings.winnerPhotoUrlPl;
  }
  if (rawSettings.winnerPhotoFileIdRu !== undefined) {
    patch.winnerPhotoFileIdRu = rawSettings.winnerPhotoFileIdRu;
  }
  if (rawSettings.winnerPhotoFileIdPl !== undefined) {
    patch.winnerPhotoFileIdPl = rawSettings.winnerPhotoFileIdPl;
  }

  const settings = normalizeGiveawaySettings(patch);

  const now = new Date();
  await monthsCol().updateOne(
    { monthKey: key },
    { $set: { settings, updatedAt: now } }
  );

  return getGiveawayAdminState(key);
}

export async function startGiveawayMonth(monthKey) {
  const key = String(monthKey || "").trim();
  if (!key) throw new Error("INVALID_MONTH_KEY");

  const month = await ensureGiveawayMonth(key);
  if (String(month.status || "") !== "open") {
    throw new Error("GIVEAWAY_NOT_OPEN");
  }
  if (!month.startedAt) {
    const now = new Date();
    await monthsCol().updateOne(
      { monthKey: key },
      { $set: { startedAt: now, updatedAt: now } }
    );

    const participants = await participantsCol()
      .find({ monthKey: key })
      .project({ telegramId: 1 })
      .toArray();
    for (const row of participants) {
      await syncGiveawayEntriesForUser(key, row.telegramId);
    }
  }

  return getGiveawayAdminState(key);
}

export async function removeGiveawayParticipant(monthKey, telegramId) {
  const key = String(monthKey || "").trim();
  const tg = String(telegramId || "").trim();
  if (!key) throw new Error("INVALID_MONTH_KEY");
  if (!tg) throw new Error("TELEGRAM_ID_REQUIRED");

  const winner = await winnersCol().findOne({ monthKey: key, telegramId: tg });
  if (winner?.creditedAt) {
    throw new Error("WINNER_ALREADY_CREDITED");
  }

  if (winner) {
    await winnersCol().deleteOne({ _id: winner._id });
  }

  const entries = await entriesCol().deleteMany({ monthKey: key, telegramId: tg });
  const participant = await participantsCol().deleteOne({
    monthKey: key,
    telegramId: tg,
  });

  return {
    removed: participant.deletedCount || 0,
    entriesRemoved: entries.deletedCount || 0,
    winnerRemoved: Boolean(winner),
  };
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function purgeExcludedFromGiveawayMonth(monthKey) {
  const key = String(monthKey || "").trim();
  const excluded = await loadGiveawayExcludedTelegramIds();
  const ids = [...excluded];
  if (!ids.length) return { participants: 0, entries: 0 };
  const participants = await participantsCol().deleteMany({
    monthKey: key,
    telegramId: { $in: ids },
  });
  const entries = await entriesCol().deleteMany({
    monthKey: key,
    telegramId: { $in: ids },
  });
  return {
    participants: participants.deletedCount || 0,
    entries: entries.deletedCount || 0,
  };
}

async function reverseGiveawayPrizeForUser(monthKey, telegramId, amountZl) {
  const key = String(monthKey || "").trim();
  const tg = String(telegramId || "").trim();
  if (!key || !tg) return { removed: 0 };

  const user = await User.findOne({ telegramId: tg });
  if (!user) return { removed: 0 };

  const before = Array.isArray(user.cashbackLedger) ? user.cashbackLedger.length : 0;
  const wantAmt = Number(amountZl || 0);
  user.cashbackLedger = (user.cashbackLedger || []).filter((entry) => {
    if (String(entry?.source || "") !== "giveaway_prize") return true;
    const entryKey = String(entry?.giveawayMonthKey || "").trim();
    if (entryKey === key) return false;
    if (!entryKey && Math.abs(Number(entry?.amountZl || 0) - wantAmt) < 0.02) {
      return false;
    }
    return true;
  });
  const removed = Math.max(0, before - user.cashbackLedger.length);
  if (removed) {
    user.markModified("cashbackLedger");
    recalcUserCashbackBalanceFromLedger(user);
    await user.save();
  }
  return { removed };
}

/** Замінити переможців-менеджерів на випадкових клієнтів (ті самі місця). */
export async function rerollExcludedGiveawayWinners(monthKey, options = {}) {
  const key = String(monthKey || "").trim();
  const credit = Boolean(options.credit);
  const notify = Boolean(options.notify);

  const month = await monthsCol().findOne({ monthKey: key });
  if (!month) throw new Error("MONTH_NOT_FOUND");

  const excluded = await loadGiveawayExcludedTelegramIds();
  const current = await winnersCol().find({ monthKey: key }).sort({ place: 1 }).toArray();
  const hits = current.filter((row) =>
    excluded.has(String(row.telegramId || "").trim())
  );
  if (!hits.length) {
    return { replaced: [], skipped: true };
  }

  const blockedKeys = previousGiveawayMonthKeys(key, 2);
  const blockedRows = blockedKeys.length
    ? await winnersCol()
        .find({ monthKey: { $in: blockedKeys } })
        .project({ telegramId: 1 })
        .toArray()
    : [];
  const blockedUsers = new Set(
    blockedRows.map((row) => String(row.telegramId || "").trim()).filter(Boolean)
  );

  const entries = await entriesCol().find({ monthKey: key }).toArray();
  shuffleInPlace(entries);
  const settings = resolveGiveawaySettings(month);
  const replaced = [];

  for (const row of hits) {
    const place = Number(row.place || 0);
    const oldTg = String(row.telegramId || "").trim();
    const usedUsers = new Set(
      current
        .map((winner) => String(winner.telegramId || "").trim())
        .filter(Boolean)
    );

    await reverseGiveawayPrizeForUser(key, oldTg, row.amountZl);

    let picked = null;
    for (const entry of entries) {
      const tg = String(entry.telegramId || "").trim();
      if (!tg || usedUsers.has(tg) || excluded.has(tg) || blockedUsers.has(tg)) {
        continue;
      }
      picked = entry;
      break;
    }
    if (!picked) {
      throw new Error(`NO_REPLACEMENT_FOR_PLACE_${place}`);
    }

    const amountZl = prizeAmountForPlace(place, settings);
    await winnersCol().updateOne(
      { monthKey: key, place },
      {
        $set: {
          telegramId: String(picked.telegramId),
          orderId: String(picked.orderId || ""),
          entryId: String(picked._id),
          amountZl,
          creditedAt: null,
          notifiedAt: null,
        },
      }
    );

    usedUsers.add(String(picked.telegramId));
    const idx = current.findIndex((winner) => Number(winner.place) === place);
    if (idx >= 0) {
      current[idx] = {
        ...current[idx],
        telegramId: String(picked.telegramId),
        amountZl,
      };
    }

    if (credit) {
      const winnerRow = await winnersCol().findOne({ monthKey: key, place });
      await creditSingleGiveawayWinner(key, winnerRow);
    }
    if (notify) {
      const winnerRow = await winnersCol().findOne({ monthKey: key, place });
      await notifySingleGiveawayWinner(key, month, winnerRow, settings);
    }

    replaced.push({
      place,
      fromTelegramId: oldTg,
      toTelegramId: String(picked.telegramId),
    });
  }

  return { replaced, skipped: false };
}

async function creditSingleGiveawayWinner(monthKey, row) {
  if (!row || row.creditedAt) return;
  const tg = String(row.telegramId || "").trim();
  const amount = Number(row.amountZl || 0);
  if (!tg || !(amount > 0)) return;

  const user = await User.findOne({ telegramId: tg });
  if (!user) return;

  user.cashbackLedger = Array.isArray(user.cashbackLedger) ? user.cashbackLedger : [];
  user.cashbackLedger.push({
    source: "giveaway_prize",
    amountZl: amount,
    remainingZl: amount,
    earnedAt: new Date(),
    expiresAt: addDays(new Date(), 40),
    orderId: null,
    giveawayMonthKey: String(monthKey || "").trim(),
    giveawayPlace: Number(row.place || 0) || null,
    warnedAt: null,
    expiredAt: null,
  });
  user.markModified("cashbackLedger");
  recalcUserCashbackBalanceFromLedger(user);
  await user.save();
  await winnersCol().updateOne({ _id: row._id }, { $set: { creditedAt: new Date() } });
}

async function notifySingleGiveawayWinner(monthKey, month, row, settings) {
  if (!row || row.notifiedAt) return;
  const {
    getActiveUserBots,
    sendClientTelegramMessage,
    sendClientTelegramPhoto,
  } = await import("../telegram/clientBotDelivery.js");
  if (!getActiveUserBots().length) return;

  const tg = String(row.telegramId || "").trim();
  if (!tg) return;

  const user = await User.findOne({ telegramId: tg }).select({ language: 1 }).lean();
  const lang = String(user?.language || "ru").toLowerCase() === "pl" ? "pl" : "ru";
  const template =
    lang === "pl"
      ? settings.winnerMessagePl || GIVEAWAY_WINNER_MESSAGE_PL
      : settings.winnerMessageRu || GIVEAWAY_WINNER_MESSAGE_RU;
  const html = pushMarkdownToHtml(
    String(template).replaceAll("{amount}", String(row.amountZl ?? ""))
  );
  let { photoFileId, photoUrl } = resolveWinnerPhotoForLanguage(settings, lang);
  if (!photoFileId && !photoUrl) {
    photoUrl = getDefaultGiveawayWinnerBannerUrl(lang);
  }

  if (photoFileId || photoUrl) {
    const caption = html.length > 1000 ? html.slice(0, 1000) : html;
    await sendClientTelegramPhoto(
      tg,
      photoFileId || { url: photoUrl },
      { caption, parse_mode: "HTML" }
    );
    if (html.length > 1000) {
      await sendClientTelegramMessage(tg, html, { parse_mode: "HTML" });
    }
  } else {
    await sendClientTelegramMessage(tg, html, { parse_mode: "HTML" });
  }

  await winnersCol().updateOne({ _id: row._id }, { $set: { notifiedAt: new Date() } });
}

export async function runGiveawayDraw(monthKey, adminMeta = {}) {
  const month = await monthsCol().findOne({ monthKey });
  if (!month) throw new Error("MONTH_NOT_FOUND");
  if (month.status !== "open") throw new Error("ALREADY_DRAWN");

  await purgeExcludedFromGiveawayMonth(monthKey);
  const excluded = await loadGiveawayExcludedTelegramIds();

  const entries = await entriesCol().find({ monthKey }).toArray();
  if (!entries.length) throw new Error("NO_ENTRIES");

  const settings = resolveGiveawaySettings(month);
  const winnerLimit = Math.max(1, Number(settings.winnerCount || 1));

  // Переможці двох попередніх місяців не беруть участь у цьому відборі.
  const blockedKeys = previousGiveawayMonthKeys(monthKey, 2);
  const blockedRows = blockedKeys.length
    ? await winnersCol()
        .find({ monthKey: { $in: blockedKeys } })
        .project({ telegramId: 1 })
        .toArray()
    : [];
  const blockedUsers = new Set(
    blockedRows.map((row) => String(row.telegramId || "").trim()).filter(Boolean)
  );

  shuffleInPlace(entries);
  const picked = [];
  const usedUsers = new Set();

  for (const entry of entries) {
    const tg = String(entry.telegramId || "").trim();
    if (!tg || usedUsers.has(tg) || blockedUsers.has(tg) || excluded.has(tg)) {
      continue;
    }
    picked.push(entry);
    usedUsers.add(tg);
    if (picked.length >= winnerLimit) break;
  }

  if (picked.length < winnerLimit) throw new Error("NO_UNIQUE_WINNERS");

  const now = new Date();
  const winnerDocs = picked.map((entry, index) => ({
    monthKey,
    place: index + 1,
    telegramId: String(entry.telegramId),
    orderId: String(entry.orderId || ""),
    entryId: String(entry._id),
    amountZl: prizeAmountForPlace(index + 1, settings),
    createdAt: now,
    creditedAt: null,
    notifiedAt: null,
  }));

  await winnersCol().insertMany(winnerDocs);
  const revenueSnapshot = await computeGiveawayMonthRevenue(monthKey);
  await monthsCol().updateOne(
    { monthKey },
    {
      $set: {
        status: "drawn",
        drawnAt: now,
        updatedAt: now,
        drawnBy: String(adminMeta?.adminId || adminMeta?.username || "crm"),
        revenueSnapshot,
      },
    }
  );

  return getGiveawayAdminState(monthKey);
}

function addDays(dateLike, days) {
  const base = new Date(dateLike);
  base.setDate(base.getDate() + Number(days || 0));
  return base;
}

export async function creditGiveawayWinners(monthKey) {
  const month = await monthsCol().findOne({ monthKey });
  if (!month) throw new Error("MONTH_NOT_FOUND");
  if (
    month.status !== "drawn" &&
    month.status !== "credited"
  ) {
    throw new Error("DRAW_REQUIRED_FIRST");
  }

  const winners = await winnersCol().find({ monthKey }).sort({ place: 1 }).toArray();
  if (!winners.length) throw new Error("NO_WINNERS");

  let credited = 0;
  const now = new Date();

  for (const row of winners) {
    if (row.creditedAt) continue;

    const amount = Number(row.amountZl || 0);
    if (!(amount > 0)) continue;

    const user = await User.findOne({ telegramId: String(row.telegramId) });
    if (!user) continue;

    user.cashbackLedger = Array.isArray(user.cashbackLedger)
      ? user.cashbackLedger
      : [];

    user.cashbackLedger.push({
      source: "giveaway_prize",
      amountZl: amount,
      remainingZl: amount,
      earnedAt: now,
      expiresAt: addDays(now, 40),
      orderId: null,
      giveawayMonthKey: String(monthKey || "").trim(),
      giveawayPlace: Number(row.place || 0) || null,
      warnedAt: null,
      expiredAt: null,
    });

    user.markModified("cashbackLedger");
    recalcUserCashbackBalanceFromLedger(user);
    await user.save();

    await winnersCol().updateOne({ _id: row._id }, { $set: { creditedAt: now } });
    credited += 1;
  }

  await monthsCol().updateOne(
    { monthKey },
    { $set: { status: "credited", creditedAt: now, updatedAt: now } }
  );

  return { credited, total: winners.length };
}

export async function notifyGiveawayWinners(monthKey) {
  const {
    getActiveUserBots,
    sendClientTelegramMessage,
    sendClientTelegramPhoto,
  } = await import("../telegram/clientBotDelivery.js");
  if (!getActiveUserBots().length) throw new Error("BOT_UNAVAILABLE");

  const month = await monthsCol().findOne({ monthKey });
  if (!month) throw new Error("MONTH_NOT_FOUND");
  if (
    month.status !== "credited" &&
    month.status !== "notified"
  ) {
    throw new Error("CREDIT_REQUIRED_FIRST");
  }

  const settings = resolveGiveawaySettings(month);
  const winners = await winnersCol().find({ monthKey }).sort({ place: 1 }).toArray();
  const users = await User.find({
    telegramId: { $in: winners.map((w) => String(w.telegramId)) },
  })
    .select({ telegramId: 1, language: 1 })
    .lean();
  const langMap = new Map(users.map((u) => [String(u.telegramId), u.language]));

  let sent = 0;
  let failed = 0;
  const deliveryLog = [];
  const now = new Date();

  for (const row of winners) {
    if (row.notifiedAt) continue;
    const tg = String(row.telegramId || "").trim();
    if (!tg) continue;

    const lang =
      String(langMap.get(tg) || "ru").toLowerCase() === "pl" ? "pl" : "ru";
    const template =
      lang === "pl"
        ? settings.winnerMessagePl || GIVEAWAY_WINNER_MESSAGE_PL
        : settings.winnerMessageRu || GIVEAWAY_WINNER_MESSAGE_RU;

    const html = pushMarkdownToHtml(
      String(template).replaceAll("{amount}", String(row.amountZl ?? ""))
    );
    let { photoFileId, photoUrl } = resolveWinnerPhotoForLanguage(
      settings,
      lang
    );
    if (!photoFileId && !photoUrl) {
      photoUrl = getDefaultGiveawayWinnerBannerUrl(lang);
    }

    try {
      if (photoFileId || photoUrl) {
        const caption = html.length > 1000 ? html.slice(0, 1000) : html;
        await sendClientTelegramPhoto(
          tg,
          photoFileId || { url: photoUrl },
          { caption, parse_mode: "HTML" }
        );
        if (html.length > 1000) {
          await sendClientTelegramMessage(tg, html, { parse_mode: "HTML" });
        }
      } else {
        await sendClientTelegramMessage(tg, html, { parse_mode: "HTML" });
      }
      await winnersCol().updateOne(
        { _id: row._id },
        { $set: { notifiedAt: now } }
      );
      deliveryLog.push({
        telegramId: tg,
        username: "",
        botUsername: "",
        ok: true,
        error: "",
        at: new Date(),
      });
      sent += 1;
    } catch (error) {
      failed += 1;
      deliveryLog.push({
        telegramId: tg,
        username: "",
        botUsername: "",
        ok: false,
        error: String(error?.message || error || "SEND_FAILED").slice(0, 300),
        at: new Date(),
      });
      console.error("[GIVEAWAY][NOTIFY]", tg, error?.message || error);
    }
  }

  if (sent + failed > 0) {
    try {
      const { default: BroadcastCampaign } = await import(
        "../../models/BroadcastCampaign.js"
      );
      const created = await BroadcastCampaign.create({
        name: `Розыгрыш · ${monthKey}`,
        source: "giveaway",
        audience: "customers",
        message: {
          text: String(settings.winnerMessageRu || "").trim(),
          textRu: String(settings.winnerMessageRu || "").trim(),
          textPl: String(settings.winnerMessagePl || "").trim(),
          photoUrl: String(settings.winnerPhotoUrl || "").trim(),
          photoFileId: String(settings.winnerPhotoFileId || "").trim(),
          photoUrlRu: String(settings.winnerPhotoUrlRu || "").trim(),
          photoUrlPl: String(settings.winnerPhotoUrlPl || "").trim(),
          photoFileIdRu: String(settings.winnerPhotoFileIdRu || "").trim(),
          photoFileIdPl: String(settings.winnerPhotoFileIdPl || "").trim(),
        },
        status: sent > 0 ? "completed" : "failed",
        recipients: sent + failed,
        processed: sent + failed,
        sent,
        failed,
        recipientTelegramIds: deliveryLog.map((row) => row.telegramId),
        sentTelegramIds: deliveryLog.filter((row) => row.ok).map((row) => row.telegramId),
        deliveryLog,
        startedAt: now,
        finishedAt: new Date(),
        relayViaAccounts: true,
      });
      const { relayCampaignViaAccounts } = await import(
        "../crm/relayPushViaAccounts.js"
      );
      const relay = await relayCampaignViaAccounts(String(created._id));
      if (!relay?.ok) {
        await BroadcastCampaign.updateOne(
          { _id: created._id },
          {
            $set: {
              relayViaAccounts: true,
              accountStatus: "failed",
              accountError: String(relay?.error || "RELAY_FAILED").slice(0, 240),
            },
          }
        );
      }
    } catch (error) {
      console.error("[GIVEAWAY][HISTORY]", error?.message || error);
    }
  }

  await monthsCol().updateOne(
    { monthKey },
    { $set: { status: "notified", notifiedAt: now, updatedAt: now } }
  );

  return { sent, total: winners.length };
}

export async function listGiveawayMonths(limit = 12) {
  return monthsCol().find({}).sort({ monthKey: -1 }).limit(limit).toArray();
}

export async function listGiveawayMonthsSummary(limit = 24) {
  const rows = await monthsCol()
    .find({})
    .sort({ monthKey: -1 })
    .limit(limit)
    .toArray();

  return Promise.all(
    rows.map(async (month) => {
      const key = month.monthKey;
      const winnersCount = await winnersCol().countDocuments({ monthKey: key });
      const revenue =
        month.revenueSnapshot && month.status && month.status !== "open"
          ? month.revenueSnapshot
          : await computeGiveawayMonthRevenue(key);

      let impactSummary = null;
      if (month.drawnAt) {
        try {
          const winners = await listWinners(key);
          const impact = await resolveGiveawayImpact(month, winners);
          if (impact?.summary) {
            impactSummary = {
              preliminary: Boolean(impact.preliminary),
              final: Boolean(impact.final),
              windowDays: impact.windowDays,
              headline: impact.summary.headline,
              revenueDeltaPct: impact.summary.comparable?.revenueDeltaPct ?? null,
              revenueGrewCount: impact.summary.comparable?.revenueGrewCount ?? 0,
              comparableCount: impact.summary.comparable?.count ?? 0,
              repeatOrderPct: impact.summary.allWinners?.repeatOrderPct ?? 0,
              prizeUsedPct: impact.summary.allWinners?.prizeUsedPct ?? 0,
              prizeRemainingZl: impact.summary.allWinners?.prizeRemainingZl ?? 0,
            };
          }
        } catch (error) {
          console.error("giveaway impact summary", key, error);
        }
      }

      return {
        monthKey: key,
        status: month.status || "open",
        drawnAt: month.drawnAt || null,
        creditedAt: month.creditedAt || null,
        notifiedAt: month.notifiedAt || null,
        participantsCount: await countParticipants(key),
        entriesCount: await countEntries(key),
        winnersCount,
        ordersCount: revenue.ordersCount,
        netEarnedZl: revenue.netEarnedZl,
        impactSummary,
      };
    })
  );
}

/**
 * Скидає результати місяця: переможці, статуси, snapshot виручки.
 * Якщо призи вже нараховано — прибирає ledger `giveaway_prize` за цим monthKey і перераховує баланс.
 * Учасників і entries не чіпає.
 */
async function reverseGiveawayPrizeLedgerForMonth(key) {
  const winners = await winnersCol().find({ monthKey: key }).toArray();
  const creditedWinners = winners.filter((row) => row.creditedAt);
  const creditedTelegramIds = [
    ...new Set(
      creditedWinners
        .map((row) => String(row.telegramId || "").trim())
        .filter(Boolean)
    ),
  ];
  const amountByTg = new Map(
    creditedWinners.map((row) => [
      String(row.telegramId || "").trim(),
      Number(row.amountZl || 0),
    ])
  );

  let ledgerRemoved = 0;
  for (const tg of creditedTelegramIds) {
    const user = await User.findOne({ telegramId: tg });
    if (!user) continue;
    const before = Array.isArray(user.cashbackLedger) ? user.cashbackLedger.length : 0;
    const wantAmt = amountByTg.get(tg);
    user.cashbackLedger = (user.cashbackLedger || []).filter((entry) => {
      if (String(entry?.source || "") !== "giveaway_prize") return true;
      const entryKey = String(entry?.giveawayMonthKey || "").trim();
      if (entryKey === key) return false; // drop exact month match
      // Legacy rows without monthKey: drop if amount matches this winner's prize.
      if (!entryKey && Math.abs(Number(entry?.amountZl || 0) - Number(wantAmt || 0)) < 0.02) {
        return false;
      }
      return true;
    });
    ledgerRemoved += Math.max(0, before - user.cashbackLedger.length);
    user.markModified?.("cashbackLedger");
    recalcUserCashbackBalanceFromLedger(user);
    await user.save();
  }

  return { ledgerRemoved, winnersCount: winners.length };
}

export async function resetGiveawayMonthResults(monthKey) {
  const key = String(monthKey || getActiveGiveawayMonthKey()).trim();
  if (!key) throw new Error("INVALID_MONTH_KEY");

  await ensureGiveawayMonth(key);
  const { ledgerRemoved } = await reverseGiveawayPrizeLedgerForMonth(key);

  const winnersDeleted = await winnersCol().deleteMany({ monthKey: key });
  const now = new Date();
  await monthsCol().updateOne(
    { monthKey: key },
    {
      $set: {
        status: "open",
        drawnAt: null,
        creditedAt: null,
        notifiedAt: null,
        drawnBy: null,
        updatedAt: now,
      },
      $unset: { revenueSnapshot: "", impactSnapshot: "" },
    }
  );

  return {
    monthKey: key,
    winnersRemoved: winnersDeleted.deletedCount || 0,
    cashbackLedgerRemoved: ledgerRemoved,
    participantsCount: await countParticipants(key),
    entriesCount: await countEntries(key),
  };
}

/**
 * Повністю очищає розіграш місяця: учасники, записи, переможці, старт і результати.
 * Налаштування призів і текст переможцям зберігаються.
 */
export async function clearGiveawayMonth(monthKey, { startAfter = false } = {}) {
  const key = String(monthKey || getActiveGiveawayMonthKey()).trim();
  if (!key) throw new Error("INVALID_MONTH_KEY");

  await ensureGiveawayMonth(key);
  const { ledgerRemoved } = await reverseGiveawayPrizeLedgerForMonth(key);

  const participantsDeleted = await participantsCol().deleteMany({ monthKey: key });
  const entriesDeleted = await entriesCol().deleteMany({ monthKey: key });
  const winnersDeleted = await winnersCol().deleteMany({ monthKey: key });

  const now = new Date();
  await monthsCol().updateOne(
    { monthKey: key },
    {
      $set: {
        status: "open",
        drawnAt: null,
        creditedAt: null,
        notifiedAt: null,
        drawnBy: null,
        updatedAt: now,
        startedAt: null,
      },
      $unset: { revenueSnapshot: "", impactSnapshot: "" },
    }
  );

  if (startAfter) {
    await startGiveawayMonth(key);
  }

  return {
    monthKey: key,
    participantsRemoved: participantsDeleted.deletedCount || 0,
    entriesRemoved: entriesDeleted.deletedCount || 0,
    winnersRemoved: winnersDeleted.deletedCount || 0,
    cashbackLedgerRemoved: ledgerRemoved,
    startedAfterClear: Boolean(startAfter),
  };
}

/**
 * Тестові учасники без реальних замовлень (orderId synthetic, isTestEntry).
 * Лише для CRM / scripts, поки month.status === "open".
 */
export async function seedGiveawayTestParticipants(
  monthKey,
  telegramIds,
  { entriesPerUser = 1 } = {}
) {
  const key = String(monthKey || getActiveGiveawayMonthKey()).trim();
  if (!key) throw new Error("INVALID_MONTH_KEY");

  const ids = [
    ...new Set(
      (Array.isArray(telegramIds) ? telegramIds : [telegramIds])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    ),
  ];
  if (!ids.length) throw new Error("TELEGRAM_IDS_REQUIRED");

  const month = await ensureGiveawayMonth(key);
  if (String(month.status || "") !== "open") {
    throw new Error("GIVEAWAY_NOT_OPEN");
  }

  const perUser = Math.min(10, Math.max(1, Number(entriesPerUser) || 1));
  const now = new Date();
  const users = [];

  for (const tg of ids) {
    let participantAdded = false;
    try {
      await participantsCol().insertOne({
        monthKey: key,
        telegramId: tg,
        joinedAt: now,
        testSeed: true,
      });
      participantAdded = true;
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }

    let entriesAdded = 0;
    for (let i = 0; i < perUser; i += 1) {
      const orderId = `giveaway-test:${key}:${tg}:${i + 1}`;
      try {
        await entriesCol().insertOne({
          monthKey: key,
          telegramId: tg,
          orderId,
          createdAt: now,
          isTestEntry: true,
        });
        entriesAdded += 1;
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
    }

    users.push({
      telegramId: tg,
      participantAdded,
      entriesAdded,
      entriesTotal: await countUserEntries(key, tg),
    });
  }

  return {
    monthKey: key,
    participantsCount: await countParticipants(key),
    entriesCount: await countEntries(key),
    users,
  };
}
