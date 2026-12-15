import Order from "../../models/Order.js";
import User from "../../models/User.js";
import { getCompletedOrderMatch } from "../crm/sales.js";
import { breakdownGiveawayOrderEconomics } from "./economics.js";
import {
  GIVEAWAY_IMPACT_WINDOW_DAYS,
  previousGiveawayMonthKeys,
} from "./schedule.js";

const MS_DAY = 24 * 60 * 60 * 1000;

function round2(n) {
  return Number(Number(n || 0).toFixed(2));
}

function pctChange(before, after) {
  const b = Number(before || 0);
  const a = Number(after || 0);
  if (b === 0) {
    if (a === 0) return 0;
    return 100;
  }
  return round2(((a - b) / b) * 100);
}

function saleAt(order) {
  const raw = order?.completedAt || order?.shippedAt || null;
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? date : null;
}

function emptyWindowStats() {
  return {
    ordersCount: 0,
    netEarnedZl: 0,
    avgCheckZl: 0,
  };
}

function summarizeOrders(orders) {
  let ordersCount = 0;
  let netEarnedZl = 0;
  for (const order of orders || []) {
    const econ = breakdownGiveawayOrderEconomics(order);
    ordersCount += 1;
    netEarnedZl += econ.netEarnedZl;
  }
  return {
    ordersCount,
    netEarnedZl: round2(netEarnedZl),
    avgCheckZl: ordersCount ? round2(netEarnedZl / ordersCount) : 0,
  };
}

/**
 * Find the prize ledger row for a giveaway month.
 * Legacy credits (Nov 2026 and earlier) often have empty/missing
 * `giveawayMonthKey` even though source is `giveaway_prize` — match those too.
 */
export function findGiveawayPrizeLedgerRow(user, monthKey, fallbackAmount) {
  const ledger = Array.isArray(user?.cashbackLedger) ? user.cashbackLedger : [];
  const key = String(monthKey || "").trim();
  const prizes = ledger.filter(
    (entry) => String(entry?.source || "") === "giveaway_prize"
  );
  if (!prizes.length) return null;

  const exact = prizes.find(
    (entry) => String(entry?.giveawayMonthKey || "").trim() === key
  );
  if (exact) return exact;

  // Legacy rows: key missing or "" — never written / stripped by old schema.
  const legacy = prizes.filter(
    (entry) => !String(entry?.giveawayMonthKey || "").trim()
  );
  if (!legacy.length) return null;

  const wantAmt = Number(fallbackAmount);
  if (Number.isFinite(wantAmt) && wantAmt > 0) {
    const byAmount = legacy.filter(
      (entry) => Math.abs(Number(entry?.amountZl || 0) - wantAmt) < 0.02
    );
    if (byAmount.length === 1) return byAmount[0];
    if (byAmount.length > 1) {
      return [...byAmount].sort(
        (a, b) =>
          new Date(b?.earnedAt || 0).getTime() -
          new Date(a?.earnedAt || 0).getTime()
      )[0];
    }
  }

  if (legacy.length === 1) return legacy[0];
  return [...legacy].sort(
    (a, b) =>
      new Date(b?.earnedAt || 0).getTime() - new Date(a?.earnedAt || 0).getTime()
  )[0];
}

