import express from "express";
import {
  getCustomerStatus,
  isCustomerActive,
  getCustomerIntervalDays,
  getMeanCustomerIntervalDays,
  getCustomerSegment,
  CRM_FAVORITE_CUSTOMERS_COLLECTION,
  requireCrmPushAdmin,
  getPeriodRange,
  mongoose,
  Order,
  User,
  PickupPoint,
} from "./deps.js";
import { buildCustomerSalesStats } from "../../lib/crm/sales.js";
import {
  aggregateLanguageStats,
  emptyLanguageStats,
} from "../../lib/crm/userLanguage.js";
import ClientStaffRating from "../../models/ClientStaffRating.js";
import CustomerReview from "../../models/CustomerReview.js";
import {
  isFinishedPurchase,
  lookupClientsForStaffCheck,
  purchasePointTitle,
} from "../../lib/crm/clientStaffCard.js";
import {
  getCrmRequestScope,
  orderMatchesCrmScope,
  resolveScopedDashboardLocation,
} from "../../lib/crm/miniAppScope.js";
import { shouldIncludeTestOrdersForLocation } from "../../lib/crm/testPointLocation.js";
import { loadCrmLocationOptions } from "../../lib/crm/locationOptions.js";
import { crmPreviewItems } from "../../lib/crm/orderPreview.js";
import { listDashboardLocationIds } from "../../lib/crm/sales.js";

async function loadPointAdminTelegramIds(locationId = "all") {
  const points = await PickupPoint.find({})
    .select({ _id: 1, allowedAdminTelegramIds: 1 })
    .lean();
  const requested = listDashboardLocationIds(locationId);
  const allowedPointIds = requested.length
    ? new Set(
        requested
          .filter((id) => String(id).startsWith("pickup:"))
          .map((id) => String(id).slice("pickup:".length))
      )
    : null;

  const ids = new Set();
  for (const point of points) {
    const pointId = String(point?._id || "").trim();
    if (allowedPointIds && !allowedPointIds.has(pointId)) continue;
    for (const telegramId of point?.allowedAdminTelegramIds || []) {
      const value = String(telegramId || "").trim();
      if (value) ids.add(value);
    }
  }
  return ids;
}

const router = express.Router();

const CUSTOMER_STATS_CACHE_TTL_MS = 5 * 60_000;
const customerStatsCache = new Map();

function getCustomerStatsCacheKey(range) {
  const fromMs = range?.from ? new Date(range.from).getTime() : 0;
  const toMs = range?.to ? new Date(range.to).getTime() : 0;
  // Bucket "to" by minute so consecutive filter/sort clicks reuse one aggregate.
  const toBucket = Math.floor(toMs / 60_000);
  return `${range?.key || "custom"}:${fromMs}:${toBucket}`;
}

async function loadCustomerSalesStatsCached(range, options = {}) {
  const location = String(options?.location || "all").trim() || "all";
  const hasSearchScope = Array.isArray(options?.telegramIds);
  const key = `${getCustomerStatsCacheKey(range)}:${location}:${
    options?.includeTestOrders ? "test" : "live"
  }:collected`;

  if (!hasSearchScope) {
    const hit = customerStatsCache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value;
    }
  }

  const value = await buildCustomerSalesStats(range.to, options);

  if (!hasSearchScope) {
    customerStatsCache.set(key, {
      value,
      expiresAt: Date.now() + CUSTOMER_STATS_CACHE_TTL_MS,
    });

    if (customerStatsCache.size > 12) {
      const oldestKey = customerStatsCache.keys().next().value;
      customerStatsCache.delete(oldestKey);
    }
  }

  return value;
}

