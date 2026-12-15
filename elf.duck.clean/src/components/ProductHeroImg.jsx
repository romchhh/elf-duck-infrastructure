import { useEffect, useMemo, useState } from "react";
import { getProductHeroCandidates } from "../lib/cardMedia.js";

/**
 * Product-page hero with CDN fallback (order → order bake → card bake).
 */
export default function ProductHeroImg({
  product,
  className = "checkoutHeroImg",
  alt = "",
  loading = "lazy",
  fetchPriority = "low",
}) {
  const candidates = useMemo(
    () => getProductHeroCandidates(product),
    [
      product?.orderImgUrl,
      product?.orderImageUrl,
      product?.cardImageUrl,
      product?.productKey,
    ]
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [candidates.join("|")]);

  const src = candidates[index] || "";
  if (!src) return null;

  return (
    <img
      src={src}
      className={className}
      alt={alt}
      decoding="async"
      loading={loading}
      fetchpriority={fetchPriority}
      onError={() => {
        setIndex((i) => (i + 1 < candidates.length ? i + 1 : i));
      }}
    />
  );
}
