import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config({
  path: path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../../.env"
  ),
});
import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import compression from "compression";
import { Telegraf, Markup } from "telegraf";
import crypto from "crypto";

import User from "../../../models/User.js";
import Category from "../../../models/Category.js";
import Product from "../../../models/Product.js";
import PickupPoint from "../../../models/PickupPoint.js"; 
import Cart from "../../../models/Cart.js";
import Order from "../../../models/Order.js";
import BroadcastCampaign from "../../../models/BroadcastCampaign.js";
import crmRouter from "../../../routes/crm.js";

const APP_URL = String(
  process.env.APP_URL ||
    process.env.WEBAPP_URL ||
    "https://elfduck.telebots.site"
).trim();
const CART_AUTO_CLEAR_AFTER_MINUTES = Number(process.env.CART_AUTO_CLEAR_AFTER_MINUTES || 10);
const CART_AUTO_CLEAR_INTERVAL_MS = Number(process.env.CART_AUTO_CLEAR_INTERVAL_MS || 60 * 1000);

import { bot, userBots } from "../botRegistry.js";
import { dailyStatsState } from "../dailyStatsState.js";
import {
  claimDailyStatsDispatch,
  isDailyStatsDispatchBlocking,
  isDailyStatsDispatchRecorded,
  releaseDailyStatsDispatch,
} from "../dailyStatsDedupe.js";

import * as __chunk00 from "./chunk00.js";
import * as __chunk01 from "./chunk01.js";
import * as __chunk02 from "./chunk02.js";
import * as __chunk03 from "./chunk03.js";
import * as __chunk04 from "./chunk04.js";
import * as __chunk05 from "./chunk05.js";
import * as __chunk06 from "./chunk06.js";
import * as __chunk07 from "./chunk07.js";
import * as __chunk08 from "./chunk08.js";
import * as __chunk09 from "./chunk09.js";
import * as __orderStatsDay from "./orderStatsDay.js";
import {
  formatOrderFlavorCharacteristicLabel,
  formatCartridgeCharacteristicLabel,
  formatPodCharacteristicLabel,
} from "../../orderFlavorLabel.js";
Object.assign(globalThis, {
  ...__chunk00,
  ...__chunk01,
  ...__chunk02,
  ...__chunk03,
  ...__chunk04,
  ...__chunk05,
  ...__chunk06,
  ...__chunk07,
  ...__chunk08,
  ...__chunk09,
  ...__orderStatsDay,
});

export function getStatsSheetTierKeyFromQty(qty) {
  const n = Math.max(0, Number(qty || 0));

  if (n >= 5) return "tier5";
  if (n >= 3) return "tier34";
  if (n >= 2) return "tier2";

  return "tier1";
}

const GOOGLE_SHEET_POINT_KEYS = new Set([
  "praga",
  "mokot-w",
  "wola",
  "wola-inpost",
  "r-dmie-cie",
  "delivery",
  "delivery-2",
]);

