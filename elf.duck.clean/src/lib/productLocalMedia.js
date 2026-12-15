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
  "chaser-black-30-ml": { duck: chaserDuck, bg: chaserBg },
  "chaser-black-30-ml-2": { duck: chaserDuck, bg: chaserBg },
  "chaser-special-30-ml": { duck: chaserSpecialDuck, bg: chaserSpecialBg },
};

/** Product-page / checkout wide hero («картинка заказа») */
export const BUNDLED_ORDER_HERO = {
  "vozol-prime-30-ml": vozolOrder,
  "chaser-for-pods-30-ml": chaserForPodsOrder,
  "chaser-special-30-ml": chaserSpecialOrder,
};

export function getBundledCartLayers(productKey) {
  const key = String(productKey || "").trim();
  return BUNDLED_CART_LAYERS[key] || null;
}

export function getBundledOrderHeroUrl(productKey) {
  const key = String(productKey || "").trim();
  return BUNDLED_ORDER_HERO[key] || "";
}
