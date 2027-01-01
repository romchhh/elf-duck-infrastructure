import Order from "../../../models/Order.js";
import PickupPoint from "../../../models/PickupPoint.js";
import {
  getCompletedOrderMatch,
  getCompletedSalesStages,
  getCrmCountableOrderMatch,
  getLocationMongoMatch,
  getSaleDateExpression,
} from "../sales.js";
import { CRM_TIME_ZONE } from "../constants.js";
import {
  crmCacheTtlMs,
  hashCacheParts,
  withCrmCache,
} from "../queryCache.js";
import { percentChange, percentagePoints } from "./metrics.js";
import { loadProductCatalog, getProductStock } from "./products.js";
import { loadPartnerDirectory } from "./partners.js";

function money(value) {
  return Number(Number(value || 0).toFixed(2));
}

function locationKeyExpression() {
  return {
    $switch: {
      branches: [
        {
          case: {
            $and: [
              { $eq: ["$deliveryType", "pickup"] },
              { $ne: ["$pickupPointId", null] },
            ],
          },
          then: {
            $concat: ["pickup:", { $toString: "$pickupPointId" }],
          },
        },
        {
          case: {
            $and: [
              { $eq: ["$deliveryType", "delivery"] },
              { $eq: ["$deliveryMethod", "courier"] },
            ],
          },
          then: "delivery:courier",
        },
        {
          case: {
            $and: [
              { $eq: ["$deliveryType", "delivery"] },
              { $eq: ["$deliveryMethod", "inpost"] },
            ],
          },
          then: "delivery:inpost",
        },
        {
          case: {
            $and: [
              { $eq: ["$deliveryType", "delivery"] },
              { $eq: ["$deliveryMethod", "dpd"] },
            ],
          },
          then: "delivery:dpd",
        },
      ],
      default: "other",
    },
  };
}

function paidQtyExpression() {
  return {
    $max: [
      0,
      {
        $subtract: [
          { $ifNull: ["$$fl.qty", 0] },
          {
            $min: [
              { $ifNull: ["$$fl.qty", 0] },
              { $max: [0, { $ifNull: ["$$fl.giftQty", 0] }] },
            ],
          },
        ],
      },
    ],
  };
}

function productRevenueExpression() {
  return {
    $sum: {
      $map: {
        input: { $ifNull: ["$items", []] },
        as: "it",
        in: {
          $sum: {
            $map: {
              input: { $ifNull: ["$$it.flavors", []] },
              as: "fl",
              in: {
                $multiply: [
                  paidQtyExpression(),
                  { $ifNull: ["$$fl.unitPrice", 0] },
                ],
              },
            },
          },
        },
      },
    },
  };
}

function slimItemsExpression() {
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

function slimCompletedSaleStage() {
  return {
    $project: {
      userTelegramId: 1,
      totalZl: 1,
      crmSaleDate: 1,
      deliveryType: 1,
      deliveryMethod: 1,
      pickupPointId: 1,
      items: slimItemsExpression(),
      cashbackAppliedZl: {
        $ifNull: ["$payment.cashbackAppliedZl", 0],
      },
      promoDiscountZl: {
        $ifNull: ["$payment.promoDiscountZl", 0],
      },
    },
  };
}

function paidFlavorQtyExpression() {
  return {
    $max: [
      0,
      {
        $subtract: [
          { $ifNull: ["$items.flavors.qty", 0] },
          {
            $min: [
              { $ifNull: ["$items.flavors.qty", 0] },
              { $max: [0, { $ifNull: ["$items.flavors.giftQty", 0] }] },
            ],
          },
        ],
      },
    ],
  };
}

function saleFieldsStage() {
  return {
    $addFields: {
      locationKey: locationKeyExpression(),
      dateKey: {
        $dateToString: {
          format: "%Y-%m-%d",
          date: "$crmSaleDate",
          timezone: CRM_TIME_ZONE,
        },
      },
      cashbackAppliedZl: {
        $ifNull: ["$cashbackAppliedZl", { $ifNull: ["$payment.cashbackAppliedZl", 0] }],
      },
      promoDiscountZl: {
        $ifNull: ["$promoDiscountZl", { $ifNull: ["$payment.promoDiscountZl", 0] }],
      },
      productRevenue: productRevenueExpression(),
    },
  };
}

function completedSaleItemStages(from, to, locationId) {
  return [
    ...getCompletedSalesStages(from, to, locationId),
    {
      $project: {
        userTelegramId: 1,
        crmSaleDate: 1,
        deliveryType: 1,
        deliveryMethod: 1,
        pickupPointId: 1,
        items: slimItemsExpression(),
      },
    },
    { $unwind: { path: "$items", preserveNullAndEmptyArrays: false } },
  ];
}

export async function aggregateDashboardPeriod(from, to, locationId = "all") {
  return withCrmCache(
    hashCacheParts(["dash-period", from, to, locationId || "all"]),
    async () => {
      const rows = await Order.aggregate([
        ...getCompletedSalesStages(from, to, locationId),
        slimCompletedSaleStage(),
        saleFieldsStage(),
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  orders: { $sum: 1 },
                  revenue: { $sum: { $ifNull: ["$totalZl", 0] } },
                  products: { $sum: "$productRevenue" },
                  cashback: { $sum: "$cashbackAppliedZl" },
                  promo: { $sum: "$promoDiscountZl" },
                },
              },
            ],
            days: [
              {
                $group: {
                  _id: "$dateKey",
                  revenue: { $sum: { $ifNull: ["$totalZl", 0] } },
                  orders: { $sum: 1 },
                  customers: { $addToSet: "$userTelegramId" },
                },
              },
              { $sort: { _id: 1 } },
            ],
            locations: [
              {
                $group: {
                  _id: "$locationKey",
                  revenue: { $sum: { $ifNull: ["$totalZl", 0] } },
                  orders: { $sum: 1 },
                  customers: { $addToSet: "$userTelegramId" },
                },
              },
            ],
            customers: [
              {
                $group: {
                  _id: "$userTelegramId",
                  orders: { $sum: 1 },
                  revenue: { $sum: { $ifNull: ["$totalZl", 0] } },
                },
              },
            ],
            locationBuyers: [
              {
                $group: {
                  _id: {
                    locationKey: "$locationKey",
                    userTelegramId: "$userTelegramId",
                  },
                  orders: { $sum: 1 },
                },
              },
            ],
          },
        },
      ]).option({ allowDiskUse: true });

      return rows?.[0] || {
        totals: [],
        days: [],
        locations: [],
        customers: [],
        locationBuyers: [],
      };
    },
    crmCacheTtlMs(to)
  );
}

