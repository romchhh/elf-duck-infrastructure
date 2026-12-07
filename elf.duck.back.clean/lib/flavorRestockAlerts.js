import mongoose from "mongoose";
import FlavorRestockAlert from "../models/FlavorRestockAlert.js";
import Product from "../models/Product.js";
import { getSyncedPickupPointIdsByAnyPoint } from "./server/helpers/chunk04.js";
import { normalizeAppLanguage } from "./crm/userLanguage.js";
import {
  buildProductWebAppKeyboard,
  getClientWebAppBaseUrl,
} from "./telegram/clientOrderMessages.js";

function roundId(value) {
  const raw = String(value || "").trim();
  if (!raw || !mongoose.isValidObjectId(raw)) return null;
  return new mongoose.Types.ObjectId(raw);
}

function aggregateAvailableForFlavor(flavor, pointObjIds) {
  const idSet = new Set(pointObjIds.map((id) => String(id)));
  const stockRows = (flavor?.stockByPickupPoint || []).filter((row) =>
    idSet.has(String(row?.pickupPointId || ""))
  );
  if (!stockRows.length) {
    return 0;
  }
  const total = Math.min(...stockRows.map((row) => Number(row?.totalQty || 0)));
  const reserved = Math.max(
    ...stockRows.map((row) => Number(row?.reservedQty || 0))
  );
  return Math.max(0, total - reserved);
}

export async function subscribeFlavorRestockAlert({
  telegramId,
  productKey,
  flavorKey,
  pickupPointId,
  productTitle = "",
  flavorLabel = "",
  language = "ru",
}) {
  const tg = String(telegramId || "").trim();
  const pk = String(productKey || "").trim();
  const fk = String(flavorKey || "").trim();
  const pointId = roundId(pickupPointId);

  if (!tg || !pk || !fk || !pointId) {
    return { ok: false, reason: "INVALID_PARAMS" };
  }

  const lang = normalizeAppLanguage(language) || "ru";

  await FlavorRestockAlert.findOneAndUpdate(
    {
      telegramId: tg,
      productKey: pk,
      flavorKey: fk,
      pickupPointId: pointId,
      notifiedAt: null,
    },
    {
      $set: {
        productTitle: String(productTitle || "").trim(),
        flavorLabel: String(flavorLabel || "").trim(),
        language: lang,
      },
      $setOnInsert: {
        telegramId: tg,
        productKey: pk,
        flavorKey: fk,
        pickupPointId: pointId,
      },
    },
    { upsert: true, new: true }
  );

  return { ok: true, subscribed: true };
}

async function loadFlavorFromProduct(productKey, flavorKey) {
  const product = await Product.findOne({ productKey: String(productKey || "").trim() })
    .select({ flavors: 1, title: 1, productKey: 1 })
    .lean();
  if (!product) return null;
  const flavor = (product.flavors || []).find(
    (row) => String(row?.flavorKey || "") === String(flavorKey || "")
  );
  if (!flavor) return null;
  return { product, flavor };
}

