import Order from "../../models/Order.js";
import {
  isGoogleSheetsEnabled,
  isOrderReportSyncDisabledForPointKey,
  resolveSpreadsheetIdForPointKey,
} from "./config.js";
import {
  applyDayBlockTotalsDelta,
  applyMonthItogoDelta,
  applyReportBrakDelta,
  applyReportModelDelta,
  reportTabTitleForDayKey,
} from "./dailyReportGrid.js";
import {
  orderQualifiesForAssortmentGoogleSync,
  resolveOrderPointKey,
} from "./orderSync.js";
import { getOrderSheetsDiscountTotalZl } from "../server/helpers/chunk08.js";
import { getOrderStatsDayKey } from "../server/helpers/orderStatsDay.js";
import {
  getStatsSheetGiftQty,
  getStatsSheetPaidQty,
  getStatsSheetReportModelKey,
  getStatsSheetTierQty,
  listStatsSheetReportSlices,
} from "../server/helpers/chunk09.js";

async function waitForReportSyncIdle(orderId, timeoutMs = 25000) {
  const started = Date.now();
  let fresh = null;

  while (Date.now() - started < timeoutMs) {
    fresh = await Order.findById(orderId).lean();
    if (!fresh) return null;
    if (!fresh?.googleSheetSync?.reportSyncInProgress) return fresh;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  return Order.findById(orderId).lean();
}

function tierKeyFromTierQty(qty) {
  const n = Math.max(0, Number(qty || 0));
  if (n >= 5) return "tier5";
  if (n >= 3) return "tier34";
  if (n >= 2) return "tier2";
  return "tier1";
}

async function syncOrderReportItems(order, { direction, dryRun = false }) {
  const pointKey = await resolveOrderPointKey(order);

  if (
    direction === "apply" &&
    isOrderReportSyncDisabledForPointKey(pointKey)
  ) {
    return {
      ok: true,
      skipped: true,
      reason: "ORDER_REPORT_SYNC_DISABLED",
      pointKey,
    };
  }

  const spreadsheetId = resolveSpreadsheetIdForPointKey(pointKey);

  if (!spreadsheetId) {
    return { ok: false, reason: "NO_SPREADSHEET_FOR_POINT", pointKey };
  }

  const dayKey = getOrderStatsDayKey(order);
  if (!dayKey) {
    return { ok: false, reason: "NO_STATS_DAY", pointKey };
  }

  const tabTitle = reportTabTitleForDayKey(dayKey);
  const sign = direction === "reverse" ? -1 : 1;
  const tierDeltas = { tier1: 0, tier2: 0, tier34: 0, tier5: 0 };
  const results = [];

  for (const item of order?.items || []) {
    for (const row of listStatsSheetReportSlices(order, item)) {
    const reportModelLabel = getStatsSheetReportModelKey(row);
    if (!reportModelLabel) continue;

    // Покупки = лише оплачені шт.; подарунки 0 zł → колонка БРАК.
    const soldQty = getStatsSheetPaidQty(row);
    const giftQty = getStatsSheetGiftQty(row);
    if (soldQty <= 0 && giftQty <= 0) continue;

    const tierKey = tierKeyFromTierQty(getStatsSheetTierQty(order, row));
    if (soldQty > 0) {
      tierDeltas[tierKey] = Number(tierDeltas[tierKey] || 0) + soldQty;
    }

    let modelResult = { ok: true, skipped: true, reason: "NO_PAID_QTY" };
    if (soldQty > 0) {
      modelResult = await applyReportModelDelta({
        spreadsheetId,
        tabTitle,
        dayKey,
        reportModelLabel,
        soldQty: sign * soldQty,
        tierKey,
        dryRun,
      });
    }

    let brakResult = { ok: true, skipped: true, reason: "NO_BRAK_QTY" };
    if (giftQty > 0) {
      brakResult = await applyReportBrakDelta({
        spreadsheetId,
        tabTitle,
        dayKey,
        reportModelLabel,
        brakQty: sign * giftQty,
        dryRun,
      });
    }

    results.push({
      reportModelLabel,
      soldQty,
      giftQty,
      tierKey,
      modelResult,
      brakResult,
    });

    if (!modelResult?.ok) {
      return {
        ok: false,
        pointKey,
        dayKey,
        tabTitle,
        results,
        failed: modelResult,
      };
    }
    if (!brakResult?.ok) {
      return {
        ok: false,
        pointKey,
        dayKey,
        tabTitle,
        results,
        failed: brakResult,
      };
    }
    }
  }

  const discountsDeltaZl = sign * Number(getOrderSheetsDiscountTotalZl(order) || 0);
  const scaledTierDeltas = {};
  let soldUnitsDelta = 0;
  for (const [key, value] of Object.entries(tierDeltas)) {
    const n = sign * Number(value || 0);
    scaledTierDeltas[key] = n;
    soldUnitsDelta += Number(value || 0);
  }
  soldUnitsDelta = sign * soldUnitsDelta;

  const hasTierMovement = Object.values(scaledTierDeltas).some((v) => v !== 0);
  const hasDiscounts = discountsDeltaZl !== 0;
  const hasSoldUnits = soldUnitsDelta !== 0;

  let dayKassa = { ok: true, skipped: true };
  let monthItogo = { ok: true, skipped: true };

  if (hasTierMovement || hasDiscounts || hasSoldUnits) {
    dayKassa = await applyDayBlockTotalsDelta({
      spreadsheetId,
      tabTitle,
      dayKey,
      discountsDeltaZl,
      soldUnitsDelta,
      tierDeltas: scaledTierDeltas,
      dryRun,
    });

    monthItogo = await applyMonthItogoDelta({
      spreadsheetId,
      tabTitle,
      dayKey,
      discountsDeltaZl,
      soldUnitsDelta,
      tierDeltas: scaledTierDeltas,
      dryRun,
    });
  }

  const failed = [dayKassa, monthItogo].filter((r) => r?.ok === false);
  if (failed.length) {
    return {
      ok: false,
      pointKey,
      dayKey,
      tabTitle,
      results,
      dayKassa,
      monthItogo,
      failed,
    };
  }

  if (!results.length && !hasTierMovement && !hasDiscounts) {
    return { ok: false, reason: "NO_REPORTABLE_ITEMS", pointKey, dayKey };
  }

  return {
    ok: true,
    pointKey,
    spreadsheetId,
    dayKey,
    tabTitle,
    results,
    dayKassa,
    monthItogo,
  };
}

export async function applyOrderReportToGoogleSheets(order, options = {}) {
  if (!isGoogleSheetsEnabled() || !order) {
    return { ok: false, reason: "DISABLED" };
  }

  const pointKey = await resolveOrderPointKey(order);
  if (
    !options?.force &&
    isOrderReportSyncDisabledForPointKey(pointKey)
  ) {
    return {
      ok: true,
      skipped: true,
      reason: "ORDER_REPORT_SYNC_DISABLED",
      pointKey,
    };
  }

  if (!options?.dryRun && order?._id) {
    const idle = await waitForReportSyncIdle(order._id);
    if (idle) order = idle;
    if (order?.googleSheetSync?.reportSyncInProgress && !options?.force) {
      return { ok: false, reason: "REPORT_SYNC_IN_PROGRESS" };
    }
  }

  if (
    order?.googleSheetSync?.reportAppliedAt &&
    !order?.googleSheetSync?.reportReversedAt &&
    !options?.force
  ) {
    return { ok: true, reason: "ALREADY_APPLIED" };
  }

  if (!options?.dryRun && !options?.force) {
    const claimed = await Order.findOneAndUpdate(
      {
        _id: order._id,
        $or: [
          { "googleSheetSync.reportAppliedAt": { $exists: false } },
          { "googleSheetSync.reportAppliedAt": null },
          { "googleSheetSync.reportReversedAt": { $ne: null } },
        ],
        "googleSheetSync.reportSyncInProgress": { $ne: true },
      },
      {
        $set: {
          "googleSheetSync.reportSyncInProgress": true,
          "googleSheetSync.reportLastError": "",
        },
      }
    );
    if (!claimed) {
      const fresh = await Order.findById(order._id).lean();
      if (
        fresh?.googleSheetSync?.reportAppliedAt &&
        !fresh?.googleSheetSync?.reportReversedAt
      ) {
        return { ok: true, reason: "ALREADY_APPLIED" };
      }
      return { ok: false, reason: "REPORT_SYNC_IN_PROGRESS_OR_CLAIM_FAILED" };
    }
  }

  const freshForApply = order?._id
    ? await Order.findById(order._id).lean()
    : order;
  if (
    !options?.force &&
    !options?.dryRun &&
    !orderQualifiesForAssortmentGoogleSync(freshForApply)
  ) {
    await Order.updateOne(
      { _id: order._id },
      { $set: { "googleSheetSync.reportSyncInProgress": false } }
    );
    return { ok: true, skipped: true, reason: "ORDER_NOT_FULFILLED" };
  }

  const syncOrder =
    freshForApply && typeof freshForApply.toObject === "function"
      ? freshForApply.toObject()
      : freshForApply;
  const result = await syncOrderReportItems(syncOrder, {
    direction: "apply",
    dryRun: options?.dryRun,
  });

  if (!options?.dryRun && result.ok && !result.skipped) {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.reportAppliedAt": new Date(),
          "googleSheetSync.reportReversedAt": null,
          "googleSheetSync.reportSyncInProgress": false,
          "googleSheetSync.reportLastError": "",
        },
      }
    );
  } else if (!options?.dryRun && result.ok && result.skipped) {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.reportSyncInProgress": false,
          "googleSheetSync.reportLastError": "",
        },
      }
    );
  } else if (!options?.dryRun && !result.ok) {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.reportSyncInProgress": false,
          "googleSheetSync.reportLastError": JSON.stringify(result).slice(0, 500),
        },
      }
    );
  }

  return result;
}

