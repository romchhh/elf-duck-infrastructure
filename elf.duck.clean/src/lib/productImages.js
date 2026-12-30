import {
  applyFlavorGradientsToProduct,
  hexToRgbTriplet,
} from "./flavorGradients.js";
import {
  normalizeCardDuckClass,
  resolveProductActionsClass,
} from "./productCardLayout.js";
import { rewriteMediaUrl } from "./cardMedia.js";
import {
  getBundledOrderHeroUrl,
  getLocalCheckoutHeroUrl,
  getLocalOrderHeroUrl,
} from "./productLocalMedia.js";

/** Версія файлів у /public/products — збільшуй після заміни PNG (обхід кешу Telegram). */
export const PRODUCT_CARD_ASSET_VERSION = "41";

/** Відтінок checkout-сторінки (sheet), як на order hero — не змінюється від смаку. */
const PAGE_ACCENT_HEX = {
  "xros-6-mini-pod": "#334D2D",
  "xros-6-pod": "#711C1E",
  "oxva-30-ml-20-mg": "#3F3E83",
  "merry-mi": "#C45A1A",
  "merry-mi-blade-30k": "#7A1F2B",
  "puffy-special": "#2F6B4F",
  "lost-mary": "#2F6B9A",
};

const FLAVOR_GRADIENT_PRODUCT_KEYS = new Set([
  "xros-6-mini-pod",
  "xros-6-pod",
  "oxva-30-ml-20-mg",
]);

/** Каталожні картки без CRM-фото: лишаємо локальний fallback. */
const LOCAL_CATALOG_BAKED_KEYS = new Set([
  "elf-duck-d3-25k",
  "elf-duck-moon-40k",
  "elf-duck-gh-33000-pro",
  "elf-duck-trio-40k",
  "elf-duck-1500-2",
  "elf-duck-1500",
  "merry-mi-blade-30k",
  "elf-duck-bc-45000",
]);

function cardAsset(file) {
  return `/products/${file}?v=${PRODUCT_CARD_ASSET_VERSION}`;
}

function resolveCheckoutImgUrl(product, productKey) {
  const crm = withCatalogMediaVersion(
    rewriteMediaUrl(String(product?.checkoutImgUrl || "").trim()),
    product
  );
  if (crm) return crm;
  return getLocalCheckoutHeroUrl(productKey) || "";
}

function resolveCrmCardUrl(product) {
  return withCatalogMediaVersion(
    rewriteMediaUrl(
      String(product?.catalogArtUrl || product?.cardImageUrl || "").trim()
    ),
    product
  );
}

function withCatalogMediaVersion(url, product) {
  const raw = String(url || "").trim();
  if (!raw || !raw.includes("/catalog-media/")) return raw;
  if (/[?&]v=/.test(raw)) return raw;
  const stamp = Date.parse(String(product?.updatedAt || ""));
  const version = Number.isFinite(stamp) ? String(stamp) : PRODUCT_CARD_ASSET_VERSION;
  return `${raw}${raw.includes("?") ? "&" : "?"}v=${version}`;
}

export function resolveLocalProductCardDuckUrl() {
  return null;
}

/** Local wide order/hero in `public/products/` (png/jpg/webp). */
export function resolveLocalProductOrderUrl(productKey) {
  return getLocalOrderHeroUrl(productKey) || null;
}

/** Cart/orders: checkout photo, otherwise catalog card. */
export function resolveCartCardVisuals(product) {
  const productKey = String(product?.productKey || "").trim();
  const base = enrichProductVisuals({ ...product, productKey });
  const key = String(base?.productKey || productKey || "").trim();
  const checkoutImgUrl = String(base.checkoutImgUrl || "").trim();
  const cardImageUrl = String(
    product?.cardImageUrl || base.cardImageUrl || ""
  ).trim();
  const fallback = checkoutImgUrl || cardImageUrl || String(base.orderImgUrl || "").trim();
  return {
    ...base,
    productKey: key,
    useOrderHero: Boolean(fallback),
    useCheckoutPhoto: Boolean(checkoutImgUrl),
    checkoutImgUrl,
    cardDuckUrl: "",
    cardBgUrl: "",
    cardImageUrl: checkoutImgUrl ? "" : cardImageUrl,
    classCardDuck:
      base.classCardDuck ||
      product?.classCardDuck ||
      "productCardImageLeft",
    orderImgUrl: fallback,
  };
}

