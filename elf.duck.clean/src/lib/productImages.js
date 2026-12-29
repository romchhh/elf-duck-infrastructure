import {
  applyFlavorGradientsToProduct,
  hexToRgbTriplet,
} from "./flavorGradients.js";
import {
  normalizeCardDuckClass,
  resolveProductActionsClass,
} from "./productCardLayout.js";
import { isCrmCatalogMediaUrl, rewriteMediaUrl } from "./cardMedia.js";
import {
  getBundledCartLayers,
  getBundledOrderHeroUrl,
  getLocalCheckoutHeroUrl,
  getLocalOrderHeroUrl,
} from "./productLocalMedia.js";

/** Версія файлів у /public/products — збільшуй після заміни PNG (обхід кешу Telegram). */
export const PRODUCT_CARD_ASSET_VERSION = "39";

/**
 * Фони карток.
 * Merry / Puffy / Lost Mary — catalog-media на API (Pinata у Telegram часто не вантажиться).
 * Інші — public Pinata gateway.
 */
const CARD_BG_REF = {
  "xros-6-mini-pod":
    "https://gateway.pinata.cloud/ipfs/bafkreiadl2zshbsy52wm5aaskodzrcjsdsjmbz3alnm5tt5rjgqwxlwfaa",
  "xros-6-pod":
    "https://gateway.pinata.cloud/ipfs/bafkreidcqyy44a3zkf3ag2fnvopn5syqzct6notpayx5hpeokdhxe3nk34",
  "oxva-30-ml-20-mg":
    "https://gateway.pinata.cloud/ipfs/bafkreig3wqn55dlr5uo4uvwng4xxzygh3proyxx553zsbeizk5tbotj3qa",
  "merry-mi":
    "https://elfduck-api.telebots.site/catalog-media/cat-1797528864563-729096e7b8.webp",
  "merry-mi-blade-30k":
    "https://elfduck-api.telebots.site/catalog-media/cat-1797528864762-922509c823.webp",
  "puffy-special":
    "https://elfduck-api.telebots.site/catalog-media/cat-1797528864563-729096e7b8.webp",
  "lost-mary":
    "https://elfduck-api.telebots.site/catalog-media/cat-1797528864563-729096e7b8.webp",
};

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

/** Локальні card+order у /public/products — завжди беремо з шопа (не stale catalog-media). */
const FORCE_LOCAL_SHOP_MEDIA_KEYS = new Set([
  "merry-mi",
  "puffy-special",
  "lost-mary",
]);

