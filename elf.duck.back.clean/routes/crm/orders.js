import express from "express";
import mongoose from "mongoose";
import Order from "../../models/Order.js";
import {
  getPeriodRange,
  loadCanceledCount,
  getCrmOrderStatus,
  getCrmPaymentLabel,
  getCrmDeliveryLabel,
  getCrmItemsLabel,
  PickupPoint,
  User,
  fetchCrmOrdersPage,
} from "./deps.js";
import { loadSalesKpis } from "../../lib/crm/sales.js";
import {
  getCrmRequestScope,
  orderMatchesCrmScope,
  resolveScopedDashboardLocation,
} from "../../lib/crm/miniAppScope.js";
import { shouldIncludeTestOrdersForLocation } from "../../lib/crm/testPointLocation.js";
import { crmPreviewItems } from "../../lib/crm/orderPreview.js";
import { loadCrmLocationOptions } from "../../lib/crm/locationOptions.js";

const router = express.Router();

router.get(
  "/orders",
  async (req, res) => {
    try {
      const range =
        getPeriodRange(
          req.query?.period ||
            "month",

          req.query?.from || "",

          req.query?.to || ""
        );

      const page = Math.max(
        1,
        Number.parseInt(
          req.query?.page,
          10
        ) || 1
      );

      const limit = Math.min(
        100,
        Math.max(
          1,
          Number.parseInt(
            req.query?.limit,
            10
          ) || 50
        )
      );

      const search = String(
        req.query?.search || ""
      )
        .trim()
        .toLowerCase();

      const sortKey = String(req.query?.sortKey || "").trim();
      const sortDirection =
        String(req.query?.sortDirection || "desc").toLowerCase() === "asc"
          ? "asc"
          : "desc";

      const crmScope = getCrmRequestScope(req);
      const locationId = resolveScopedDashboardLocation(
        req.query?.location || "all",
        crmScope
      );
      const includeTestOrders =
        await shouldIncludeTestOrdersForLocation(locationId);
      const locationOptions = await loadCrmLocationOptions(crmScope);

      const [
        pageResult,
        salesKpis,
        canceledCount,
      ] = await Promise.all([
        fetchCrmOrdersPage({
          range,
          page,
          limit,
          search,
          sortKey,
          sortDirection,
          locationId,
          includeTestOrders,
        }),
        loadSalesKpis(range.from, range.to, locationId),
        loadCanceledCount(range.from, range.to, locationId),
      ]);

      const orders = pageResult.orders;

      const telegramIds = Array.from(
        new Set(
          orders
            .map((order) =>
              String(order?.userTelegramId || "").trim()
            )
            .filter(Boolean)
        )
      );

      const users =
        telegramIds.length > 0
          ? await User.find({
              telegramId: { $in: telegramIds },
            })
              .select({
                telegramId: 1,
                username: 1,
                firstName: 1,
                lastName: 1,
                photoUrl: 1,
              })
              .lean()
          : [];

      const userByTelegramId = new Map(
        users.map((user) => [
          String(user?.telegramId || ""),
          user,
        ])
      );

      const pickupPointIds = Array.from(
        new Set(
          orders
            .map((order) =>
              String(order?.pickupPointId || "")
            )
            .filter(Boolean)
        )
      );

      const pickupPoints =
        pickupPointIds.length > 0
          ? await PickupPoint.find({
              _id: { $in: pickupPointIds },
            })
              .select({
                title: 1,
                address: 1,
                key: 1,
              })
              .lean()
          : [];

      const pickupById = new Map(
        pickupPoints.map((point) => [
          String(point._id),
          String(
            point?.title ||
              point?.address ||
              point?.key ||
              "Самовывоз"
          ),
        ])
      );

      const pageRows = orders.map((order) => {
        const telegramId = String(order?.userTelegramId || "");
        const user = userByTelegramId.get(telegramId);

        const fullName = [user?.firstName || "", user?.lastName || ""]
          .filter(Boolean)
          .join(" ")
          .trim();

        const username = String(user?.username || "")
          .trim()
          .replace(/^@+/, "");

        const name =
          fullName ||
          (username ? `@${username}` : telegramId);

        const handle = username
          ? `@${username}`
          : telegramId;

        const items = getCrmItemsLabel(order?.items || []);

        let location = "—";

        if (order?.deliveryType === "pickup") {
          location =
            pickupById.get(String(order?.pickupPointId || "")) ||
            "Самовывоз";
        } else if (order?.deliveryMethod === "courier") {
          location = "Доставка — Варшава";
        } else if (order?.deliveryMethod === "inpost") {
          location = "InPost / Польша";
        }

        return {
          id: String(order?._id || ""),
          orderNo: String(order?.orderNo || ""),
          customer: name,
          name,
          username,
          handle,
          telegramId,
          photoUrl: String(user?.photoUrl || "").trim(),
          date: order?.crmOrderDate,
          items,
          previewItems: crmPreviewItems(order?.items || []),
          amount: Number(order?.totalZl || 0),
          payment: getCrmPaymentLabel(order?.payment?.method),
          delivery: getCrmDeliveryLabel(order),
          location,
          status: getCrmOrderStatus(order?.status),
          rawStatus: String(order?.status || ""),
        };
      });

        const completedSalesCount = Number(
          salesKpis?.count || 0
        );

        const revenue = Number(salesKpis?.revenue || 0);

        const averageCheck =
        completedSalesCount > 0
            ? Number(
                (
                revenue /
                completedSalesCount
                ).toFixed(2)
            )
            : 0;

        const finalOrders =
        completedSalesCount +
        Number(canceledCount || 0);

        const cancellationsPercent =
        finalOrders > 0
            ? Number(
                (
                (
                    Number(
                    canceledCount || 0
                    ) /
                    finalOrders
                ) *
                100
                ).toFixed(1)
            )
            : 0;

      return res.json({
        ok: true,

        period: {
          key: range.key,
          from: range.from,
          to: range.to,
        },

        summary: {
          orders: completedSalesCount,

          revenue,

          averageCheck,

          cancellationsPercent,
        },

        rows: pageRows,

        pagination: pageResult.pagination,

        location: locationId,

        locationOptions,
      });
    } catch (error) {
      console.error(
        "GET /crm/orders error:",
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
            "ORDERS_LOAD_FAILED",
        });
    }
  }
);

