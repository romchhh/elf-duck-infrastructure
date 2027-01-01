import express from "express";
import {
  buildMetrics,
  buildProductPerformance,
  buildLocationPerformance,
  buildTopPartners,
  percentagePoints,
  valueDifference,
  CRM_TIME_ZONE,
  getPeriodRange,
  loadSales,
  loadSalesHistory,
  loadFirstSalesForUsers,
  loadProductFirstPurchases,
  loadCanceledCount,
  loadCanceledOrders,
  BroadcastCampaign,
} from "./deps.js";
import { loadProductCatalog } from "../../lib/crm/analytics/products.js";
import { loadPartnerDirectory } from "../../lib/crm/analytics/partners.js";
import PickupPoint from "../../models/PickupPoint.js";
import {
  filterOrdersByLocation,
  normalizeDashboardLocationId,
} from "../../lib/crm/sales.js";
import {
  crmCacheTtlMs,
  beginCrmCacheBypass,
  shouldBypassCrmCache,
} from "../../lib/crm/queryCache.js";

const router = express.Router();

const DASHBOARD_CACHE_TTL_MS = 3 * 60_000;
const HISTORY_LOOKBACK_MS = 400 * 24 * 60 * 60 * 1000;
const dashboardCache = new Map();
const dashboardInflight = new Map();