export function prizeFromLedger(user, monthKey, fallbackAmount) {
  const row = findGiveawayPrizeLedgerRow(user, monthKey, fallbackAmount);
  const creditedZl = round2(Number(row?.amountZl ?? fallbackAmount ?? 0));

  if (!row) {
    // No ledger row at all — do not pretend the prize is still sitting unused.
    // Credited amount may still come from the winners collection fallback.
    return {
      creditedZl,
      spentZl: 0,
      spentPct: 0,
      remainingZl: 0,
      remainingPct: 0,
      burnedZl: 0,
      creditedAt: null,
      expiresAt: null,
      missingLedger: true,
    };
  }

  const amountZl = round2(Number(row.amountZl || creditedZl || 0));
  const burnedZl = row?.expiredAt
    ? round2(
        Math.max(0, Number(row.expiredAmountZl ?? row.amountZl ?? amountZl ?? 0))
      )
    : 0;

  let remainingLive = row.remainingZl;
  if (remainingLive == null || remainingLive === "") {
    remainingLive = Math.max(0, amountZl - burnedZl);
  } else {
    remainingLive = Math.max(0, Number(remainingLive));
  }

  const remainingZl = row?.expiredAt ? 0 : round2(remainingLive);
  // Списано в оплату = нараховано − живий залишок − згоріле.
  const spentZl = round2(Math.max(0, amountZl - remainingZl - burnedZl));
  const spentPct = amountZl > 0 ? round2((spentZl / amountZl) * 100) : 0;
  const remainingPct =
    amountZl > 0 ? round2((remainingZl / amountZl) * 100) : 0;
  const base = {
    creditedZl: amountZl,
    spentZl,
    spentPct,
    remainingZl,
    remainingPct,
    burnedZl,
    creditedAt: row?.earnedAt || null,
    expiresAt: row?.expiresAt || null,
  };

  // Правка №1: якщо nested remainingZl не зберігся (до markModified),
  // cashbackBalance вже нижчий за суму remaining у ledger — відновлюємо списання.
  return reconcileStalePrizeSpendFromBalance(user, row, base);
}

/**
 * Detect stale nested remainingZl (balance already reduced, lot still "full").
 * Attribute the gap to the prize lot first so CRM prize stats match reality.
 */
export function reconcileStalePrizeSpendFromBalance(user, prizeRow, prizeStats) {
  if (!prizeStats || prizeStats.missingLedger || !prizeRow) return prizeStats;
  if (Number(prizeStats.spentZl || 0) > 0.009) return prizeStats;
  if (Number(prizeStats.remainingZl || 0) < 0.01) return prizeStats;

  const ledger = Array.isArray(user?.cashbackLedger) ? user.cashbackLedger : [];
  const active = ledger.filter(
    (r) => !r?.expiredAt && Number(r?.remainingZl || 0) > 0
  );
  const sumRem = round2(
    active.reduce((s, r) => s + Number(r?.remainingZl || 0), 0)
  );
  const balance = round2(Number(user?.cashbackBalance || 0));
  const gap = round2(sumRem - balance);
  if (gap < 0.01) return prizeStats;

  const adjust = round2(
    Math.min(
      Number(prizeStats.remainingZl || 0),
      Number(prizeStats.creditedZl || 0),
      gap
    )
  );
  if (adjust < 0.01) return prizeStats;

  const amountZl = Number(prizeStats.creditedZl || 0);
  const spentZl = round2(Number(prizeStats.spentZl || 0) + adjust);
  const remainingZl = round2(Math.max(0, Number(prizeStats.remainingZl || 0) - adjust));
  return {
    ...prizeStats,
    spentZl,
    remainingZl,
    spentPct: amountZl > 0 ? round2((spentZl / amountZl) * 100) : 0,
    remainingPct: amountZl > 0 ? round2((remainingZl / amountZl) * 100) : 0,
    reconciledFromBalance: true,
  };
}

/**
 * Замовлення переможця в інтервалі [from, to).
 * Лише completed / shipped без cancel/return; netto після кешбеку.
 */
function isClosedImpactOrder(order) {
  const status = String(order?.status || "").trim().toLowerCase();
  return ["canceled", "annulled", "returned", "refunded"].includes(status);
}