/** Локальні превʼю (дизайн) + назви для окремих productKey. */
export const productVisualByKey = {
  "xros-6-mini-pod": {
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["xros-6-mini-pod"]),
    classCardBg: "",
    classCardDuck: "productCardImageLeft",
    classActions: "productActionsLeft",
    title1: "XROS 6",
    title2: "MINI POD",
    titleModal: "XROS 6 MINI POD",
  },
  "xros-6-pod": {
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["xros-6-pod"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "XROS 6",
    title2: "POD",
    titleModal: "XROS 6 POD",
  },
  "oxva-30-ml-20-mg": {
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["oxva-30-ml-20-mg"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "OXVA",
    title2: "30 ML / 20 MG",
    titleModal: "OXVA 30 ML / 20 MG",
  },
  "merry-mi": {
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["merry-mi"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "LIQUID MERRY MI",
    title2: "30 ML / 30 MG",
    titleModal: "LIQUID MERRY MI 30 ML / 30 MG",
  },
  "merry-mi-blade-30k": {
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["merry-mi-blade-30k"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "MERRY MI",
    title2: "BLADE 30K",
    titleModal: "MERRY MI BLADE 30K",
  },
  "puffy-special": {
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["puffy-special"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "PUFFY",
    title2: "SPECIAL",
    titleModal: "PUFFY SPECIAL 30 ML / 50 MG",
  },
  "lost-mary": {
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["lost-mary"]),
    classCardBg: "",
    classCardDuck: "productCardImageLeft",
    classActions: "productActionsLeft",
    title1: "LIQUID LOST MARY",
    title2: "30 ML / 50 MG",
    titleModal: "LIQUID LOST MARY 30 ML / 50 MG",
  },
  "elf-duck-3000": {
    pageAccentRgb: hexToRgbTriplet("#1EC8B8"),
    classCardBg: "",
    classCardDuck: "",
    classActions: "productActionsLeft",
    title1: "",
    title2: "",
    titleModal: "ELF DUCK 3000 RI",
  },
  "elf-duck-d3-25k": {
    pageAccentRgb: hexToRgbTriplet("#E07A2F"),
    classCardBg: "",
    classCardDuck: "",
    classActions: "productActionsLeft",
    title1: "",
    title2: "",
    titleModal: "ELF DUCK D3 25000",
  },
};

function hasExplicitCatalogArtFlag(product) {
  return product?.catalogArtOnly === true || product?.catalogArtOnly === false;
}

/** Каталог: повноекранне фото (назва вже на макеті). */
export function isCatalogArtOnlyCard(product) {
  if (product?.catalogArtOnly === true) return true;
  if (product?.catalogArtOnly === false) return false;
  const productKey = String(product?.productKey || "").trim();
  return LOCAL_CATALOG_BAKED_KEYS.has(productKey);
}

export function resolveCardPricePlace(product) {
  const raw = String(product?.cardPricePlace || "")
    .trim()
    .toLowerCase();
  if (raw === "top" || raw === "bottom") return raw;
  return isCatalogArtOnlyCard(product) ? "bottom" : "top";
}

export function resolveCardShowTitle(product) {
  if (product?.cardShowTitle === true) return true;
  if (product?.cardShowTitle === false) return false;
  return !isCatalogArtOnlyCard(product);
}

export function catalogCardPriceClass(product) {
  return resolveCardPricePlace(product) === "bottom"
    ? " productCard--priceBottom"
    : " productCard--priceTop";
}

export function catalogCardTitleClass(product) {
  return resolveCardShowTitle(product) ? "" : " productCard--hideTitle";
}

/** Каталог: одне готове promo-фото на всю картку (без утки, без затемнення 50%). */
export function isPromoOnlyCatalogCard(product) {
  const productKey = String(product?.productKey || "").trim();
  if (
    productKey === "ny-offer-pod-liquid" ||
    productKey === "ny-offer-111"
  ) {
    return true;
  }
  const duck = String(product?.cardDuckUrl || "").trim();
  const bg = String(product?.cardBgUrl || "").trim();
  return !duck && /promo-card/i.test(bg);
}

function hasCatalogVisual(value) {
  return Boolean(String(value || "").trim());
}

/** Пресети лише доповнюють порожні поля — URL з CRM/Mongo завжди важливіші. */
function applyPreset(product, preset) {
  const next = { ...product };

  if (preset.orderImgUrl && !hasCatalogVisual(product.orderImgUrl)) {
    next.orderImgUrl = preset.orderImgUrl;
  }
  if (preset.classCardBg && !hasCatalogVisual(product.classCardBg)) {
    next.classCardBg = preset.classCardBg;
  }
  if (preset.classCardDuck !== undefined && !hasCatalogVisual(product.classCardDuck)) {
    next.classCardDuck = preset.classCardDuck;
  }
  if (preset.classActions && !hasCatalogVisual(product.classActions)) {
    next.classActions = preset.classActions;
  }
  if (preset.title1 && !hasCatalogVisual(product.title1)) {
    next.title1 = preset.title1;
  }
  if (preset.title2 !== undefined && !hasCatalogVisual(product.title2)) {
    next.title2 = preset.title2;
  }
  if (preset.titleModal && !hasCatalogVisual(product.titleModal)) {
    next.titleModal = preset.titleModal;
  }
  if (preset.pageAccentRgb && !hasCatalogVisual(product.pageAccentRgb)) {
    next.pageAccentRgb = preset.pageAccentRgb;
  }

  return next;
}

export function enrichProductVisuals(product) {
  if (!product || typeof product !== "object") return product;

  const productKey = String(product.productKey || "").trim();
  const preset = productVisualByKey[productKey];
  let next = preset ? applyPreset(product, preset) : { ...product };

  if (FLAVOR_GRADIENT_PRODUCT_KEYS.has(productKey)) {
    next = applyFlavorGradientsToProduct(next);
  }

  if (preset?.pageAccentRgb) {
    next = { ...next, pageAccentRgb: preset.pageAccentRgb };
  }

  const duckClass = normalizeCardDuckClass(next.classCardDuck);
  if (duckClass) {
    next = { ...next, classCardDuck: duckClass };
  }

  next = { ...next, classActions: resolveProductActionsClass(next) };

  const crmCard = resolveCrmCardUrl(next);
  const localCard = LOCAL_CATALOG_BAKED_KEYS.has(productKey)
    ? cardAsset(`${productKey}-catalog.webp`)
    : "";
  const cardImageUrl = crmCard || localCard;
  const crmOrder = withCatalogMediaVersion(
    rewriteMediaUrl(String(next.orderImgUrl || "").trim()),
    next
  );
  const presetLocal = productVisualByKey[productKey] || {};

  next = {
    ...next,
    catalogArtOnly: Boolean(cardImageUrl) || next.catalogArtOnly === true,
    catalogArtUrl: crmCard || String(next.catalogArtUrl || "").trim(),
    cardImageUrl,
    cardBgUrl: "",
    cardDuckUrl: "",
    classCardBg: "",
    classCardDuck: presetLocal.classCardDuck || next.classCardDuck || "",
    classActions: presetLocal.classActions || next.classActions,
    orderImgUrl:
      crmOrder ||
      getLocalOrderHeroUrl(productKey) ||
      getBundledOrderHeroUrl(productKey) ||
      "",
    checkoutImgUrl: resolveCheckoutImgUrl(next, productKey),
  };

  return next;
}

export function enrichProductList(products) {
  if (!Array.isArray(products)) return [];
  return products.map(enrichProductVisuals);
}

