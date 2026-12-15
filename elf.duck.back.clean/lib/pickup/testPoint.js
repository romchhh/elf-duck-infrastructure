import mongoose from "mongoose";
import PickupPoint from "../../models/PickupPoint.js";
import Product from "../../models/Product.js";
import { getWarsawDayKey } from "../server/helpers/orderStatsDay.js";

/** Dedicated sandbox pickup for ops testing — no stock / no real stats. */
export const ELFDUCK_TEST_POINT_KEY = "elfduck-test";
export const ELFDUCK_TEST_POINT_TITLE = "elfduck test";
export const ELFDUCK_TEST_ALLOWED_TELEGRAM_IDS = Object.freeze(["7119952932"]);
export const ELFDUCK_TEST_CHAT_ID = "-1006088184051";
/** Virtual warehouse qty so every flavor shows «в наявності» on the test point. */
export const ELFDUCK_TEST_STOCK_QTY = 9999;

function normKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");
}

export function isElfduckTestPointKey(key) {
  return normKey(key) === ELFDUCK_TEST_POINT_KEY;
}

export function isElfduckTestPoint(point) {
  if (!point) return false;
  if (point.isTestPoint === true) return true;
  return isElfduckTestPointKey(point.key);
}

export function canUserAccessElfduckTestPoint(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return false;
  return ELFDUCK_TEST_ALLOWED_TELEGRAM_IDS.includes(id);
}

export function isTestOrderDoc(order) {
  if (!order) return false;
  if (order.isTestOrder === true) return true;
  return false;
}

/** Strip test point from public lists unless the viewer is allow-listed. */
export function filterPickupPointsForViewer(points, telegramId) {
  const list = Array.isArray(points) ? points : [];
  const canSee = canUserAccessElfduckTestPoint(telegramId);
  if (canSee) return list;
  return list.filter((point) => !isElfduckTestPoint(point));
}

function buildOpenScheduleByDate(daysAhead = 400) {
  const schedule = {};
  const start = new Date();
  for (let i = 0; i < daysAhead; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const dayKey = getWarsawDayKey(d);
    schedule[dayKey] = {
      isOpen: true,
      openFrom: "00:00",
      openTo: "23:59",
      from: "00:00",
      to: "23:59",
      periods: [{ openFrom: "00:00", openTo: "23:59", from: "00:00", to: "23:59" }],
      note: "elfduck test — always open",
    };
  }
  return schedule;
}

/**
 * Upsert the sandbox pickup point (notifications + daily reports → test group).
 */