export async function reverseOrderReportOnGoogleSheets(order, options = {}) {
  if (!isGoogleSheetsEnabled() || !order) {
    return { ok: false, reason: "DISABLED" };
  }

  let current = order;
  if (!options?.dryRun && order?._id) {
    current = (await waitForReportSyncIdle(order._id)) || order;
  }

  if (current?.googleSheetSync?.reportSyncInProgress && !options?.force) {
    return { ok: false, reason: "REPORT_SYNC_IN_PROGRESS" };
  }

  if (!current?.googleSheetSync?.reportAppliedAt) {
    return { ok: true, reason: "NOT_APPLIED" };
  }

  if (current?.googleSheetSync?.reportReversedAt && !options?.force) {
    return { ok: true, reason: "ALREADY_REVERSED" };
  }

  if (!options?.dryRun && current?._id) {
    const claimed = await Order.findOneAndUpdate(
      {
        _id: current._id,
        "googleSheetSync.reportAppliedAt": { $ne: null },
        $or: [
          { "googleSheetSync.reportReversedAt": null },
          { "googleSheetSync.reportReversedAt": { $exists: false } },
        ],
        "googleSheetSync.reportSyncInProgress": { $ne: true },
      },
      { $set: { "googleSheetSync.reportSyncInProgress": true } }
    );
    if (!claimed) {
      const fresh = await Order.findById(current._id).lean();
      if (fresh?.googleSheetSync?.reportReversedAt) {
        return { ok: true, reason: "ALREADY_REVERSED" };
      }
      return { ok: false, reason: "REPORT_SYNC_IN_PROGRESS" };
    }
  }

  const syncOrder =
    current && typeof current.toObject === "function"
      ? current.toObject()
      : current;
  const result = await syncOrderReportItems(syncOrder, {
    direction: "reverse",
    dryRun: options?.dryRun,
  });

  if (!options?.dryRun && result.ok) {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.reportAppliedAt": null,
          "googleSheetSync.reportReversedAt": new Date(),
          "googleSheetSync.reportSyncInProgress": false,
          "googleSheetSync.reportLastError": "",
        },
      }
    );
  } else if (!options?.dryRun) {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.reportSyncInProgress": false,
          "googleSheetSync.reportLastError": JSON.stringify(result).slice(0, 500),
        },
      }
    );
  }

  return result;
}