/** Лише картка каталогу (cardImageUrl), без зміни order hero на сторінці товару. */
const LOCAL_CATALOG_BAKED_KEYS = new Set([
  "elf-duck-3000",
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
  if (isCrmCatalogMediaUrl(crm)) return crm;
  return getLocalCheckoutHeroUrl(productKey) || crm;
}

function withCatalogMediaVersion(url, product) {
  const raw = String(url || "").trim();
  if (!raw || !raw.includes("/catalog-media/")) return raw;
  if (/[?&]v=/.test(raw)) return raw;
  const stamp = Date.parse(String(product?.updatedAt || ""));
  const version = Number.isFinite(stamp) ? String(stamp) : PRODUCT_CARD_ASSET_VERSION;
  return `${raw}${raw.includes("?") ? "&" : "?"}v=${version}`;
}

/**
 * Локальні duck-PNG у `public/products/`.
 * Конвенція: `{productKey}-card.webp` (див. scripts/update-product-card-images.mjs).
 */
const LOCAL_PRODUCT_CARD_KEYS = new Set([
  "puffy-30-ml",
  "puffy-30-ml-70-mg",
  "elf-duck-bc-45000",
  "yami-30ml",
  "elf-duck-d3-25k",
  "oxva-30-ml-20-mg",
  "xros-6-mini-pod",
  "xros-6-pod",
  "merry-mi",
  "merry-mi-blade-30k",
  "puffy-special",
  "lost-mary",
  "chaser-black-30-ml",
]);

export function resolveLocalProductCardDuckUrl(productKey) {
  if (!LOCAL_PRODUCT_CARD_KEYS.has(productKey)) {
    return null;
  }

  return cardAsset(`${productKey}-card.webp`);
}

/** Local wide order/hero in `public/products/` (png/jpg/webp). */
export function resolveLocalProductOrderUrl(productKey) {
  return getLocalOrderHeroUrl(productKey) || null;
}

/** Cart/orders: checkout photo when set, otherwise duck-left card art. */
export function resolveCartCardVisuals(product) {
  const productKey = String(product?.productKey || "").trim();
  const base = enrichProductVisuals({ ...product, productKey });
  const key = String(base?.productKey || productKey || "").trim();
  const checkoutImgUrl = String(base.checkoutImgUrl || "").trim();
  if (checkoutImgUrl) {
    return {
      ...base,
      productKey: key,
      useOrderHero: true,
      useCheckoutPhoto: true,
      checkoutImgUrl,
      cardDuckUrl: "",
      cardBgUrl: "",
      cardImageUrl: "",
      classCardDuck:
        base.classCardDuck ||
        product?.classCardDuck ||
        "productCardImageLeft",
      orderImgUrl: checkoutImgUrl,
    };
  }
  const bundled = getBundledCartLayers(key);
  const localDuck =
    resolveLocalProductCardDuckUrl(key) ||
    String(bundled?.duck || "").trim() ||
    null;
  const remoteDuck = rewriteMediaUrl(
    product?.cardDuckUrl || base.cardDuckUrl || ""
  );
  const cardDuckUrl = String(localDuck || remoteDuck || "").trim();

  const rawBg = String(
    CARD_BG_REF[key] ||
      bundled?.bg ||
      product?.cardBgUrl ||
      base.cardBgUrl ||
      ""
  ).trim();
  // Avoid promo-only baked banners in cart (they hide the duck composition).
  const bgSource = /promo-card/i.test(rawBg)
    ? String(CARD_BG_REF[key] || bundled?.bg || "").trim()
    : rawBg;
  // Bundled bg is already a local URL — don't run through Pinata rewrite.
  const cardBgUrl = String(bundled?.bg || "").trim()
    ? String(bundled.bg)
    : rewriteMediaUrl(bgSource);

  const baked = String(
    product?.cardImageUrl || base.cardImageUrl || ""
  ).trim();

  // No duck layer at all → show hosted baked card so cart isn't blank.
  if (!cardDuckUrl && baked) {
    return {
      ...base,
      productKey: key,
      useOrderHero: true,
      cardDuckUrl: "",
      cardBgUrl: "",
      cardImageUrl: baked,
      classCardDuck:
        base.classCardDuck ||
        product?.classCardDuck ||
        "productCardImageLeft",
      orderImgUrl: baked,
    };
  }

  return {
    ...base,
    productKey: key,
    useOrderHero: false,
    cardDuckUrl,
    cardBgUrl,
    cardImageUrl: baked,
    classCardDuck:
      base.classCardDuck ||
      product?.classCardDuck ||
      "productCardImageLeft",
    orderImgUrl: rewriteMediaUrl(base.orderImgUrl || ""),
  };
}

/** Локальні превʼю (дизайн) + назви для окремих productKey. */
export const productVisualByKey = {
  "xros-6-mini-pod": {
    cardBgUrl: CARD_BG_REF["xros-6-mini-pod"],
    cardDuckUrl: cardAsset("xros-6-mini-pod-card.webp"),
    orderImgUrl: cardAsset("xros-6-mini-pod-order.webp"),
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["xros-6-mini-pod"]),
    classCardBg: "",
    classCardDuck: "productCardImageLeft",
    classActions: "productActionsLeft",
    title1: "XROS 6",
    title2: "MINI POD",
    titleModal: "XROS 6 MINI POD",
  },
  "xros-6-pod": {
    cardBgUrl: CARD_BG_REF["xros-6-pod"],
    cardDuckUrl: cardAsset("xros-6-pod-card.webp"),
    orderImgUrl: cardAsset("xros-6-pod-order.webp"),
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["xros-6-pod"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "XROS 6",
    title2: "POD",
    titleModal: "XROS 6 POD",
  },
  "oxva-30-ml-20-mg": {
    cardBgUrl: CARD_BG_REF["oxva-30-ml-20-mg"],
    cardDuckUrl: cardAsset("oxva-30-ml-20-mg-card.webp"),
    orderImgUrl: cardAsset("oxva-30-ml-20-mg-order.webp"),
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["oxva-30-ml-20-mg"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "OXVA",
    title2: "30 ML / 20 MG",
    titleModal: "OXVA 30 ML / 20 MG",
  },
  "merry-mi": {
    cardBgUrl: CARD_BG_REF["merry-mi"],
    cardDuckUrl: cardAsset("merry-mi-card.webp"),
    orderImgUrl: cardAsset("merry-mi-order.webp"),
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["merry-mi"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "LIQUID MERRY MI",
    title2: "30 ML / 30 MG",
    titleModal: "LIQUID MERRY MI 30 ML / 30 MG",
  },
  "merry-mi-blade-30k": {
    cardBgUrl: CARD_BG_REF["merry-mi-blade-30k"],
    cardDuckUrl: cardAsset("merry-mi-blade-30k-card.webp"),
    orderImgUrl: cardAsset("merry-mi-blade-30k-order.webp"),
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["merry-mi-blade-30k"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "MERRY MI",
    title2: "BLADE 30K",
    titleModal: "MERRY MI BLADE 30K",
  },
  "puffy-special": {
    cardBgUrl: CARD_BG_REF["puffy-special"],
    cardDuckUrl: cardAsset("puffy-special-card.webp"),
    orderImgUrl: cardAsset("puffy-special-order.webp"),
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["puffy-special"]),
    classCardBg: "",
    classCardDuck: "productCardImageRight",
    classActions: "productActionsRight",
    title1: "PUFFY",
    title2: "SPECIAL",
    titleModal: "PUFFY SPECIAL 30 ML / 50 MG",
  },
  "lost-mary": {
    cardBgUrl: CARD_BG_REF["lost-mary"],
    cardDuckUrl: cardAsset("lost-mary-card.webp"),
    orderImgUrl: cardAsset("lost-mary-order.webp"),
    pageAccentRgb: hexToRgbTriplet(PAGE_ACCENT_HEX["lost-mary"]),
    classCardBg: "",
    // Як yami/puffy: прозорий PNG (пляшка зліва + качур) поверх cardBg.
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

  if (preset.cardBgUrl && !hasCatalogVisual(product.cardBgUrl)) {
    next.cardBgUrl = preset.cardBgUrl;
  }
  if (
    preset.cardDuckUrl !== undefined &&
    !hasCatalogVisual(product.cardDuckUrl)
  ) {
    next.cardDuckUrl = preset.cardDuckUrl;
  }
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

  const localCardDuckUrl = resolveLocalProductCardDuckUrl(productKey);
  if (localCardDuckUrl && !hasCatalogVisual(next.cardDuckUrl)) {
    next = { ...next, cardDuckUrl: localCardDuckUrl };
  }

  const uploadedCatalogArt = withCatalogMediaVersion(
    rewriteMediaUrl(String(next.catalogArtUrl || "").trim()),
    next
  );

  // Merry Mi / Puffy / Lost Mary: локальні PNG, поки в CRM немає нового catalog art.
  if (
    FORCE_LOCAL_SHOP_MEDIA_KEYS.has(productKey) &&
    !uploadedCatalogArt
  ) {
    const presetLocal = productVisualByKey[productKey] || {};
    const preferredBg = rewriteMediaUrl(
      String(presetLocal.cardBgUrl || CARD_BG_REF[productKey] || "").trim()
    );
    next = {
      ...next,
      cardBgUrl: preferredBg,
      cardDuckUrl: cardAsset(`${productKey}-card.webp`),
      orderImgUrl: isCrmCatalogMediaUrl(next.orderImgUrl)
        ? withCatalogMediaVersion(rewriteMediaUrl(next.orderImgUrl), next)
        : cardAsset(`${productKey}-order.webp`),
      checkoutImgUrl: resolveCheckoutImgUrl(next, productKey),
      classCardBg: "",
      classCardDuck: presetLocal.classCardDuck || next.classCardDuck || "",
      classActions: presetLocal.classActions || next.classActions,
      cardImageUrl: "",
    };
  } else if (
    next.catalogArtOnly === true ||
    (!hasExplicitCatalogArtFlag(next) && LOCAL_CATALOG_BAKED_KEYS.has(productKey))
  ) {
    const presetLocal = productVisualByKey[productKey] || {};
    const uploadedArt = uploadedCatalogArt;
    const localArt = LOCAL_CATALOG_BAKED_KEYS.has(productKey)
      ? cardAsset(`${productKey}-catalog.webp`)
      : "";
    const fallbackArt = withCatalogMediaVersion(
      rewriteMediaUrl(String(next.cardImageUrl || "").trim()),
      next
    );
    // Catalog cards hide the name with CSS. Keep title1/title2 for offer
    // pickers, cart, product page, and any other UI that reads product titles.
    const crmOrder = withCatalogMediaVersion(
      rewriteMediaUrl(next.orderImgUrl || ""),
      next
    );
    next = {
      ...next,
      catalogArtOnly: true,
      cardImageUrl: uploadedArt || localArt || fallbackArt,
      cardBgUrl: "",
      cardDuckUrl: "",
      classCardBg: "",
      classCardDuck: presetLocal.classCardDuck || "",
      classActions: presetLocal.classActions || next.classActions,
      orderImgUrl: isCrmCatalogMediaUrl(crmOrder)
        ? crmOrder
        : getLocalOrderHeroUrl(productKey) ||
          getBundledOrderHeroUrl(productKey) ||
          crmOrder,
      checkoutImgUrl: resolveCheckoutImgUrl(next, productKey),
    };
  } else {
    const bundledLayers = getBundledCartLayers(productKey);
    const localOrder = getLocalOrderHeroUrl(productKey);
    const bundledOrder = getBundledOrderHeroUrl(productKey);
    const crmOrder = withCatalogMediaVersion(
      rewriteMediaUrl(next.orderImgUrl || ""),
      next
    );
    // CRM upload wins; otherwise local / bundled art, then rewritten CRM URL.
    next = {
      ...next,
      cardDuckUrl:
        localCardDuckUrl ||
        String(bundledLayers?.duck || "") ||
        rewriteMediaUrl(next.cardDuckUrl || ""),
      cardBgUrl:
        String(bundledLayers?.bg || "") ||
        rewriteMediaUrl(next.cardBgUrl || ""),
      orderImgUrl: isCrmCatalogMediaUrl(crmOrder)
        ? crmOrder
        : localOrder || bundledOrder || crmOrder,
      checkoutImgUrl: resolveCheckoutImgUrl(next, productKey),
    };
  }

  return next;
}

export function enrichProductList(products) {
  if (!Array.isArray(products)) return [];
  return products.map(enrichProductVisuals);
}