function formatOrderDetailItems(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const flavors = Array.isArray(item?.flavors) ? item.flavors : [];
    return {
      productKey: String(item?.productKey || ""),
      title: [item?.productTitle1, item?.productTitle2]
        .map((part) => String(part || "").trim())
        .filter(Boolean)
        .join(" "),
      image: String(item?.orderImgUrl || ""),
      flavors: flavors.map((flavor) => ({
        label: String(flavor?.flavorLabel || flavor?.flavorKey || "").trim(),
        qty: Number(flavor?.qty || 0),
        giftQty: Number(flavor?.giftQty || 0),
        unitPrice: Number(flavor?.unitPrice || 0),
      })),
    };
  });
}

router.get("/orders/:orderId", async (req, res) => {
  try {
    const rawId = String(req.params?.orderId || "").trim();
    if (!rawId) {
      return res.status(400).json({
        ok: false,
        error: "ORDER_ID_REQUIRED",
      });
    }

    const query = mongoose.Types.ObjectId.isValid(rawId)
      ? {
          $or: [{ _id: rawId }, { orderNo: rawId }],
        }
      : { orderNo: rawId };

    const order = await Order.findOne(query)
      .populate("pickupPointId", "title address key")
      .lean();

    if (!order) {
      return res.status(404).json({
        ok: false,
        error: "ORDER_NOT_FOUND",
      });
    }

    const scope = getCrmRequestScope(req);
    if (scope && !orderMatchesCrmScope(order, scope)) {
      return res.status(404).json({
        ok: false,
        error: "ORDER_NOT_FOUND",
      });
    }

    const locationId = resolveScopedDashboardLocation("all", scope);
    const includeTestOrders =
      await shouldIncludeTestOrdersForLocation(locationId);
    if (order.isTestOrder === true && !includeTestOrders) {
      return res.status(404).json({
        ok: false,
        error: "ORDER_NOT_FOUND",
      });
    }

    const telegramId = String(order.userTelegramId || "").trim();
    const user = telegramId
      ? await User.findOne({ telegramId })
          .select({
            telegramId: 1,
            username: 1,
            firstName: 1,
            lastName: 1,
            photoUrl: 1,
          })
          .lean()
      : null;

    const fullName = [user?.firstName || "", user?.lastName || ""]
      .filter(Boolean)
      .join(" ")
      .trim();
    const username = String(user?.username || "")
      .trim()
      .replace(/^@+/, "");

    let location = "—";
    if (order?.deliveryType === "pickup") {
      location =
        String(
          order?.pickupPointId?.title ||
            order?.pickupPointId?.address ||
            order?.pickupPointId?.key ||
            ""
        ).trim() || "Самовывоз";
    } else if (order?.deliveryMethod === "courier") {
      location = "Доставка — Варшава";
    } else if (order?.deliveryMethod === "inpost") {
      location = "InPost / Польша";
    }

    return res.json({
      ok: true,
      order: {
        id: String(order._id || ""),
        orderNo: String(order.orderNo || ""),
        status: getCrmOrderStatus(order.status),
        rawStatus: String(order.status || ""),
        date: order.completedAt || order.shippedAt || order.createdAt || null,
        createdAt: order.createdAt || null,
        amount: Number(order.totalZl || 0),
        payment: getCrmPaymentLabel(order?.payment?.method),
        paymentStatus: String(order?.payment?.status || ""),
        cashbackAppliedZl: Number(order?.payment?.cashbackAppliedZl || 0),
        promoCode: String(order?.payment?.promoCode || ""),
        promoDiscountZl: Number(order?.payment?.promoDiscountZl || 0),
        delivery: getCrmDeliveryLabel(order),
        location,
        comment: String(order.comment || ""),
        arrivalTime: String(order.arrivalTime || ""),
        courierDistrict: String(order.courierDistrict || ""),
        inpostCity: String(order?.inpostData?.city || ""),
        inpostLocker: String(order?.inpostData?.lockerAddress || ""),
        trackingNumber: String(order.inpostTrackingNumber || ""),
        itemsLabel: getCrmItemsLabel(order.items || []),
        items: formatOrderDetailItems(order.items || []),
        customer: {
          telegramId,
          name: fullName || (username ? `@${username}` : telegramId),
          username,
          handle: username ? `@${username}` : telegramId,
          photoUrl: String(user?.photoUrl || "").trim(),
        },
      },
    });
  } catch (error) {
    console.error("GET /crm/orders/:orderId error:", error);
    return res.status(500).json({
      ok: false,
      error: "ORDER_LOAD_FAILED",
    });
  }
});

export default router;