export async function aggregateDashboardProducts(from, to, locationId = "all") {
  return withCrmCache(
    hashCacheParts(["dash-products", from, to, locationId || "all"]),
    async () => {
      const rows = await Order.aggregate([
        ...completedSaleItemStages(from, to, locationId),
        {
          $facet: {
            sales: [
              {
                $unwind: {
                  path: "$items.flavors",
                  preserveNullAndEmptyArrays: false,
                },
              },
              {
                $group: {
                  _id: {
                    productKey: { $ifNull: ["$items.productKey", ""] },
                    productId: {
                      $toString: { $ifNull: ["$items.productId", ""] },
                    },
                    dateKey: {
                      $dateToString: {
                        format: "%Y-%m-%d",
                        date: "$crmSaleDate",
                        timezone: CRM_TIME_ZONE,
                      },
                    },
                  },
                  productTitle1: { $first: "$items.productTitle1" },
                  productTitle2: { $first: "$items.productTitle2" },
                  orderImgUrl: { $first: "$items.orderImgUrl" },
                  sold: { $sum: paidFlavorQtyExpression() },
                  revenue: {
                    $sum: {
                      $multiply: [
                        paidFlavorQtyExpression(),
                        { $ifNull: ["$items.flavors.unitPrice", 0] },
                      ],
                    },
                  },
                },
              },
            ],
            buyers: [
              {
                $group: {
                  _id: {
                    productKey: { $ifNull: ["$items.productKey", ""] },
                    productId: {
                      $toString: { $ifNull: ["$items.productId", ""] },
                    },
                  },
                  buyers: { $addToSet: "$userTelegramId" },
                  productTitle1: { $first: "$items.productTitle1" },
                  productTitle2: { $first: "$items.productTitle2" },
                  orderImgUrl: { $first: "$items.orderImgUrl" },
                },
              },
            ],
          },
        },
      ]).option({ allowDiskUse: true });

      return rows?.[0] || { sales: [], buyers: [] };
    },
    crmCacheTtlMs(to)
  );
}

