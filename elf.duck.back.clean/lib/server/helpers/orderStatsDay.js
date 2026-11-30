/** Stats day helpers — no imports from chunk*.js (avoid circular deps). */

export const STATS_ORDERS_LOOKBACK_MS = 10 * 24 * 60 * 60 * 1000;

/** «Я на месте» — не пізніше ніж через 3 доби після збірки замовлення. */
export const PICKUP_ARRIVAL_NOTIFY_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export function getPickupOrderFulfillmentAnchor(order) {
  if (!order) return null;
  return order.stockCommittedAt || order.createdAt || null;
}

/** Assembled pickup older than max age — arrival notify + today-stats complete blocked. */
export function isPickupArrivalNotifyStale(
  order,
  now = new Date(),
  maxAgeMs = PICKUP_ARRIVAL_NOTIFY_MAX_AGE_MS
) {
  const anchor = getPickupOrderFulfillmentAnchor(order);
  if (!anchor) return false;
  const ageMs = new Date(now).getTime() - new Date(anchor).getTime();
  return Number.isFinite(ageMs) && ageMs > maxAgeMs;
}

export function getWarsawDayKey(dateLike = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(dateLike));

  const year = parts.find((p) => p.type === "year")?.value || "0000";
  const month = parts.find((p) => p.type === "month")?.value || "00";
  const day = parts.find((p) => p.type === "day")?.value || "00";

  return `${year}-${month}-${day}`;
}

export function getOrderStatsFulfillmentKind(order) {
  const deliveryType = String(order?.deliveryType || "")
    .trim()
    .toLowerCase();
  const deliveryMethod = String(order?.deliveryMethod || "")
    .trim()
    .toLowerCase();

  if (deliveryType === "delivery" && deliveryMethod === "courier") {
    return "courier";
  }
  if (deliveryType === "delivery" && deliveryMethod === "inpost") {
    return "inpost";
  }
  if (deliveryType === "pickup") {
    return "pickup";
  }
  return "other";
}

/**
 * День у «СТАТИСТИКА ДНЯ» / Google tiers:
 * - pickup: completed/done
 * - courier: completed/done (у ТГ підпис «Доставлен»; день = completedAt, або deliveredAt якщо пізніше натиснули)
 * - inpost: shipped + shippedAt
 */
export function shouldCountOrderInDailyStats(order) {
  if (!order) return false;

  const status = String(order?.status || "").trim().toLowerCase();
  if (["canceled", "annulled"].includes(status)) return false;

  const kind = getOrderStatsFulfillmentKind(order);

  if (kind === "inpost") {
    return status === "shipped" && Boolean(order?.shippedAt);
  }

  if (kind === "courier") {
    return ["completed", "done"].includes(status);
  }

  if (kind === "pickup") {
    return ["completed", "done"].includes(status);
  }

  return ["completed", "done", "shipped"].includes(status);
}

export function getOrderStatsDayAnchor(order) {
  if (!order) return null;

  const kind = getOrderStatsFulfillmentKind(order);

  if (kind === "inpost") {
    return order.shippedAt || null;
  }

  if (kind === "courier") {
    return (
      order.deliveredAt ||
      order.completedAt ||
      order.stockCommittedAt ||
      null
    );
  }

  return order.completedAt || order.stockCommittedAt || order.createdAt || null;
}

export function getOrderStatsDayKey(order) {
  const anchor = getOrderStatsDayAnchor(order);
  if (!anchor) return "";
  return getWarsawDayKey(anchor);
}

export function orderBelongsToStatsDay(order, dayKey) {
  if (!dayKey) return false;
  if (!shouldCountOrderInDailyStats(order)) return false;
  return getOrderStatsDayKey(order) === dayKey;
}

function pickupStatsTimeOr(since) {
  return {
    $or: [
      { completedAt: { $gte: since } },
      { stockCommittedAt: { $gte: since } },
      {
        completedAt: null,
        stockCommittedAt: null,
        createdAt: { $gte: since },
      },
    ],
  };
}

export function buildStatsOrdersMongoFilter(match, sinceDate) {
  const since =
    sinceDate instanceof Date
      ? sinceDate
      : new Date(Date.now() - STATS_ORDERS_LOOKBACK_MS);

  const base = { ...match };

  const deliveryType = String(base.deliveryType || "").trim().toLowerCase();
  const deliveryMethod = String(base.deliveryMethod || "").trim().toLowerCase();

  if (deliveryType === "delivery" && deliveryMethod === "courier") {
    const { deliveryType: _dt, deliveryMethod: _dm, ...rest } = base;
    return {
      ...rest,
      deliveryType: "delivery",
      deliveryMethod: "courier",
      status: { $in: ["completed", "done"] },
      $or: [
        { completedAt: { $gte: since } },
        { deliveredAt: { $gte: since } },
        {
          completedAt: null,
          deliveredAt: null,
          stockCommittedAt: { $gte: since },
        },
      ],
    };
  }

  if (deliveryType === "delivery" && deliveryMethod === "inpost") {
    const { deliveryType: _dt, deliveryMethod: _dm, ...rest } = base;
    return {
      ...rest,
      deliveryType: "delivery",
      deliveryMethod: "inpost",
      status: "shipped",
      shippedAt: { $gte: since },
    };
  }

  if (base.pickupPointId) {
    return {
      ...base,
      status: { $in: ["completed", "done"] },
      ...pickupStatsTimeOr(since),
    };
  }

  return {
    ...base,
    $or: [
      {
        deliveryType: "pickup",
        status: { $in: ["completed", "done"] },
        ...pickupStatsTimeOr(since),
      },
      {
        deliveryType: "delivery",
        deliveryMethod: "courier",
        status: { $in: ["completed", "done"] },
        $or: [
          { completedAt: { $gte: since } },
          { deliveredAt: { $gte: since } },
          {
            completedAt: null,
            deliveredAt: null,
            stockCommittedAt: { $gte: since },
          },
        ],
      },
      {
        deliveryType: "delivery",
        deliveryMethod: "inpost",
        status: "shipped",
        shippedAt: { $gte: since },
      },
    ],
  };
}

export const STATS_ORDER_LIST_PROJECTION = {
  userTelegramId: 1,
  orderNo: 1,
  totalZl: 1,
  status: 1,
  payment: 1,
  items: 1,
  cashbackZl: 1,
  createdAt: 1,
  completedAt: 1,
  deliveredAt: 1,
  shippedAt: 1,
  stockCommittedAt: 1,
  deliveryType: 1,
  deliveryMethod: 1,
  pickupPointId: 1,
  pickupPointKey: 1,
  deliveryFeeZl: 1,
  inpostDeliveryFeeZl: 1,
  inpostDeliverySubsidyZl: 1,
};