/** Після виконання / InPost shipped: tiers + СКИДКИ в ОТЧЁТ (окремо від АССОРТИМЕНТ). */
export function ensureGoogleSheetReportForFulfilledOrder(order) {
  if (!order?._id || !isGoogleSheetsEnabled()) return;
  if (order?.isTestOrder === true) return;
  if (!orderQualifiesForAssortmentGoogleSync(order)) return;

  if (
    order?.googleSheetSync?.reportAppliedAt &&
    !order?.googleSheetSync?.reportReversedAt
  ) {
    return;
  }

  queueGoogleSheetReportApplyForOrder(order);
}

/** @deprecated alias */
export function ensureGoogleSheetReportForCompletedOrder(order) {
  ensureGoogleSheetReportForFulfilledOrder(order);
}

export function queueGoogleSheetReportApplyForOrder(order) {
  if (!order?._id) return;

  setImmediate(() => {
    Order.findById(order._id)
      .then(async (fresh) => {
        if (!fresh) return null;
        if (!orderQualifiesForAssortmentGoogleSync(fresh)) {
          return { ok: true, skipped: true, reason: "ORDER_NOT_FULFILLED" };
        }
        const pointKey = await resolveOrderPointKey(fresh);
        if (isOrderReportSyncDisabledForPointKey(pointKey)) {
          return {
            ok: true,
            skipped: true,
            reason: "ORDER_REPORT_SYNC_DISABLED",
            pointKey,
          };
        }
        return applyOrderReportToGoogleSheets(fresh);
      })
      .catch((e) => {
        console.error("[googleSheets] applyOrderReport error:", e);
      })
      .then((result) => {
        if (result && result.ok === false) {
          console.error("[googleSheets] applyOrderReport failed:", {
            orderId: String(order._id || ""),
            orderNo: String(order?.orderNo || ""),
            result,
          });
        }
      });
  });
}

export function queueGoogleSheetReportReverseForOrder(order) {
  if (!order?._id) return;

  setImmediate(() => {
    Order.findById(order._id)
      .then((fresh) => reverseOrderReportOnGoogleSheets(fresh))
      .catch((e) => {
        console.error("[googleSheets] reverseOrderReport error:", e);
      });
  });
}
