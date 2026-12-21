import {
  getBundledOrderHeroUrl,
  getLocalOrderHeroUrl,
} from "./productLocalMedia.js";

/** Є запечене одне фото картки (фон+утка). */
export function hasBakedCardImage(item) {
  return Boolean(String(item?.cardImageUrl || "").trim());
}

export function getBakedCardImageUrl(item) {
  return String(item?.cardImageUrl || "").trim();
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

/**
 * Hero candidates — order art only (never catalog card bake).
 * Local public file → Vite bundle → rewritten Pinata → original CRM URL.
 */
export function getProductHeroCandidates(product) {
  const productKey = String(product?.productKey || "").trim();
  const local = getLocalOrderHeroUrl(productKey);
  const bundled = getBundledOrderHeroUrl(productKey);
  const order = String(product?.orderImgUrl || "").trim();
  const rewritten = rewriteMediaUrl(order);
  return uniqUrls([local, bundled, rewritten, order]);
}

/**
 * Hero на сторінці товару — «картинка заказа», не фото з картки каталогу.
 */
export function getProductHeroUrl(product) {
  return getProductHeroCandidates(product)[0] || "";
}
