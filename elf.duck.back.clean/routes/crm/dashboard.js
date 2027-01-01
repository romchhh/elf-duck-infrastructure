import express from "express";
import {
  percentagePoints,
  valueDifference,
  getPeriodRange,
  BroadcastCampaign,
} from "./deps.js";
import PickupPoint from "../../models/PickupPoint.js";
import { normalizeDashboardLocationId } from "../../lib/crm/sales.js";
import {
  filterLocationOptionsForScope,
  filterLocationRowsForScope,
  getCrmRequestScope,
  locationIdsFromAnalyticsScope,
  resolveScopedDashboardLocation,
} from "../../lib/crm/miniAppScope.js";
import {
  crmCacheTtlMs,
  beginCrmCacheBypass,
  shouldBypassCrmCache,
} from "../../lib/crm/queryCache.js";
import {
  aggregateCanceledPeriod,
  aggregateDashboardPeriod,
  aggregateDashboardProducts,
  aggregateFirstSales,
  aggregateLocationRepeats,
  aggregateProductRepeats,
  aggregateRetention,
  buildLocationPerformanceFromAgg,
  buildMetricsFromAgg,
  buildProductPerformanceFromAgg,
  buildTopPartnersFromCustomers,
  canceledCountForLocation,
  readTotals,
} from "../../lib/crm/analytics/dashboardAgg.js";

const router = express.Router();

const DASHBOARD_CACHE_TTL_MS = 3 * 60_000;
const dashboardCache = new Map();
const dashboardInflight = new Map();

function getDashboardCacheKey(range, locationId = "all", scope = null) {
  const fromMs = range?.from ? new Date(range.from).getTime() : 0;
  const toMs = range?.to ? new Date(range.to).getTime() : 0;
  const toBucket = Math.floor(toMs / 60_000);
  const scopeKey = scope
    ? (scope.locationIds || []).slice().sort().join("|")
    : "all";
  return `${range?.key || "custom"}:${fromMs}:${toBucket}:${locationId || "all"}:${scopeKey}`;
}

async function loadDashboardLocationOptions(scope = null) {
  const points = await PickupPoint.find({})
    .select({ title: 1, key: 1, address: 1 })
    .lean();

  const options = [{ id: "all", name: "Все точки", type: "all" }];
  const allowedLocationIds = new Set(locationIdsFromAnalyticsScope(scope) || []);

  for (const point of points) {
    const title = String(point?.title || point?.address || point?.key || "").trim();
    const key = String(point?.key || "").trim().toLowerCase();
    const lowered = title.toLowerCase();
    const locationId = `pickup:${String(point._id)}`;
    const isDeliveryPoint =
      lowered === "курьер" ||
      lowered === "courier" ||
      lowered === "inpost" ||
      key === "delivery" ||
      key === "delivery-2";
    const isTestPoint = key === "elfduck-test" || lowered.includes("test");
    if (isDeliveryPoint) continue;
    if (isTestPoint && !allowedLocationIds.has(locationId)) continue;

    options.push({
      id: locationId,
      name: title || "Точка самовывоза",
      type: "pickup",
    });
  }

  options.push(
    { id: "delivery:courier", name: "Доставка — Варшава", type: "courier" },
    { id: "delivery:inpost", name: "InPost / Польша", type: "inpost" }
  );

  return options;
}

function metricBlock(current, previous, hasComparison, digits = 0) {
  return {
    value: current,
    previousValue: hasComparison ? previous : null,
    changeValue: hasComparison ? valueDifference(current, previous, digits) : null,
  };
}

function percentBlock(currentValue, currentPercent, previousValue, previousPercent, hasComparison) {
  return {
    value: currentValue,
    percent: currentPercent,
    previousValue: hasComparison ? previousValue : null,
    previousPercent: hasComparison ? previousPercent : null,
    changePoints: hasComparison
      ? percentagePoints(currentPercent, previousPercent)
      : null,
  };
}

