import { useEffect, useMemo, useState } from "react";
import {
  getProductCheckoutHeroCandidates,
  getProductHeroCandidates,
} from "../lib/cardMedia.js";

/**
 * Product checkout hero: checkout art first, then product-page order art.
 * Never falls back to catalog card photos.
 */
export default function ProductHeroImg({
  product,
  className = "checkoutHeroImg",
  alt = "",
  loading = "lazy",
  fetchPriority = "low",
}) {
  const candidates = useMemo(
    () => getProductCheckoutHeroCandidates(product),
    [product?.checkoutImgUrl, product?.orderImgUrl, product?.productKey]
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [candidates.join("|")]);

  const src = candidates[index] || getProductHeroCandidates(product)[0] || "";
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
