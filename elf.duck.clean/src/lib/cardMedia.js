import {
  getBundledOrderHeroUrl,
  getLocalCheckoutHeroUrl,
  getLocalOrderHeroUrl,
} from "./productLocalMedia.js";

function firstFilledUrl(...values) {
  for (const value of values) {
    const url = String(value || "").trim();
    if (url) return url;
  }
  return "";
}

/** RU / дефолтне фото картки категорії або товару. */
export function getDefaultCardImageUrl(item) {
  return firstFilledUrl(item?.cardImageUrlRu, item?.cardImageUrl);
}

/**
 * Фото картки з урахуванням мови.
 * Для PL: своє фото, інакше RU.
 */
export function getLocalizedCardImageUrl(item, language = "ru") {
  const ru = getDefaultCardImageUrl(item);
  if (String(language || "").trim().toLowerCase() === "pl") {
    return firstFilledUrl(item?.cardImageUrlPl, ru);
  }
  return ru;
}

/** Є запечене одне фото картки (фон+утка). */
export function hasBakedCardImage(item, language) {
  return Boolean(getLocalizedCardImageUrl(item, language) || getDefaultCardImageUrl(item));
}

export function getBakedCardImageUrl(item, language) {
  return getLocalizedCardImageUrl(item, language);
}

const PINATA_PUBLIC_GATEWAY = "https://gateway.pinata.cloud";

/**
 * Dedicated `*.mypinata.cloud` gateways often 403; same CID on public Pinata.
 */
export function rewriteMediaUrl(url) {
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
  return raw.replace(
    /(\/products\/[^/?#]+)\.(png|jpe?g)(?=$|[?#])/i,
    "$1.webp"
  );
}

function uniqUrls(urls) {
  const seen = new Set();
  const out = [];
  for (const raw of urls) {
    const u = String(raw || "").trim();
    if (!u || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

export function isCrmCatalogMediaUrl(url) {
  return /\/catalog-media\//i.test(String(url || ""));
}

/**
 * Hero candidates — order art only (never catalog card bake).
 * CRM upload (`/catalog-media/`) wins; otherwise local public file → bundle → CRM URL.
 */
export function getProductHeroCandidates(product) {
  const productKey = String(product?.productKey || "").trim();
  const local = getLocalOrderHeroUrl(productKey);
  const bundled = getBundledOrderHeroUrl(productKey);
  const order = String(product?.orderImgUrl || "").trim();
  const rewritten = rewriteMediaUrl(order);
  if (isCrmCatalogMediaUrl(rewritten) || isCrmCatalogMediaUrl(order)) {
    return uniqUrls([rewritten, order, local, bundled]);
  }
  return uniqUrls([local, bundled, rewritten, order]);
}

/**
 * Hero на сторінці товару — «картинка заказа», не фото з картки каталогу.
 */
export function getProductHeroUrl(product) {
  return getProductHeroCandidates(product)[0] || "";
}

/**
 * Checkout photo. CRM catalog-media wins; otherwise local public file.
 */
export function getProductCheckoutCandidates(product) {
  const productKey = String(product?.productKey || "").trim();
  const local = getLocalCheckoutHeroUrl(productKey);
  const checkout = String(product?.checkoutImgUrl || "").trim();
  const rewritten = rewriteMediaUrl(checkout);
  if (isCrmCatalogMediaUrl(rewritten) || isCrmCatalogMediaUrl(checkout)) {
    return uniqUrls([rewritten, checkout, local]);
  }
  return uniqUrls([local, rewritten, checkout]);
}

export function getProductCheckoutUrl(product) {
  return getProductCheckoutCandidates(product)[0] || "";
}

/** Checkout page hero: checkout photo, then the product-page order art. */
export function getProductCheckoutHeroCandidates(product) {
  return uniqUrls([
    ...getProductCheckoutCandidates(product),
    ...getProductHeroCandidates(product),
  ]);
}

export function getProductCheckoutHeroUrl(product) {
  return getProductCheckoutHeroCandidates(product)[0] || "";
}