router.get("/dashboard", async (req, res) => {
  try {
    const range = getPeriodRange(
      req.query?.period || "month",
      req.query?.from || "",
      req.query?.to || ""
    );

    const locationId = resolveScopedDashboardLocation(
      req.query?.location || "all",
      getCrmRequestScope(req)
    );
    const cacheKey = getDashboardCacheKey(
      range,
      locationId,
      getCrmRequestScope(req)
    );
    const bypassCache = shouldBypassCrmCache(req);
    if (bypassCache) beginCrmCacheBypass();
    const cacheHit = bypassCache ? null : dashboardCache.get(cacheKey);
    if (cacheHit && cacheHit.expiresAt > Date.now()) {
      return res.json(cacheHit.value);
    }

    const pending = dashboardInflight.get(cacheKey);
    if (pending) {
      return res.json(await pending);
    }

    const work = buildDashboardPayload(
      range,
      locationId,
      getCrmRequestScope(req)
    );
    dashboardInflight.set(cacheKey, work);

    try {
      const payload = await work;
      dashboardCache.set(cacheKey, {
        value: payload,
        expiresAt:
          Date.now() + Math.max(DASHBOARD_CACHE_TTL_MS, crmCacheTtlMs(range.to)),
      });
      if (dashboardCache.size > 40) {
        const oldestKey = dashboardCache.keys().next().value;
        dashboardCache.delete(oldestKey);
      }
      return res.json(payload);
    } finally {
      dashboardInflight.delete(cacheKey);
    }
  } catch (error) {
    console.error("GET /crm/dashboard error:", error);

    if (String(error?.message || "") === "INVALID_CUSTOM_PERIOD") {
      return res.status(400).json({
        ok: false,
        error: "INVALID_CUSTOM_PERIOD",
      });
    }

    return res.status(500).json({
      ok: false,
      error: "DASHBOARD_LOAD_FAILED",
    });
  }
});

