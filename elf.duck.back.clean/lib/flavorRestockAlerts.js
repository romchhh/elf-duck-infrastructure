import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import FlavorRestockAlert from "../models/FlavorRestockAlert.js";
import Product from "../models/Product.js";
import { getSyncedPickupPointIdsByAnyPoint } from "./server/helpers/chunk04.js";
import { normalizeAppLanguage } from "./crm/userLanguage.js";
import {
  buildProductWebAppKeyboard,
  getClientWebAppBaseUrl,
} from "./telegram/clientOrderMessages.js";

const PINATA_PUBLIC_GATEWAY = "https://gateway.pinata.cloud";

function roundId(value) {
  const raw = String(value || "").trim();
  if (!raw || !mongoose.isValidObjectId(raw)) return null;
  return new mongoose.Types.ObjectId(raw);
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatProductDisplayTitle(product, fallback = "") {
  const joined = [product?.title1, product?.title2]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
  if (joined) return joined;
  const modal = String(product?.titleModal || product?.title || "").trim();
  if (modal) return modal;
  return String(fallback || product?.productKey || "").trim();
}

function rewritePinataUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (
      host.endsWith(".mypinata.cloud") &&
      host !== "gateway.pinata.cloud" &&
      parsed.pathname.includes("/ipfs/")
    ) {
      return `${PINATA_PUBLIC_GATEWAY}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    /* keep raw */
  }
  return raw;
}

function toAbsoluteMediaUrl(raw) {
  const rewritten = rewritePinataUrl(raw);
  if (!rewritten) return "";
  if (/^https?:\/\//i.test(rewritten)) return rewritten;
  if (rewritten.startsWith("/")) {
    const base = getClientWebAppBaseUrl();
    return base ? `${base}${rewritten}` : "";
  }
  return "";
}

function resolveLocalOrderPhotoPath(productKey) {
  const key = String(productKey || "").trim();
  if (!key) return "";
  const names = [
    `${key}-order.webp`,
    `${key}-order.png`,
    `${key}-order.jpg`,
    `${key}-card.webp`,
    `${key}-card.png`,
    `${key}.webp`,
  ];
  const roots = [
    path.resolve(process.cwd(), "elf.duck.clean/public/products"),
    path.resolve(process.cwd(), "../elf.duck.clean/public/products"),
    path.resolve(process.cwd(), "public/products"),
  ];
  for (const root of roots) {
    for (const name of names) {
      const full = path.join(root, name);
      try {
        if (fs.existsSync(full)) return full;
      } catch {
        /* ignore */
      }
    }
  }
  return "";
}

function resolveRestockPhoto(product) {
  const fromDb = [
    product?.orderImageUrl,
    product?.orderImgUrl,
    product?.cardImageUrl,
    product?.cardDuckUrl,
  ]
    .map((value) => toAbsoluteMediaUrl(value))
    .find(Boolean);
  if (fromDb) return { kind: "url", value: fromDb };

  const key = String(product?.productKey || "").trim();
  const localPath = resolveLocalOrderPhotoPath(key);
  if (localPath) return { kind: "file", value: localPath };

  const base = getClientWebAppBaseUrl();
  if (key && base) {
    return { kind: "url", value: `${base}/products/${key}-order.webp` };
  }
  return null;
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
    .select({
      flavors: 1,
      title1: 1,
      title2: 1,
      titleModal: 1,
      productKey: 1,
      orderImageUrl: 1,
      orderImgUrl: 1,
      cardImageUrl: 1,
      cardDuckUrl: 1,
    })
    .lean();
  if (!product) return null;
  const flavor = (product.flavors || []).find(
    (row) => String(row?.flavorKey || "") === String(flavorKey || "")
  );
  if (!flavor) return null;
  return { product, flavor };
}

function buildRestockCaption({ lang, flavorLabel, productTitle }) {
  if (lang === "pl") {
    return [
      `✅ Smak <b>${escapeHtml(flavorLabel)}</b> jest znowu dostępny!`,
      "",
      `📦 <b>${escapeHtml(productTitle)}</b>`,
      "",
      "Kliknij przycisk poniżej — otworzy się karta produktu.",
    ].join("\n");
  }
  return [
    `✅ Вкус <b>${escapeHtml(flavorLabel)}</b> снова в наличии!`,
    "",
    `📦 <b>${escapeHtml(productTitle)}</b>`,
    "",
    "Нажмите кнопку ниже — откроется карточка товара.",
  ].join("\n");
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
    formatProductDisplayTitle(
      loaded?.product,
      alerts[0]?.productTitle
    ) || pk;
  const flavorLabel =
    String(loaded?.flavor?.label || alerts[0]?.flavorLabel || "").trim() || fk;
  const photo = resolveRestockPhoto(loaded?.product || { productKey: pk });

  const {
    sendClientTelegramMessage,
    sendClientTelegramPhoto,
  } = await import("./telegram/clientBotDelivery.js");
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
    const text = buildRestockCaption({ lang, flavorLabel, productTitle });

    const keyboard = buildProductWebAppKeyboard(lang, {
      productKey: pk,
      flavorKey: fk,
    });
    const extra = keyboard
      ? { parse_mode: "HTML", reply_markup: keyboard }
      : { parse_mode: "HTML" };

    try {
      if (photo?.kind === "file") {
        await sendClientTelegramPhoto(
          String(alert.telegramId),
          { source: fs.createReadStream(photo.value) },
          { ...extra, caption: text }
        );
      } else if (photo?.kind === "url" && photo.value) {
        await sendClientTelegramPhoto(
          String(alert.telegramId),
          photo.value,
          { ...extra, caption: text }
        );
      } else {
        await sendClientTelegramMessage(String(alert.telegramId), text, extra);
      }
      await FlavorRestockAlert.updateOne(
        { _id: alert._id },
        { $set: { notifiedAt: now } }
      );
      notified += 1;
    } catch (error) {
      console.error("flavor restock notify error:", alert.telegramId, error);
      // If photo send fails, still try plain text once.
      if (photo) {
        try {
          await sendClientTelegramMessage(String(alert.telegramId), text, extra);
          await FlavorRestockAlert.updateOne(
            { _id: alert._id },
            { $set: { notifiedAt: now } }
          );
          notified += 1;
        } catch (fallbackErr) {
          console.error(
            "flavor restock notify fallback error:",
            alert.telegramId,
            fallbackErr
          );
        }
      }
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
