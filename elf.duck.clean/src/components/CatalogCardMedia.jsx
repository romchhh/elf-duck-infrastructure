import React, { useEffect, useState } from "react";
import {
  getBakedCardImageUrl,
  getProductHeroUrl,
  hasBakedCardImage,
  rewriteMediaUrl,
} from "../lib/cardMedia.js";
import { isPromoOnlyCatalogCard } from "../lib/productImages.js";
import { getCurrentLanguage } from "../utils/i18n";

/**
 * Картка каталогу: одне запечене фото, або фон+утка.
 * Якщо baked URL віддав 404 — автоматично показуємо шари / hero.
 */
export default function CatalogCardMedia({
  item,
  eager = false,
  duckClassFallback = "cardImageLeft",
  showOverlay = false,
}) {
  const language = getCurrentLanguage();
  const bakedUrl = rewriteMediaUrl(getBakedCardImageUrl(item, language));
  const heroUrl = getProductHeroUrl(item);
  const [bakedFailed, setBakedFailed] = useState(false);
  const promoOnlyCard = isPromoOnlyCatalogCard(item);
  const useBaked =
    hasBakedCardImage(item, language) && !bakedFailed && !promoOnlyCard;

  useEffect(() => {
    setBakedFailed(false);
  }, [bakedUrl]);
  const loading = eager ? "eager" : "lazy";
  const fetchpriority = eager ? "high" : "auto";

  if (useBaked) {
    return (
      <>
        <img
          src={bakedUrl}
          className="cardImageFull cardImageFull--baked"
          alt=""
          loading={loading}
          decoding="async"
          fetchpriority={fetchpriority}
          onError={() => setBakedFailed(true)}
        />
      </>
    );
  }

  const bgUrl = String(item?.cardBgUrl || "").trim();
  const duckUrl = String(item?.cardDuckUrl || "").trim();
  const hasLayers = Boolean(bgUrl || duckUrl);

  if (!hasLayers && heroUrl && heroUrl !== bakedUrl) {
    return (
      <img
        src={heroUrl}
        className="cardImageFull cardImageFull--baked"
        alt=""
        loading={loading}
        decoding="async"
        fetchpriority={fetchpriority}
      />
    );
  }

  return (
    <>
      {bgUrl ? (
        <img
          src={bgUrl}
          className={
            promoOnlyCard
              ? "cardImageFull cardImageFull--baked"
              : item.classCardBg || "cardImageFull"
          }
          alt=""
          loading={loading}
          decoding="async"
          fetchpriority={fetchpriority}
        />
      ) : null}

      {duckUrl ? (
        <img
          src={duckUrl}
          className={item.classCardDuck || duckClassFallback}
          alt=""
          loading={loading}
          decoding="async"
          fetchpriority={fetchpriority}
        />
      ) : null}

      {showOverlay || item?.showOverlay ? <div className="cardOverlay" /> : null}
    </>
  );
}
