export function crmPreviewItems(items = [], limit = 6) {
  const seen = new Set();
  const out = [];

  for (const item of Array.isArray(items) ? items : []) {
    const productKey = String(item?.productKey || "").trim();
    const image = String(item?.orderImgUrl || item?.image || "").trim();
    const title = [item?.productTitle1, item?.productTitle2, item?.title]
      .map((part) => String(part || "").trim())
      .filter(Boolean)
      .join(" ");
    const key = productKey || image || title;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ productKey, title, image });
    if (out.length >= limit) break;
  }

  return out;
}
