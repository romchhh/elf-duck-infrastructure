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
// const GOOGLE_STATS_WEBHOOK_URL = String(process.env.GOOGLE_STATS_WEBHOOK_URL || "").trim();

const GOOGLE_STATS_WEBHOOK_URL_PRAGA = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_PRAGA ||  ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_MOKOTOW = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_MOKOTOW || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_WOLA = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_WOLA || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_SRODMIESCIE = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_SRODMIESCIE || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_COURIER = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_COURIER || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_INPOST = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_INPOST || ""

).trim();

const CART_AUTO_CLEAR_AFTER_MINUTES = Number(process.env.CART_AUTO_CLEAR_AFTER_MINUTES || 10);
const CART_AUTO_CLEAR_INTERVAL_MS = Number(process.env.CART_AUTO_CLEAR_INTERVAL_MS || 60 * 1000);

import { bot, userBots } from "../botRegistry.js";
import {
  normalizeSheetModelName,
  toReportModelLabel,
} from "../../googleSheets/normalize.js";
import { isMerryOnePlusOneActive } from "../../promos/merryOnePlusOne.js";

import * as __chunk00 from "./chunk00.js";
import * as __chunk01 from "./chunk01.js";
import * as __chunk02 from "./chunk02.js";
import * as __chunk03 from "./chunk03.js";
import * as __chunk04 from "./chunk04.js";
import * as __chunk05 from "./chunk05.js";
import * as __chunk06 from "./chunk06.js";
import * as __chunk07 from "./chunk07.js";
import * as __chunk08 from "./chunk08.js";
Object.assign(globalThis, { ...__chunk00, ...__chunk01, ...__chunk02, ...__chunk03, ...__chunk04, ...__chunk05, ...__chunk06, ...__chunk07, ...__chunk08 });

export function getStatsSheetProductQty(row = {}) {
  const flavors = Array.isArray(row?.flavors) ? row.flavors : [];

  const flavorsQty = flavors.reduce((sum, fl) => {
    return sum + Math.max(0, Number(fl?.qty || fl?.quantity || 0));
  }, 0);

  if (flavorsQty > 0) return flavorsQty;

  return Math.max(0, Number(row?.qty || row?.quantity || 0));
}

/** Подарункові шт. (0 zł / 1+1=3) — у таблицях йдуть у БРАК, не в покупки. */
export function getStatsSheetGiftQty(row = {}) {
  const flavors = Array.isArray(row?.flavors) ? row.flavors : [];

  if (flavors.length) {
    return flavors.reduce((sum, fl) => {
      const qty = Math.max(0, Number(fl?.qty || fl?.quantity || 0));
      const gift = Math.min(qty, Math.max(0, Number(fl?.giftQty || 0)));
      return sum + gift;
    }, 0);
  }

  const qty = Math.max(0, Number(row?.qty || row?.quantity || 0));
  return Math.min(qty, Math.max(0, Number(row?.giftQty || 0)));
}

/** Оплачені шт. для колонок 1шт / 2шт / … на ОТЧЁТ. */
export function getStatsSheetPaidQty(row = {}) {
  return Math.max(0, getStatsSheetProductQty(row) - getStatsSheetGiftQty(row));
}

export function getStatsSheetProductTitle(row = {}) {
  return (
    [row?.productTitle1, row?.productTitle2].filter(Boolean).join(" ").trim() ||
    String(row?.productTitle || row?.title || row?.productKey || "Товар").trim()
  );
}

