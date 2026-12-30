/**
 * Local product-page fallbacks. CRM order/checkout photos always win.
 */

/** Product-page wide hero still stored as a shop file (Lost Mary). */
export const LOCAL_ORDER_HERO_FILES = {
  "lost-mary": "lost-mary-order.webp",
};

/** Cache-bust query for `/public/products` order files */
export const LOCAL_ORDER_ASSET_VERSION = "41";

/** Product checkout wide art in `public/products/` */
export const LOCAL_CHECKOUT_HERO_FILES = {};

export const LOCAL_CHECKOUT_ASSET_VERSION = "41";

export function getLocalCheckoutHeroUrl(productKey) {
  const key = String(productKey || "").trim();
  const file = LOCAL_CHECKOUT_HERO_FILES[key];
  if (!file) return "";
  return `/products/${file}?v=${LOCAL_CHECKOUT_ASSET_VERSION}`;
}

export function getBundledCartLayers() {
  return null;
}

export function getBundledOrderHeroUrl() {
  return "";
}

/** `/products/{file}?v=` for product-page hero — never Pinata. */
export function getLocalOrderHeroUrl(productKey) {
  const key = String(productKey || "").trim();
  const file = LOCAL_ORDER_HERO_FILES[key];
  if (!file) return "";
  return `/products/${file}?v=${LOCAL_ORDER_ASSET_VERSION}`;
}