router.get(
  "/customers",
  async (req, res) => {
    try {
      const range = getPeriodRange(
        req.query?.period || "all",
        req.query?.from || "",
        req.query?.to || ""
      );

      const page = Math.max(
        1,
        Number.parseInt(req.query?.page, 10) || 1
      );

      const limit = Math.min(
        100,
        Math.max(1, Number.parseInt(req.query?.limit, 10) || 50)
      );

      const search = String(req.query?.search || "")
        .trim()
        .toLowerCase()
        .replace(/^@+/, "");

      const { parseSortQuery, sortRows } = await import(
        "../../lib/crm/sortRows.js"
      );

      const sortableCustomerKeys = [
        "name",
        "status",
        "segment",
        "ltv",
        "purchases",
        "interval",
        "avgCheck",
        "lastOrder",
        "cashback",
      ];

      const { sortKey, sortDirection } = parseSortQuery(
        req.query,
        sortableCustomerKeys
      );

      const statusFilter = String(req.query?.status || "all")
        .trim()
        .toLowerCase();

      const crmScope = getCrmRequestScope(req);
      const customerLocation = resolveScopedDashboardLocation(
        req.query?.location || "all",
        crmScope
      );
      const locationOptions = await loadCrmLocationOptions(crmScope);
      const emptyPayload = {
        ok: true,
        period: {
          key: range.key,
          from: range.from,
          to: range.to,
        },
        summary: {
          customers: 0,
          active: 0,
          topLtv: 0,
          averageCheck: 0,
          languages: emptyLanguageStats(),
        },
        rows: [],
        pagination: {
          page: 1,
          limit,
          total: 0,
          pageCount: 1,
        },
        location: customerLocation,
        locationOptions,
      };

      const favoriteCustomerRows = await mongoose.connection
        .collection(CRM_FAVORITE_CUSTOMERS_COLLECTION)
        .find({ isFavorite: true })
        .project({ telegramId: 1 })
        .toArray();

      const favoriteCustomerIds = new Set(
        favoriteCustomerRows
          .map((row) => String(row?.telegramId || "").trim())
          .filter(Boolean)
      );

      const onlyFavorites = statusFilter === "favorites";

      let searchTelegramIds = null;

      if (search) {
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const searchUsers = await User.find({
          $or: [
            { username: { $regex: escaped, $options: "i" } },
            { firstName: { $regex: escaped, $options: "i" } },
            { lastName: { $regex: escaped, $options: "i" } },
            { telegramId: { $regex: escaped, $options: "i" } },
          ],
        })
          .select({ telegramId: 1 })
          .limit(500)
          .lean();

        searchTelegramIds = searchUsers
          .map((user) => String(user?.telegramId || "").trim())
          .filter(Boolean);

        if (searchTelegramIds.length === 0) {
          return res.json(emptyPayload);
        }
      }

      const scopedTelegramIds = (() => {
        if (onlyFavorites && searchTelegramIds) {
          const favoriteSet = favoriteCustomerIds;
          return searchTelegramIds.filter((id) => favoriteSet.has(id));
        }

        if (onlyFavorites) {
          return Array.from(favoriteCustomerIds);
        }

        if (searchTelegramIds) {
          return searchTelegramIds;
        }

        return null;
      })();

      if (scopedTelegramIds && scopedTelegramIds.length === 0) {
        return res.json(emptyPayload);
      }
      const includeTestOrders =
        await shouldIncludeTestOrdersForLocation(customerLocation);

      const salesByCustomer = await loadCustomerSalesStatsCached(range, {
        from: range.from,
        ...(scopedTelegramIds
          ? { telegramIds: scopedTelegramIds }
          : {}),
        location: customerLocation,
        includeTestOrders,
      });

      const staffTelegramIds = await loadPointAdminTelegramIds(customerLocation);
      const periodScoped = String(range.key || "") !== "all";

      const telegramIds = (
        scopedTelegramIds
          ? scopedTelegramIds.filter((telegramId) =>
              salesByCustomer.has(telegramId)
            )
          : Array.from(salesByCustomer.keys())
      ).filter((telegramId) => {
        if (staffTelegramIds.has(String(telegramId))) return false;
        if (!periodScoped) return true;
        return Number(salesByCustomer.get(telegramId)?.purchasesInPeriod || 0) > 0;
      });

      // Build stats-only rows first so sort/filter/page do not wait on User.find
      // for the whole customer base (~2k docs).
      let rows = telegramIds.map((telegramId) => {
        const stats = salesByCustomer.get(telegramId) || {
          ltv: 0,
          purchases: 0,
          firstSaleAt: null,
          lastSaleAt: null,
          revenueInPeriod: 0,
          purchasesInPeriod: 0,
        };

        const firstSaleAt = stats.firstSaleAt || null;
        const lastSaleAt = stats.lastSaleAt || null;
        const lifetimePurchases = Number(stats.purchases || 0);
        const lifetimeLtv = Number(stats.ltv || 0);
        const purchasesInPeriod = Number(stats.purchasesInPeriod || 0);
        const revenueInPeriod = Number(stats.revenueInPeriod || 0);
        const purchases = periodScoped ? purchasesInPeriod : lifetimePurchases;
        const ltv = periodScoped ? revenueInPeriod : lifetimeLtv;

        return {
          id: telegramId,
          telegramId,
          isFavorite: favoriteCustomerIds.has(telegramId),
          name: telegramId,
          username: "",
          handle: telegramId,
          segment: getCustomerSegment(lifetimePurchases),
          ltv,
          purchases,
          purchasesInPeriod,
          revenueInPeriod,
          interval: getCustomerIntervalDays(firstSaleAt, lastSaleAt, purchases),
          avgCheck:
            purchases > 0
              ? Number((ltv / purchases).toFixed(2))
              : 0,
          firstSaleAt,
          lastOrder: lastSaleAt,
          cashback: 0,
        };
      });

      const meanCustomerIntervalDays = getMeanCustomerIntervalDays(
        rows.map((row) => row.interval).filter((value) => value != null)
      );

      for (const row of rows) {
        row.status = getCustomerStatus({
          firstSaleAt: row.firstSaleAt,
          lastSaleAt: row.lastOrder,
          intervalDays: row.interval,
          averageIntervalDays: meanCustomerIntervalDays,
          range,
        });
      }

      const customers = rows.length;

      const active = rows.filter((row) =>
        isCustomerActive({
          lastSaleAt: row.lastOrder,
          intervalDays: row.interval,
          averageIntervalDays: meanCustomerIntervalDays,
          range,
        })
      ).length;

      const topLtv = rows.reduce(
        (max, row) => Math.max(max, Number(row.ltv || 0)),
        0
      );

      const totalRevenue = rows.reduce(
        (sum, row) => sum + Number(row.ltv || 0),
        0
      );

      const totalPurchases = rows.reduce(
        (sum, row) => sum + Number(row.purchases || 0),
        0
      );

      const averageCheck =
        totalPurchases > 0
          ? Number((totalRevenue / totalPurchases).toFixed(2))
          : 0;

      let languages = emptyLanguageStats();
      if (telegramIds.length > 0) {
        languages = await aggregateLanguageStats(User, {
          telegramId: { $in: telegramIds },
        });
      }

      if (statusFilter === "favorites") {
        rows = rows.filter((row) => row.isFavorite);
      } else if (statusFilter !== "all") {
        rows = rows.filter((row) => row.status === statusFilter);
      }

      // Enrich identity/cashback before sort when those columns are active.
      if (
        (sortKey === "cashback" || sortKey === "name") &&
        rows.length > 0
      ) {
        const sortUsers = await User.find({
          telegramId: { $in: rows.map((row) => row.telegramId) },
        })
          .select({
            telegramId: 1,
            username: 1,
            firstName: 1,
            lastName: 1,
            cashbackBalance: 1,
          })
          .lean();

        const userById = new Map(
          sortUsers.map((user) => [
            String(user?.telegramId || "").trim(),
            user,
          ])
        );

        for (const row of rows) {
          const user = userById.get(row.telegramId);
          if (!user) continue;

          if (sortKey === "cashback") {
            row.cashback = Number(user?.cashbackBalance || 0);
          }

          if (sortKey === "name") {
            const name = [user?.firstName || "", user?.lastName || ""]
              .filter(Boolean)
              .join(" ")
              .trim();
            const username = String(user?.username || "")
              .trim()
              .replace(/^@+/, "");
            row.name =
              name || (username ? `@${username}` : row.telegramId);
            row.username = username;
            row.handle = username ? `@${username}` : row.telegramId;
          }
        }
      }

      if (sortKey) {
        rows = sortRows(rows, sortKey, sortDirection, {
          name: (row) => row.name || row.handle || row.telegramId || "",
          status: (row) => row.status || "",
          segment: (row) => row.segment || "",
          lastOrder: (row) => row.lastOrder || null,
          interval: (row) => Number(row.interval || 0),
          ltv: (row) => Number(row.ltv || 0),
          purchases: (row) => Number(row.purchases || 0),
          avgCheck: (row) => Number(row.avgCheck || 0),
          cashback: (row) => Number(row.cashback || 0),
        });
      } else {
        rows.sort((a, b) => {
          if (a.isFavorite !== b.isFavorite) {
            return a.isFavorite ? -1 : 1;
          }

          const purchasesDiff =
            Number(b.purchases || 0) - Number(a.purchases || 0);
          if (purchasesDiff) return purchasesDiff;

          return Number(b.ltv || 0) - Number(a.ltv || 0);
        });
      }

      const total = rows.length;
      const pageCount = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, pageCount);
      const start = (safePage - 1) * limit;
      const pageRowsRaw = rows.slice(start, start + limit);

      const pageUsers =
        pageRowsRaw.length > 0
          ? await User.find({
              telegramId: {
                $in: pageRowsRaw.map((row) => row.telegramId),
              },
            })
              .select({
                telegramId: 1,
                username: 1,
                firstName: 1,
                lastName: 1,
                cashbackBalance: 1,
                photoUrl: 1,
              })
              .lean()
          : [];

      const userByTelegramId = new Map(
        pageUsers.map((user) => [
          String(user?.telegramId || "").trim(),
          user,
        ])
      );

      const pageRows = pageRowsRaw.map((row) => {
        const user = userByTelegramId.get(row.telegramId);
        const name = [user?.firstName || "", user?.lastName || ""]
          .filter(Boolean)
          .join(" ")
          .trim();
        const username = String(user?.username || "")
          .trim()
          .replace(/^@+/, "");

        return {
          ...row,
          name: name || (username ? `@${username}` : row.telegramId),
          username,
          handle: username ? `@${username}` : row.telegramId,
          cashback: Number(user?.cashbackBalance || row.cashback || 0),
          photoUrl: String(user?.photoUrl || "").trim(),
        };
      });

      return res.json({
        ok: true,
        period: {
          key: range.key,
          from: range.from,
          to: range.to,
        },
        summary: {
          customers,
          active,
          topLtv,
          averageCheck,
          languages,
        },
        rows: pageRows,
        pagination: {
          page: safePage,
          limit,
          total,
          pageCount,
        },
        location: customerLocation,
        locationOptions,
        periodScoped,
      });
    } catch (error) {
      console.error("GET /crm/customers error:", error);

      if (String(error?.message || "") === "INVALID_CUSTOM_PERIOD") {
        return res.status(400).json({
          ok: false,
          error: "INVALID_CUSTOM_PERIOD",
        });
      }

      return res.status(500).json({
        ok: false,
        error: "CUSTOMERS_LOAD_FAILED",
      });
    }
  }
);