export async function ensureElfduckTestPickupPoint() {
  const existing = await PickupPoint.findOne({
    key: { $in: [ELFDUCK_TEST_POINT_KEY, `${ELFDUCK_TEST_POINT_KEY},`] },
  }).lean();

  let paymentConfig = existing?.paymentConfig || null;
  if (!paymentConfig?.methods?.length) {
    const donor = await PickupPoint.findOne({
      isActive: true,
      key: { $nin: [ELFDUCK_TEST_POINT_KEY, `${ELFDUCK_TEST_POINT_KEY},`, "delivery", "delivery,", "delivery-2", "delivery-2,"] },
      "paymentConfig.methods.0": { $exists: true },
    })
      .select({ paymentConfig: 1 })
      .lean();
    paymentConfig = donor?.paymentConfig || {
      methods: [
        {
          key: "blik",
          label: "BLIK",
          detailsValue: "",
          badge: "",
          isActive: true,
        },
        {
          key: "cash",
          label: "Gotówka",
          detailsValue: "",
          badge: "",
          isActive: true,
        },
      ],
    };
  }

  const payload = {
    key: ELFDUCK_TEST_POINT_KEY,
    title: ELFDUCK_TEST_POINT_TITLE,
    address: "TEST — без складу / статистики",
    sortOrder: 9999,
    isActive: true,
    isTestPoint: true,
    visibleToTelegramIds: [...ELFDUCK_TEST_ALLOWED_TELEGRAM_IDS],
    skipStockDeduction: true,
    excludeFromStatistics: true,
    allowedAdminTelegramIds: [...ELFDUCK_TEST_ALLOWED_TELEGRAM_IDS],
    notificationChatId: ELFDUCK_TEST_CHAT_ID,
    statsChatId: ELFDUCK_TEST_CHAT_ID,
    statsSendTime: "23:59",
    paymentConfig,
    scheduleByDate: buildOpenScheduleByDate(400),
  };

  const updated = await PickupPoint.findOneAndUpdate(
    { key: { $in: [ELFDUCK_TEST_POINT_KEY, `${ELFDUCK_TEST_POINT_KEY},`] } },
    { $set: payload },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  console.log("[pickup] elfduck test point ready", {
    id: String(updated?._id || ""),
    chatId: ELFDUCK_TEST_CHAT_ID,
  });

  try {
    const stockResult = await ensureElfduckTestPointUnlimitedStock(updated._id);
    console.log("[pickup] elfduck test stock seeded", stockResult);
  } catch (stockErr) {
    console.error(
      "[pickup] elfduck test stock seed failed:",
      stockErr?.message || stockErr
    );
  }

  return updated;
}

/**
 * Put every flavor «in stock» on the sandbox point (UI availability).
 * Does not affect real warehouses; order flow still skips commit/reserve.
 */
export async function ensureElfduckTestPointUnlimitedStock(
  pickupPointId,
  qty = ELFDUCK_TEST_STOCK_QTY
) {
  const pointObjId =
    pickupPointId instanceof mongoose.Types.ObjectId
      ? pickupPointId
      : new mongoose.Types.ObjectId(String(pickupPointId));

  const safeQty = Math.max(1, Number(qty) || ELFDUCK_TEST_STOCK_QTY);
  const products = await Product.find({})
    .select({ _id: 1, flavors: 1 })
    .lean();

  let updatedProducts = 0;
  let updatedFlavors = 0;

  for (const product of products) {
    const flavors = Array.isArray(product.flavors) ? product.flavors : [];
    if (!flavors.length) continue;

    let dirty = false;
    const nextFlavors = flavors.map((flavor) => {
      const rows = Array.isArray(flavor?.stockByPickupPoint)
        ? [...flavor.stockByPickupPoint]
        : [];
      const idx = rows.findIndex(
        (row) => String(row?.pickupPointId || "") === String(pointObjId)
      );

      if (idx >= 0) {
        const prev = rows[idx] || {};
        if (
          Number(prev.totalQty || 0) !== safeQty ||
          Number(prev.reservedQty || 0) !== 0 ||
          prev.listedOnAssortment === false
        ) {
          rows[idx] = {
            ...prev,
            pickupPointId: pointObjId,
            totalQty: safeQty,
            reservedQty: 0,
            listedOnAssortment: true,
          };
          dirty = true;
          updatedFlavors += 1;
        }
      } else {
        rows.push({
          pickupPointId: pointObjId,
          totalQty: safeQty,
          reservedQty: 0,
          listedOnAssortment: true,
          sheetLabel: "",
          assortmentRowIndex: -1,
        });
        dirty = true;
        updatedFlavors += 1;
      }

      return { ...flavor, stockByPickupPoint: rows };
    });

    if (!dirty) continue;

    await Product.updateOne(
      { _id: product._id },
      { $set: { flavors: nextFlavors } }
    );
    updatedProducts += 1;
  }

  return {
    products: products.length,
    updatedProducts,
    updatedFlavors,
    qty: safeQty,
    pickupPointId: String(pointObjId),
  };
}

export async function loadPickupPointFlags(pickupPointId) {
  if (!pickupPointId) return null;
  return PickupPoint.findById(pickupPointId)
    .select({
      key: 1,
      isTestPoint: 1,
      skipStockDeduction: 1,
      excludeFromStatistics: 1,
      visibleToTelegramIds: 1,
    })
    .lean();
}

export async function assertUserMayUsePickupPoint(pickupPointId, telegramId) {
  const point = await loadPickupPointFlags(pickupPointId);
  if (!point) {
    return { ok: false, error: "PICKUP_POINT_NOT_FOUND", point: null };
  }
  if (!isElfduckTestPoint(point)) {
    return { ok: true, point, isTestPoint: false };
  }
  if (!canUserAccessElfduckTestPoint(telegramId)) {
    return { ok: false, error: "TEST_PICKUP_FORBIDDEN", point };
  }
  return { ok: true, point, isTestPoint: true };
}
