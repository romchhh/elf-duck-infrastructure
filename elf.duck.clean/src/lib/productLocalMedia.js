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
  "cartridge-oxva": "cartridge-oxva-order.png",
  "chaser-black-30-ml": "chaser-black-30-ml-order.png",
  "chaser-black-30-ml-2": "chaser-black-30-ml-2-order.png",
  "chaser-for-pods-30-ml": "chaser-for-pods-30-ml-order.png",
  "elf-duck-1500": "elf-duck-1500-order.png",
  "elf-duck-1500-2": "elf-duck-1500-2-order.png",
  "elf-duck-3000": "elf-duck-3000-order.png",
  "elf-duck-bc-45000": "elf-duck-bc-45000-order.jpg",
  "elf-duck-d3-25k": "elf-duck-d3-25k-order.png",
  "elf-duck-gh-33000-pro": "elf-duck-gh-33000-pro-order.png",
  "elf-duck-moon-40k": "elf-duck-moon-40k-order.png",
  "elf-duck-trio-40k": "elf-duck-trio-40k-order.png",
  "elfliq-30-ml": "elfliq-30-ml-order.png",
  "lost-mary": "lost-mary-order.png",
  "merry-mi": "merry-mi-order.png",
  "merry-mi-blade-30k": "merry-mi-blade-30k-order.png",
  "oxva-30-ml-20-mg": "oxva-30-ml-20-mg-order.png",
  "oxva-pod": "oxva-pod-order.png",
  "puffy-30-ml": "puffy-30-ml-order.png",
  "puffy-30-ml-70-mg": "puffy-30-ml-70-mg-order.png",
  "puffy-special": "puffy-special-order.png",
  "vozol-prime-30-ml": "vozol-prime-30-ml-order.png",
  "xros-5-mini-pod": "xros-5-mini-pod-order.png",
  "xros-5-pod": "xros-5-pod-order.png",
  "xros-6-mini-pod": "xros-6-mini-pod-order.png",
  "xros-6-pod": "xros-6-pod-order.png",
  "xros-cartridge": "xros-cartridge-order.png",
  "yami-30ml": "yami-30ml-order.jpg",
};

/** Cache-bust query for `/public/products` order files */
export const LOCAL_ORDER_ASSET_VERSION = "32";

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
