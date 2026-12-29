import {
  getBakedCardImageUrl,
  getProductCheckoutUrl,
  getProductHeroUrl,
} from "../lib/cardMedia.js";
import { preloadImage, preloadImages } from "./preloadImage.js";
import { isAndroidPlatform } from "./platformPerf.js";

/** Old Cache API name — CORS force-cache could poison HTTP cache for CDN imgs. */
const LEGACY_CACHE_NAME = "elfduck-catalog-images-v1";

/** @type {Set<string>} */
const warmed = new Set();

let clearedLegacy = false;

function clearLegacyCacheApi() {
  if (clearedLegacy) return;
  clearedLegacy = true;
  if (typeof caches === "undefined") return;
  caches.delete(LEGACY_CACHE_NAME).catch(() => {});
}

function collectProductImageUrls(products, { limit = 80 } = {}) {
  const urls = [];
  const list = Array.isArray(products) ? products : [];
  const android = isAndroidPlatform();
  const maxProducts = android ? Math.min(limit, 8) : limit;
  for (let i = 0; i < list.length && i < maxProducts && urls.length < maxProducts * 4; i++) {
    const p = list[i];
    const baked = getBakedCardImageUrl(p);
    const bakedPl = String(p?.cardImageUrlPl || "").trim();
    if (baked) urls.push(baked);
    if (!android && bakedPl) urls.push(bakedPl);
    if (android) continue;
    const hero = getProductHeroUrl(p);
    const bg = String(p?.cardBgUrl || "").trim();
    const duck = String(p?.cardDuckUrl || "").trim();
    const order = String(p?.orderImgUrl || p?.orderImageUrl || "").trim();
    const checkout = getProductCheckoutUrl(p);
    if (hero) urls.push(hero);
    if (order && order !== hero && order !== baked) urls.push(order);
    if (checkout && checkout !== hero && checkout !== order) urls.push(checkout);
    // Always warm layered card art too — used in offers / cart composition.
    if (bg && !/promo-card/i.test(bg)) urls.push(bg);
    if (duck && !/promo-card/i.test(duck)) urls.push(duck);
  }
  return [...new Set(urls.filter(Boolean))];
}

/**
 * Warm catalog photos via Image() only — do NOT fetch()+Cache API with
 * mode:cors (breaks cross-origin CDN images → empty placeholders).
 */
export function warmCatalogImageCache(products, options = {}) {
  clearLegacyCacheApi();

  const list = collectProductImageUrls(products, options);
  if (!list.length) return Promise.resolve();

  const first = Number(options.preloadFirst || (isAndroidPlatform() ? 8 : 40));
  preloadImages(list.slice(0, first));

  const rest = list.slice(first).filter((src) => !warmed.has(src));
  rest.forEach((src) => warmed.add(src));
  list.slice(0, first).forEach((src) => warmed.add(src));

  if (isAndroidPlatform()) {
    return Promise.resolve();
  }

  // Defer the rest so first paint isn’t starved.
  if (rest.length) {
    const idle = typeof requestIdleCallback === "function"
      ? requestIdleCallback
      : (cb) => setTimeout(cb, 200);
    idle(() => {
      preloadImages(rest);
    });
  }

  return Promise.resolve();
}

/** Prefetch one product's hero before navigating to /product/:key. */
export function warmProductHero(product) {
  const hero = getProductHeroUrl(product);
  if (!hero) return;
  preloadImage(hero);
}
