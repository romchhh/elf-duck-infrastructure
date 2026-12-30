import cardPodPl from "../assets/ny/card-pod-pl.webp";
import cardPodRu from "../assets/ny/card-pod-ru.webp";
import card111 from "../assets/ny/card-111.webp";
import cartPodLiquid from "../assets/ny/cart-pod-liquid.webp";
import cart111 from "../assets/ny/cart-111.webp";
import { PRODUCT_CARD_ASSET_VERSION } from "../lib/productImages.js";
import {
  getAllBannerAssetUrls,
  getGiveawayBannerSrc,
  warmBannerImageCache,
} from "./bannerImageCache.js";
import { preloadImages } from "./preloadImage.js";
import { isAndroidPlatform } from "./platformPerf.js";
import { getCurrentLanguage } from "./i18n";
import { getHomeBanners } from "./homeBanners.js";

/** Повноекранні фото карток каталогу. */
const LOCAL_CATALOG_ART_KEYS = [
  "elf-duck-d3-25k",
  "elf-duck-moon-40k",
  "elf-duck-gh-33000-pro",
  "elf-duck-trio-40k",
  "elf-duck-1500-2",
  "elf-duck-1500",
  "merry-mi-blade-30k",
  "elf-duck-bc-45000",
];

/** Усі важливі same-origin медіа для першого заходу в шоп. */
export function getCriticalShopMediaUrls() {
  if (isAndroidPlatform()) {
    const language = getCurrentLanguage();
    return [
      ...getHomeBanners(language),
      getGiveawayBannerSrc(language),
    ].filter(Boolean);
  }

  const urls = [
    ...getAllBannerAssetUrls(),
    cardPodPl,
    cardPodRu,
    card111,
    cartPodLiquid,
    cart111,
  ];

  for (const key of LOCAL_CATALOG_ART_KEYS) {
    urls.push(`/products/${key}-catalog.webp?v=${PRODUCT_CARD_ASSET_VERSION}`);
  }

  return [...new Set(urls.map((src) => String(src || "").trim()).filter(Boolean))];
}

/**
 * Прогрів банерів (Cache API + blob) і решти медіа через Image() —
 * без CORS force-cache на Pinata (він ламав CDN).
 */
export function warmShopMediaCache() {
  const list = getCriticalShopMediaUrls();
  if (!list.length) return Promise.resolve();

  const bannersPromise = warmBannerImageCache();
  preloadImages(list);

  if (isAndroidPlatform()) {
    return bannersPromise;
  }

  const idle =
    typeof requestIdleCallback === "function"
      ? requestIdleCallback
      : (cb) => setTimeout(cb, 120);

  idle(() => {
    preloadImages(list);
  });

  return bannersPromise;
}