function saleTimeMs(order) {
  const time = new Date(order?.crmSaleDate || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function ordersInRange(orders, from, to) {
  const fromMs = from ? new Date(from).getTime() : Number.NEGATIVE_INFINITY;
  const toMs = to ? new Date(to).getTime() : Number.POSITIVE_INFINITY;
  return (orders || []).filter((order) => {
    const time = saleTimeMs(order);
    return time >= fromMs && time < toMs;
  });
}

function getDashboardCacheKey(range, locationId = "all") {
  const fromMs = range?.from ? new Date(range.from).getTime() : 0;
  const toMs = range?.to ? new Date(range.to).getTime() : 0;
  const toBucket = Math.floor(toMs / 60_000);
  return `${range?.key || "custom"}:${fromMs}:${toBucket}:${locationId || "all"}`;
}

function collectProductRevenue(order) {
  let revenue = 0;
  for (const item of order?.items || []) {
    for (const flavor of item?.flavors || []) {
      const qty = Number(flavor?.qty || 0);
      const giftQty = Math.min(
        qty,
        Math.max(0, Number(flavor?.giftQty || 0))
      );
      revenue += (qty - giftQty) * Number(flavor?.unitPrice || 0);
    }
  }
  return revenue;
}

function buildRevenueBreakdown(orders = []) {
  let gross = 0;
  let products = 0;
  let cashback = 0;
  let promo = 0;

  for (const order of orders) {
    const total = Number(order?.totalZl || 0);
    gross += total;
    products += collectProductRevenue(order);
    cashback += Number(order?.payment?.cashbackAppliedZl || 0);
    promo += Number(order?.payment?.promoDiscountZl || 0);
  }

  const delivery = Number((gross - products).toFixed(2));
  const collected = Number((gross - cashback - promo).toFixed(2));

  return {
    gross: Number(gross.toFixed(2)),
    products: Number(products.toFixed(2)),
    delivery,
    cashback: Number(cashback.toFixed(2)),
    promo: Number(promo.toFixed(2)),
    collected,
  };
}

async function loadDashboardLocationOptions() {
  const points = await PickupPoint.find({})
    .select({ title: 1, key: 1, address: 1 })
    .lean();

  const options = [
    {
      id: "all",
      name: "Все точки",
      type: "all",
    },
  ];

  for (const point of points) {
    const title = String(point?.title || point?.address || point?.key || "").trim();
    const key = String(point?.key || "").trim().toLowerCase();
    const lowered = title.toLowerCase();
    const isDeliveryPoint =
      lowered === "курьер" ||
      lowered === "courier" ||
      lowered === "inpost" ||
      key === "delivery" ||
      key === "delivery-2";
    const isTestPoint =
      key === "elfduck-test" || lowered.includes("test");

    if (isDeliveryPoint || isTestPoint) continue;

    options.push({
      id: `pickup:${String(point._id)}`,
      name: title || "Точка самовывоза",
      type: "pickup",
    });
  }

  options.push(
    {
      id: "delivery:courier",
      name: "Доставка — Варшава",
      type: "courier",
    },
    {
      id: "delivery:inpost",
      name: "InPost / Польша",
      type: "inpost",
    }
  );

  return options;
}

router.get(
  "/dashboard",
  async (req, res) => {
    try {
      const range =
        getPeriodRange(
          req.query?.period ||
            "month",

          req.query?.from || "",

          req.query?.to || ""
        );

      const locationId = normalizeDashboardLocationId(
        req.query?.location || "all"
      );

      const cacheKey = getDashboardCacheKey(range, locationId);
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

      const work = buildDashboardPayload(range, locationId);
      dashboardInflight.set(cacheKey, work);

      try {
        const payload = await work;
        dashboardCache.set(cacheKey, {
          value: payload,
          expiresAt: Date.now() + Math.max(
            DASHBOARD_CACHE_TTL_MS,
            crmCacheTtlMs(range.to)
          ),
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
      console.error(
        "GET /crm/dashboard error:",
        error
      );

      if (
        String(
          error?.message || ""
        ) ===
        "INVALID_CUSTOM_PERIOD"
      ) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "INVALID_CUSTOM_PERIOD",
          });
      }

      return res
        .status(500)
        .json({
          ok: false,
          error:
            "DASHBOARD_LOAD_FAILED",
        });
    }
  }
);

async function buildDashboardPayload(range, locationId = "all") {
        let currentOrders;
        let previousOrders = [];

        let currentCanceled = 0;
        let previousCanceled = 0;

        const lookupPrefetch = Promise.all([
          loadProductCatalog(),
          loadPartnerDirectory(),
          loadDashboardLocationOptions(),
        ]);
        lookupPrefetch.catch(() => {});

        if (range.key === "all") {
        [
            currentOrders,
            currentCanceled,
        ] = await Promise.all([
            loadSales(
            range.from,
            range.to,
            { includePayment: true }
            ),

            loadCanceledCount(
            range.from,
            range.to
            ),
        ]);
        } else {
        const unionFrom =
          range.previousFrom &&
          range.previousFrom < range.from
            ? range.previousFrom
            : range.from;

        const [
            unionOrders,
            currentCanceledCount,
            previousCanceledCount,
        ] = await Promise.all([
            loadSales(
            unionFrom,
            range.to,
            { includePayment: true }
            ),

            loadCanceledCount(
            range.from,
            range.to
            ),

            loadCanceledCount(
            range.previousFrom,
            range.previousTo
            ),
        ]);

        currentCanceled = currentCanceledCount;
        previousCanceled = previousCanceledCount;
        currentOrders = ordersInRange(
          unionOrders,
          range.from,
          range.to
        );
        previousOrders = ordersInRange(
          unionOrders,
          range.previousFrom,
          range.previousTo
        );
        }

      const allCurrentOrders = currentOrders || [];
      const allPreviousOrders = previousOrders || [];

      const [, , locationOptions] = await lookupPrefetch;

      const hasComparison = range.key !== "all";

      currentOrders = filterOrdersByLocation(
        allCurrentOrders,
        locationId
      );
      previousOrders = filterOrdersByLocation(
        allPreviousOrders,
        locationId
      );

      const historyIds = new Set();
      if (range.key !== "all") {
        for (const order of [
          ...(allCurrentOrders || []),
          ...(allPreviousOrders || []),
        ]) {
          const tgId = String(order?.userTelegramId || "").trim();
          if (tgId) historyIds.add(tgId);
        }
      }

      const historyFrom =
        range.key === "all"
          ? null
          : new Date(
              Math.min(
                range.from.getTime(),
                range.previousFrom?.getTime() ?? range.from.getTime()
              ) - HISTORY_LOOKBACK_MS
            );

      const historyIdList = [...historyIds];

      // Wave 2: history + firstSales + canceled rows + partners in parallel
      const [
        salesHistory,
        firstSaleRows,
        productFirstPurchases,
        currentCanceledOrdersForLocations,
        previousCanceledOrdersForLocations,
        topPartners,
      ] = await Promise.all([
        range.key === "all"
          ? Promise.resolve(allCurrentOrders)
          : historyIdList.length
            ? loadSalesHistory(range.to, {
                telegramIds: historyIdList,
                slimItems: true,
                includeItems: false,
                from: historyFrom,
              })
            : Promise.resolve([]),
        range.key === "all"
          ? Promise.resolve(null)
          : historyIdList.length
            ? loadFirstSalesForUsers(historyIdList, {
                location: locationId,
              })
            : Promise.resolve([]),
        range.key === "all"
          ? Promise.resolve(null)
          : historyIdList.length
            ? loadProductFirstPurchases(range.to, {
                telegramIds: historyIdList,
                from: historyFrom,
                location: locationId,
              })
            : Promise.resolve([]),
        loadCanceledOrders(range.from, range.to),
        hasComparison
          ? loadCanceledOrders(range.previousFrom, range.previousTo)
          : Promise.resolve([]),
        buildTopPartners({ currentOrders }),
      ]);

      const currentCanceledOrders = filterOrdersByLocation(
        currentCanceledOrdersForLocations,
        locationId
      );
      const previousCanceledOrders = filterOrdersByLocation(
        previousCanceledOrdersForLocations,
        locationId
      );

      if (locationId !== "all") {
        currentCanceled = currentCanceledOrders.length;
        previousCanceled = previousCanceledOrders.length;
      }

      const firstSaleByUser = new Map();
      const kpiSalesHistory = filterOrdersByLocation(
        salesHistory || [],
        locationId
      );

      if (range.key === "all") {
        for (const order of kpiSalesHistory) {
          const tgId = String(order?.userTelegramId || "").trim();
          if (!tgId || !order?.crmSaleDate) continue;
          const saleAt = new Date(order.crmSaleDate);
          if (Number.isNaN(saleAt.getTime())) continue;
          const prev = firstSaleByUser.get(tgId);
          if (!prev || saleAt < prev) {
            firstSaleByUser.set(tgId, saleAt);
          }
        }
      } else {
        for (const row of firstSaleRows || []) {
          const tgId = String(row?._id || "").trim();
          if (!tgId || !row?.firstSaleAt) continue;
          const saleAt = new Date(row.firstSaleAt);
          if (Number.isNaN(saleAt.getTime())) continue;
          firstSaleByUser.set(tgId, saleAt);
        }
      }

        const current =
        buildMetrics(
            currentOrders,
            range.from,
            range.to,
            currentCanceled,
            firstSaleByUser
        );

        const previous =
        range.key === "all"
            ? null
            : buildMetrics(
                previousOrders,
                range.previousFrom,
                range.previousTo,
                previousCanceled,
                firstSaleByUser
            );

      const [productPerformance, locationPerformance] = await Promise.all([
        buildProductPerformance({
          currentOrders,
          previousOrders,
          salesHistory: kpiSalesHistory,
          productFirstPurchases,
          range,
          hasComparison,
        }),
        buildLocationPerformance({
          currentOrders: allCurrentOrders,
          previousOrders: allPreviousOrders,
          salesHistory:
            range.key === "all"
              ? allCurrentOrders
              : salesHistory,
          currentCanceledOrders: currentCanceledOrdersForLocations,
          previousCanceledOrders: previousCanceledOrdersForLocations,
          hasComparison,
        }),
      ]);

        const historyByCustomer =
        new Map();

        for (
        const order of kpiSalesHistory
        ) {
        const telegramId =
            String(
            order?.userTelegramId ||
                ""
            ).trim();

        if (!telegramId) continue;

        if (
            !historyByCustomer.has(
            telegramId
            )
        ) {
            historyByCustomer.set(
            telegramId,
            []
            );
        }

        historyByCustomer
            .get(telegramId)
            .push(order);
        }

        let repeatRevenue = 0;
        let intervalTotalMs = 0;
        let intervalCount = 0;

        for (
        const orders of
        historyByCustomer.values()
        ) {
        for (
            let index = 1;
            index < orders.length;
            index += 1
        ) {
            const order =
            orders[index];

            const previousOrder =
            orders[index - 1];

            const orderDate =
            new Date(
                order.crmSaleDate
            );

            if (
            orderDate < range.from ||
            orderDate >= range.to
            ) {
            continue;
            }

            repeatRevenue +=
            Number(
                order?.totalZl || 0
            );

            const previousDate =
            new Date(
                previousOrder.crmSaleDate
            );

            const intervalMs =
            orderDate.getTime() -
            previousDate.getTime();

            if (intervalMs >= 0) {
            intervalTotalMs +=
                intervalMs;

            intervalCount += 1;
            }
        }
        }

        const averageRepeatIntervalDays =
        intervalCount > 0
            ? Number(
                (
                intervalTotalMs /
                intervalCount /
                (
                    24 *
                    60 *
                    60 *
                    1000
                )
                ).toFixed(1)
            )
            : 0;

        const retention = {
        rate:
            current
            .repeatCustomersPercent,

        change:
            hasComparison
            ? percentagePoints(
                current
                    .repeatCustomersPercent,
                previous
                    .repeatCustomersPercent
                )
            : null,

        newShare:
            current
            .newCustomersPercent,

        repeatShare:
            current
            .repeatCustomersPercent,

        averageIntervalDays:
            averageRepeatIntervalDays,

        repeatRevenue:
            Number(
            repeatRevenue.toFixed(2)
            ),
        };

    const dynamicsMap =
        new Map();

        const seenCustomersInPeriod =
        new Set();

        const sortedCurrentOrders =
        [...currentOrders].sort(
            (a, b) =>
            new Date(
                a.crmSaleDate
            ).getTime() -
            new Date(
                b.crmSaleDate
            ).getTime()
        );

        for (
        const order of
        sortedCurrentOrders
        ) {
        const dateKey =
            new Intl.DateTimeFormat(
            "en-CA",
            {
                timeZone:
                CRM_TIME_ZONE,
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
            }
            ).format(
            new Date(
                order.crmSaleDate
            )
            );

        if (
            !dynamicsMap.has(
            dateKey
            )
        ) {
            dynamicsMap.set(
            dateKey,
            {
                date: dateKey,
                revenue: 0,
                orders: 0,
                cancellations: 0,
                newCustomers:
                new Set(),
                repeatCustomers:
                new Set(),
            }
            );
        }

        const row =
            dynamicsMap.get(
            dateKey
            );

        const telegramId =
            String(
            order?.userTelegramId ||
                ""
            ).trim();

        const firstSaleAt =
            firstSaleByUser.get(
            telegramId
            );

        const isFirstOrderInPeriod =
            telegramId &&
            !seenCustomersInPeriod.has(
            telegramId
            );

        row.revenue +=
            Number(
            order?.totalZl || 0
            );

        row.orders += 1;

        if (
            telegramId &&
            isFirstOrderInPeriod &&
            firstSaleAt &&
            firstSaleAt >=
            range.from &&
            firstSaleAt <
            range.to
        ) {
            row.newCustomers.add(
            telegramId
            );
        } else if (
            telegramId
        ) {
            row.repeatCustomers.add(
            telegramId
            );
        }

        if (telegramId) {
            seenCustomersInPeriod.add(
            telegramId
            );
        }
        }

            for (
            const order of
            currentCanceledOrders || []
            ) {
            const dateKey =
                new Intl.DateTimeFormat(
                "en-CA",
                {
                    timeZone:
                    CRM_TIME_ZONE,

                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                }
                ).format(
                new Date(
                    order.crmCanceledAt
                )
                );

            if (
                !dynamicsMap.has(
                dateKey
                )
            ) {
                dynamicsMap.set(
                dateKey,
                {
                    date: dateKey,
                    revenue: 0,
                    orders: 0,
                    cancellations: 0,
                    newCustomers:
                    new Set(),
                    repeatCustomers:
                    new Set(),
                }
                );
            }

            const row =
                dynamicsMap.get(
                dateKey
                );

            row.cancellations += 1;
        }

        const businessDynamics =
        Array.from(
            dynamicsMap.values()
        )
            .sort(
            (a, b) =>
                a.date.localeCompare(
                b.date
                )
            )

            .map((row) => ({
            date:
                row.date,

            revenue:
                Number(
                row.revenue.toFixed(
                    2
                )
                ),

            orders:
                row.orders,

            cancellations:
                row.cancellations,

            cancellationsPercent:
                (
                row.orders +
                row.cancellations
                ) > 0
                ? Number(
                    (
                        (
                        row.cancellations /
                        (
                            row.orders +
                            row.cancellations
                        )
                        ) *
                        100
                    ).toFixed(1)
                    )
                : 0,

            newCustomers:
                row.newCustomers.size,

            repeatCustomers:
                row.repeatCustomers.size,
            }));

      const currentBreakdown = buildRevenueBreakdown(currentOrders);
      const previousBreakdown = hasComparison
        ? buildRevenueBreakdown(previousOrders)
        : null;

      const payload = {
        ok: true,

        period: {
          key:
            range.key,

          from:
            range.from,

          to:
            range.to,

          previousFrom:
            range.previousFrom,

          previousTo:
            range.previousTo,
        },

        revenue: {
        value:
            current.revenue,

        previousValue:
            hasComparison
            ? previous.revenue
            : null,

        changeValue:
            hasComparison
            ? valueDifference(
                current.revenue,
                previous.revenue,
                2
                )
            : null,
        },

        orders: {

        value:

            current.orders,

        previousValue:

            hasComparison

            ? previous.orders

            : null,

        changeValue:

            hasComparison

            ? valueDifference(

                current.orders,

                previous.orders

                )

            : null,

        },

        averageCheck: {

        value:

            current.averageCheck,

        previousValue:

            hasComparison

            ? previous.averageCheck

            : null,

        changeValue:

            hasComparison

            ? valueDifference(

                current.averageCheck,

                previous.averageCheck,

                2

                )

            : null,

        },

        customers: {
        value:
            current.customers,

        previousValue:
            hasComparison
            ? previous.customers
            : null,

        changeValue:
            hasComparison
            ? valueDifference(
                current.customers,
                previous.customers
                )
            : null,
        },

        newCustomers: {
        value:
            current.newCustomers,

        percent:
            current.newCustomersPercent,

        previousValue:
            hasComparison
            ? previous.newCustomers
            : null,

        previousPercent:
            hasComparison
            ? previous.newCustomersPercent
            : null,

        changePoints:
            hasComparison
            ? percentagePoints(
                current.newCustomersPercent,
                previous.newCustomersPercent
                )
            : null,
        },

        repeatPurchases: {
        value:
            current.repeatCustomers,

        percent:
            current.repeatCustomersPercent,

        previousValue:
            hasComparison
            ? previous.repeatCustomers
            : null,

        previousPercent:
            hasComparison
            ? previous.repeatCustomersPercent
            : null,

        changePoints:
            hasComparison
            ? percentagePoints(
                current.repeatCustomersPercent,
                previous.repeatCustomersPercent
                )
            : null,
        },

        cancellations: {
        value:
            current.cancellations,

        percent:
            current.cancellationsPercent,

        previousValue:
            hasComparison
            ? previous.cancellations
            : null,

        previousPercent:
            hasComparison
            ? previous.cancellationsPercent
            : null,

        changePoints:
            hasComparison
            ? percentagePoints(
                current.cancellationsPercent,
                previous.cancellationsPercent
                )
            : null,
        },
        businessDynamics,
        location: locationId,
        locationOptions: Array.isArray(locationOptions)
          ? locationOptions
          : [],
        revenueBreakdown: currentBreakdown,
        previousRevenueBreakdown: previousBreakdown,
        netRevenue: {
          value: currentBreakdown.collected,
          previousValue: previousBreakdown
            ? previousBreakdown.collected
            : null,
          changeValue: hasComparison
            ? valueDifference(
                currentBreakdown.collected,
                previousBreakdown.collected,
                2
              )
            : null,
        },
        pushOpens: await (async () => {
          const rows = await BroadcastCampaign.find({
            startedAt: { $gte: range.from, $lt: range.to },
          })
            .select({ opened: 1, openedTelegramIds: 1, purchases: 1 })
            .lean();
          let opens = 0;
          let purchases = 0;
          for (const row of rows) {
            opens += Math.max(
              Number(row?.opened || 0),
              Array.isArray(row?.openedTelegramIds)
                ? row.openedTelegramIds.length
                : 0
            );
            purchases += Number(row?.purchases || 0);
          }
          return {
            value: opens,
            purchases,
            shopWide: locationId !== "all",
          };
        })(),
        retention,
        products: productPerformance,
        locations: locationPerformance,
        topPartners,
      };

      return payload;
}

export default router;
