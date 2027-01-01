import mongoose from "mongoose";
import Order from "../../models/Order.js";
import {
  crmCacheTtlMs,
  hashCacheParts,
  withCrmCache,
} from "./queryCache.js";

const PARCEL_METHODS = ["inpost", "dpd"];

export function collectedRevenueExpression() {
  return {
    $max: [
      0,
      {
        $subtract: [
          { $ifNull: ["$totalZl", 0] },
          {
            $add: [
              {
                $ifNull: [
                  "$cashbackAppliedZl",
                  { $ifNull: ["$payment.cashbackAppliedZl", 0] },
                ],
              },
              {
                $ifNull: [
                  "$promoDiscountZl",
                  { $ifNull: ["$payment.promoDiscountZl", 0] },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

export function getCrmCountableOrderMatch(options = {}) {
  const match = {
    orderNo: {
      $not: /^ED-REFDEMO/i,
    },
  };

  if (!options?.includeTestOrders) {
    match.isTestOrder = { $ne: true };
  }

  return match;
}

function isParcelMethod(method) {
  return PARCEL_METHODS.includes(
    String(method || "").trim().toLowerCase()
  );
}

function asDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function resolveCrmSaleDate(order) {
  if (!order) return null;

  if (
    order.deliveryType === "delivery" &&
    isParcelMethod(order.deliveryMethod)
  ) {
    return (
      asDate(order.shippedAt) ||
      asDate(order.inpostTrackingAddedAt) ||
      asDate(order.completedAt) ||
      asDate(order.stockCommittedAt) ||
      asDate(order.updatedAt) ||
      asDate(order.createdAt)
    );
  }

  return asDate(order.completedAt);
}

export function isCompletedSale(order, options = {}) {
  if (!order) return false;
  if (order.isTestOrder === true && !options?.includeTestOrders) return false;
  if (/^ED-REFDEMO/i.test(String(order.orderNo || ""))) {
    return false;
  }

  const status = String(order.status || "").trim().toLowerCase();

  if (order.deliveryType === "pickup") {
    return status === "completed" && Boolean(asDate(order.completedAt));
  }

  if (
    order.deliveryType === "delivery" &&
    order.deliveryMethod === "courier"
  ) {
    return status === "completed" && Boolean(asDate(order.completedAt));
  }

  if (
    order.deliveryType === "delivery" &&
    isParcelMethod(order.deliveryMethod)
  ) {
    if (status === "shipped") {
      return Boolean(resolveCrmSaleDate(order));
    }

    return status === "completed" && Boolean(asDate(order.completedAt));
  }

  return false;
}

export function getCompletedOrderMatch(options = {}) {
  return {
    ...getCrmCountableOrderMatch(options),
    $or: [
      {
        deliveryType: "pickup",
        status: "completed",
        completedAt: {
          $type: "date",
        },
      },
      {
        deliveryType: "delivery",
        deliveryMethod: "courier",
        status: "completed",
        completedAt: {
          $type: "date",
        },
      },
      {
        deliveryType: "delivery",
        deliveryMethod: { $in: PARCEL_METHODS },
        status: "shipped",
      },
      {
        deliveryType: "delivery",
        deliveryMethod: { $in: PARCEL_METHODS },
        status: "completed",
        completedAt: {
          $type: "date",
        },
      },
    ],
  };
}

/**
 * Грубый pre-filter по индексируемым датам до точного crmSaleDate.
 * Может захватить чуть больше строк — точный $match после $addFields отсечёт лишнее.
 */
export function getCompletedSaleDateBoundsMatch(from, to) {
  const bounds = {};
  if (from) bounds.$gte = from;
  if (to) bounds.$lt = to;

  if (!Object.keys(bounds).length) {
    return null;
  }

  return {
    $or: [
      { completedAt: bounds },
      { shippedAt: bounds },
      { inpostTrackingAddedAt: bounds },
      { stockCommittedAt: bounds },
      { updatedAt: bounds },
    ],
  };
}

export function getSaleDateExpression() {
  return {
    $cond: [
      {
        $and: [
          {
            $eq: ["$deliveryType", "delivery"],
          },
          {
            $in: ["$deliveryMethod", PARCEL_METHODS],
          },
        ],
      },
      {
        $ifNull: [
          "$shippedAt",
          {
            $ifNull: [
              "$inpostTrackingAddedAt",
              {
                $ifNull: [
                  "$completedAt",
                  {
                    $ifNull: [
                      "$stockCommittedAt",
                      {
                        $ifNull: ["$updatedAt", "$createdAt"],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      "$completedAt",
    ],
  };
}

export function normalizeDashboardLocationId(value) {
  const raw = String(value || "").trim();
  if (!raw || raw === "all") return "all";
  if (raw === "delivery:courier" || raw === "delivery:inpost" || raw === "delivery:dpd") {
    return raw;
  }
  if (raw.startsWith("pickup:")) {
    const id = raw.slice("pickup:".length);
    if (mongoose.Types.ObjectId.isValid(id)) {
      return `pickup:${id}`;
    }
  }
  if (raw.startsWith("scope:")) {
    const parts = raw
      .slice("scope:".length)
      .split("|")
      .map((part) => normalizeDashboardLocationId(part))
      .filter((part) => part && part !== "all" && !part.startsWith("scope:"));
    const unique = Array.from(new Set(parts)).sort();
    if (!unique.length) return "all";
    if (unique.length === 1) return unique[0];
    return `scope:${unique.join("|")}`;
  }
  return "all";
}

export function encodeDashboardLocationIds(locationIds = []) {
  const unique = Array.from(
    new Set(
      (Array.isArray(locationIds) ? locationIds : [])
        .map((id) => normalizeDashboardLocationId(id))
        .filter((id) => id && id !== "all" && !String(id).startsWith("scope:"))
    )
  ).sort();
  if (!unique.length) return "all";
  if (unique.length === 1) return unique[0];
  return `scope:${unique.join("|")}`;
}

export function listDashboardLocationIds(locationId) {
  const id = normalizeDashboardLocationId(locationId);
  if (!id || id === "all") return [];
  if (id.startsWith("scope:")) {
    return id.slice("scope:".length).split("|").filter(Boolean);
  }
  return [id];
}

export function getLocationMongoMatch(locationId) {
  const id = normalizeDashboardLocationId(locationId);
  if (id === "all") return null;

  if (id.startsWith("scope:")) {
    const matches = listDashboardLocationIds(id)
      .map((part) => getLocationMongoMatch(part))
      .filter(Boolean);
    if (!matches.length) return null;
    if (matches.length === 1) return matches[0];
    return { $or: matches };
  }

  if (id === "delivery:courier") {
    return {
      deliveryType: "delivery",
      deliveryMethod: "courier",
    };
  }

  if (id === "delivery:inpost") {
    return {
      deliveryType: "delivery",
      deliveryMethod: "inpost",
    };
  }

  if (id === "delivery:dpd") {
    return {
      deliveryType: "delivery",
      deliveryMethod: "dpd",
    };
  }

  if (id.startsWith("pickup:")) {
    return {
      deliveryType: "pickup",
      pickupPointId: new mongoose.Types.ObjectId(
        id.slice("pickup:".length)
      ),
    };
  }

  return null;
}

export function filterOrdersByLocation(orders = [], locationId) {
  const id = normalizeDashboardLocationId(locationId);
  if (id === "all") return orders || [];

  if (id.startsWith("scope:")) {
    return (orders || []).filter((order) =>
      listDashboardLocationIds(id).some(
        (part) => filterOrdersByLocation([order], part).length > 0
      )
    );
  }

  return (orders || []).filter((order) => {
    if (id.startsWith("pickup:")) {
      return (
        order?.deliveryType === "pickup" &&
        String(order?.pickupPointId || "") === id.slice("pickup:".length)
      );
    }

    if (id === "delivery:courier") {
      return (
        order?.deliveryType === "delivery" &&
        order?.deliveryMethod === "courier"
      );
    }

    if (id === "delivery:inpost") {
      return (
        order?.deliveryType === "delivery" &&
        order?.deliveryMethod === "inpost"
      );
    }

    if (id === "delivery:dpd") {
      return (
        order?.deliveryType === "delivery" &&
        order?.deliveryMethod === "dpd"
      );
    }

    return false;
  });
}

/** Slim items: product identity + qty/price only (без stock/labels). */
function getSlimItemsProjection() {
  return {
    $map: {
      input: { $ifNull: ["$items", []] },
      as: "it",
      in: {
        productKey: "$$it.productKey",
        productId: "$$it.productId",
        productTitle1: "$$it.productTitle1",
        productTitle2: "$$it.productTitle2",
        orderImgUrl: "$$it.orderImgUrl",
        flavors: {
          $map: {
            input: { $ifNull: ["$$it.flavors", []] },
            as: "fl",
            in: {
              qty: "$$fl.qty",
              giftQty: "$$fl.giftQty",
              unitPrice: "$$fl.unitPrice",
            },
          },
        },
      },
    },
  };
}

function getAttributionItemsProjection() {
  return {
    $map: {
      input: { $ifNull: ["$items", []] },
      as: "it",
      in: {
        productKey: "$$it.productKey",
        flavors: {
          $map: {
            input: { $ifNull: ["$$it.flavors", []] },
            as: "fl",
            in: {
              qty: "$$fl.qty",
              giftQty: "$$fl.giftQty",
            },
          },
        },
      },
    },
  };
}

function applyLocationMatch(matchStage, locationId) {
  const locationMatch = getLocationMongoMatch(locationId);
  if (!locationMatch) return matchStage;

  if (matchStage.$and) {
    matchStage.$and.push(locationMatch);
    return matchStage;
  }

  return {
    $and: [matchStage, locationMatch],
  };
}

export function getCompletedSalesStages(from, to, locationId, options = {}) {
  let matchStage = {
    ...getCompletedOrderMatch(options),
  };

  const bounds = getCompletedSaleDateBoundsMatch(from, to);
  if (bounds) {
    matchStage = {
      $and: [
        { $or: matchStage.$or },
        bounds,
        getCrmCountableOrderMatch(options),
      ],
    };
  }

  matchStage = applyLocationMatch(matchStage, locationId);

  const dateMatch = { crmSaleDate: {} };
  if (from) dateMatch.crmSaleDate.$gte = from;
  if (to) dateMatch.crmSaleDate.$lt = to;

  return [
    { $match: matchStage },
    {
      $addFields: {
        crmSaleDate: getSaleDateExpression(),
      },
    },
    { $match: dateMatch },
  ];
}

function buildCompletedSalesPipeline(
  from,
  to,
  projectStage,
  locationId,
  options = {}
) {
  return [
    ...getCompletedSalesStages(from, to, locationId, options),
    { $project: projectStage },
  ];
}

/**
 * @param {Date} from
 * @param {Date} to
 * @param {{ slimItems?: boolean, attributionItems?: boolean, includePayment?: boolean }} [options]
 *   slimItems default true; payment is omitted unless includePayment
 */
export async function loadSales(from, to, options = {}) {
  const slimItems = options?.slimItems !== false;
  const includePayment = Boolean(options?.includePayment);
  const cacheKey = hashCacheParts([
    "sales",
    from,
    to,
    slimItems,
    includePayment,
    Boolean(options?.attributionItems),
    options?.location || "all",
  ]);

  return withCrmCache(
    cacheKey,
    async () => {
      const itemsProjection = options?.attributionItems
        ? getAttributionItemsProjection()
        : slimItems
          ? getSlimItemsProjection()
          : 1;

      const projectStage = {
        userTelegramId: 1,
        totalZl: 1,
        crmSaleDate: 1,
        deliveryType: 1,
        deliveryMethod: 1,
        pickupPointId: 1,
        items: itemsProjection,
      };

      if (includePayment) {
        projectStage.payment = 1;
        projectStage.deliveryFeeZl = 1;
        projectStage.inpostDeliveryFeeZl = 1;
        projectStage.dpdDeliveryFeeZl = 1;
      }

      return Order.aggregate(
        buildCompletedSalesPipeline(
          from,
          to,
          projectStage,
          options?.location,
          options
        )
      ).option({ allowDiskUse: true });
    },
    crmCacheTtlMs(to)
  );
}

/** KPI без items — для списка заказов. */
export async function loadSalesKpis(from, to, locationId = "all") {
  const scopedLocation = normalizeDashboardLocationId(locationId);
  const { shouldIncludeTestOrdersForLocation } = await import(
    "./testPointLocation.js"
  );
  const includeTestOrders =
    await shouldIncludeTestOrdersForLocation(scopedLocation);
  return withCrmCache(
    hashCacheParts([
      "sales-kpis-collected",
      from,
      to,
      scopedLocation,
      includeTestOrders,
    ]),
    async () => {
      const rows = await Order.aggregate([
        ...buildCompletedSalesPipeline(
          from,
          to,
          {
            totalZl: 1,
            payment: 1,
          },
          scopedLocation,
          { includeTestOrders }
        ),
        {
          $addFields: {
            collectedZl: collectedRevenueExpression(),
          },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            revenue: { $sum: "$collectedZl" },
          },
        },
      ]).option({ allowDiskUse: true });

      const count = Number(rows?.[0]?.count || 0);
      const revenue = Number(Number(rows?.[0]?.revenue || 0).toFixed(2));

      return { count, revenue };
    },
    crmCacheTtlMs(to)
  );
}

/**
 * Агреговані метрики клієнтів до `to` (без масиву всіх ордерів у Node).
 * @param {Date} to
 * @param {{ telegramIds?: string[], from?: Date }} [options]
 *   from — для purchasesInPeriod / revenueInPeriod
 */
export async function buildCustomerSalesStats(to, options = {}) {
  const telegramIds = Array.isArray(options?.telegramIds)
    ? options.telegramIds
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    : null;

  const from = options?.from || null;

  let matchStage = {
    ...getCompletedOrderMatch(options),
  };

  const bounds = getCompletedSaleDateBoundsMatch(null, to);
  if (bounds) {
    matchStage = {
      $and: [
        { $or: matchStage.$or },
        bounds,
        getCrmCountableOrderMatch(options),
      ],
    };
  }

  if (telegramIds?.length) {
    if (matchStage.$and) {
      matchStage.$and.push({
        userTelegramId: { $in: telegramIds },
      });
    } else {
      matchStage.userTelegramId = { $in: telegramIds };
    }
  }

  matchStage = applyLocationMatch(matchStage, options?.location);

  const pipeline = [
    { $match: matchStage },
    {
      $addFields: {
        crmSaleDate: getSaleDateExpression(),
      },
    },
    {
      $match: {
        crmSaleDate: { $lt: to },
      },
    },
    {
      $project: {
        userTelegramId: 1,
        totalZl: 1,
        payment: 1,
        crmSaleDate: 1,
      },
    },
    {
      $addFields: {
        collectedZl: collectedRevenueExpression(),
      },
    },
    {
      // No $sort / $push saleDates — interval = (last−first)/(n−1).
      $group: {
        _id: "$userTelegramId",
        ltv: { $sum: "$collectedZl" },
        purchases: { $sum: 1 },
        firstSaleAt: { $min: "$crmSaleDate" },
        lastSaleAt: { $max: "$crmSaleDate" },
        revenueInPeriod: from
          ? {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$crmSaleDate", from] },
                      { $lt: ["$crmSaleDate", to] },
                    ],
                  },
                  "$collectedZl",
                  0,
                ],
              },
            }
          : { $sum: 0 },
        purchasesInPeriod: from
          ? {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$crmSaleDate", from] },
                      { $lt: ["$crmSaleDate", to] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            }
          : { $sum: 0 },
      },
    },
  ];

  const grouped = await Order.aggregate(pipeline).option({
    allowDiskUse: true,
  });

  const map = new Map();

  for (const row of grouped) {
    const telegramId = String(row?._id || "").trim();
    if (!telegramId) continue;

    map.set(telegramId, {
      ltv: Number(Number(row?.ltv || 0).toFixed(2)),
      purchases: Number(row?.purchases || 0),
      firstSaleAt: row?.firstSaleAt || null,
      lastSaleAt: row?.lastSaleAt || null,
      revenueInPeriod: Number(
        Number(row?.revenueInPeriod || 0).toFixed(2)
      ),
      purchasesInPeriod: Number(row?.purchasesInPeriod || 0),
    });
  }

  return map;
}

/**
 * Перші продажі лише для заданих telegramId (дешево vs повний loadFirstSales).
 */
export async function loadFirstSalesForUsers(telegramIds = [], options = {}) {
  const ids = [
    ...new Set(
      (telegramIds || [])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    ),
  ];

  if (!ids.length) {
    return [];
  }

  if (!options?._uncached) {
    return withCrmCache(
      hashCacheParts([
        "first-sales",
        ids,
        options?.location || "all",
      ]),
      () =>
        loadFirstSalesForUsers(ids, {
          ...options,
          _uncached: true,
        }),
      5 * 60_000
    );
  }

  const matchStage = applyLocationMatch(
    {
      ...getCompletedOrderMatch(options),
      userTelegramId: { $in: ids },
    },
    options?.location
  );

  return Order.aggregate([
    {
      $match: matchStage,
    },
    {
      $addFields: {
        crmSaleDate: getSaleDateExpression(),
      },
    },
    {
      $group: {
        _id: "$userTelegramId",
        firstSaleAt: { $min: "$crmSaleDate" },
      },
    },
  ]).option({ allowDiskUse: true });
}

/**
 * @deprecated use buildCustomerSalesStats
 * Compatibility: Map telegramId -> [{ totalZl, crmSaleDate }, ...]
 * (totalZl only on first row as LTV placeholder is NOT preserved — prefer stats API)
 */
export async function buildSalesByCustomerMap(to, options = {}) {
  return buildCustomerSalesStats(to, options);
}

/**
 * Історія завершених продажів до `to`.
 * options.telegramIds — обмежити клієнтами (дашборд: лише хто купив у періоді).
 * options.slimItems — без важких полів смаків (дашборд ~10× швидше).
 * Без telegramIds тягне ВСЮ історію → 502 на CRM dashboard.
 */
export async function loadSalesHistory(to, options = {}) {
  const telegramIds = Array.isArray(options?.telegramIds)
    ? [...new Set(
        options.telegramIds
          .map((id) => String(id || "").trim())
          .filter(Boolean)
      )]
    : null;

  if (telegramIds && telegramIds.length === 0) {
    return [];
  }

  if (!options?._uncached) {
    return withCrmCache(
      hashCacheParts([
        "sales-history",
        to,
        options?.from || null,
        telegramIds,
        Boolean(options?.slimItems),
        options?.includeItems !== false,
        options?.location || "all",
      ]),
      () =>
        loadSalesHistory(to, {
          ...options,
          _uncached: true,
        }),
      crmCacheTtlMs(to)
    );
  }

  let matchStage = {
    ...getCompletedOrderMatch(options),
  };

  const bounds = getCompletedSaleDateBoundsMatch(
    options?.from || null,
    to
  );
  if (bounds) {
    matchStage = {
      $and: [
        { $or: matchStage.$or },
        bounds,
        getCrmCountableOrderMatch(options),
      ],
    };
  }

  if (telegramIds) {
    if (matchStage.$and) {
      matchStage.$and.push({
        userTelegramId: { $in: telegramIds },
      });
    } else {
      matchStage.userTelegramId = { $in: telegramIds };
    }
  }

  matchStage = applyLocationMatch(matchStage, options?.location);

  const dateMatch = {
    crmSaleDate: {
      $lt: to,
    },
  };

  if (options?.from) {
    dateMatch.crmSaleDate.$gte = options.from;
  }

  const slimItems = Boolean(options?.slimItems);
  const includeItems = options?.includeItems !== false;
  const projectStage = {
    userTelegramId: 1,
    totalZl: 1,
    crmSaleDate: 1,
    deliveryType: 1,
    deliveryMethod: 1,
    pickupPointId: 1,
  };

  if (includeItems) {
    if (slimItems) {
      projectStage.items = {
        $map: {
          input: { $ifNull: ["$items", []] },
          as: "it",
          in: {
            productKey: "$$it.productKey",
            productId: "$$it.productId",
            flavors: {
              $map: {
                input: { $ifNull: ["$$it.flavors", []] },
                as: "fl",
                in: { qty: "$$fl.qty" },
              },
            },
          },
        },
      };
    } else {
      projectStage.payment = 1;
      projectStage.items = 1;
    }
  }

  const rows = await Order.aggregate([
    {
      $match: matchStage,
    },

    {
      $addFields: {
        crmSaleDate:
          getSaleDateExpression(),
      },
    },

    {
      $match: dateMatch,
    },

    {
      $project: projectStage,
    },
  ]).option({ allowDiskUse: true });

  rows.sort((a, b) => {
    const ua = String(a?.userTelegramId || "");
    const ub = String(b?.userTelegramId || "");
    if (ua !== ub) return ua.localeCompare(ub);
    return (
      new Date(a?.crmSaleDate || 0).getTime() -
      new Date(b?.crmSaleDate || 0).getTime()
    );
  });

  return rows;
}

/**
 * Перша покупка товару кожним клієнтом до `to`.
 * Для повторних покупок товару достатньо firstSaleAt замість повної історії з items.
 */
export async function loadProductFirstPurchases(to, options = {}) {
  const telegramIds = Array.isArray(options?.telegramIds)
    ? [...new Set(
        options.telegramIds
          .map((id) => String(id || "").trim())
          .filter(Boolean)
      )]
    : null;

  if (telegramIds && telegramIds.length === 0) {
    return [];
  }

  if (!options?._uncached) {
    return withCrmCache(
      hashCacheParts([
        "product-first",
        to,
        options?.from || null,
        telegramIds,
        options?.location || "all",
      ]),
      () =>
        loadProductFirstPurchases(to, {
          ...options,
          _uncached: true,
        }),
      crmCacheTtlMs(to)
    );
  }

  let matchStage = {
    ...getCompletedOrderMatch(options),
  };

  const bounds = getCompletedSaleDateBoundsMatch(
    options?.from || null,
    to
  );
  if (bounds) {
    matchStage = {
      $and: [
        { $or: matchStage.$or },
        bounds,
        getCrmCountableOrderMatch(options),
      ],
    };
  }

  if (telegramIds) {
    if (matchStage.$and) {
      matchStage.$and.push({
        userTelegramId: { $in: telegramIds },
      });
    } else {
      matchStage.userTelegramId = { $in: telegramIds };
    }
  }

  matchStage = applyLocationMatch(matchStage, options?.location);

  const dateMatch = {
    crmSaleDate: {
      $lt: to,
    },
  };

  if (options?.from) {
    dateMatch.crmSaleDate.$gte = options.from;
  }

  return Order.aggregate([
    { $match: matchStage },
    {
      $addFields: {
        crmSaleDate: getSaleDateExpression(),
      },
    },
    { $match: dateMatch },
    {
      $project: {
        userTelegramId: 1,
        crmSaleDate: 1,
        items: {
          $map: {
            input: { $ifNull: ["$items", []] },
            as: "it",
            in: {
              productKey: "$$it.productKey",
              productId: "$$it.productId",
            },
          },
        },
      },
    },
    { $unwind: "$items" },
    {
      $group: {
        _id: {
          userTelegramId: "$userTelegramId",
          productKey: { $ifNull: ["$items.productKey", ""] },
          productId: {
            $toString: { $ifNull: ["$items.productId", ""] },
          },
        },
        firstSaleAt: { $min: "$crmSaleDate" },
      },
    },
    {
      $project: {
        _id: 0,
        userTelegramId: "$_id.userTelegramId",
        productKey: "$_id.productKey",
        productId: "$_id.productId",
        firstSaleAt: 1,
      },
    },
  ]).option({ allowDiskUse: true });
}

export async function loadCanceledCount(from, to, locationId = "all") {
  const scopedLocation = normalizeDashboardLocationId(locationId);
  const { shouldIncludeTestOrdersForLocation } = await import(
    "./testPointLocation.js"
  );
  const includeTestOrders =
    await shouldIncludeTestOrdersForLocation(scopedLocation);
  return withCrmCache(
    hashCacheParts([
      "canceled-count",
      from,
      to,
      scopedLocation,
      includeTestOrders,
    ]),
    () =>
      loadCanceledCountUncached(from, to, scopedLocation, {
        includeTestOrders,
      }),
    crmCacheTtlMs(to)
  );
}

async function loadCanceledCountUncached(
  from,
  to,
  locationId = "all",
  options = {}
) {
  const locationMatch = getLocationMongoMatch(locationId);
  const baseMatch = {
    ...getCrmCountableOrderMatch(options),
    status: {
      $in: ["canceled", "annulled"],
    },
    $or: [
      {
        canceledAt: {
          ...(from ? { $gte: from } : {}),
          ...(to ? { $lt: to } : {}),
        },
      },
      {
        annulledAt: {
          ...(from ? { $gte: from } : {}),
          ...(to ? { $lt: to } : {}),
        },
      },
    ],
  };
  const rows = await Order.aggregate([
    {
      $match: locationMatch
        ? { $and: [baseMatch, locationMatch] }
        : baseMatch,
    },
    {
      $addFields: {
        crmCanceledAt: {
          $cond: [
            {
              $eq: ["$status", "annulled"],
            },
            "$annulledAt",
            "$canceledAt",
          ],
        },
      },
    },
    {
      $match: {
        crmCanceledAt: {
          $gte: from,
          $lt: to,
        },
      },
    },
    {
      $count: "count",
    },
  ]);

  return Number(rows?.[0]?.count || 0);
}

export async function loadCanceledOrders(
  from,
  to
) {
  return withCrmCache(
    hashCacheParts(["canceled-orders", from, to]),
    () =>
      Order.aggregate([
    {
      $match: {
        ...getCrmCountableOrderMatch(),
        status: {
          $in: [
            "canceled",
            "annulled",
          ],
        },
        $or: [
          {
            canceledAt: {
              ...(from ? { $gte: from } : {}),
              ...(to ? { $lt: to } : {}),
            },
          },
          {
            annulledAt: {
              ...(from ? { $gte: from } : {}),
              ...(to ? { $lt: to } : {}),
            },
          },
        ],
      },
    },

    {
      $addFields: {
        crmCanceledAt: {
          $cond: [
            {
              $eq: [
                "$status",
                "annulled",
              ],
            },

            "$annulledAt",

            "$canceledAt",
          ],
        },
      },
    },

    {
      $match: {
        crmCanceledAt: {
          $gte: from,
          $lt: to,
        },
      },
    },

    {
      $project: {
        userTelegramId: 1,
        crmCanceledAt: 1,
        deliveryType: 1,
        deliveryMethod: 1,
        pickupPointId: 1,
      },
    },
      ])
  );
}