export async function aggregateProductRepeats(from, to, locationId = "all") {
  return withCrmCache(
    hashCacheParts(["dash-product-repeats", from, to, locationId || "all"]),
    async () => {
      const rows = await Order.aggregate([
        ...completedSaleItemStages(from, to, locationId),
        {
          $group: {
            _id: {
              productKey: { $ifNull: ["$items.productKey", ""] },
              productId: {
                $toString: { $ifNull: ["$items.productId", ""] },
              },
              userTelegramId: "$userTelegramId",
            },
            orders: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            productKey: "$_id.productKey",
            productId: "$_id.productId",
            userTelegramId: "$_id.userTelegramId",
            orders: 1,
            boughtBefore: { $literal: 0 },
          },
        },
        {
          $unionWith: {
            coll: Order.collection.collectionName,
            pipeline: [
              ...completedSaleItemStages(null, from, locationId),
              {
                $group: {
                  _id: {
                    productKey: { $ifNull: ["$items.productKey", ""] },
                    productId: {
                      $toString: { $ifNull: ["$items.productId", ""] },
                    },
                    userTelegramId: "$userTelegramId",
                  },
                },
              },
              {
                $project: {
                  _id: 0,
                  productKey: "$_id.productKey",
                  productId: "$_id.productId",
                  userTelegramId: "$_id.userTelegramId",
                  orders: { $literal: 0 },
                  boughtBefore: { $literal: 1 },
                },
              },
            ],
          },
        },
        {
          $group: {
            _id: {
              productKey: "$productKey",
              productId: "$productId",
              userTelegramId: "$userTelegramId",
            },
            orders: { $sum: "$orders" },
            boughtBefore: { $max: "$boughtBefore" },
          },
        },
        { $match: { orders: { $gte: 1 } } },
        {
          $group: {
            _id: {
              productKey: "$_id.productKey",
              productId: "$_id.productId",
            },
            buyers: { $sum: 1 },
            repeatBuyers: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      { $eq: ["$boughtBefore", 1] },
                      { $gte: ["$orders", 2] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]).option({ allowDiskUse: true });

      return rows || [];
    },
    crmCacheTtlMs(to)
  );
}

export async function aggregateLocationRepeats(from, to) {
  return withCrmCache(
    hashCacheParts(["dash-location-repeats", from, to]),
    async () => {
      const rows = await Order.aggregate([
        ...getCompletedSalesStages(from, to, "all"),
        {
          $project: {
            userTelegramId: 1,
            deliveryType: 1,
            deliveryMethod: 1,
            pickupPointId: 1,
          },
        },
        {
          $addFields: {
            locationKey: locationKeyExpression(),
          },
        },
        {
          $group: {
            _id: {
              locationKey: "$locationKey",
              userTelegramId: "$userTelegramId",
            },
            orders: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            locationKey: "$_id.locationKey",
            userTelegramId: "$_id.userTelegramId",
            orders: 1,
            boughtBefore: { $literal: 0 },
          },
        },
        {
          $unionWith: {
            coll: Order.collection.collectionName,
            pipeline: [
              ...getCompletedSalesStages(null, from, "all"),
              {
                $project: {
                  userTelegramId: 1,
                  deliveryType: 1,
                  deliveryMethod: 1,
                  pickupPointId: 1,
                },
              },
              {
                $addFields: {
                  locationKey: locationKeyExpression(),
                },
              },
              {
                $group: {
                  _id: {
                    locationKey: "$locationKey",
                    userTelegramId: "$userTelegramId",
                  },
                },
              },
              {
                $project: {
                  _id: 0,
                  locationKey: "$_id.locationKey",
                  userTelegramId: "$_id.userTelegramId",
                  orders: { $literal: 0 },
                  boughtBefore: { $literal: 1 },
                },
              },
            ],
          },
        },
        {
          $group: {
            _id: {
              locationKey: "$locationKey",
              userTelegramId: "$userTelegramId",
            },
            orders: { $sum: "$orders" },
            boughtBefore: { $max: "$boughtBefore" },
          },
        },
        { $match: { orders: { $gte: 1 } } },
        {
          $group: {
            _id: "$_id.locationKey",
            customers: { $sum: 1 },
            repeatCustomers: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      { $eq: ["$boughtBefore", 1] },
                      { $gte: ["$orders", 2] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]).option({ allowDiskUse: true });

      return rows || [];
    },
    crmCacheTtlMs(to)
  );
}

export async function aggregateRetention(from, to, locationId = "all") {
  return withCrmCache(
    hashCacheParts(["dash-retention", from, to, locationId || "all"]),
    async () => {
      const rows = await Order.aggregate([
        ...getCompletedSalesStages(null, to, locationId),
        {
          $project: {
            _id: 0,
            userTelegramId: 1,
            crmSaleDate: 1,
            totalZl: 1,
          },
        },
        {
          $setWindowFields: {
            partitionBy: "$userTelegramId",
            sortBy: { crmSaleDate: 1 },
            output: {
              prevDate: {
                $shift: {
                  output: "$crmSaleDate",
                  by: -1,
                },
              },
            },
          },
        },
        {
          $match: {
            crmSaleDate: {
              ...(from ? { $gte: from } : {}),
              ...(to ? { $lt: to } : {}),
            },
            prevDate: { $ne: null },
          },
        },
        {
          $group: {
            _id: null,
            repeatRevenue: { $sum: { $ifNull: ["$totalZl", 0] } },
            intervalMs: {
              $sum: { $subtract: ["$crmSaleDate", "$prevDate"] },
            },
            intervalCount: { $sum: 1 },
          },
        },
      ]).option({ allowDiskUse: true });

      const row = rows?.[0] || {};
      const intervalCount = Number(row.intervalCount || 0);
      return {
        averageIntervalDays:
          intervalCount > 0
            ? Number((Number(row.intervalMs || 0) / intervalCount / 86400000).toFixed(1))
            : 0,
        repeatRevenue: money(row.repeatRevenue),
      };
    },
    crmCacheTtlMs(to)
  );
}

export async function aggregateFirstSales(locationId = "all") {
  return withCrmCache(
    hashCacheParts(["dash-first-sales", locationId || "all"]),
    async () => {
      const match = {
        ...getCompletedOrderMatch(),
      };
      const locationMatch = getLocationMongoMatch(locationId);
      const rows = await Order.aggregate([
        {
          $match: locationMatch
            ? { $and: [match, locationMatch] }
            : match,
        },
        {
          $project: {
            userTelegramId: 1,
            deliveryType: 1,
            deliveryMethod: 1,
            shippedAt: 1,
            inpostTrackingAddedAt: 1,
            completedAt: 1,
            stockCommittedAt: 1,
            updatedAt: 1,
            createdAt: 1,
          },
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

      const map = new Map();
      for (const row of rows) {
        const id = String(row?._id || "").trim();
        if (!id || !row?.firstSaleAt) continue;
        map.set(id, new Date(row.firstSaleAt));
      }
      return map;
    },
    5 * 60_000
  );
}

export async function aggregateCanceledPeriod(from, to) {
  return withCrmCache(
    hashCacheParts(["dash-canceled", from, to]),
    async () => {
      return Order.aggregate([
        {
          $match: {
            ...getCrmCountableOrderMatch(),
            status: { $in: ["canceled", "annulled"] },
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
              $cond: [{ $eq: ["$status", "annulled"] }, "$annulledAt", "$canceledAt"],
            },
            locationKey: locationKeyExpression(),
          },
        },
        {
          $match: {
            crmCanceledAt: {
              ...(from ? { $gte: from } : {}),
              ...(to ? { $lt: to } : {}),
            },
          },
        },
        {
          $addFields: {
            dateKey: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: "$crmCanceledAt",
                timezone: CRM_TIME_ZONE,
              },
            },
          },
        },
        {
          $facet: {
            total: [{ $count: "count" }],
            days: [
              {
                $group: {
                  _id: "$dateKey",
                  cancellations: { $sum: 1 },
                },
              },
            ],
            locations: [
              {
                $group: {
                  _id: "$locationKey",
                  cancellations: { $sum: 1 },
                },
              },
            ],
          },
        },
      ]).option({ allowDiskUse: true });
    },
    crmCacheTtlMs(to)
  ).then((rows) => rows?.[0] || { total: [], days: [], locations: [] });
}

export async function aggregateSaleDates(from, to, locationId = "all") {
  return withCrmCache(
    hashCacheParts(["dash-sale-dates", from, to, locationId || "all"]),
    async () => {
      return Order.aggregate([
        ...getCompletedSalesStages(from, to, locationId),
        {
          $project: {
            userTelegramId: 1,
            crmSaleDate: 1,
            totalZl: 1,
          },
        },
        { $sort: { userTelegramId: 1, crmSaleDate: 1 } },
      ]).option({ allowDiskUse: true });
    },
    crmCacheTtlMs(to)
  );
}

export async function aggregateProductFirstPurchases(
  to,
  locationId = "all",
  telegramIds = null
) {
  const ids = Array.isArray(telegramIds)
    ? [...new Set(telegramIds.map((id) => String(id || "").trim()).filter(Boolean))]
    : null;

  if (ids && ids.length === 0) return [];

  return withCrmCache(
    hashCacheParts(["dash-product-first", to, locationId || "all", ids]),
    async () => {
      const match = { ...getCompletedOrderMatch() };
      if (ids) match.userTelegramId = { $in: ids };
      const locationMatch = getLocationMongoMatch(locationId);
      return Order.aggregate([
        {
          $match: locationMatch ? { $and: [match, locationMatch] } : match,
        },
        {
          $addFields: {
            crmSaleDate: getSaleDateExpression(),
          },
        },
        { $match: { crmSaleDate: { $lt: to } } },
        { $unwind: "$items" },
        {
          $group: {
            _id: {
              userTelegramId: "$userTelegramId",
              productKey: { $ifNull: ["$items.productKey", ""] },
              productId: { $toString: { $ifNull: ["$items.productId", ""] } },
            },
            firstSaleAt: { $min: "$crmSaleDate" },
          },
        },
      ]).option({ allowDiskUse: true });
    },
    5 * 60_000
  );
}

export function readTotals(periodAgg) {
  const row = periodAgg?.totals?.[0] || {};
  const orders = Number(row.orders || 0);
  const revenue = money(row.revenue);
  const products = money(row.products);
  const cashback = money(row.cashback);
  const promo = money(row.promo);
  return {
    orders,
    revenue,
    products,
    cashback,
    promo,
    delivery: money(revenue - products),
    collected: money(revenue - cashback - promo),
    averageCheck: orders > 0 ? money(revenue / orders) : 0,
  };
}

export function buildMetricsFromAgg({
  periodAgg,
  firstSaleByUser,
  from,
  to,
  canceledCount,
}) {
  const totals = readTotals(periodAgg);
  const customers = (periodAgg?.customers || []).filter((row) =>
    String(row?._id || "").trim()
  );

  let newCustomers = 0;
  let repeatCustomers = 0;

  for (const row of customers) {
    const telegramId = String(row._id || "").trim();
    const firstSaleAt = firstSaleByUser.get(telegramId);
    const ordersInPeriod = Number(row.orders || 0);
    if (firstSaleAt && firstSaleAt >= from && firstSaleAt < to) {
      newCustomers += 1;
    }
    if (firstSaleAt && (firstSaleAt < from || ordersInPeriod >= 2)) {
      repeatCustomers += 1;
    }
  }

  const customersCount = customers.length;
  const finalOrdersCount = totals.orders + Number(canceledCount || 0);

  return {
    revenue: totals.revenue,
    orders: totals.orders,
    averageCheck: totals.averageCheck,
    customers: customersCount,
    newCustomers,
    newCustomersPercent:
      customersCount > 0
        ? Number(((newCustomers / customersCount) * 100).toFixed(1))
        : 0,
    repeatCustomers,
    repeatCustomersPercent:
      customersCount > 0
        ? Number(((repeatCustomers / customersCount) * 100).toFixed(1))
        : 0,
    cancellations: Number(canceledCount || 0),
    cancellationsPercent:
      finalOrdersCount > 0
        ? Number(
            ((Number(canceledCount || 0) / finalOrdersCount) * 100).toFixed(1)
          )
        : 0,
  };
}

function productIdentity(productKey, productId) {
  const key = String(productKey || "").trim();
  if (key) return `key:${key}`;
  const id = String(productId || "").trim();
  return id ? `id:${id}` : "";
}

function collectProductAgg(rows = []) {
  const map = new Map();
  for (const row of rows) {
    const identity = productIdentity(row?._id?.productKey, row?._id?.productId);
    if (!identity) continue;
    if (!map.has(identity)) {
      map.set(identity, {
        productId: String(row?._id?.productId || ""),
        productKey: String(row?._id?.productKey || ""),
        productTitle1: String(row?.productTitle1 || ""),
        productTitle2: String(row?.productTitle2 || ""),
        orderImgUrl: String(row?.orderImgUrl || ""),
        revenue: 0,
        sold: 0,
        dailyRevenue: new Map(),
        buyers: new Set(),
      });
    }
    const item = map.get(identity);
    item.revenue += Number(row.revenue || 0);
    item.sold += Number(row.sold || 0);
    const dateKey = String(row?._id?.dateKey || "");
    if (dateKey) {
      item.dailyRevenue.set(
        dateKey,
        Number(item.dailyRevenue.get(dateKey) || 0) + Number(row.revenue || 0)
      );
    }
    for (const buyer of row.buyers || []) {
      const id = String(buyer || "").trim();
      if (id) item.buyers.add(id);
    }
  }
  return map;
}

export async function buildProductPerformanceFromAgg({
  currentAgg,
  previousAgg,
  productFirstPurchases,
  range,
  hasComparison,
}) {
  const { products, categories } = await loadProductCatalog();
  const currentSales = collectProductAgg(currentAgg?.products || []);
  const previousSales = collectProductAgg(previousAgg?.products || []);
  currentAgg.productBuyerCounts = new Map();
  for (const row of currentAgg?.productBuyers || []) {
    const identity = productIdentity(row?._id?.productKey, row?._id?.productId);
    const telegramId = String(row?._id?.userTelegramId || "").trim();
    if (!identity || !telegramId) continue;
    if (!currentAgg.productBuyerCounts.has(identity)) {
      currentAgg.productBuyerCounts.set(identity, new Map());
    }
    currentAgg.productBuyerCounts.get(identity).set(telegramId, Number(row.orders || 0));
  }

  const firstByProductUser = new Map();
  for (const row of productFirstPurchases || []) {
    const identity = productIdentity(row?._id?.productKey, row?._id?.productId);
    const telegramId = String(row?._id?.userTelegramId || "").trim();
    if (!identity || !telegramId || !row?.firstSaleAt) continue;
    if (!firstByProductUser.has(identity)) firstByProductUser.set(identity, new Map());
    firstByProductUser.get(identity).set(telegramId, new Date(row.firstSaleAt));
  }

  const categoryTitleByKey = new Map(
    categories.map((category) => [
      String(category?.key || ""),
      String(category?.title || category?.key || "Без категории"),
    ])
  );

  const productByIdentity = new Map();
  for (const product of products) {
    const productKey = String(product?.productKey || "").trim();
    const productId = String(product?._id || "").trim();
    if (productKey) productByIdentity.set(`key:${productKey}`, product);
    if (productId) productByIdentity.set(`id:${productId}`, product);
  }

  const identities = new Set([...currentSales.keys(), ...previousSales.keys()]);
  for (const product of products) {
    const productKey = String(product?.productKey || "").trim();
    const productId = String(product?._id || "").trim();
    if (productKey) identities.add(`key:${productKey}`);
    else if (productId) identities.add(`id:${productId}`);
  }

  const periodDays = Math.max(
    1,
    Math.ceil((range.to.getTime() - range.from.getTime()) / 86400000)
  );

  const rows = Array.from(identities)
    .map((identity) => {
      const currentRow = currentSales.get(identity);
      const previousRow = previousSales.get(identity);
      let product = productByIdentity.get(identity);
      if (!product) {
        const fallbackKey = String(
          currentRow?.productKey || previousRow?.productKey || ""
        ).trim();
        const fallbackId = String(
          currentRow?.productId || previousRow?.productId || ""
        ).trim();
        if (fallbackKey) product = productByIdentity.get(`key:${fallbackKey}`);
        if (!product && fallbackId) product = productByIdentity.get(`id:${fallbackId}`);
        if (!product) return null;
      }

      const stock = getProductStock(product);
      const revenue = money(currentRow?.revenue);
      const previousRevenue = money(previousRow?.revenue);
      const sold = Number(currentRow?.sold || 0);
      const averageDailySold = sold / periodDays;
      const days =
        averageDailySold > 0
          ? Number((stock.availableQty / averageDailySold).toFixed(1))
          : null;

      const buyers = currentRow?.buyers || new Set();
      const buyerOrderCount = currentAgg?.productBuyerCounts?.get(identity) || new Map();
      let repeatBuyers = 0;
      const firstMap = firstByProductUser.get(identity);
      for (const buyer of buyers) {
        const firstSaleAt = firstMap?.get(buyer);
        const ordersInPeriod = Number(buyerOrderCount.get(buyer) || 0);
        if ((firstSaleAt && firstSaleAt < range.from) || ordersInPeriod >= 2) {
          repeatBuyers += 1;
        }
      }

      const productTitle = [product?.title1 || "", product?.title2 || ""]
        .filter(Boolean)
        .join(" ")
        .trim();

      return {
        id: String(product?._id || currentRow?.productId || identity),
        productKey: String(product?.productKey || currentRow?.productKey || ""),
        name: productTitle || String(product?.productKey || "Товар"),
        categoryKey: String(product?.categoryKey || ""),
        category:
          categoryTitleByKey.get(String(product?.categoryKey || "")) ||
          "Без категории",
        imageUrl: String(product?.orderImgUrl || currentRow?.orderImgUrl || ""),
        revenue,
        previousRevenue,
        sold,
        buyers: buyers.size,
        repeatBuyers,
        repeatPercent:
          buyers.size > 0
            ? Number(((repeatBuyers / buyers.size) * 100).toFixed(1))
            : 0,
        trend: hasComparison ? percentChange(revenue, previousRevenue) : null,
        stock: stock.totalQty,
        reserved: stock.reservedQty,
        availableStock: stock.availableQty,
        unitPrice: Number(product?.price || 0),
        stockValue: money(stock.totalQty * Number(product?.price || 0)),
        days,
        spark: Array.from(currentRow?.dailyRevenue?.entries?.() || [])
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([, value]) => money(value)),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.revenue - a.revenue);

  return {
    rows,
    categories: [
      "Все категории",
      ...Array.from(
        new Set(
          categories
            .map((category) => String(category?.title || category?.key || "").trim())
            .filter(Boolean)
        )
      ),
    ],
  };
}

function locationName(identity, pickupTitleById) {
  if (String(identity).startsWith("pickup:")) {
    return {
      name: pickupTitleById.get(String(identity).slice(7)) || "Точка самовывоза",
      type: "pickup",
    };
  }
  if (identity === "delivery:courier") {
    return { name: "Доставка — Варшава", type: "courier" };
  }
  if (identity === "delivery:inpost") {
    return { name: "InPost / Польша", type: "inpost" };
  }
  if (identity === "delivery:dpd") {
    return { name: "DPD", type: "dpd" };
  }
  return { name: "Другое", type: "other" };
}

export async function buildLocationPerformanceFromAgg({
  currentAgg,
  previousAgg,
  currentCanceledAgg,
  previousCanceledAgg,
  firstSalesByLocation,
  hasComparison,
  currentFrom,
  previousFrom,
}) {
  const pickupPoints = await PickupPoint.find({})
    .select({ title: 1, address: 1, key: 1 })
    .lean();

  const pickupTitleById = new Map(
    pickupPoints.map((point) => [
      String(point?._id || ""),
      String(point?.title || point?.address || point?.key || "Точка самовывоза"),
    ])
  );

  currentAgg.locationBuyerCounts = new Map();
  previousAgg = previousAgg || {};
  previousAgg.locationBuyerCounts = new Map();
  for (const row of currentAgg?.locationBuyers || []) {
    const locationKey = String(row?._id?.locationKey || "");
    const telegramId = String(row?._id?.userTelegramId || "").trim();
    if (!locationKey || !telegramId) continue;
    if (!currentAgg.locationBuyerCounts.has(locationKey)) {
      currentAgg.locationBuyerCounts.set(locationKey, new Map());
    }
    currentAgg.locationBuyerCounts.get(locationKey).set(telegramId, Number(row.orders || 0));
  }
  for (const row of previousAgg?.locationBuyers || []) {
    const locationKey = String(row?._id?.locationKey || "");
    const telegramId = String(row?._id?.userTelegramId || "").trim();
    if (!locationKey || !telegramId) continue;
    if (!previousAgg.locationBuyerCounts.has(locationKey)) {
      previousAgg.locationBuyerCounts.set(locationKey, new Map());
    }
    previousAgg.locationBuyerCounts.get(locationKey).set(telegramId, Number(row.orders || 0));
  }

  const currentMap = new Map(
    (currentAgg?.locations || []).map((row) => [row._id, row])
  );
  const previousMap = new Map(
    (previousAgg?.locations || []).map((row) => [row._id, row])
  );
  const currentCanceled = new Map(
    (currentCanceledAgg?.locations || []).map((row) => [
      row._id,
      Number(row.cancellations || 0),
    ])
  );
  const previousCanceled = new Map(
    (previousCanceledAgg?.locations || []).map((row) => [
      row._id,
      Number(row.cancellations || 0),
    ])
  );

  const identities = new Set([
    ...currentMap.keys(),
    ...previousMap.keys(),
    ...currentCanceled.keys(),
    ...previousCanceled.keys(),
  ]);

  for (const point of pickupPoints) {
    const title = String(point?.title || point?.key || "").trim().toLowerCase();
    const key = String(point?.key || "").trim().toLowerCase();
    const isDeliveryPoint =
      title === "курьер" ||
      title === "courier" ||
      title === "inpost" ||
      key === "delivery" ||
      key === "delivery-2";
    const isTestPoint = key === "elfduck-test" || title.includes("test");
    if (isDeliveryPoint || isTestPoint) continue;
    identities.add(`pickup:${String(point._id)}`);
  }

  const rows = Array.from(identities).map((identity) => {
    const currentRow = currentMap.get(identity) || {};
    const previousRow = previousMap.get(identity) || {};
    const revenue = money(currentRow.revenue);
    const previousRevenue = money(previousRow.revenue);
    const orders = Number(currentRow.orders || 0);
    const previousOrders = Number(previousRow.orders || 0);
    const customers = Array.isArray(currentRow.customers)
      ? currentRow.customers.map((id) => String(id || "").trim()).filter(Boolean)
      : [];
    const previousCustomers = Array.isArray(previousRow.customers)
      ? previousRow.customers.map((id) => String(id || "").trim()).filter(Boolean)
      : [];

    const firstMap = firstSalesByLocation.get(identity) || new Map();
    const currentBuyerOrders = currentAgg?.locationBuyerCounts?.get(identity) || new Map();
    const previousBuyerOrders = previousAgg?.locationBuyerCounts?.get(identity) || new Map();
    const repeatCustomers = customers.filter((id) => {
      const firstSaleAt = firstMap.get(id);
      const ordersInPeriod = Number(currentBuyerOrders.get(id) || 0);
      return Boolean((firstSaleAt && firstSaleAt < currentFrom) || ordersInPeriod >= 2);
    }).length;
    const previousRepeat = previousCustomers.filter((id) => {
      const firstSaleAt = firstMap.get(id);
      const ordersInPeriod = Number(previousBuyerOrders.get(id) || 0);
      return Boolean((firstSaleAt && firstSaleAt < previousFrom) || ordersInPeriod >= 2);
    }).length;

    const cancellations = Number(currentCanceled.get(identity) || 0);
    const previousCancellations = Number(previousCanceled.get(identity) || 0);
    const meta = locationName(identity, pickupTitleById);

    return {
      id: identity,
      name: meta.name,
      type: meta.type,
      revenue,
      previousRevenue: hasComparison ? previousRevenue : null,
      revenueChange: hasComparison ? percentChange(revenue, previousRevenue) : null,
      orders,
      previousOrders: hasComparison ? previousOrders : null,
      ordersChange: hasComparison ? percentChange(orders, previousOrders) : null,
      averageCheck: orders > 0 ? money(revenue / orders) : 0,
      previousAverageCheck:
        hasComparison && previousOrders > 0
          ? money(previousRevenue / previousOrders)
          : hasComparison
            ? 0
            : null,
      averageCheckChange: hasComparison
        ? percentChange(
            orders > 0 ? revenue / orders : 0,
            previousOrders > 0 ? previousRevenue / previousOrders : 0
          )
        : null,
      customers: customers.length,
      cancellations,
      cancellationsPercent:
        orders + cancellations > 0
          ? Number(((cancellations / (orders + cancellations)) * 100).toFixed(1))
          : 0,
      previousCancellationsPercent: hasComparison
        ? previousOrders + previousCancellations > 0
          ? Number(
              (
                (previousCancellations /
                  (previousOrders + previousCancellations)) *
                100
              ).toFixed(1)
            )
          : 0
        : null,
      cancellationsChangePoints: hasComparison
        ? percentagePoints(
            orders + cancellations > 0
              ? (cancellations / (orders + cancellations)) * 100
              : 0,
            previousOrders + previousCancellations > 0
              ? (previousCancellations /
                  (previousOrders + previousCancellations)) *
                100
              : 0
          )
        : null,
      repeatCustomers,
      repeatPercent:
        customers.length > 0
          ? Number(((repeatCustomers / customers.length) * 100).toFixed(1))
          : 0,
      previousRepeatPercent: hasComparison
        ? previousCustomers.length > 0
          ? Number(((previousRepeat / previousCustomers.length) * 100).toFixed(1))
          : 0
        : null,
      repeatChangePoints: hasComparison
        ? percentagePoints(
            customers.length > 0 ? (repeatCustomers / customers.length) * 100 : 0,
            previousCustomers.length > 0
              ? (previousRepeat / previousCustomers.length) * 100
              : 0
          )
        : null,
    };
  });

  rows.sort((a, b) => b.revenue - a.revenue);
  return { rows };
}

export async function aggregateFirstSalesByLocation(telegramIds = null) {
  const ids = Array.isArray(telegramIds)
    ? [...new Set(telegramIds.map((id) => String(id || "").trim()).filter(Boolean))]
    : null;
  if (ids && ids.length === 0) return new Map();

  return withCrmCache(
    hashCacheParts(["dash-first-sales-by-location", ids]),
    async () => {
      const match = { ...getCompletedOrderMatch() };
      if (ids) match.userTelegramId = { $in: ids };
      const rows = await Order.aggregate([
        { $match: match },
        {
          $addFields: {
            crmSaleDate: getSaleDateExpression(),
            locationKey: locationKeyExpression(),
          },
        },
        {
          $group: {
            _id: {
              locationKey: "$locationKey",
              userTelegramId: "$userTelegramId",
            },
            firstSaleAt: { $min: "$crmSaleDate" },
          },
        },
      ]).option({ allowDiskUse: true });

      const map = new Map();
      for (const row of rows) {
        const locationKey = String(row?._id?.locationKey || "");
        const telegramId = String(row?._id?.userTelegramId || "").trim();
        if (!locationKey || !telegramId || !row?.firstSaleAt) continue;
        if (!map.has(locationKey)) map.set(locationKey, new Map());
        map.get(locationKey).set(telegramId, new Date(row.firstSaleAt));
      }
      return map;
    },
    5 * 60_000
  );
}

export async function buildTopPartnersFromCustomers(customers = []) {
  const { partners, invitedUsers } = await loadPartnerDirectory();
  const partnerByTelegramId = new Map(
    partners.map((partner) => [String(partner?.telegramId || "").trim(), partner])
  );
  const statsByPartner = new Map();

  for (const partner of partners) {
    const telegramId = String(partner?.telegramId || "").trim();
    if (!telegramId) continue;
    statsByPartner.set(telegramId, {
      invitedIds: new Set(),
      buyerIds: new Set(),
      revenue: 0,
      orders: 0,
    });
  }

  const inviterByUserId = new Map();
  for (const user of invitedUsers) {
    const userTelegramId = String(user?.telegramId || "").trim();
    const inviterTelegramId = String(
      user?.referral?.invitedByTelegramId || ""
    ).trim();
    if (!userTelegramId || !inviterTelegramId || !partnerByTelegramId.has(inviterTelegramId)) {
      continue;
    }
    inviterByUserId.set(userTelegramId, inviterTelegramId);
    statsByPartner.get(inviterTelegramId)?.invitedIds.add(userTelegramId);
  }

  for (const row of customers) {
    const buyerTelegramId = String(row?._id || "").trim();
    const inviterTelegramId = inviterByUserId.get(buyerTelegramId);
    const stats = statsByPartner.get(inviterTelegramId);
    if (!stats) continue;
    stats.buyerIds.add(buyerTelegramId);
    stats.orders += Number(row.orders || 0);
    stats.revenue += Number(row.revenue || 0);
  }

  const rows = partners
    .map((partner) => {
      const telegramId = String(partner?.telegramId || "").trim();
      const stats = statsByPartner.get(telegramId);
      const invited = stats?.invitedIds.size || 0;
      const buyers = stats?.buyerIds.size || 0;
      const orders = Number(stats?.orders || 0);
      const revenue = money(stats?.revenue);
      return {
        id: String(partner?._id || telegramId),
        telegramId,
        username:
          String(partner?.username || "").trim() ||
          [partner?.firstName || "", partner?.lastName || ""].filter(Boolean).join(" ").trim() ||
          telegramId,
        referralCode: String(partner?.referral?.code || ""),
        invited,
        buyers,
        orders,
        conversion: invited > 0 ? Number(((buyers / invited) * 100).toFixed(1)) : 0,
        revenue,
        averageCheck: orders > 0 ? money(revenue / orders) : 0,
      };
    })
    .filter((partner) => partner.invited > 0)
    .sort((a, b) => b.revenue - a.revenue);

  return { rows };
}

export function buildRetentionFromDates(saleDates, from, to) {
  const byCustomer = new Map();
  for (const row of saleDates || []) {
    const telegramId = String(row?.userTelegramId || "").trim();
    if (!telegramId) continue;
    if (!byCustomer.has(telegramId)) byCustomer.set(telegramId, []);
    byCustomer.get(telegramId).push(row);
  }

  let repeatRevenue = 0;
  let intervalTotalMs = 0;
  let intervalCount = 0;

  for (const orders of byCustomer.values()) {
    for (let index = 1; index < orders.length; index += 1) {
      const orderDate = new Date(orders[index].crmSaleDate);
      if (orderDate < from || orderDate >= to) continue;
      repeatRevenue += Number(orders[index].totalZl || 0);
      const intervalMs =
        orderDate.getTime() - new Date(orders[index - 1].crmSaleDate).getTime();
      if (intervalMs >= 0) {
        intervalTotalMs += intervalMs;
        intervalCount += 1;
      }
    }
  }

  return {
    averageIntervalDays:
      intervalCount > 0
        ? Number((intervalTotalMs / intervalCount / 86400000).toFixed(1))
        : 0,
    repeatRevenue: money(repeatRevenue),
  };
}

export function canceledCountForLocation(canceledAgg, locationId) {
  if (!locationId || locationId === "all") {
    return Number(canceledAgg?.total?.[0]?.count || 0);
  }
  const row = (canceledAgg?.locations || []).find((item) => item._id === locationId);
  return Number(row?.cancellations || 0);
}