export async function notifyFlavorRestockSubscribers({
  productKey,
  flavorKey,
  pickupPointId,
  previousAvailable = 0,
  nextAvailable = 0,
}) {
  const prev = Math.max(0, Number(previousAvailable || 0));
  const next = Math.max(0, Number(nextAvailable || 0));
  if (!(prev <= 0 && next > 0)) return { ok: true, skipped: true, notified: 0 };

  const pointId = roundId(pickupPointId);
  if (!pointId) return { ok: false, reason: "INVALID_POINT" };

  const syncedIds = await getSyncedPickupPointIdsByAnyPoint(pointId);
  const pointIds = syncedIds.length ? syncedIds : [pointId];

  const pk = String(productKey || "").trim();
  const fk = String(flavorKey || "").trim();
  if (!pk || !fk) return { ok: false, reason: "INVALID_PRODUCT" };

  const alerts = await FlavorRestockAlert.find({
    productKey: pk,
    flavorKey: fk,
    pickupPointId: { $in: pointIds },
    notifiedAt: null,
  }).lean();

  if (!alerts.length) return { ok: true, notified: 0 };

  const loaded = await loadFlavorFromProduct(pk, fk);
  const productTitle =
    String(loaded?.product?.title || alerts[0]?.productTitle || "").trim() ||
    pk;
  const flavorLabel =
    String(loaded?.flavor?.label || alerts[0]?.flavorLabel || "").trim() || fk;

  const { sendClientTelegramMessage } = await import(
    "./telegram/clientBotDelivery.js"
  );
  if (typeof sendClientTelegramMessage !== "function") {
    return { ok: false, reason: "BOT_UNAVAILABLE" };
  }

  if (!getClientWebAppBaseUrl()) {
    console.warn("flavor restock: WEBAPP_URL not set, skip telegram notify");
    return { ok: false, reason: "NO_WEBAPP_URL", notified: 0 };
  }

  let notified = 0;
  const now = new Date();

  for (const alert of alerts) {
    const lang = normalizeAppLanguage(alert?.language) || "ru";
    const text =
      lang === "pl"
        ? `✅ Smak <b>${escapeHtml(flavorLabel)}</b> jest znowu dostępny!\n\n${escapeHtml(productTitle)}\n\nKliknij przycisk poniżej — otworzy się karta produktu.`
        : `✅ Вкус <b>${escapeHtml(flavorLabel)}</b> снова в наличии!\n\n${escapeHtml(productTitle)}\n\nНажмите кнопку ниже — откроется карточка товара.`;

    const keyboard = buildProductWebAppKeyboard(lang, {
      productKey: pk,
      flavorKey: fk,
    });
    const extra = keyboard
      ? { parse_mode: "HTML", reply_markup: keyboard }
      : { parse_mode: "HTML" };

    try {
      await sendClientTelegramMessage(String(alert.telegramId), text, extra);
      await FlavorRestockAlert.updateOne(
        { _id: alert._id },
        { $set: { notifiedAt: now } }
      );
      notified += 1;
    } catch (error) {
      console.error("flavor restock notify error:", alert.telegramId, error);
    }
  }

  return { ok: true, notified };
}

export async function notifyFlavorRestockFromStockTotals({
  productKey,
  flavorKey,
  pickupPointId,
  previousTotal = 0,
  nextTotal = 0,
}) {
  const prev = Math.max(0, Number(previousTotal || 0));
  const next = Math.max(0, Number(nextTotal || 0));
  if (!(prev <= 0 && next > 0)) {
    return { ok: true, skipped: true, notified: 0 };
  }

  const pointId = roundId(pickupPointId);
  const loaded = await loadFlavorFromProduct(productKey, flavorKey);
  let nextAvailable = next;

  if (loaded?.flavor && pointId) {
    const syncedIds = await getSyncedPickupPointIdsByAnyPoint(pointId);
    const pointObjIds = (syncedIds.length ? syncedIds : [pointId]).filter(Boolean);
    const flavorNext = {
      ...loaded.flavor,
      stockByPickupPoint: (loaded.flavor.stockByPickupPoint || []).map((row) => {
        if (!pointObjIds.some((id) => String(id) === String(row.pickupPointId))) {
          return row;
        }
        return { ...row, totalQty: next };
      }),
    };
    nextAvailable = aggregateAvailableForFlavor(flavorNext, pointObjIds);
  }

  if (nextAvailable <= 0) {
    return { ok: true, skipped: true, notified: 0 };
  }

  return notifyFlavorRestockSubscribers({
    productKey,
    flavorKey,
    pickupPointId,
    previousAvailable: 0,
    nextAvailable,
  });
}

export async function processStockPullRestockChanges(changes = []) {
  let notified = 0;
  for (const row of changes || []) {
    const from = Number(row?.from ?? -1);
    const to = Number(row?.to ?? 0);
    if (!(from <= 0 && to > 0)) continue;
    const result = await notifyFlavorRestockFromStockTotals({
      productKey: row.productKey,
      flavorKey: row.flavorKey,
      pickupPointId: row.pickupPointId || row.pointId,
      previousTotal: from,
      nextTotal: to,
    });
    notified += Number(result?.notified || 0);
  }
  return { ok: true, notified };
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