export function normalizeStatsSheetProductTitle(row = {}) {
  return getStatsSheetProductTitle(row)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getStatsSheetProductCategory(row = {}) {
  return String(
    row?.categoryKey ||
      row?.productCategoryKey ||
      row?.category ||
      row?.snapshot?.categoryKey ||
      row?.product?.categoryKey ||
      ""
  )
    .trim()
    .toLowerCase();
}

const STATS_REPORT_MODEL_BY_PRODUCT_KEY = {
  "puffy-30-ml": "PUFFY 5%",
  "puffy-30-ml-70-mg": "PUFFY 7%",
  "puffy-special": "PUFFY SPECIAL",
  /** На листах ОТЧЁТ — «YAMI 5%»; колишній YAMI 7% = LOST MARY. */
  "yami-30ml": "YAMI 5%",
  "lost-mary": "LOST MARY",
  /** Жижа (30 ml / 30 mg) → «MERRY MI 3%»; дудка → «MERRY MI 30K». */
  "merry-mi": "MERRY MI 3%",
  "merry-mi-30k": "MERRY MI 30K",
  "merry-mi-blade-30k": "MERRY MI 30K",
};

/** Перший заголовок блоку на листі АССОРТИМЕНТ (LIQ …). */
const ASSORTMENT_SHEET_MODEL_BY_PRODUCT_KEY = {
  "vozol-prime-30-ml": "LIQ VOZOL PRIME",
  "elfliq-30-ml": "LIQ ELFLIQ",
  "hqd-30-ml": "LIQ HQD",
  "ethereum-30-ml": "LIQ ETHEREUM",
  "chaser-special-30-ml": "LIQ SPECIAL",
  // У каталозі productKey chaser-black-30-ml = «HQD 30 ML»; смаки на листі — блок LIQ HQD (не LIQ BLACK).
  "chaser-black-30-ml": "LIQ HQD",
  // «CHASER BLACK 30 ML» — окремий товар.
  "chaser-black-30-ml-2": "LIQ BLACK",
  "chaser-for-pods-30-ml": "LIQ FOR PODS",
  "puffy-30-ml": "LIQ PUFFY 5%",
  "puffy-30-ml-70-mg": "LIQ PUFFY 7%",
  "puffy-special": "LIQ PUFFY SPECIAL",
    "oxva-30-ml-20-mg": "OXVA",
    "oxva-pod": "OXVA POD",
    "xros-5-mini-pod": "XROS 5 MINI POD",
    "xros-5-pod": "XROS 5 POD",
    "xros-6-mini-pod": "XROS 6 MINI POD",
    "xros-6-pod": "XROS 6 POD",
    "xros-cartridge": "XROS CATRIDGE",
    "cartridge-oxva": "OXVA CATRIDGE",
    "elf-duck-1500-2": "ELF BAR 1500",
    "elf-duck-3000": "ELF BAR RI 3000",
    "yami-30ml": "YAMI",
    "lost-mary": "LIQ LOST MARY",
    // Ассортимент: жижа = «LIQ MERRY MI 3%», дудка = «MERRY MI 30K» / BLADE.
    "merry-mi": "LIQ MERRY MI 3%",
    "merry-mi-30k": "MERRY MI 30K",
    "merry-mi-blade-30k": "MERRY MI 30K",
  };

const STATS_SHEET_LIQUID_PRODUCT_KEYS = new Set([
  "puffy-30-ml",
  "puffy-30-ml-70-mg",
  "puffy-special",
  "merry-mi",
  "lost-mary",
  "yami-30ml",
]);

/** Назва для пошуку блоку на листі АССОРТИМЕНТ (разом із productKey у normalize). */
export function getAssortmentSheetModelName(row = {}) {
  const pk = String(row?.productKey || "").trim().toLowerCase();
  if (ASSORTMENT_SHEET_MODEL_BY_PRODUCT_KEY[pk]) {
    return ASSORTMENT_SHEET_MODEL_BY_PRODUCT_KEY[pk];
  }
  if (STATS_REPORT_MODEL_BY_PRODUCT_KEY[pk]) {
    return STATS_REPORT_MODEL_BY_PRODUCT_KEY[pk];
  }

  const title = getStatsSheetProductTitle(row);
  if (!title) return "";

  return normalizeSheetModelName(title);
}

/** Ключ рядка MODEL в Google ОТЧЁТ (PUFFY 70% → PUFFY 7%). */
export function getStatsSheetReportModelKey(row = {}) {
  const pk = String(row?.productKey || "").trim().toLowerCase();
  if (STATS_REPORT_MODEL_BY_PRODUCT_KEY[pk]) {
    return toReportModelLabel(STATS_REPORT_MODEL_BY_PRODUCT_KEY[pk]);
  }

  if (ASSORTMENT_SHEET_MODEL_BY_PRODUCT_KEY[pk]) {
    return toReportModelLabel(ASSORTMENT_SHEET_MODEL_BY_PRODUCT_KEY[pk]);
  }

  const title = getStatsSheetProductTitle(row);
  if (!title) return "";

  return toReportModelLabel(normalizeSheetModelName(title));
}

export function isStatsSheetLiquid(row = {}) {
  const pk = String(row?.productKey || "").trim().toLowerCase();
  if (STATS_SHEET_LIQUID_PRODUCT_KEYS.has(pk)) return true;
  if (getStatsSheetProductCategory(row) === "liquids") return true;

  return /\b30\s*ml\b/i.test(normalizeStatsSheetProductTitle(row));
}

export function isStatsSheetExcludedDisposable(row = {}) {
  const title = normalizeStatsSheetProductTitle(row);

  return (
    /(^|\s)(1500|1\s*5\s*k|1\.5\s*k)(\s|$)/i.test(title) ||
    /(^|\s)(2000|2\s*k)(\s|$)/i.test(title)
  );
}

export function isStatsSheetPod(row = {}) {
  if (isStatsSheetLiquid(row)) return false;

  const title = normalizeStatsSheetProductTitle(row);
  if (title.includes("cartridge") || title.includes("catridge")) return false;

  const categoryKey = getStatsSheetProductCategory(row);
  if (categoryKey === "pods" || categoryKey === "pod") return true;

  return title.includes("pod");
}

const STATS_SHEET_DISPOSABLE_NO_TIER_PRODUCT_KEYS = new Set([
  "elf-duck-1500",
  "elf-duck-1500-2",
]);

/** Order snapshots often lack categoryKey — match productKey like the shop smart-price bucket. */
export function isStatsSheetDisposableByProductKey(productKey = "") {
  const pk = String(productKey || "").trim().toLowerCase();
  if (!pk) return false;
  if (pk === "merry-mi") return false;
  if (STATS_SHEET_DISPOSABLE_NO_TIER_PRODUCT_KEYS.has(pk)) return false;
  if (pk.includes("30-ml") || pk.includes("cartridge") || pk.includes("catridge")) {
    return false;
  }
  if (pk.includes("disposable")) return true;
  if (/\bbc[-_]?45/.test(pk) || pk.includes("bc45") || pk.includes("45000")) return true;
  if (/\bgh[-_]?33/.test(pk) || pk.includes("33000")) return true;
  if (/\bmoon[-_]?40/.test(pk) || pk.includes("moon-40")) return true;
  if (
    /\b(25k|30k|40k|20k|3000|d3|trio|king|duke|ri[-_]?3000)\b/.test(pk) &&
    pk.startsWith("elf")
  ) {
    return true;
  }
  return false;
}

export function isStatsSheetDisposableByTitle(title = "") {
  const t = String(title || "").trim();
  if (!t) return false;
  if (t.includes("cartridge") || t.includes("catridge")) return false;

  if (
    /\b(25k|30k|40k|20k|3000|15000|20000|25000|30000|40000|45000|33000)\b/.test(
      t
    )
  ) {
    return true;
  }
  if (/\bbc\s*45/.test(t) || /\bbc45k\b/.test(t)) return true;
  if (/\bgh\s*33/.test(t)) return true;
  if (/\bmoon\b/.test(t) && !/\b30\s*ml\b/.test(t)) return true;
  if (/\btrio\b/.test(t)) return true;
  if (/\belf\s+d3\b/.test(t) || /\bd3\s*25/.test(t)) return true;
  if (/\bking\s*30/.test(t) || /\bduke\s*30/.test(t)) return true;
  if (/\bri\s*3000\b/.test(t) || /\b3000\s*ri\b/.test(t)) return true;

  return false;
}

export function isStatsSheetCartridge(row = {}) {
  if (isStatsSheetLiquid(row)) return false;

  const categoryKey = getStatsSheetProductCategory(row);
  if (categoryKey === "cartridges" || categoryKey === "cartridge") return true;

  const title = normalizeStatsSheetProductTitle(row);
  return title.includes("cartridge") || title.includes("catridge");
}

export function isStatsSheetDisposable(row = {}) {
  if (isStatsSheetLiquid(row)) return false;
  if (isStatsSheetPod(row)) return false;
  if (isStatsSheetCartridge(row)) return false;
  if (isStatsSheetExcludedDisposable(row)) return false;

  const categoryKey = getStatsSheetProductCategory(row);
  if (categoryKey === "disposables" || categoryKey === "disposable") return true;

  const productKey = String(row?.productKey || "").trim();
  if (isStatsSheetDisposableByProductKey(productKey)) return true;

  const title = normalizeStatsSheetProductTitle(row);
  return isStatsSheetDisposableByTitle(title);
}

const MERRY_LIQUID_FULL_PRICE_KEYS = new Set(["merry-mi"]);

const MERRY_PROMO_SHEET_PRODUCT_KEYS = new Set([
  "merry-mi",
  "merry-mi-blade-30k",
]);

const NY_OFFER_FULL_PRICE_KEYS = new Set(["ny-111", "ny-pod-liquid"]);

function statsSheetOrderDate(order) {
  return (
    order?.crmSaleDate ||
    order?.completedAt ||
    order?.shippedAt ||
    order?.createdAt ||
    new Date()
  );
}

function rowNyOfferKey(row = {}) {
  const top = String(row?.offerKey || "").trim();
  if (NY_OFFER_FULL_PRICE_KEYS.has(top)) return top;
  for (const flavor of Array.isArray(row?.flavors) ? row.flavors : []) {
    const key = String(flavor?.offerKey || "").trim();
    if (NY_OFFER_FULL_PRICE_KEYS.has(key)) return key;
  }
  return "";
}

/**
 * Новорічні офери в ОТЧЁТ завжди колонка «1 шт.» (повна каталожна ціна):
 * - ny-111: дві оплачені @110, третя в БРАК — не смарт 2шт@105
 * - ny-pod-liquid: знижка комплекта лише в «Скидки», pod/liquid не в смарт-сходинку
 */
export function isStatsSheetNyOfferFullPrice(row = {}) {
  return Boolean(rowNyOfferKey(row));
}

/**
 * Merry Mi у таблиці не в smart-сходинці (2шт=50), бо в магазині завжди 55 zł.
 * Жижа merry-mi — завжди «1 шт.»; 30K blade — лише поки активний 1+1.
 */
export function isStatsSheetMerryPromoFullPrice(order, row) {
  const pk = String(row?.productKey || "").trim().toLowerCase();
  if (MERRY_LIQUID_FULL_PRICE_KEYS.has(pk)) return true;
  if (!MERRY_PROMO_SHEET_PRODUCT_KEYS.has(pk)) return false;
  return isMerryOnePlusOneActive(statsSheetOrderDate(order));
}

function isStatsSheetFullPriceRow(order, row) {
  return (
    isStatsSheetMerryPromoFullPrice(order, row) ||
    isStatsSheetNyOfferFullPrice(row)
  );
}

function statsSheetFlavorOfferKey(row = {}, flavor = {}) {
  return String(flavor?.offerKey || row?.offerKey || "").trim();
}

function isStatsSheetNyOfferKey(offerKey) {
  return offerKey === "ny-pod-liquid" || offerKey === "ny-111";
}

function statsSheetFlavorPaidQty(flavor = {}) {
  const qty = Math.max(0, Number(flavor?.qty || flavor?.quantity || 0));
  const gift = Math.min(qty, Math.max(0, Number(flavor?.giftQty || 0)));
  return Math.max(0, qty - gift);
}

/**
 * Рядок кошика інколи змішує NY-комплект і звичайні смаки.
 * У ОТЧЁТ комплект лишається в «1 шт.», а звичайні шт. йдуть у свою сходинку.
 */
function plainStatsSheetRow(row = {}) {
  if (!row || typeof row !== "object") return {};
  const src = typeof row.toObject === "function" ? row.toObject() : row;
  const flavors = Array.isArray(src?.flavors)
    ? src.flavors.map((flavor) =>
        flavor && typeof flavor.toObject === "function" ? flavor.toObject() : flavor
      )
    : src?.flavors;
  return { ...src, flavors };
}

export function listStatsSheetReportSlices(order, row = {}) {
  void order;
  const plain = plainStatsSheetRow(row);
  const flavors = Array.isArray(plain?.flavors) ? plain.flavors : [];
  if (!flavors.length) return [plain];

  const nyFlavors = [];
  const regularFlavors = [];
  for (const flavor of flavors) {
    if (isStatsSheetNyOfferKey(statsSheetFlavorOfferKey(plain, flavor))) {
      nyFlavors.push(flavor);
    } else {
      regularFlavors.push(flavor);
    }
  }

  if (!nyFlavors.length || !regularFlavors.length) return [plain];

  return [
    {
      ...plain,
      offerKey: statsSheetFlavorOfferKey(plain, nyFlavors[0]),
      flavors: nyFlavors,
    },
    {
      ...plain,
      offerKey: "",
      flavors: regularFlavors,
    },
  ];
}

export function getStatsSheetOrderLiquidQty(order) {
  const merryCounts =
    !isMerryOnePlusOneActive(statsSheetOrderDate(order));

  return (Array.isArray(order?.items) ? order.items : []).reduce((sum, row) => {
    if (!isStatsSheetLiquid(row)) return sum;

    const flavors = Array.isArray(row?.flavors) ? row.flavors : [];
    if (!flavors.length) {
      if (isStatsSheetNyOfferFullPrice(row)) return sum;
      const pk = String(row?.productKey || "").trim().toLowerCase();
      if (pk === "merry-mi" && !merryCounts) return sum;
      return sum + getStatsSheetPaidQty(row);
    }

    for (const flavor of flavors) {
      if (isStatsSheetNyOfferKey(statsSheetFlavorOfferKey(row, flavor))) continue;
      const pk = String(row?.productKey || "").trim().toLowerCase();
      if (pk === "merry-mi" && !merryCounts) continue;
      sum += statsSheetFlavorPaidQty(flavor);
    }
    return sum;
  }, 0);
}

function countStatsSheetSmartQty(order, predicate) {
  return (Array.isArray(order?.items) ? order.items : []).reduce((sum, row) => {
    if (!predicate(row)) return sum;
    const flavors = Array.isArray(row?.flavors) ? row.flavors : [];
    if (!flavors.length) {
      if (isStatsSheetNyOfferFullPrice(row)) return sum;
      return sum + getStatsSheetPaidQty(row);
    }
    for (const flavor of flavors) {
      if (isStatsSheetNyOfferKey(statsSheetFlavorOfferKey(row, flavor))) continue;
      sum += statsSheetFlavorPaidQty(flavor);
    }
    return sum;
  }, 0);
}

export function getStatsSheetOrderPodQty(order) {
  return countStatsSheetSmartQty(order, isStatsSheetPod);
}

export function getStatsSheetOrderDisposableQty(order) {
  const bladeCounts = !isMerryOnePlusOneActive(statsSheetOrderDate(order));
  return (Array.isArray(order?.items) ? order.items : []).reduce((sum, row) => {
    if (!isStatsSheetDisposable(row)) return sum;
    const pk = String(row?.productKey || "").trim().toLowerCase();
    if (pk === "merry-mi-blade-30k" && !bladeCounts) return sum;
    const flavors = Array.isArray(row?.flavors) ? row.flavors : [];
    if (!flavors.length) {
      if (isStatsSheetNyOfferFullPrice(row)) return sum;
      return sum + getStatsSheetPaidQty(row);
    }
    for (const flavor of flavors) {
      if (isStatsSheetNyOfferKey(statsSheetFlavorOfferKey(row, flavor))) continue;
      sum += statsSheetFlavorPaidQty(flavor);
    }
    return sum;
  }, 0);
}

export function getStatsSheetOrderCartridgeQty(order) {
  return countStatsSheetSmartQty(order, isStatsSheetCartridge);
}

export function getStatsSheetTierQty(order, row) {
  if (isStatsSheetFullPriceRow(order, row)) return 1;
  if (isStatsSheetLiquid(row)) return getStatsSheetOrderLiquidQty(order);
  if (isStatsSheetCartridge(row)) return getStatsSheetOrderCartridgeQty(order);
  if (isStatsSheetPod(row)) return getStatsSheetOrderPodQty(order);
  if (isStatsSheetDisposable(row)) return getStatsSheetOrderDisposableQty(order);

  return getStatsSheetPaidQty(row);
}

export function getStatsSheetTierBucketLabelFromQty(qty) {
  const n = Math.max(0, Number(qty || 0));
  if (n >= 5) return "5шт.";
  if (n >= 3) return "3-4шт.";
  if (n >= 2) return "2шт.";
  return "1шт.";
}

export function getStatsSheetTierBracketLabelFromQty(qty) {
  const n = Math.max(0, Number(qty || 0));
  if (n >= 5) return "[5]";
  if (n >= 3) return "[3-4]";
  if (n >= 2) return "[2]";
  return "[1]";
}

