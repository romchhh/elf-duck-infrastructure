import User from "../../models/User.js";
import Order from "../../models/Order.js";
import ClientStaffRating from "../../models/ClientStaffRating.js";
import {
  buildStaffClientReviewsAccessParts,
  computeClientStaffScore,
  getClientStaffRatingSummary,
  listClientStaffRatings,
} from "./clientStaffRating.js";

export function escapeCustomerSearch(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isFinishedPurchase(order, options = {}) {
  if (order?.isTestOrder && !options?.includeTestOrders) return false;
  const status = String(order?.status || "");
  if (status === "completed" || status === "done") return true;
  const method = String(order?.deliveryMethod || "");
  return (
    order?.deliveryType === "delivery" &&
    (method === "inpost" || method === "dpd") &&
    status === "shipped"
  );
}

export function purchasePointTitle(order) {
  const point = order?.pickupPointId;
  const pickupTitle =
    point && typeof point === "object"
      ? String(point.title || point.key || "").trim()
      : "";
  if (pickupTitle) return pickupTitle;
  const key = String(order?.pickupPointKey || "").trim();
  const title = String(order?.pickupPointTitle || "").trim();
  if (title) return title;
  if (key) return key;
  if (order?.deliveryType === "delivery") {
    if (order.deliveryMethod === "inpost") return "InPost";
    if (order.deliveryMethod === "dpd") return "DPD";
    if (order.deliveryMethod === "courier") return "Курьер";
  }
  return "";
}

/**
 * Поиск клиента для проверки рекомендации (без оплаты / адреса).
 */
export async function lookupClientsForStaffCheck(rawQuery) {
  const q = String(rawQuery || "")
    .trim()
    .replace(/^@+/, "");

  if (q.length < 2) {
    return {
      ok: true,
      status: "empty",
      message: "Введите минимум 2 символа: @username, имя или Telegram ID.",
      rows: [],
    };
  }

  const escaped = escapeCustomerSearch(q);
  const rx = new RegExp(escaped, "i");
  const or = [
    { username: rx },
    { firstName: rx },
    { lastName: rx },
    { telegramId: rx },
  ];

  const nameParts = q.split(/\s+/).filter(Boolean);
  if (nameParts.length >= 2) {
    const first = new RegExp(escapeCustomerSearch(nameParts[0]), "i");
    const rest = new RegExp(
      escapeCustomerSearch(nameParts.slice(1).join(" ")),
      "i"
    );
    or.push({ $and: [{ firstName: first }, { lastName: rest }] });
    or.push({ $and: [{ firstName: rest }, { lastName: first }] });
  }

  const users = await User.find({ $or: or })
    .select({
      telegramId: 1,
      username: 1,
      firstName: 1,
      lastName: 1,
      photoUrl: 1,
    })
    .limit(31)
    .lean();

  const truncated = users.length > 30;
  const pageUsers = truncated ? users.slice(0, 30) : users;
  const ids = pageUsers
    .map((user) => String(user?.telegramId || "").trim())
    .filter(Boolean);

  const finishedCounts = new Map();
  if (ids.length) {
    const grouped = await Order.aggregate([
      {
        $match: {
          userTelegramId: { $in: ids },
          isTestOrder: { $ne: true },
          $or: [
            { status: { $in: ["completed", "done"] } },
            {
              deliveryType: "delivery",
              deliveryMethod: { $in: ["inpost", "dpd"] },
              status: "shipped",
            },
          ],
        },
      },
      { $group: { _id: "$userTelegramId", n: { $sum: 1 } } },
    ]);
    for (const row of grouped) {
      finishedCounts.set(String(row._id || ""), Number(row.n || 0));
    }
  }

  const qLower = q.toLowerCase();
  const rows = pageUsers
    .map((user) => {
      const telegramId = String(user.telegramId || "").trim();
      const username = String(user.username || "")
        .trim()
        .replace(/^@+/, "");
      const displayName = [user.firstName, user.lastName]
        .filter(Boolean)
        .join(" ")
        .trim();
        const completedOrders = finishedCounts.get(telegramId) || 0;
        return {
          telegramId,
          username,
          displayName,
          photoUrl: String(user.photoUrl || "").trim(),
          handle: username ? `@${username}` : telegramId,
          completedOrders,
          hasCompletedHistory: completedOrders > 0,
        };
      })
      .sort((a, b) => {
        const score = (row) => {
          if (row.telegramId === q) return 0;
          if (row.username.toLowerCase() === qLower) return 1;
          if (row.displayName.toLowerCase() === qLower) return 2;
          return 3;
        };
      const diff = score(a) - score(b);
      if (diff) return diff;
      return b.completedOrders - a.completedOrders;
    });

  const status =
    rows.length === 0 ? "none" : rows.length === 1 ? "unique" : "ambiguous";

  let message = "";
  if (status === "none") {
    message =
      "Совпадений нет. Продолжите проверку вручную в общем чате.";
  } else if (status === "ambiguous") {
    message = truncated
      ? "Слишком много совпадений. Уточните запрос или выберите клиента из списка. Если нужного человека нет — продолжите проверку вручную."
      : "Несколько совпадений. Выберите клиента из списка. Если нужного человека нет — продолжите проверку вручную.";
  } else if (!rows[0].hasCompletedHistory) {
    message =
      "Клиент найден, завершённых покупок нет. При сомнении продолжите проверку вручную.";
  } else {
    message = "Найден один клиент с историей завершённых покупок.";
  }

  return { ok: true, status, message, rows };
}

/**
 * Карточка клиента для staff / CRM: покупки + отзывы менеджеров, без оплаты / адреса.
 */
export async function loadClientStaffCard(telegramIdRaw) {
  const telegramId = String(telegramIdRaw || "").trim();
  if (!telegramId) {
    return {
      ok: false,
      error: "TELEGRAM_ID_REQUIRED",
      status: "not_found",
      message: "Не указан Telegram ID.",
    };
  }

  const user = await User.findOne({ telegramId })
    .select({
      telegramId: 1,
      username: 1,
      firstName: 1,
      lastName: 1,
      photoUrl: 1,
      language: 1,
      createdAt: 1,
      updatedAt: 1,
    })
    .lean();

  if (!user) {
    return {
      ok: false,
      error: "CUSTOMER_NOT_FOUND",
      status: "not_found",
      message:
        "Клиент не найден. Продолжите проверку вручную в общем чате.",
    };
  }

  const [orders, staffRatings, summary] = await Promise.all([
    Order.find({
      userTelegramId: telegramId,
      isTestOrder: { $ne: true },
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .select({
        orderNo: 1,
        status: 1,
        totalZl: 1,
        deliveryType: 1,
        deliveryMethod: 1,
        completedAt: 1,
        shippedAt: 1,
        createdAt: 1,
        pickupPointId: 1,
        pickupPointKey: 1,
        pickupPointTitle: 1,
      })
      .populate("pickupPointId", "title key")
      .lean(),
    listClientStaffRatings(telegramId, 100),
    getClientStaffRatingSummary(telegramId),
  ]);

  const pointsMap = new Map();
  const finished = [];
  let finishedCount = 0;
  let totalSpentZl = 0;
  let allOrdersTotalZl = 0;
  const history = orders.map((order) => {
    const pointTitle = purchasePointTitle(order) || "—";
    const finishedPurchase = isFinishedPurchase(order);
    const totalZlRaw = Number(order.totalZl);
    const totalZl = Number.isFinite(totalZlRaw)
      ? Number(totalZlRaw.toFixed(2))
      : null;
    if (Number.isFinite(totalZl)) allOrdersTotalZl += totalZl;
    if (finishedPurchase) {
      finishedCount += 1;
      if (Number.isFinite(totalZl)) totalSpentZl += totalZl;
      if (pointTitle !== "—") {
        pointsMap.set(pointTitle, (pointsMap.get(pointTitle) || 0) + 1);
      }
    }
    const purchaseAt =
      order.completedAt || order.shippedAt || order.createdAt || null;
    if (finishedPurchase && purchaseAt) finished.push(purchaseAt);
    const deliveryType = String(order.deliveryType || "").trim();
    const deliveryMethod = String(order.deliveryMethod || "").trim();
    let channel = pointTitle;
    if (deliveryType === "delivery") {
      if (deliveryMethod === "courier") channel = "Курьер";
      else if (deliveryMethod === "inpost") channel = "InPost";
      else if (deliveryMethod === "dpd") channel = "DPD";
      else channel = "Доставка";
    }
    return {
      orderNo: String(order.orderNo || ""),
      status: String(order.status || ""),
      date: order.createdAt || purchaseAt,
      completedAt: order.completedAt || null,
      shippedAt: order.shippedAt || null,
      point: pointTitle,
      channel,
      deliveryType,
      deliveryMethod,
      finished: finishedPurchase,
      totalZl,
    };
  });

  const purchaseDates = finished
    .map((value) => new Date(value).getTime())
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);

  const firstPurchaseAt =
    purchaseDates.length > 0 ? new Date(purchaseDates[0]) : null;
  const lastPurchaseAt =
    purchaseDates.length > 0
      ? new Date(purchaseDates[purchaseDates.length - 1])
      : null;

  const displayName = [user.firstName, user.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  const username = String(user.username || "").trim().replace(/^@+/, "");
  const goodCount = Number(summary?.good || 0);
  const badCount = Number(summary?.bad || 0);
  const hasHistory = finishedCount > 0;
  const registeredAt = user.createdAt || null;
  const registeredMs = registeredAt ? new Date(registeredAt).getTime() : NaN;
  const daysInBot = Number.isFinite(registeredMs)
    ? Math.max(
        0,
        Math.floor((Date.now() - registeredMs) / (24 * 60 * 60 * 1000))
      )
    : null;

  const pointOptions = [
    ...new Set(
      (staffRatings || [])
        .map((row) =>
          String(row.pickupPointTitle || row.pickupPointKey || "").trim()
        )
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b, "ru"));

  return {
    ok: true,
    status: hasHistory ? "ok" : "no_history",
    message: hasHistory
      ? ""
      : "Завершённых покупок нет. Если совпадение вызывает сомнение, продолжите проверку вручную.",
    client: {
      telegramId,
      username,
      displayName,
      firstName: String(user.firstName || ""),
      lastName: String(user.lastName || ""),
      photoUrl: String(user.photoUrl || "").trim(),
      language: String(user.language || ""),
      registeredAt,
      handle: username ? `@${username}` : telegramId,
      label:
        (username ? `@${username}` : "") ||
        displayName ||
        `ID ${telegramId}`,
    },
    stats: {
      ordersTotal: history.length,
      completedOrders: finishedCount,
      totalSpentZl: Number(totalSpentZl.toFixed(2)),
      allOrdersTotalZl: Number(allOrdersTotalZl.toFixed(2)),
      firstPurchaseAt,
      lastPurchaseAt,
      registeredAt,
      daysInBot,
      staffRatingGood: goodCount,
      staffRatingBad: badCount,
      staffRatingTotal: Number(summary?.total || 0),
      staffRatingScore:
        summary?.score != null
          ? summary.score
          : computeClientStaffScore(goodCount, goodCount + badCount),
    },
    points: [...pointsMap.entries()]
      .map(([title, count]) => ({ title, count }))
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)),
    pointOptions,
    orders: history,
    staffRatings: (staffRatings || []).map((row) => ({
      id: String(row._id || ""),
      date: row.createdAt,
      createdAt: row.createdAt,
      rating: row.rating,
      comment: String(row.comment || ""),
      orderNo: String(row.orderNo || ""),
      managerUsername: String(row.managerUsername || ""),
      managerDisplayName: String(row.managerDisplayName || ""),
      managerTelegramId: String(row.managerTelegramId || ""),
      manager:
        String(row.managerDisplayName || "").trim() ||
        (row.managerUsername ? `@${row.managerUsername}` : "") ||
        String(row.managerTelegramId || ""),
      point: String(row.pickupPointTitle || row.pickupPointKey || ""),
      pickupPointTitle: String(row.pickupPointTitle || ""),
      pickupPointKey: String(row.pickupPointKey || ""),
    })),
  };
}

/** Mint signed access for another client (same staff session). */
export function mintStaffClientCardAccess(targetTelegramId) {
  return buildStaffClientReviewsAccessParts(targetTelegramId, {});
}

/**
 * Каталог клиентов с внутренними отзывами менеджеров.
 * q / point / rating(good|bad|any) / sort(score_desc|score_asc|reviews|recent|name)
 */
export async function listClientsWithStaffReviews({
  q = "",
  point = "",
  rating = "",
  sort = "recent",
  limit = 80,
} = {}) {
  const query = String(q || "")
    .trim()
    .replace(/^@+/, "");
  const pointKey = String(point || "").trim();
  const ratingFilter = String(rating || "")
    .trim()
    .toLowerCase();
  const sortKey = String(sort || "recent")
    .trim()
    .toLowerCase();
  const safeLimit = Math.max(1, Math.min(150, Number(limit) || 80));

  const match = {};
  if (pointKey) {
    match.$or = [
      { pickupPointTitle: new RegExp(escapeCustomerSearch(pointKey), "i") },
      { pickupPointKey: new RegExp(escapeCustomerSearch(pointKey), "i") },
    ];
  }

  const grouped = await ClientStaffRating.aggregate([
    ...(Object.keys(match).length ? [{ $match: match }] : []),
    {
      $group: {
        _id: "$userTelegramId",
        total: { $sum: 1 },
        good: {
          $sum: { $cond: [{ $eq: ["$rating", "good"] }, 1, 0] },
        },
        bad: {
          $sum: { $cond: [{ $eq: ["$rating", "bad"] }, 1, 0] },
        },
        lastAt: { $max: "$createdAt" },
        points: { $addToSet: "$pickupPointTitle" },
        comments: { $push: "$comment" },
        managers: { $addToSet: "$managerUsername" },
        orderNos: { $addToSet: "$orderNo" },
      },
    },
  ]);

  const ids = grouped
    .map((row) => String(row._id || "").trim())
    .filter(Boolean);

  const users = ids.length
    ? await User.find({ telegramId: { $in: ids } })
        .select({
          telegramId: 1,
          username: 1,
          firstName: 1,
          lastName: 1,
          photoUrl: 1,
        })
        .lean()
    : [];
  const userById = new Map(
    users.map((user) => [String(user.telegramId || ""), user])
  );

  const pointSet = new Set();
  let rows = grouped.map((row) => {
    const telegramId = String(row._id || "").trim();
    const user = userById.get(telegramId) || {};
    const username = String(user.username || "")
      .trim()
      .replace(/^@+/, "");
    const displayName = [user.firstName, user.lastName]
      .filter(Boolean)
      .join(" ")
      .trim();
    const total = Number(row.total || 0);
    const good = Number(row.good || 0);
    const bad = Number(row.bad || 0);
    const score = computeClientStaffScore(good, total);
    const points = (row.points || [])
      .map((p) => String(p || "").trim())
      .filter(Boolean);
    for (const p of points) pointSet.add(p);
    return {
      telegramId,
      username,
      displayName,
      photoUrl: String(user.photoUrl || "").trim(),
      handle: username ? `@${username}` : telegramId,
      label: (username ? `@${username}` : "") || displayName || `ID ${telegramId}`,
      total,
      good,
      bad,
      score,
      lastAt: row.lastAt || null,
      points,
      _searchBlob: [
        username,
        displayName,
        telegramId,
        ...(row.comments || []),
        ...(row.managers || []),
        ...(row.orderNos || []),
        ...points,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase(),
    };
  });

  if (ratingFilter === "good") {
    rows = rows.filter((row) => row.bad === 0 && row.good > 0);
  } else if (ratingFilter === "bad") {
    rows = rows.filter((row) => row.bad > 0);
  }

  if (query) {
    const qLower = query.toLowerCase();
    rows = rows.filter((row) => row._searchBlob.includes(qLower));
  }

  rows.sort((a, b) => {
    if (sortKey === "score_asc") {
      const as = a.score == null ? 99 : a.score;
      const bs = b.score == null ? 99 : b.score;
      if (as !== bs) return as - bs;
    } else if (sortKey === "score_desc") {
      const as = a.score == null ? -1 : a.score;
      const bs = b.score == null ? -1 : b.score;
      if (as !== bs) return bs - as;
    } else if (sortKey === "reviews") {
      if (a.total !== b.total) return b.total - a.total;
    } else if (sortKey === "name") {
      const an = (a.displayName || a.username || a.telegramId).toLowerCase();
      const bn = (b.displayName || b.username || b.telegramId).toLowerCase();
      const cmp = an.localeCompare(bn, "ru");
      if (cmp) return cmp;
    } else {
      // recent
      const at = a.lastAt ? new Date(a.lastAt).getTime() : 0;
      const bt = b.lastAt ? new Date(b.lastAt).getTime() : 0;
      if (at !== bt) return bt - at;
    }
    return b.total - a.total;
  });

  const truncated = rows.length > safeLimit;
  const page = (truncated ? rows.slice(0, safeLimit) : rows).map((row) => {
    const { _searchBlob, ...rest } = row;
    return rest;
  });

  return {
    ok: true,
    total: rows.length,
    truncated,
    sort: sortKey,
    q: query,
    point: pointKey,
    rating: ratingFilter || "any",
    pointOptions: [...pointSet].sort((a, b) => a.localeCompare(b, "ru")),
    rows: page,
  };
}