async function loadWinnerOrdersInRange(telegramIds, from, to) {
  const ids = [...new Set((telegramIds || []).map((id) => String(id || "").trim()).filter(Boolean))];
  if (!ids.length || !from || !to) return new Map();

  const completed = getCompletedOrderMatch();
  const padMs = 3 * MS_DAY;
  const fromPad = new Date(from.getTime() - padMs);
  const toPad = new Date(to.getTime() + padMs);
  const orders = await Order.find({
    userTelegramId: { $in: ids },
    $and: [
      {
        $or: [
          ...(completed.$or || []),
          {
            deliveryType: "pickup",
            status: "done",
            completedAt: { $type: "date" },
          },
          {
            deliveryType: "delivery",
            deliveryMethod: "courier",
            status: "done",
            completedAt: { $type: "date" },
          },
          {
            deliveryType: "delivery",
            deliveryMethod: "dpd",
            status: { $in: ["shipped", "completed", "done"] },
            $or: [
              { shippedAt: { $type: "date" } },
              { completedAt: { $type: "date" } },
            ],
          },
        ],
      },
      {
        $or: [
          { completedAt: { $gte: fromPad, $lt: toPad } },
          { shippedAt: { $gte: fromPad, $lt: toPad } },
        ],
      },
    ],
  })
    .select({
      userTelegramId: 1,
      totalZl: 1,
      payment: 1,
      status: 1,
      completedAt: 1,
      shippedAt: 1,
      deliveryType: 1,
      deliveryMethod: 1,
    })
    .lean();

  const byUser = new Map(ids.map((id) => [id, []]));
  for (const order of orders) {
    if (isClosedImpactOrder(order)) continue;
    const at = saleAt(order);
    if (!at) continue;
    if (at.getTime() < from.getTime() || at.getTime() >= to.getTime()) continue;
    const tg = String(order.userTelegramId || "").trim();
    if (!byUser.has(tg)) byUser.set(tg, []);
    byUser.get(tg).push(order);
  }
  return byUser;
}

/**
 * Однаковий відрізок до і після drawnAt, не довший за 60 днів.
 * Поки 60 днів не минули — preliminary; після — вікно фіксується на 60/60.
 */
export function buildWindows(drawnAt, now = new Date()) {
  const anchor = new Date(drawnAt);
  const maxDays = GIVEAWAY_IMPACT_WINDOW_DAYS;
  const maxMs = maxDays * MS_DAY;
  const elapsedMs = Math.max(0, now.getTime() - anchor.getTime());
  const spanMs = Math.min(maxMs, elapsedMs);
  const final = elapsedMs >= maxMs;
  const days = Number((spanMs / MS_DAY).toFixed(2));
  const beforeTo = anchor;
  const beforeFrom = new Date(anchor.getTime() - spanMs);
  const afterFrom = anchor;
  const afterTo = new Date(anchor.getTime() + spanMs);
  return {
    days,
    maxDays,
    final,
    preliminary: !final,
    beforeFrom,
    beforeTo,
    afterFrom,
    afterTo,
    cohortBeforeFrom: new Date(anchor.getTime() - maxMs),
  };
}

function ordersInside(orders, from, to) {
  return (orders || []).filter((order) => {
    const at = saleAt(order);
    if (!at) return false;
    return at.getTime() >= from.getTime() && at.getTime() < to.getTime();
  });
}

/**
 * Повний звіт впливу для місяця розіграшу.
 * Після 60 днів — фіксуємо в month.impactSnapshot (викликає caller).
 */