router.get("/customers/export", async (req, res) => {
  try {
    const {
      buildUsersExportRows,
      sendUsersExportCsvResponse,
      sendTeggerUsersExportCsvResponse,
    } = await import("../../lib/usersExport.js");

    const rows = await buildUsersExportRows();
    const format = String(req.query?.format || "")
      .trim()
      .toLowerCase();

    if (format === "tegger") {
      return sendTeggerUsersExportCsvResponse(res, rows);
    }

    return sendUsersExportCsvResponse(res, rows);
  } catch (error) {
    console.error("GET /crm/customers/export error:", error);

    return res.status(500).json({
      ok: false,
      error: "USERS_EXPORT_FAILED",
    });
  }
});

/**
 * Поиск клиента для проверки рекомендации.
 * Не требует завершённых заказов и не отдаёт оплату / адрес.
 */
router.get("/customers/lookup", async (req, res) => {
  try {
    const result = await lookupClientsForStaffCheck(
      req.query?.q || req.query?.search
    );
    return res.json(result);
  } catch (error) {
    console.error("GET /crm/customers/lookup error:", error);
    return res.status(500).json({
      ok: false,
      error: "CUSTOMER_LOOKUP_FAILED",
    });
  }
});

/** Client history card for referral / manual checks (no payment or address). */
router.get("/customers/:telegramId/card", async (req, res) => {
  try {
    const telegramId = String(req.params?.telegramId || "").trim();
    if (!telegramId) {
      return res.status(400).json({
        ok: false,
        error: "TELEGRAM_ID_REQUIRED",
      });
    }

    const user = await User.findOne({ telegramId })
      .select({
        telegramId: 1,
        username: 1,
        firstName: 1,
        lastName: 1,
        languageCode: 1,
        photoUrl: 1,
      })
      .lean();

    if (!user) {
      return res.status(404).json({
        ok: false,
        error: "CUSTOMER_NOT_FOUND",
        status: "not_found",
        message:
          "Клиент не найден. Продолжите проверку вручную в общем чате.",
      });
    }

    const crmScope = getCrmRequestScope(req);
    const cardLocation = resolveScopedDashboardLocation("all", crmScope);
    const includeTestOrders =
      await shouldIncludeTestOrdersForLocation(cardLocation);
    const [ordersRaw, staffRatings, customerReviews] = await Promise.all([
      Order.find({
        userTelegramId: telegramId,
        ...(includeTestOrders ? {} : { isTestOrder: { $ne: true } }),
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .select({
          orderNo: 1,
          status: 1,
          deliveryType: 1,
          deliveryMethod: 1,
          completedAt: 1,
          shippedAt: 1,
          createdAt: 1,
          pickupPointId: 1,
          isTestOrder: 1,
          items: 1,
        })
        .populate("pickupPointId", "title key")
        .lean(),
      ClientStaffRating.find({ userTelegramId: telegramId })
        .sort({ createdAt: -1 })
        .select({
          rating: 1,
          comment: 1,
          createdAt: 1,
          orderNo: 1,
          managerDisplayName: 1,
          managerUsername: 1,
          pickupPointTitle: 1,
        })
        .lean(),
      CustomerReview.find({ telegramId })
        .sort({ createdAt: -1 })
        .limit(50)
        .select({
          text: 1,
          rating: 1,
          ratingLabel: 1,
          createdAt: 1,
          orderNo: 1,
          pointTitle: 1,
          source: 1,
        })
        .lean(),
    ]);

    const orders = crmScope
      ? ordersRaw.filter((order) => orderMatchesCrmScope(order, crmScope))
      : ordersRaw;

    if (crmScope && orders.length === 0) {
      return res.status(404).json({
        ok: false,
        error: "CUSTOMER_NOT_FOUND",
        status: "not_found",
        message: "Клиент не найден среди заказов вашей точки.",
      });
    }

    const pointsMap = new Map();
    const finished = [];
    let finishedCount = 0;
    const history = orders.map((order) => {
      const pointTitle = purchasePointTitle(order) || "—";
      const finishedPurchase = isFinishedPurchase(order, {
        includeTestOrders,
      });
      if (finishedPurchase) {
        finishedCount += 1;
        if (pointTitle !== "—") {
          pointsMap.set(pointTitle, (pointsMap.get(pointTitle) || 0) + 1);
        }
      }
      const purchaseAt =
        order.completedAt || order.shippedAt || order.createdAt || null;
      if (finishedPurchase && purchaseAt) finished.push(purchaseAt);
      return {
        id: String(order._id || ""),
        orderNo: String(order.orderNo || ""),
        status: String(order.status || ""),
        date: order.createdAt || purchaseAt,
        point: pointTitle,
        finished: finishedPurchase,
        previewItems: crmPreviewItems(order.items || []),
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
    const username = String(user.username || "").trim();

    const goodCount = staffRatings.filter((r) => r.rating === "good").length;
    const badCount = staffRatings.filter((r) => r.rating === "bad").length;

    const hasHistory = finishedCount > 0;
    const status = hasHistory ? "ok" : "no_history";

    return res.json({
      ok: true,
      status,
      message: hasHistory
        ? ""
        : "Завершённых покупок нет. Если совпадение вызывает сомнение, продолжите проверку вручную.",
      client: {
        telegramId,
        username,
        displayName,
        handle: username ? `@${username}` : telegramId,
        photoUrl: String(user.photoUrl || "").trim(),
      },
      stats: {
        completedOrders: finishedCount,
        firstPurchaseAt,
        lastPurchaseAt,
        staffRatingGood: goodCount,
        staffRatingBad: badCount,
      },
      points: [...pointsMap.entries()]
        .map(([title, count]) => ({ title, count }))
        .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)),
      orders: history,
      staffRatings: staffRatings.map((row) => ({
        date: row.createdAt,
        rating: row.rating,
        comment: String(row.comment || ""),
        orderNo: String(row.orderNo || ""),
        manager:
          String(row.managerDisplayName || "").trim() ||
          (row.managerUsername ? `@${row.managerUsername}` : ""),
        point: String(row.pickupPointTitle || ""),
      })),
      reviews: customerReviews.map((row) => ({
        date: row.createdAt,
        rating: String(row.ratingLabel || row.rating || ""),
        comment: String(row.text || ""),
        orderNo: String(row.orderNo || ""),
        point: String(row.pointTitle || ""),
        source: String(row.source || ""),
      })),
    });
  } catch (error) {
    console.error("GET /crm/customers/:telegramId/card error:", error);
    return res.status(500).json({
      ok: false,
      error: "CUSTOMER_CARD_LOAD_FAILED",
    });
  }
});

router.patch(
  "/customers/:telegramId/favorite",
  requireCrmPushAdmin,
  express.json(),
  async (req, res) => {
    try {
      const telegramId = String(req.params?.telegramId || "").trim();

      if (!telegramId) {
        return res.status(400).json({
          ok: false,
          error: "TELEGRAM_ID_REQUIRED",
        });
      }

      const userExists = await User.exists({ telegramId });

      if (!userExists) {
        return res.status(404).json({
          ok: false,
          error: "CUSTOMER_NOT_FOUND",
        });
      }

      const isFavorite = req.body?.isFavorite === true;
      const now = new Date();

      await mongoose.connection
        .collection(CRM_FAVORITE_CUSTOMERS_COLLECTION)
        .updateOne(
          { telegramId },
          {
            $set: {
              telegramId,
              isFavorite,
              updatedAt: now,
            },
            $setOnInsert: {
              createdAt: now,
            },
          },
          { upsert: true }
        );

      return res.json({
        ok: true,
        telegramId,
        isFavorite,
      });
    } catch (error) {
      console.error(
        "PATCH /crm/customers/:telegramId/favorite error:",
        error
      );

      return res.status(500).json({
        ok: false,
        error: "CUSTOMER_FAVORITE_UPDATE_FAILED",
      });
    }
  }
);

export default router;
