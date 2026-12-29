/**
 * Bundled cart/order art shipped with the mini-app (not Pinata).
 * Prefer these over CRM IPFS URLs that 403 on dedicated gateways.
 */
import vozolDuck from "../assets/vozolDuckIMG.webp";
import vozolBg from "../assets/vozolBG.webp";
import vozolOrder from "../assets/vozolOrderModal.webp";
import chaserDuck from "../assets/chaserDuck.webp";
import chaserBg from "../assets/productsChaserBG.webp";
import chaserForPodsOrder from "../assets/chaserForPods-orderModal.webp";
import chaserSpecialDuck from "../assets/chaserSpecialDuckIMG.webp";
import chaserSpecialBg from "../assets/chaserSpecialBG.webp";
import chaserSpecialOrder from "../assets/chaserSpecialOrderModal.webp";

/** Layered cart: duck + background */
export const BUNDLED_CART_LAYERS = {
  "vozol-prime-30-ml": { duck: vozolDuck, bg: vozolBg },
  "chaser-for-pods-30-ml": { duck: chaserDuck, bg: chaserBg },
  // HQD 30 ML uses local card art (Joker duck + HQD bottle), not Chaser layers
  "chaser-black-30-ml-2": { duck: chaserDuck, bg: chaserBg },
  "chaser-special-30-ml": { duck: chaserSpecialDuck, bg: chaserSpecialBg },
};

/** Product-page / checkout wide hero («картинка заказа») — Vite-bundled fallbacks */
export const BUNDLED_ORDER_HERO = {
  "vozol-prime-30-ml": vozolOrder,
  "chaser-for-pods-30-ml": chaserForPodsOrder,
  "chaser-special-30-ml": chaserSpecialOrder,
};

/**
 * Local wide heroes in `public/products/` (Pinata-independent).
 * Prefer these on product page / checkout.
 */
export const LOCAL_ORDER_HERO_FILES = {
  "cartridge-oxva": "cartridge-oxva-order.webp",
  "chaser-black-30-ml": "chaser-black-30-ml-order.webp",
  "chaser-black-30-ml-2": "chaser-black-30-ml-2-order.webp",
  "chaser-for-pods-30-ml": "chaser-for-pods-30-ml-order.webp",
  "elf-duck-1500": "elf-duck-1500-order.webp",
  "elf-duck-1500-2": "elf-duck-1500-2-order.webp",
  "elf-duck-3000": "elf-duck-3000-order.webp",
  "elf-duck-bc-45000": "elf-duck-bc-45000-order.webp",
  "elf-duck-d3-25k": "elf-duck-d3-25k-order.webp",
  "elf-duck-gh-33000-pro": "elf-duck-gh-33000-pro-order.webp",
  "elf-duck-moon-40k": "elf-duck-moon-40k-order.webp",
  "elf-duck-trio-40k": "elf-duck-trio-40k-order.webp",
  "elfliq-30-ml": "elfliq-30-ml-order.webp",
  "lost-mary": "lost-mary-order.webp",
  "merry-mi": "merry-mi-order.webp",
  "merry-mi-blade-30k": "merry-mi-blade-30k-order.webp",
  "oxva-30-ml-20-mg": "oxva-30-ml-20-mg-order.webp",
  "oxva-pod": "oxva-pod-order.webp",
  "puffy-30-ml": "puffy-30-ml-order.webp",
  "puffy-30-ml-70-mg": "puffy-30-ml-70-mg-order.webp",
  "puffy-special": "puffy-special-order.webp",
  "vozol-prime-30-ml": "vozol-prime-30-ml-order.webp",
  "xros-5-mini-pod": "xros-5-mini-pod-order.webp",
  "xros-5-pod": "xros-5-pod-order.webp",
  "xros-6-mini-pod": "xros-6-mini-pod-order.webp",
  "xros-6-pod": "xros-6-pod-order.webp",
  "xros-cartridge": "xros-cartridge-order.webp",
  "yami-30ml": "yami-30ml-order.webp",
};

/** Cache-bust query for `/public/products` order files */
export const LOCAL_ORDER_ASSET_VERSION = "38";

/** Product checkout wide art in `public/products/` */
export const LOCAL_CHECKOUT_HERO_FILES = {
  "lost-mary": "lost-mary-checkout.webp",
};

export const LOCAL_CHECKOUT_ASSET_VERSION = "1";

export function getLocalCheckoutHeroUrl(productKey) {
  const key = String(productKey || "").trim();
  const file = LOCAL_CHECKOUT_HERO_FILES[key];
  if (!file) return "";
  return `/products/${file}?v=${LOCAL_CHECKOUT_ASSET_VERSION}`;
}

export function getBundledCartLayers(productKey) {
  const key = String(productKey || "").trim();
  return BUNDLED_CART_LAYERS[key] || null;
}

export function getBundledOrderHeroUrl(productKey) {
  const key = String(productKey || "").trim();
  return BUNDLED_ORDER_HERO[key] || "";
}

/** `/products/{file}?v=` for product-page hero — never Pinata. */
export function getLocalOrderHeroUrl(productKey) {
  const key = String(productKey || "").trim();
  const file = LOCAL_ORDER_HERO_FILES[key];
  if (!file) return "";
  return `/products/${file}?v=${LOCAL_ORDER_ASSET_VERSION}`;
}