export async function computeGiveawayWinnerImpact({
  monthKey,
  winners,
  drawnAt,
  now = new Date(),
}) {
  const key = String(monthKey || "").trim();
  const anchor = drawnAt ? new Date(drawnAt) : null;
  if (!key || !anchor || !Number.isFinite(anchor.getTime())) {
    return null;
  }

  const windows = buildWindows(anchor, now);
  const winnerRows = Array.isArray(winners) ? winners : [];
  const telegramIds = winnerRows.map((row) => String(row.telegramId || "").trim()).filter(Boolean);

  const [ordersBeforeMap, ordersAfterMap, users] = await Promise.all([
    loadWinnerOrdersInRange(telegramIds, windows.cohortBeforeFrom, windows.beforeTo),
    loadWinnerOrdersInRange(telegramIds, windows.afterFrom, windows.afterTo),
    telegramIds.length
      ? User.find({ telegramId: { $in: telegramIds } })
          .select({
            telegramId: 1,
            cashbackLedger: 1,
            cashbackBalance: 1,
            username: 1,
            firstName: 1,
            lastName: 1,
          })
          .lean()
      : Promise.resolve([]),
  ]);

  const userMap = new Map(users.map((u) => [String(u.telegramId), u]));

  const perWinner = winnerRows.map((row) => {
    const tg = String(row.telegramId || "").trim();
    const historyOrders = ordersBeforeMap.get(tg) || [];
    const cohortBefore = summarizeOrders(historyOrders);
    const before = summarizeOrders(
      ordersInside(historyOrders, windows.beforeFrom, windows.beforeTo)
    );
    const after = summarizeOrders(ordersAfterMap.get(tg) || []);
    const prize = prizeFromLedger(userMap.get(tg), key, row.amountZl);
    const shortHistory = cohortBefore.ordersCount < 2;
    return {
      telegramId: tg,
      place: Number(row.place || 0),
      username: row.username || userMap.get(tg)?.username || "",
      firstName: row.firstName || userMap.get(tg)?.firstName || "",
      lastName: row.lastName || userMap.get(tg)?.lastName || "",
      amountZl: Number(row.amountZl || 0),
      preDraw60: cohortBefore,
      before,
      after,
      prize,
      shortHistory,
      comparable: cohortBefore.ordersCount >= 2,
      revenueGrew: after.netEarnedZl > before.netEarnedZl,
      repeatOrder: after.ordersCount >= 1,
      prizeUsed: prize.spentZl > 0.009,
      deltaNetZl: round2(after.netEarnedZl - before.netEarnedZl),
      deltaOrders: after.ordersCount - before.ordersCount,
    };
  });

  const comparable = perWinner.filter((row) => row.comparable);
  const sumField = (rows, side, field) =>
    round2(rows.reduce((s, row) => s + Number(row?.[side]?.[field] || 0), 0));

  const comparableBeforeNet = sumField(comparable, "before", "netEarnedZl");
  const comparableAfterNet = sumField(comparable, "after", "netEarnedZl");
  const comparableBeforeOrders = comparable.reduce(
    (s, row) => s + Number(row.before.ordersCount || 0),
    0
  );
  const comparableAfterOrders = comparable.reduce(
    (s, row) => s + Number(row.after.ordersCount || 0),
    0
  );
  const revenueGrewCount = comparable.filter((row) => row.revenueGrew).length;

  const repeatOrderCount = perWinner.filter((row) => row.repeatOrder).length;
  const prizeUsedCount = perWinner.filter((row) => row.prizeUsed).length;
  const shortHistoryRows = perWinner.filter((row) => row.shortHistory);

  const headlineRevenuePct = pctChange(comparableBeforeNet, comparableAfterNet);
  const headlineOrdersPct = pctChange(comparableBeforeOrders, comparableAfterOrders);

  return {
    monthKey: key,
    drawnAt: anchor.toISOString(),
    computedAt: now.toISOString(),
    windowDays: windows.days,
    maxWindowDays: windows.maxDays,
    preliminary: windows.preliminary,
    final: windows.final,
    windows: {
      beforeFrom: windows.beforeFrom.toISOString(),
      beforeTo: windows.beforeTo.toISOString(),
      afterFrom: windows.afterFrom.toISOString(),
      afterTo: windows.afterTo.toISOString(),
    },
    winnersCount: perWinner.length,
    comparableCount: comparable.length,
    summary: {
      headline:
        comparable.length > 0
          ? `Касса ${
              headlineRevenuePct >= 0 ? "выросла" : "снизилась"
            } на ${Math.abs(headlineRevenuePct)}%. Рост у ${revenueGrewCount} из ${comparable.length} клиентов`
          : perWinner.length
            ? "Пока нет клиентов с ≥2 покупками до розыгрыша для сравнения кассы"
            : "Нет победителей",
      comparable: {
        count: comparable.length,
        revenueBeforeZl: comparableBeforeNet,
        revenueAfterZl: comparableAfterNet,
        revenueDeltaZl: round2(comparableAfterNet - comparableBeforeNet),
        revenueDeltaPct: headlineRevenuePct,
        ordersBefore: comparableBeforeOrders,
        ordersAfter: comparableAfterOrders,
        ordersDelta: comparableAfterOrders - comparableBeforeOrders,
        ordersDeltaPct: headlineOrdersPct,
        revenueGrewCount,
      },
      allWinners: {
        count: perWinner.length,
        repeatOrderCount,
        repeatOrderPct: perWinner.length
          ? round2((repeatOrderCount / perWinner.length) * 100)
          : 0,
        prizeUsedCount,
        prizeUsedPct: perWinner.length
          ? round2((prizeUsedCount / perWinner.length) * 100)
          : 0,
        prizeCreditedZl: round2(
          perWinner.reduce((s, row) => s + Number(row.prize.creditedZl || 0), 0)
        ),
        prizeSpentZl: round2(
          perWinner.reduce((s, row) => s + Number(row.prize.spentZl || 0), 0)
        ),
        prizeRemainingZl: round2(
          perWinner.reduce((s, row) => s + Number(row.prize.remainingZl || 0), 0)
        ),
      },
      shortHistory: {
        count: shortHistoryRows.length,
        ordersAfter: shortHistoryRows.reduce(
          (s, row) => s + Number(row.after.ordersCount || 0),
          0
        ),
        paidAfterZl: round2(
          shortHistoryRows.reduce(
            (s, row) => s + Number(row.after.netEarnedZl || 0),
            0
          )
        ),
      },
    },
    winners: perWinner,
  };
}

