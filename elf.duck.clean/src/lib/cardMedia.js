/** Є запечене одне фото картки (фон+утка). */
export function hasBakedCardImage(item) {
  return Boolean(String(item?.cardImageUrl || "").trim());
}

export function getBakedCardImageUrl(item) {
  return String(item?.cardImageUrl || "").trim();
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

/** Dedicated Pinata gateway that currently 403s many catalog CIDs. */
function isBrokenPinataGateway(url) {
  try {
    return (
      new URL(url).hostname.toLowerCase() ===
      "blush-impressive-moth-462.mypinata.cloud"
    );
  } catch {
    return false;
  }
}

/**
 * Candidate hero URLs for product page (wide order art → baked order → card bake).
 * Callers should advance on img onError when a CDN dies.
 */
export function getProductHeroCandidates(product) {
  const ranked = uniqUrls([
    product?.orderImgUrl,
    product?.orderImageUrl,
    product?.cardImageUrl,
  ]);
  // Skip known-dead gateway first; keep it at the end only if nothing else exists.
  const live = ranked.filter((u) => !isBrokenPinataGateway(u));
  const dead = ranked.filter((u) => isBrokenPinataGateway(u));
  return live.length ? [...live, ...dead] : ranked;
}

/**
 * Hero на сторінці товару.
 * Пріоритет у `orderImgUrl` — окреме фото з правильними пропорціями (як у CRM «Картинка заказа»).
 * Мертвий Pinata gateway пропускаємо на користь catalog-media / card bake.
 */
export function getProductHeroUrl(product) {
  return getProductHeroCandidates(product)[0] || "";
}
