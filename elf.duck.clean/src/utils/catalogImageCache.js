import { getBakedCardImageUrl, getProductHeroUrl } from "../lib/cardMedia.js";
import { preloadImage, preloadImages } from "./preloadImage.js";

const CACHE_NAME = "elfduck-catalog-images-v1";

/** @type {Set<string>} */
const warmed = new Set();

/** @type {Promise<void> | null} */
let warmPromise = null;

function collectProductImageUrls(products, { limit = 48 } = {}) {
  const urls = [];
  const list = Array.isArray(products) ? products : [];
  for (let i = 0; i < list.length && urls.length < limit * 3; i++) {
    const p = list[i];
    const baked = getBakedCardImageUrl(p);
    const hero = getProductHeroUrl(p);
    const bg = String(p?.cardBgUrl || "").trim();
    const duck = String(p?.cardDuckUrl || "").trim();
    if (baked) urls.push(baked);
    if (hero) urls.push(hero);
    if (!baked) {
      if (bg) urls.push(bg);
      if (duck) urls.push(duck);
    }
  }
  return [...new Set(urls.filter(Boolean))];
}

async function putInCache(cache, src, response) {
  try {
    await cache.put(src, response);
  } catch {
    // opaque / quota
  }
}

/**
 * Prime Cache API + in-memory Image() for catalog photos so Back
 * from /product does not re-hit the network for visible cards.
 */
export function warmCatalogImageCache(products, options = {}) {
  const list = collectProductImageUrls(products, options);
  if (!list.length) return Promise.resolve();

  // Always poke the Image() memory cache (sync-ish).
  preloadImages(list.slice(0, Number(options.preloadFirst || 24)));

  const toWarm = list.filter((src) => !warmed.has(src));
  if (!toWarm.length) return warmPromise || Promise.resolve();

  toWarm.forEach((src) => warmed.add(src));

  const run = async () => {
    if (typeof caches === "undefined") {
      preloadImages(toWarm);
      return;
    }
    try {
      const cache = await caches.open(CACHE_NAME);
      // Limit concurrency to avoid janking the main thread / saturating radio.
      const CHUNK = 6;
      for (let i = 0; i < toWarm.length; i += CHUNK) {
        const slice = toWarm.slice(i, i + CHUNK);
        await Promise.all(
          slice.map(async (src) => {
            try {
              const hit = await cache.match(src);
              if (hit) {
                preloadImage(src);
                return;
              }
              const response = await fetch(src, {
                cache: "force-cache",
                credentials: "omit",
                mode: "cors",
              });
              if (response?.ok) {
                await putInCache(cache, src, response.clone());
              }
              preloadImage(src);
            } catch {
              preloadImage(src);
            }
          })
        );
      }
    } catch {
      preloadImages(toWarm);
    }
  };

  if (!warmPromise) {
    warmPromise = run().finally(() => {
      warmPromise = null;
    });
    return warmPromise;
  }

  return warmPromise.then(run, run);
}

/** Prefetch one product's hero before navigating to /product/:key. */
export function warmProductHero(product) {
  const hero = getProductHeroUrl(product);
  if (!hero) return;
  preloadImage(hero);
  if (typeof caches === "undefined") return;
  caches
    .open(CACHE_NAME)
    .then(async (cache) => {
      const hit = await cache.match(hero);
      if (hit) return;
      const response = await fetch(hero, {
        cache: "force-cache",
        credentials: "omit",
        mode: "cors",
      });
      if (response?.ok) await putInCache(cache, hero, response.clone());
    })
    .catch(() => {});
}