/**
 * Правка №1: у final impactSnapshot віконні метрики фіксуємо,
 * але prize spent/remaining оновлюємо з живого ledger (stale nested remaining).
 */
export async function refreshFrozenImpactPrizeStats(snapshot, winners, monthKey) {
  if (!snapshot || typeof snapshot !== "object") return snapshot;

  const key = String(monthKey || snapshot.monthKey || "").trim();
  const winnerRows = Array.isArray(winners) ? winners : [];
  const snapshotWinners = Array.isArray(snapshot.winners) ? snapshot.winners : [];
  const telegramIds = [
    ...new Set(
      [
        ...winnerRows.map((row) => String(row.telegramId || "").trim()),
        ...snapshotWinners.map((row) => String(row.telegramId || "").trim()),
      ].filter(Boolean)
    ),
  ];

  const users = telegramIds.length
    ? await User.find({ telegramId: { $in: telegramIds } })
        .select({ telegramId: 1, cashbackLedger: 1, cashbackBalance: 1 })
        .lean()
    : [];
  const userMap = new Map(users.map((u) => [String(u.telegramId), u]));
  const amountByTg = new Map(
    winnerRows.map((row) => [
      String(row.telegramId || "").trim(),
      Number(row.amountZl || 0),
    ])
  );

  const refreshedWinners = snapshotWinners.map((row) => {
    const tg = String(row.telegramId || "").trim();
    const fallbackAmount = amountByTg.has(tg)
      ? amountByTg.get(tg)
      : Number(row.amountZl || row.prize?.creditedZl || 0);
    const prize = prizeFromLedger(userMap.get(tg), key, fallbackAmount);
    return {
      ...row,
      prize,
      prizeUsed: prize.spentZl > 0.009,
    };
  });

  const prizeUsedCount = refreshedWinners.filter((row) => row.prizeUsed).length;
  const all = snapshot.summary?.allWinners || {};
  const summary = {
    ...snapshot.summary,
    allWinners: {
      ...all,
      count: refreshedWinners.length || all.count || 0,
      prizeUsedCount,
      prizeUsedPct: refreshedWinners.length
        ? round2((prizeUsedCount / refreshedWinners.length) * 100)
        : 0,
      prizeCreditedZl: round2(
        refreshedWinners.reduce((s, row) => s + Number(row.prize.creditedZl || 0), 0)
      ),
      prizeSpentZl: round2(
        refreshedWinners.reduce((s, row) => s + Number(row.prize.spentZl || 0), 0)
      ),
      prizeRemainingZl: round2(
        refreshedWinners.reduce((s, row) => s + Number(row.prize.remainingZl || 0), 0)
      ),
    },
  };

  return {
    ...snapshot,
    summary,
    winners: refreshedWinners,
    prizeStatsRefreshedAt: new Date().toISOString(),
  };
}

export { emptyWindowStats, previousGiveawayMonthKeys, pctChange };
