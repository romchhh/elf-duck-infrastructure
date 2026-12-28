import { isAndroidPlatform } from "./platformPerf.js";

const cache = new Set();

export function preloadImage(src) {
  if (!src || cache.has(src)) return;

  const img = new Image();
  img.src = src;

  // decode() кладёт полный bitmap в память. На Android WebView это часто
  // валит renderer («Опаньки / Aw, Snap») ещё до первой отрисовки.
  if (img.decode && !isAndroidPlatform()) {
    img.decode().catch(() => {});
  }

  cache.add(src);
}

export function preloadImages(sources) {
  if (!Array.isArray(sources)) return;

  for (const src of sources) {
    preloadImage(String(src || "").trim());
  }
}