export async function sendDailyPointStatsToGoogleSheet(point, orders, dayKey) {
  const pointSearchText = normalizePhotoLookupText(
    [point?.key, point?.title, point?.address, point?.name, point?.label]
      .filter(Boolean)
      .join(" | ")
  );

  const pointKey = String(point?.key || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");

  if (!GOOGLE_SHEET_POINT_KEYS.has(pointKey)) {
    return {
      ok: false,
      reason: "SKIP_NO_GOOGLE_SHEET_FOR_POINT",
      pointKey,
      pointSearchText,
    };
  }

  const { isGoogleSheetsEnabled, isOrderReportSyncDisabledForPointKey } =
    await import("../../googleSheets/config.js");
  const { sendDailyPointStatsToGoogleSheetsApi } = await import(
    "../../googleSheets/dailyStatsSync.js"
  );

  if (!isGoogleSheetsEnabled()) {
    return { ok: false, reason: "SHEETS_DISABLED", pointKey };
  }

  if (isOrderReportSyncDisabledForPointKey(pointKey)) {
    return {
      ok: true,
      skipped: true,
      reason: "DAY_REPORT_SYNC_DISABLED",
      pointKey,
    };
  }

  try {
    // Absolute rewrite: після зміни правил (Merry 1+1 off → інші колонки 1/2/3-4/5)
    // інкрементальний sync лише додає й лишає «хвости» в старих колонках → роз’їзд
    // Отчёт vs Ассортимент і каса. Закриття зміни вирівнює лист під Mongo.
    const apiResult = await sendDailyPointStatsToGoogleSheetsApi(
      point,
      orders,
      dayKey,
      { forceAbsolute: true }
    );

    if (!apiResult?.ok) {
      console.warn("[GOOGLE SHEET] daily sync failed", apiResult);
    }

    return apiResult;
  } catch (e) {
    console.error("[GOOGLE SHEET] service-account daily sync error:", e);
    return {
      ok: false,
      reason: "SHEETS_API_ERROR",
      pointKey,
      error: String(e?.message || e),
    };
  }
}

export function formatPaymentMethodLabel(method) {
  const key = String(method || "").trim().toLowerCase();

  if (key === "cash") return "Наличные";
  if (key === "blik") return "BLIK";
  if (key === "crypto") return "Криптовалюта";
  if (key === "ua_card") return "Укр. карта";
  if (key === "cashback") return "Кэшбек";

  return key || "Не указан";
}

/** Підрозділи каси в «СТАТИСТИКА ДНЯ» — фіксований порядок для звірки. */
export const DAILY_STATS_KASA_METHOD_SECTIONS = [
  { key: "cash", label: "Наличные" },
  { key: "blik", label: "BLIK" },
  { key: "ua_card", label: "Укр. карта" },
  { key: "crypto", label: "Криптовалюта" },
];

function getOrderDeliveryFeeZlForStats(order) {
  const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
  const deliveryMethod = String(order?.deliveryMethod || "").trim().toLowerCase();
  if (deliveryType !== "delivery") return 0;
  if (deliveryMethod === "courier") return Number(order?.deliveryFeeZl || 0);
  if (deliveryMethod === "inpost") return Number(order?.inpostDeliveryFeeZl || 0);
  if (deliveryMethod === "dpd") return Number(order?.dpdDeliveryFeeZl || 0);
  return 0;
}

/** Касса по замовленню без доставки (як у рядку «Касса (товар, без доставки)»). */
export function getOrderKasaNetPlnZl(order) {
  const kasa = Number(__chunk08.getOrderKasaPlnZl(order) || 0);
  const delivery = getOrderDeliveryFeeZlForStats(order);
  return Number(Math.max(0, kasa - delivery).toFixed(2));
}

const DAILY_STATS_SEP = "——————————————————";

export function formatDailyStatsDayLabel(dayKey) {
  const m = String(dayKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(dayKey || "").trim();
  return `${m[3]}.${m[2]}.${m[1]}`;
}

function formatDailyStatsZl(value) {
  return Number(value || 0).toFixed(2);
}

const DAILY_STATS_TIER_ORDER = ["[5]", "[3-4]", "[2]", "[1]"];

function formatDailyStatsProductTierLine(tierBuckets) {
  const parts = DAILY_STATS_TIER_ORDER
    .filter((tier) => Number(tierBuckets?.get?.(tier) || tierBuckets?.[tier] || 0) > 0)
    .map((tier) => {
      const n = tierBuckets.get ? tierBuckets.get(tier) : tierBuckets[tier];
      return `<code>${tier}</code> <b>${n}</b>`;
    });

  return parts.join(" &lt;&gt; ");
}

function formatDailyStatsDisplayTitle(productRow = {}) {
  const t1 = String(productRow?.productTitle1 || "").trim();
  const t2 = String(productRow?.productTitle2 || "").trim();
  const joined = [t1, t2].filter(Boolean).join(" ").trim();
  return joined.toUpperCase() || "ТОВАР";
}

export const formatDailyStatsPodFlavorLabel = formatPodCharacteristicLabel;
export const formatDailyStatsCartridgeFlavorLabel = formatCartridgeCharacteristicLabel;

function formatDailyStatsPaymentBadge(method) {
  const key = String(method || "").trim().toLowerCase();
  if (key === "cash") return "💵";
  if (key === "blik") return "📱";
  if (key === "crypto") return "🪙";
  if (key === "ua_card") return "💳";
  if (key === "cashback") return "🎁";
  return "💳";
}

export function getOrderDisplayedPaymentMethod(order) {
  const paymentMethod = String(order?.payment?.method || "").trim();

  if (paymentMethod) return paymentMethod;
  if (order?.payment?.cashbackFullyPaid === true) return "cashback";

  return "unknown";
}

export function getOrderRowUnitBasePrice(row, productBasePriceMap) {
  const flavors = Array.isArray(row?.flavors) ? row.flavors : [];

  const savedBasePrice = flavors.length
    ? Math.max(...flavors.map((f) => Number(f?.baseUnitPrice || 0)))
    : 0;

  if (savedBasePrice > 0) return savedBasePrice;

  const productKey = String(row?.productKey || "").trim();
  const basePrice = Number(productBasePriceMap.get(productKey) || 0);

  if (basePrice > 0) return basePrice;

  const fallback = flavors.length
    ? Math.max(...flavors.map((f) => Number(f?.unitPrice || 0)))
    : 0;

  return Number(fallback || 0);
}

/** Перший ключ точки (`delivery,…` → `delivery`). */
export function getDailyStatsPointPrimaryKey(point) {
  return String(point?.key || "")
    .split(/[,;]/)[0]
    .trim()
    .toLowerCase();
}

/** Кур'єр / InPost — окремий рядок «Доставки» лише в Telegram (не в Google Sheets). */
export function isDeliveryChannelStatsPoint(point) {
  const k = getDailyStatsPointPrimaryKey(point);
  return k === "delivery" || k === "delivery-2";
}

export function isInpostStatsPoint(point) {
  return getDailyStatsPointPrimaryKey(point) === "delivery-2";
}

function isInpostDeliveryOrder(order) {
  return (
    String(order?.deliveryType || "").trim().toLowerCase() === "delivery" &&
    String(order?.deliveryMethod || "").trim().toLowerCase() === "inpost"
  );
}

export function buildDailyStatsMessage(point, orders, dayKey, extra = {}) {
  const productBasePriceMap =
    extra?.productBasePriceMap instanceof Map ? extra.productBasePriceMap : new Map();

  const referredFirstOrderUsers =
    extra?.referredFirstOrderUsers instanceof Set ? extra.referredFirstOrderUsers : new Set();

  const userDisplayMap =
    extra?.userDisplayMap instanceof Map ? extra.userDisplayMap : new Map();

  // function getOrderOriginalItemsTotalZl(order) {
  //   const items = Array.isArray(order?.items) ? order.items : [];

  //   const itemsTotal = items.reduce((sum, productRow) => {
  //     const flavors = Array.isArray(productRow?.flavors) ? productRow.flavors : [];
  //     const productQty = flavors.reduce(
  //       (acc, flavor) => acc + Math.max(1, Number(flavor?.qty || 1)),
  //       0
  //     );

  //     const productKey = String(productRow?.productKey || "").trim();

  //     let productBasePrice = Number(
  //       productRow?.productBasePrice ||
  //         productRow?.basePrice ||
  //         productBasePriceMap.get(productKey) ||
  //         productRow?.price ||
  //         0
  //     );

  //     if (!productBasePrice && flavors.length) {
  //       const flavorBasePrices = flavors
  //         .map((flavor) =>
  //           Number(
  //             flavor?.basePrice ||
  //               flavor?.baseUnitPrice ||
  //               flavor?.originalUnitPrice ||
  //               0
  //           )
  //         )
  //         .filter((value) => value > 0);

  //       if (flavorBasePrices.length) {
  //         productBasePrice = Math.max(...flavorBasePrices);
  //       }
  //     }

  //     if (!productBasePrice && flavors.length) {
  //       const flavorUnitPrices = flavors
  //         .map((flavor) => Number(flavor?.unitPrice || 0))
  //         .filter((value) => value > 0);

  //       if (flavorUnitPrices.length) {
  //         productBasePrice = Math.max(...flavorUnitPrices);
  //       }
  //     }

  //     return sum + productQty * productBasePrice;
  //   }, 0);

  //   return Number(itemsTotal.toFixed(2));
  // }

  function getOrderCashbackDiscountTotalZl(order) {
    return Number(order?.payment?.cashbackAppliedZl || 0);
  }

  let soldPositionsQty = 0;
  let brakPositionsQty = 0;

  const uniqueCustomersCount = new Set(
    (Array.isArray(orders) ? orders : [])
      .map((order) => String(order?.userTelegramId || "").trim())
      .filter(Boolean)
  ).size;

    const kasaTotalZl = Number(
      (Array.isArray(orders) ? orders : [])
        .reduce((sum, order) => {
          return sum + __chunk08.getOrderKasaPlnZl(order);
        }, 0)
        .toFixed(2)
    );

    const courierDeliveryFeesTotalZl = Number(
      (Array.isArray(orders) ? orders : [])
        .reduce((sum, order) => {
          const isCourierDelivery =
            String(order?.deliveryType || "").trim() === "delivery" &&
            String(order?.deliveryMethod || "").trim() === "courier";

          return sum + (isCourierDelivery ? Number(order?.deliveryFeeZl || 0) : 0);
        }, 0)
        .toFixed(2)
    );

    const inpostDeliveryFeesTotalZl = Number(
      (Array.isArray(orders) ? orders : [])
        .reduce((sum, order) => {
          const isInpostDelivery =
            String(order?.deliveryType || "").trim() === "delivery" &&
            String(order?.deliveryMethod || "").trim() === "inpost";

          return sum + (isInpostDelivery ? Number(order?.inpostDeliveryFeeZl || 0) : 0);
        }, 0)
        .toFixed(2)
    );

    const deliveryFeesTotalZl = Number(
      (courierDeliveryFeesTotalZl + inpostDeliveryFeesTotalZl).toFixed(2)
    );

    const kasaNetTotalZl = Number(
      Math.max(0, kasaTotalZl - deliveryFeesTotalZl).toFixed(2)
    );

  const salePromoDiscountTotalZl = Number(
    (Array.isArray(orders) ? orders : [])
      .reduce(
        (sum, order) => sum + __chunk08.getOrderSalePromoDiscountTotalZl(order),
        0
      )
      .toFixed(2)
  );

  const referralDiscountTotalZl = Number(
    (Array.isArray(orders) ? orders : [])
      .reduce((sum, order) => sum + Number(order?.payment?.referralFirstOrderDiscountTotalZl || 0), 0)
      .toFixed(2)
  );

  const cashbackDiscountTotalZl = Number(
    (Array.isArray(orders) ? orders : [])
      .reduce((sum, order) => sum + getOrderCashbackDiscountTotalZl(order), 0)
      .toFixed(2)
  );

  // const courierDeliveryFeesTotalZl = Number(
  //   (Array.isArray(orders) ? orders : [])
  //     .reduce((sum, order) => {
  //       const isCourierDelivery =
  //         String(order?.deliveryType || "").trim() === "delivery" &&
  //         String(order?.deliveryMethod || "").trim() === "courier";

  //       return sum + (isCourierDelivery ? Number(order?.deliveryFeeZl || 0) : 0);
  //     }, 0)
  //     .toFixed(2)
  // );

  // const inpostDeliveryFeesTotalZl = Number(
  //   (Array.isArray(orders) ? orders : [])
  //     .reduce((sum, order) => {
  //       const isInpostDelivery =
  //         String(order?.deliveryType || "").trim() === "delivery" &&
  //         String(order?.deliveryMethod || "").trim() === "inpost";

  //       return sum + (isInpostDelivery ? Number(order?.inpostDeliveryFeeZl || 0) : 0);
  //     }, 0)
  //     .toFixed(2)
  //
  // );

  // const discountsTotalZl = Number(
  //   (smartDiscountTotalZl + referralDiscountTotalZl + cashbackDiscountTotalZl).toFixed(2)
  // );

  const primaryPointKey = getDailyStatsPointPrimaryKey(point);
  const isInpostPoint = isInpostStatsPoint(point);
  const isDeliveryChannelPoint = isDeliveryChannelStatsPoint(point);
  const deliveryFeesInfoZl = isInpostPoint
    ? inpostDeliveryFeesTotalZl
    : courierDeliveryFeesTotalZl;

  const inpostDeliverySubsidyTotalZl = Number(
    (Array.isArray(orders) ? orders : [])
      .reduce((sum, order) => {
        if (!isInpostDeliveryOrder(order)) return sum;
        return sum + Number(order?.inpostDeliverySubsidyZl || 0);
      }, 0)
      .toFixed(2)
  );

  const promoCodeDiscountTotalZl = Number(
    (Array.isArray(orders) ? orders : [])
      .reduce(
        (sum, order) => sum + Math.max(0, Number(order?.payment?.promoDiscountZl || 0)),
        0
      )
      .toFixed(2)
  );

  const promoDiscountsBaseZl = Number(
    (
      salePromoDiscountTotalZl +
      referralDiscountTotalZl +
      cashbackDiscountTotalZl +
      promoCodeDiscountTotalZl
    ).toFixed(2)
  );

  const discountsTotalZl = Number(
    (
      promoDiscountsBaseZl +
      (isInpostPoint ? inpostDeliverySubsidyTotalZl : 0)
    ).toFixed(2)
  );

  const pointTitle = point?.title || point?.address || point?.key || "Склад";
  const dayLabel = formatDailyStatsDayLabel(dayKey);

  const productStatsMap = new Map();

  for (const order of Array.isArray(orders) ? orders : []) {
    for (const row of Array.isArray(order?.items) ? order.items : []) {
      const statsKey = __chunk09.getStatsSheetReportModelKey(row) ||
        String(row?.productKey || "").trim() ||
        formatDailyStatsDisplayTitle(row);

      if (!statsKey) continue;

      let bucket = productStatsMap.get(statsKey);
      if (!bucket) {
        bucket = {
          title: formatDailyStatsDisplayTitle(row),
          totalQty: 0,
          brakQty: 0,
          tierBuckets: new Map(),
          flavors: new Map(),
          variants: new Map(),
        };
        productStatsMap.set(statsKey, bucket);
      }

      const flavors = Array.isArray(row?.flavors) ? row.flavors : [];
      const paidQty = __chunk09.getStatsSheetPaidQty(row);
      const giftQty = __chunk09.getStatsSheetGiftQty(row);
      if (paidQty <= 0 && giftQty <= 0) continue;

      soldPositionsQty += paidQty;
      brakPositionsQty += giftQty;

      const tierLabel = __chunk09.getStatsSheetTierBracketLabelFromQty(
        __chunk09.getStatsSheetTierQty(order, row)
      );

      if (paidQty > 0) {
        bucket.tierBuckets.set(
          tierLabel,
          (bucket.tierBuckets.get(tierLabel) || 0) + paidQty
        );
      }
      bucket.totalQty += paidQty;
      bucket.brakQty += giftQty;

      const rowTitle = formatDailyStatsDisplayTitle(row);
      if (rowTitle.length > bucket.title.length) {
        bucket.title = rowTitle;
      }

      for (const flavor of flavors) {
        const qty = Math.max(0, Number(flavor?.qty || flavor?.quantity || 0));
        const gift = Math.min(qty, Math.max(0, Number(flavor?.giftQty || 0)));
        const paid = Math.max(0, qty - gift);
        if (paid <= 0) continue;

        const flavorLabel = formatOrderFlavorCharacteristicLabel(row, flavor);

        bucket.flavors.set(
          flavorLabel,
          (bucket.flavors.get(flavorLabel) || 0) + paid
        );
      }
    }
  }

  const aggregatedProducts = Array.from(productStatsMap.values()).sort(
    (a, b) => b.totalQty - a.totalQty || a.title.localeCompare(b.title, "ru")
  );

  const lines = [
    `<b>📊СТАТИСТИКА ДНЯ</b>`,
    `🏪 Склад: <b>${escapeHtml(pointTitle)}</b>`,
    `📅 Дата: <b>${escapeHtml(dayLabel)}</b>`,
    DAILY_STATS_SEP,
    `<b>🧾 ЗАКАЗЫ :</b>`,
    DAILY_STATS_SEP,
  ];

  if (!aggregatedProducts.length) {
    lines.push(`<i>За день заказов не было.</i>`);
    lines.push(DAILY_STATS_SEP);
  } else {
    for (let i = 0; i < aggregatedProducts.length; i++) {
      const product = aggregatedProducts[i];
      lines.push(
        `▫️<b>${escapeHtml(product.title)}</b> — <b>${product.totalQty}</b> шт.`
      );
      lines.push(``);

      const tierLine = formatDailyStatsProductTierLine(product.tierBuckets);
      if (tierLine) lines.push(tierLine);
      if (product.brakQty > 0) {
        lines.push(`Брак: <b>${product.brakQty}</b> шт.`);
      }
      lines.push(``);

      if (product.variants.size > 0) {
        const variantLines = Array.from(product.variants.entries()).sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru")
        );
        for (const [variantTitle, qty] of variantLines) {
          lines.push(`${escapeHtml(variantTitle)} ×<b>${qty}</b>`);
        }
      }

      if (product.flavors.size > 0) {
        const flavorLines = Array.from(product.flavors.entries()).sort(
          (a, b) => {
            const ohm = (s) => {
              const m = String(s).match(/0\.(\d)/);
              return m ? Number(m[1]) : 99;
            };
            const ao = ohm(a[0]);
            const bo = ohm(b[0]);
            if (ao !== bo) return ao - bo;
            return b[1] - a[1] || a[0].localeCompare(b[0], "ru");
          }
        );
        for (const [flavorLabel, qty] of flavorLines) {
          lines.push(`${escapeHtml(flavorLabel)} ×<b>${qty}</b>`);
        }
      }

      lines.push(DAILY_STATS_SEP);
    }
  }

  const kasaNetByMethodKey = new Map();
  let kasaNetOtherZl = 0;
  for (const order of Array.isArray(orders) ? orders : []) {
    const methodKey = String(getOrderDisplayedPaymentMethod(order) || "")
      .trim()
      .toLowerCase();
    const part = getOrderKasaNetPlnZl(order);
    const known = DAILY_STATS_KASA_METHOD_SECTIONS.some((s) => s.key === methodKey);
    if (known) {
      kasaNetByMethodKey.set(
        methodKey,
        Number((kasaNetByMethodKey.get(methodKey) || 0) + part)
      );
    } else if (part > 0) {
      kasaNetOtherZl = Number((kasaNetOtherZl + part).toFixed(2));
    }
  }

  lines.push(`<b>🏦 ФИНАНСЫ :</b> `);
  lines.push(DAILY_STATS_SEP);
  if (!isDeliveryChannelPoint && deliveryFeesTotalZl > 0) {
    lines.push(
      `🚚Минус доставка: <b>${formatDailyStatsZl(deliveryFeesTotalZl)}</b> PLN`
    );
  }
  lines.push(`💵Касса: <b>${formatDailyStatsZl(kasaNetTotalZl)}</b> PLN`);
  for (const section of DAILY_STATS_KASA_METHOD_SECTIONS) {
    const amount = Number(kasaNetByMethodKey.get(section.key) || 0);
    lines.push(
      `▫️${section.label}: <b>${formatDailyStatsZl(amount)}</b> PLN`
    );
  }
  if (kasaNetOtherZl > 0) {
    lines.push(
      `▫️Прочее (кэшбек и др.): <b>${formatDailyStatsZl(kasaNetOtherZl)}</b> PLN`
    );
  }
  if (isDeliveryChannelPoint) {
    const deliveryLabel = isInpostPoint
      ? "🚚Доставки InPost (оплатили клиенты)"
      : "🚚Доставки";
    lines.push(
      `${deliveryLabel}: <b>${formatDailyStatsZl(deliveryFeesInfoZl)}</b> PLN`
    );
  }
  lines.push(`🪙Скидки: <b>${formatDailyStatsZl(discountsTotalZl)}</b> PLN`);
  if (isInpostPoint && inpostDeliverySubsidyTotalZl > 0) {
    lines.push(
      `   ↳ доставка InPost бесплатно (от 200 zł, наш расход): <b>${formatDailyStatsZl(inpostDeliverySubsidyTotalZl)}</b> PLN`
    );
  }
  if (isInpostPoint && promoDiscountsBaseZl > 0 && inpostDeliverySubsidyTotalZl > 0) {
    lines.push(
      `   ↳ акции / реферал / кешбек: <b>${formatDailyStatsZl(promoDiscountsBaseZl)}</b> PLN`
    );
  }
  lines.push(`👤Кол-во клиентов: <b>${uniqueCustomersCount}</b>`);
  lines.push(`⚙️Продано штук: <b>${soldPositionsQty}</b>`);
  if (brakPositionsQty > 0) {
    lines.push(`🗑Брак (0 zł): <b>${brakPositionsQty}</b> шт.`);
  }
  lines.push(DAILY_STATS_SEP);
  lines.push(`<b>🦆 ELF DUCK &lt;&gt; СТАТИСТИКА</b>`);

  return lines.join("\n");
}

export async function sendDailyPointStats(point, orders, dayKey, extra = {}) {
  try {
    if (!bot || !point) return { ok: false, reason: "NO_BOT_OR_POINT" };

    const chatIdOverride = String(extra?.telegramChatIdOverride || "").trim();
    let chatId = chatIdOverride || getPointStatsChatId(point);
    if (!chatId) {
      console.warn("[DAILY STATS][NO_CHAT]", {
        pointKey: String(point?.key || ""),
        statsChatId: String(point?.statsChatId || ""),
        notificationChatId: String(point?.notificationChatId || ""),
      });
      return { ok: false, reason: "NO_STATS_CHAT" };
    }

    const statsChatConfigured = Boolean(
      String(point?.statsChatId || "").trim()
    );

    const fullText = buildDailyStatsMessage(point, orders, dayKey, extra);

    const splitTelegramHtmlMessage = (text, maxLen = 3500) => {
      const src = String(text || "");
      if (!src) return [""];
      if (src.length <= maxLen) return [src];

      const lines = src.split("\n");
      const chunks = [];
      let current = "";

      const pushCurrent = () => {
        if (current) chunks.push(current);
        current = "";
      };

      const isSectionBreak = (line) =>
        line === DAILY_STATS_SEP || /^🏦 ФИНАНСЫ/.test(line);

      for (const line of lines) {
        const candidate = current ? `${current}\n${line}` : line;

        if (candidate.length <= maxLen) {
          current = candidate;
          if (isSectionBreak(line) && current.length > maxLen * 0.55) {
            pushCurrent();
          }
          continue;
        }

        if (current) pushCurrent();

        if (line.length <= maxLen) {
          current = line;
          continue;
        }

        let rest = line;
        while (rest.length > maxLen) {
          chunks.push(rest.slice(0, maxLen));
          rest = rest.slice(maxLen);
        }
        current = rest;
      }

      pushCurrent();
      return chunks.length ? chunks : [src.slice(0, maxLen)];
    };

    const parts = splitTelegramHtmlMessage(fullText, 3500);

    const sendAllParts = async (targetChatId) => {
      for (const part of parts) {
        await bot.telegram.sendMessage(targetChatId, part, {
          parse_mode: "HTML",
          disable_web_page_preview: true,
        });
      }
    };

    try {
      await sendAllParts(chatId);
      return {
        ok: true,
        parts: parts.length,
        chatId,
        testOverride: Boolean(chatIdOverride),
      };
    } catch (e) {
      const migratedChatId = e?.response?.parameters?.migrate_to_chat_id;
      if (!migratedChatId) throw e;

      const nextChatId = String(migratedChatId).trim();

      if (!chatIdOverride) {
        const chatIdUpdate = statsChatConfigured
          ? { statsChatId: nextChatId }
          : { notificationChatId: nextChatId };

        await PickupPoint.updateOne({ _id: point._id }, { $set: chatIdUpdate });
      }

      chatId = nextChatId;
      await sendAllParts(chatId);

      return {
        ok: true,
        migrated: true,
        chatId,
        parts: parts.length,
        testOverride: Boolean(chatIdOverride),
      };
    }
  } catch (e) {
    console.error("sendDailyPointStats error:", {
      pointKey: String(point?.key || ""),
      description: e?.response?.description || e?.message || e,
    });
    return {
      ok: false,
      reason: "SEND_ERROR",
      description: e?.response?.description || e?.message || String(e),
    };
  }
}

export async function processDailyPointStats() {
  if (dailyStatsState.running) {
    console.log(
      "[DAILY STATS][SKIP OVERLAPPING RUN]"
    );

    return;
  }

  dailyStatsState.running = true;

  try {
    try {
      const { processEnsureNextMonthReportTabs } = await import(
        "../../googleSheets/monthReportScheduler.js"
      );
      await processEnsureNextMonthReportTabs();
    } catch (nextMonthErr) {
      console.error(
        "processEnsureNextMonthReportTabs error:",
        nextMonthErr
      );
    }

    const now = new Date();
    const warsawTodayKey = getWarsawDayKey(now);
    /** Курʼєр шле о 00:00 — у звіті має бути вчорашній Warsaw-день. */
    const warsawYesterdayKey = (() => {
      const [y, m, d] = warsawTodayKey.split("-").map(Number);
      return getWarsawDayKey(new Date(Date.UTC(y, m - 1, d, 11, 0, 0) - 86400000));
    })();
    const ordersSince = new Date(
      Date.now() - __orderStatsDay.STATS_ORDERS_LOOKBACK_MS
    );

    const points = await PickupPoint.find(
      {
        $or: [
          { statsChatId: { $exists: true, $ne: "" } },
          { notificationChatId: { $exists: true, $ne: "" } },
        ],
      },
      {
        _id: 1,
        key: 1,
        title: 1,
        address: 1,
        notificationChatId: 1,
        statsChatId: 1,
        statsSendTime: 1,
        managerSalaryPercent: 1,
        scheduleByDate: 1,
        workEnd: 1,
        closeTime: 1,
        workingHours: 1,
        schedule: 1,
      }
    ).lean();

    const sharedGoogleSheetPointKeys = new Set([
      "wola",
      "delivery-2",
    ]);

    const { isOrderReportSyncDisabledForPointKey } = await import(
      "../../googleSheets/config.js"
    );
    const sharedReportSyncOff = isOrderReportSyncDisabledForPointKey(
      "wola-inpost"
    );

    const reconcileShiftStock = async (point, reportDayKey) => {
      const pointKey = String(point?.key || "")
        .trim()
        .toLowerCase()
        .replace(/,+$/, "");
      try {
        const { publishShiftStockReconcile } = await import(
          "../../googleSheets/shiftStockReconcile.js"
        );
        const reconcileResult = await publishShiftStockReconcile({
          point,
          dayKey: reportDayKey,
        });
        if (reconcileResult?.sent) {
          console.log("[STOCK RECONCILE][SENT]", {
            pointKey,
            dayKey: reportDayKey,
            mismatches: reconcileResult.mismatches,
            errors: reconcileResult.errors,
          });
        } else if (reconcileResult?.matched) {
          console.log("[STOCK RECONCILE][MATCH]", {
            pointKey,
            dayKey: reportDayKey,
          });
        } else if (reconcileResult?.skipped) {
          console.warn("[STOCK RECONCILE][SKIP]", {
            pointKey,
            dayKey: reportDayKey,
            reason: reconcileResult.reason,
          });
        } else if (reconcileResult?.ok === false) {
          console.error("[STOCK RECONCILE][FAIL]", {
            pointKey,
            dayKey: reportDayKey,
            reason: reconcileResult.reason,
          });
        }
      } catch (reconcileError) {
        console.error(
          "[STOCK RECONCILE]",
          pointKey,
          reconcileError?.message || reconcileError
        );
      }
    };

    for (const point of points) {
      const sendTime = getPointStatsSendTime(point, now);
      const sendMinutes = __chunk08.parseWarsawTimeToMinutes(sendTime);
      /**
       * sendTime 00:00 = закриття попередньої доби.
       * Інакше опівночі dayKey=«сьогодні» → порожня статистика в dostawa.
       */
      const dayKey =
        sendMinutes === 0 ? warsawYesterdayKey : warsawTodayKey;

      console.log("[DAILY STATS][SEND]", {
        pointKey: String(point?.key || ""),
        pointTitle: String(point?.title || ""),
        dayKey,
        warsawToday: warsawTodayKey,
        statsSendTime: sendTime,
      });

      if (!sendTime) {
        const todayKey = warsawTodayKey;
        const rawSchedule =
          point?.scheduleByDate?.[todayKey] ||
          point?.scheduleByDate?.get?.(todayKey) ||
          null;
        if (rawSchedule?.isOpen === false) {
          console.log("[DAILY STATS][SKIP CLOSED]", {
            pointKey: String(point?.key || ""),
            dayKey,
          });
        }
        continue;
      }
      const nowMinutes = __chunk08.getWarsawTimeMinutes(now);
      if (sendMinutes !== null && nowMinutes < sendMinutes) continue;

      const telegramDedupeKey = `${String(point?._id || "")}:${dayKey}`;
      const sheetsDedupeKey = `${String(point?._id || "")}:${dayKey}:google_sheets`;

      const midnightClose = sendMinutes === 0;
      const telegramAlreadySent = await isDailyStatsDispatchBlocking(
        telegramDedupeKey,
        { dayKey, midnightClose }
      );
      const sheetsAlreadySent = await isDailyStatsDispatchBlocking(
        sheetsDedupeKey,
        { dayKey, midnightClose }
      );

      const pointKey = String(point?.key || "")
        .trim()
        .toLowerCase()
        .replace(/,+$/, "");

      if (telegramAlreadySent && sheetsAlreadySent) {
        await reconcileShiftStock(point, dayKey);
        continue;
      }

      const match = getOrderPointMatch(point);

      const orders = await Order.find(
        __orderStatsDay.buildStatsOrdersMongoFilter(match, ordersSince),
        __orderStatsDay.STATS_ORDER_LIST_PROJECTION
      ).lean();

      const dayOrders = orders.filter((order) =>
        __orderStatsDay.orderBelongsToStatsDay(order, dayKey)
      );

      const needsFallbackBasePrices = dayOrders.some((order) =>
        (Array.isArray(order?.items) ? order.items : []).some(
          (row) => {
            const flavors = Array.isArray(row?.flavors)
              ? row.flavors
              : [];

            return !flavors.some(
              (flavor) =>
                Number(flavor?.baseUnitPrice || 0) > 0
            );
          }
        )
      );

      const productKeys = needsFallbackBasePrices
        ? Array.from(
            new Set(
              dayOrders.flatMap((order) =>
                (Array.isArray(order?.items)
                  ? order.items
                  : []
                )
                  .map((row) =>
                    String(row?.productKey || "").trim()
                  )
                  .filter(Boolean)
              )
            )
          )
        : [];

      const products = productKeys.length
        ? await Product.find(
            {
              productKey: {
                $in: productKeys,
              },
            },
            {
              productKey: 1,
              price: 1,
            }
          ).lean()
        : [];

      const productBasePriceMap = new Map(
        products.map((product) => [
          String(product?.productKey || "").trim(),
          Number(product?.price || 0),
        ])
      );

      const orderUserIds = Array.from(
        new Set(
          dayOrders
            .map((order) =>
              String(order?.userTelegramId || "").trim()
            )
            .filter(Boolean)
        )
      );

      const statsUsers = orderUserIds.length
        ? await User.find(
            {
              telegramId: {
                $in: orderUserIds,
              },
            },
            {
              telegramId: 1,
              username: 1,
              firstName: 1,
              referral: 1,
            }
          ).lean()
        : [];

      const referredFirstOrderUsers = new Set(
        statsUsers
          .filter(
            (user) =>
              String(
                user?.referral?.usedCode || ""
              ).trim() &&
              user?.referral?.firstOrderDoneAt &&
              getWarsawDayKey(
                user?.referral?.firstOrderDoneAt
              ) === dayKey
          )
          .map((user) =>
            String(user?.telegramId || "").trim()
          )
          .filter(Boolean)
      );

      const userDisplayMap = new Map(
        statsUsers.map((user) => {
          const name = String(
            user?.username || ""
          ).trim()
            ? `@${String(user.username).trim()}`
            : String(user?.firstName || "").trim() ||
              String(
                user?.telegramId || "Клиент"
              );

          return [
            String(user?.telegramId || "").trim(),
            name,
          ];
        })
      );

      if (!telegramAlreadySent) {
        const claimedTelegram = await claimDailyStatsDispatch(
          telegramDedupeKey,
          {
            kind: "telegram",
            dayKey,
            pointKey,
          }
        );

        if (claimedTelegram) {
          const sent = await sendDailyPointStats(point, dayOrders, dayKey, {
            productBasePriceMap,
            referredFirstOrderUsers,
            userDisplayMap,
          });

          if (!sent?.ok) {
            await releaseDailyStatsDispatch(telegramDedupeKey);
            console.warn("[DAILY STATS][TELEGRAM FAILED]", {
              pointKey,
              dayKey,
              reason: sent?.reason || sent,
            });
          }
        }
      }

      /*
       * Wola и InPost не отправляем в Google
       * по отдельности. Ниже они будут объединены.
       */
      let sheetsSettled = sheetsAlreadySent;

      if (
        !sharedGoogleSheetPointKeys.has(pointKey) &&
        !sheetsAlreadySent
      ) {
        const claimedSheets = await claimDailyStatsDispatch(sheetsDedupeKey, {
          kind: "google_sheets",
          dayKey,
          pointKey,
        });

        if (claimedSheets) {
          const googleSheetResult = await sendDailyPointStatsToGoogleSheet(
            point,
            dayOrders,
            dayKey
          );

          if (!googleSheetResult?.ok) {
            await releaseDailyStatsDispatch(sheetsDedupeKey);
            console.error("[DAILY STATS][GOOGLE SHEETS FAILED]", {
              pointKey,
              dayKey,
              reason: googleSheetResult?.reason || googleSheetResult,
            });
          } else {
            sheetsSettled = true;
          }
        }
      }

      if (sharedGoogleSheetPointKeys.has(pointKey)) {
        if (sharedReportSyncOff) await reconcileShiftStock(point, dayKey);
      } else if (sheetsSettled) {
        await reconcileShiftStock(point, dayKey);
      }
    }

    /*
     * Общая таблица и общий ассортимент:
     * Wola + InPost.
     */
    const wolaPoint = points.find(
      (point) =>
        String(point?.key || "")
          .trim()
          .toLowerCase()
          .replace(/,+$/, "") === "wola"
    );

    const inpostPoint = points.find(
      (point) =>
        String(point?.key || "")
          .trim()
          .toLowerCase()
          .replace(/,+$/, "") === "delivery-2"
    );

    const sharedDayKey = warsawTodayKey;
    const sharedSheetsDedupeKey = `wola-inpost:${sharedDayKey}:google_sheets`;

    const skipWolaInpostSheets = sharedReportSyncOff;

    if (
      !skipWolaInpostSheets &&
      wolaPoint &&
      inpostPoint &&
      !(await isDailyStatsDispatchRecorded(sharedSheetsDedupeKey))
    ) {
      const wolaSendTime = getPointStatsSendTime(
        wolaPoint,
        now
      );

      const inpostSendTime = getPointStatsSendTime(
        inpostPoint,
        now
      );

      const wolaSendMinutes = __chunk08.parseWarsawTimeToMinutes(wolaSendTime);
      const inpostSendMinutes = __chunk08.parseWarsawTimeToMinutes(inpostSendTime);
      const nowMinutesShared = __chunk08.getWarsawTimeMinutes(now);
      const bothPointsReady =
        wolaSendMinutes !== null &&
        inpostSendMinutes !== null &&
        nowMinutesShared >= wolaSendMinutes &&
        nowMinutesShared >= inpostSendMinutes;

      if (bothPointsReady) {
        const [wolaOrders, inpostOrders] = await Promise.all([
          Order.find(
            __orderStatsDay.buildStatsOrdersMongoFilter(
              getOrderPointMatch(wolaPoint),
              ordersSince
            ),
            __orderStatsDay.STATS_ORDER_LIST_PROJECTION
          ).lean(),
          Order.find(
            __orderStatsDay.buildStatsOrdersMongoFilter(
              getOrderPointMatch(inpostPoint),
              ordersSince
            ),
            __orderStatsDay.STATS_ORDER_LIST_PROJECTION
          ).lean(),
        ]);

        const combinedById = new Map();
        for (const order of [...wolaOrders, ...inpostOrders]) {
          combinedById.set(String(order._id), order);
        }

        const combinedDayOrders = Array.from(combinedById.values()).filter(
          (order) => __orderStatsDay.orderBelongsToStatsDay(order, sharedDayKey)
        );

        const sharedClaimed = await claimDailyStatsDispatch(
          sharedSheetsDedupeKey,
          {
            kind: "google_sheets_shared",
            dayKey: sharedDayKey,
            pointKey: "wola-inpost",
          }
        );

        if (sharedClaimed) {
          const googleSheetResult =
            await sendDailyPointStatsToGoogleSheet(
              {
                key: "wola-inpost",
                title: "Wola + InPost",
              },
              combinedDayOrders,
              sharedDayKey
            );

          if (!googleSheetResult?.ok) {
            await releaseDailyStatsDispatch(sharedSheetsDedupeKey);
            console.error("[DAILY STATS][GOOGLE SHEETS SHARED FAILED]", {
              dayKey: sharedDayKey,
              reason: googleSheetResult?.reason || googleSheetResult,
            });
          }
        }
      }
    }

    if (
      !skipWolaInpostSheets &&
      wolaPoint &&
      inpostPoint &&
      (await isDailyStatsDispatchRecorded(sharedSheetsDedupeKey))
    ) {
      for (const sharedPoint of [wolaPoint, inpostPoint]) {
        const sharedSendTime = getPointStatsSendTime(sharedPoint, now);
        if (!sharedSendTime) continue;
        const sharedSendMinutes = __chunk08.parseWarsawTimeToMinutes(
          sharedSendTime
        );
        const sharedNowMinutes = __chunk08.getWarsawTimeMinutes(now);
        if (sharedSendMinutes !== null && sharedNowMinutes < sharedSendMinutes) {
          continue;
        }
        await reconcileShiftStock(sharedPoint, sharedDayKey);
      }
    }
  } catch (e) {

    console.error(

      "processDailyPointStats error:",

      e

    );

  } finally {

    dailyStatsState.running = false;

  }
}

export async function notifyManagerDeliveryReadyToShip(order) {
  try {
    if (!bot || !order) return { ok: false, reason: "NO_BOT_OR_ORDER" };

    const point = await resolveOrderNotificationPoint(order);
    const chatId = String(
      order?.payment?.managerMessageChatId || point?.notificationChatId || ""
    ).trim();

    const replyToMessageId = Number(order?.payment?.managerMessageId || 0);

    if (!chatId || !replyToMessageId) {
      return { ok: false, reason: "NO_MANAGER_MESSAGE" };
    }

    const orderNo = escapeHtml(order?.orderNo || "—");
    const deliveryLabel =
      String(order?.deliveryMethod || "").trim() === "inpost"
        ? "с помощью пачкомата"
        : "курьеру";

    const text = [
      `📦 <b>ЗАКАЗ ГОТОВ К ОТПРАВКЕ</b>`,
      ``,
      `Когда вы отдадите ${deliveryLabel} этот заказ (<b>#${orderNo}</b>) нажмите кнопку ниже.`,
    ].join("\n");

    const sent = await bot.telegram.sendMessage(chatId, text, {
      parse_mode: "HTML",
      reply_to_message_id: replyToMessageId,
      allow_sending_without_reply: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: "📦 ЗАКАЗ ОТПРАВЛЕН", callback_data: `mgr_order_shipped:${order._id}` }],
        ],
      },
    });

    await Order.updateOne(
      { _id: order._id },
      {
        $push: {
          managerDeliveryMessageIds: String(sent?.message_id || ""),
        },
      }
    );

    return { ok: true };
  } catch (e) {
    console.error("notifyManagerDeliveryReadyToShip error:", e);
    return { ok: false, reason: "SEND_ERROR" };
  }
}

export async function resolveOrderPaymentPoint(order) {
  if (!order) return null;

  if (order.deliveryType === "pickup" && order.pickupPointId) {
    return await PickupPoint.findById(order.pickupPointId).lean();
  }

  if (order.deliveryType === "delivery") {
    const method = String(order.deliveryMethod || "").trim().toLowerCase();
    const deliveryKey =
      method === "inpost" || method === "dpd" ? "delivery-2" : "delivery";
    return await PickupPoint.findOne({
      key: { $in: [deliveryKey, `${deliveryKey},`] }
    }).lean();
  }

  return null;
}

export function isTelegramUserButtonError(error) {
  const description = String(
    error?.response?.description ||
      error?.description ||
      error?.message ||
      ""
  ).toUpperCase();

  return (
    description.includes(
      "BUTTON_USER_PRIVACY_RESTRICTED"
    ) ||
    description.includes(
      "BUTTON_USER_INVALID"
    )
  );
}

export function normalizeTelegramUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "");
}