async function buildDashboardPayload(range, locationId = "all", scope = null) {
  const hasComparison = range.key !== "all";

  const [
    currentAgg,
    previousAgg,
    locationCurrentAgg,
    locationPreviousAgg,
    currentProducts,
    previousProducts,
    currentProductRepeats,
    currentLocationRepeats,
    previousLocationRepeats,
    firstSaleByUser,
    currentCanceledAgg,
    previousCanceledAgg,
    retentionDates,
    locationOptions,
  ] = await Promise.all([
    aggregateDashboardPeriod(range.from, range.to, locationId),
    hasComparison
      ? aggregateDashboardPeriod(range.previousFrom, range.previousTo, locationId)
      : Promise.resolve(null),
    locationId === "all"
      ? Promise.resolve(null)
      : aggregateDashboardPeriod(range.from, range.to, "all"),
    locationId === "all" || !hasComparison
      ? Promise.resolve(null)
      : aggregateDashboardPeriod(range.previousFrom, range.previousTo, "all"),
    aggregateDashboardProducts(range.from, range.to, locationId),
    hasComparison
      ? aggregateDashboardProducts(range.previousFrom, range.previousTo, locationId)
      : Promise.resolve(null),
    aggregateProductRepeats(range.from, range.to, locationId),
    aggregateLocationRepeats(range.from, range.to),
    hasComparison
      ? aggregateLocationRepeats(range.previousFrom, range.previousTo)
      : Promise.resolve([]),
    aggregateFirstSales(locationId),
    aggregateCanceledPeriod(range.from, range.to, locationId),
    hasComparison
      ? aggregateCanceledPeriod(range.previousFrom, range.previousTo, locationId)
      : Promise.resolve(null),
    aggregateRetention(range.from, range.to, locationId),
    loadDashboardLocationOptions(scope),
  ]);

  const scopedAll = Boolean(scope) && String(locationId).startsWith("scope:");
  const locationsCurrent =
    locationId === "all" || scopedAll ? currentAgg : locationCurrentAgg;
  const locationsPrevious =
    locationId === "all" || scopedAll ? previousAgg : locationPreviousAgg;

  const currentCanceled = canceledCountForLocation(currentCanceledAgg, locationId);
  const previousCanceled = hasComparison
    ? canceledCountForLocation(previousCanceledAgg, locationId)
    : 0;

  const current = buildMetricsFromAgg({
    periodAgg: currentAgg,
    firstSaleByUser,
    from: range.from,
    to: range.to,
    canceledCount: currentCanceled,
  });

  const previous = hasComparison
    ? buildMetricsFromAgg({
        periodAgg: previousAgg,
        firstSaleByUser,
        from: range.previousFrom,
        to: range.previousTo,
        canceledCount: previousCanceled,
      })
    : null;

  const currentTotals = readTotals(currentAgg);
  const previousTotals = hasComparison ? readTotals(previousAgg) : null;

  const [productPerformance, locationPerformance, topPartners] = await Promise.all([
    buildProductPerformanceFromAgg({
      currentProducts,
      previousProducts,
      currentRepeats: currentProductRepeats,
      range,
      hasComparison,
    }),
    buildLocationPerformanceFromAgg({
      currentAgg: locationsCurrent,
      previousAgg: locationsPrevious,
      currentCanceledAgg,
      previousCanceledAgg,
      currentRepeats: currentLocationRepeats,
      previousRepeats: previousLocationRepeats,
      hasComparison,
    }),
    buildTopPartnersFromCustomers(currentAgg?.customers || []),
  ]);

  const retention = {
    rate: current.repeatCustomersPercent,
    change: hasComparison
      ? percentagePoints(
          current.repeatCustomersPercent,
          previous.repeatCustomersPercent
        )
      : null,
    newShare: current.newCustomersPercent,
    repeatShare: current.repeatCustomersPercent,
    averageIntervalDays: retentionDates.averageIntervalDays,
    repeatRevenue: retentionDates.repeatRevenue,
  };

  const canceledByDay = new Map(
    (currentCanceledAgg?.days || []).map((row) => [
      row._id,
      Number(row.cancellations || 0),
    ])
  );

  const seenCustomersInPeriod = new Set();
  const businessDynamics = (currentAgg?.days || []).map((row) => {
    const customerIds = (row.customers || [])
      .map((id) => String(id || "").trim())
      .filter(Boolean);
    const newCustomers = new Set();
    const repeatCustomers = new Set();

    for (const telegramId of customerIds) {
      const firstSaleAt = firstSaleByUser.get(telegramId);
      const isFirstOrderInPeriod = !seenCustomersInPeriod.has(telegramId);
      if (
        isFirstOrderInPeriod &&
        firstSaleAt &&
        firstSaleAt >= range.from &&
        firstSaleAt < range.to
      ) {
        newCustomers.add(telegramId);
      } else {
        repeatCustomers.add(telegramId);
      }
      seenCustomersInPeriod.add(telegramId);
    }

    const orders = Number(row.orders || 0);
    const cancellations = Number(canceledByDay.get(row._id) || 0);
    canceledByDay.delete(row._id);

    return {
      date: row._id,
      revenue: Number(Number(row.revenue || 0).toFixed(2)),
      orders,
      cancellations,
      cancellationsPercent:
        orders + cancellations > 0
          ? Number(((cancellations / (orders + cancellations)) * 100).toFixed(1))
          : 0,
      newCustomers: newCustomers.size,
      repeatCustomers: repeatCustomers.size,
    };
  });

  for (const [date, cancellations] of canceledByDay.entries()) {
    businessDynamics.push({
      date,
      revenue: 0,
      orders: 0,
      cancellations,
      cancellationsPercent: 100,
      newCustomers: 0,
      repeatCustomers: 0,
    });
  }

  businessDynamics.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const pushRows = await BroadcastCampaign.find({
    startedAt: { $gte: range.from, $lt: range.to },
  })
    .select({ opened: 1, openedTelegramIds: 1, purchases: 1 })
    .lean();

  let opens = 0;
  let purchases = 0;
  for (const row of pushRows) {
    opens += Math.max(
      Number(row?.opened || 0),
      Array.isArray(row?.openedTelegramIds) ? row.openedTelegramIds.length : 0
    );
    purchases += Number(row?.purchases || 0);
  }

  return {
    ok: true,
    period: {
      key: range.key,
      from: range.from,
      to: range.to,
      previousFrom: range.previousFrom,
      previousTo: range.previousTo,
    },
    revenue: metricBlock(
      current.revenue,
      previous?.revenue,
      hasComparison,
      2
    ),
    orders: metricBlock(current.orders, previous?.orders, hasComparison),
    averageCheck: metricBlock(
      current.averageCheck,
      previous?.averageCheck,
      hasComparison,
      2
    ),
    customers: metricBlock(
      current.customers,
      previous?.customers,
      hasComparison
    ),
    newCustomers: percentBlock(
      current.newCustomers,
      current.newCustomersPercent,
      previous?.newCustomers,
      previous?.newCustomersPercent,
      hasComparison
    ),
    repeatPurchases: percentBlock(
      current.repeatCustomers,
      current.repeatCustomersPercent,
      previous?.repeatCustomers,
      previous?.repeatCustomersPercent,
      hasComparison
    ),
    cancellations: percentBlock(
      current.cancellations,
      current.cancellationsPercent,
      previous?.cancellations,
      previous?.cancellationsPercent,
      hasComparison
    ),
    businessDynamics,
    location: locationId,
    locationOptions: filterLocationOptionsForScope(locationOptions, scope),
    revenueBreakdown: {
      gross: currentTotals.revenue,
      products: currentTotals.products,
      delivery: currentTotals.delivery,
      cashback: currentTotals.cashback,
      promo: currentTotals.promo,
      collected: currentTotals.collected,
    },
    previousRevenueBreakdown: previousTotals
      ? {
          gross: previousTotals.revenue,
          products: previousTotals.products,
          delivery: previousTotals.delivery,
          cashback: previousTotals.cashback,
          promo: previousTotals.promo,
          collected: previousTotals.collected,
        }
      : null,
    netRevenue: {
      value: currentTotals.collected,
      previousValue: previousTotals ? previousTotals.collected : null,
      changeValue: hasComparison
        ? valueDifference(currentTotals.collected, previousTotals.collected, 2)
        : null,
    },
    pushOpens: {
      value: opens,
      purchases,
      shopWide: locationId !== "all",
    },
    retention,
    products: productPerformance,
    locations: {
      ...(locationPerformance || {}),
      rows: filterLocationRowsForScope(locationPerformance?.rows, scope),
    },
    topPartners,
  };
}

export default router;
