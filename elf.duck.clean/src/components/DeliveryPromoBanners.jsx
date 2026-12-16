import React from "react";
import { getCurrentLanguage, t } from "../utils/i18n";
import { haptic } from "../utils/haptics";
import courierWarsawBanner from "../assets/delivery/courierWarsawBanner.webp";
import inpostPolandBanner from "../assets/delivery/inpostPolandBanner.webp";
import "../styles/DeliveryPromoBanners.css";

/** Фіолетовий map-pin з макета (іконка, не emoji). */
function MapPin({ className = "" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 40"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="deliveryPromoPinGrad" x1="16" y1="0" x2="16" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D28BFF" />
          <stop offset="0.55" stopColor="#B34BFF" />
          <stop offset="1" stopColor="#7A1FD4" />
        </linearGradient>
      </defs>
      <path
        fill="url(#deliveryPromoPinGrad)"
        d="M16 0C7.7 0 1 6.7 1 15c0 10.6 12.2 23.4 13.5 24.7a2 2 0 0 0 2.9 0C18.8 38.4 31 25.6 31 15 31 6.7 24.3 0 16 0z"
      />
      <circle cx="16" cy="14.5" r="6.2" fill="#1A0B24" />
      <circle cx="16" cy="14.5" r="3.4" fill="#F3E7FF" opacity="0.35" />
    </svg>
  );
}

/**
 * Банери способу доставки в чекауті:
 * Frame 171 — курʼєр Варшава, Frame 172 — InPost / Польща і за кордон.
 */
export default function DeliveryPromoBanners({
  showCourier = true,
  showInpost = true,
  courierActive = false,
  inpostActive = false,
  courierDisabled = false,
  inpostDisabled = false,
  onSelectCourier,
  onSelectInpost,
}) {
  if (!showCourier && !showInpost) return null;

  const isPl = getCurrentLanguage() === "pl";

  return (
    <div className="deliveryPromoBanners" role="group" aria-label={t("Доставка", "Dostawa")}>
      {showCourier ? (
        <button
          type="button"
          className={`deliveryPromoBanner${courierActive ? " is-active" : ""}${
            courierDisabled ? " is-disabled" : ""
          }`}
          disabled={courierDisabled}
          onClick={() => {
            if (courierDisabled) return;
            haptic.light();
            onSelectCourier?.();
          }}
        >
          <img
            className="deliveryPromoBannerImg"
            src={courierWarsawBanner}
            alt=""
            draggable={false}
          />
          <div className="deliveryPromoBannerCopy">
            <span className="deliveryPromoBannerLine">
              {t("КУРЬЕРСКАЯ", "DOSTAWA")}
            </span>
            <span className="deliveryPromoBannerLine">
              {t("ДОСТАВКА ПО", "KURIERSKA")}
            </span>
            <span className="deliveryPromoBannerLine deliveryPromoBannerLine--pin">
              {isPl ? <span>PO</span> : null}
              <MapPin className="deliveryPromoBannerPin" />
              <span>{t("ВАРШАВЕ", "WARSZAWIE")}</span>
            </span>
          </div>
        </button>
      ) : null}

      {showInpost ? (
        <button
          type="button"
          className={`deliveryPromoBanner${inpostActive ? " is-active" : ""}${
            inpostDisabled ? " is-disabled" : ""
          }`}
          disabled={inpostDisabled}
          onClick={() => {
            if (inpostDisabled) return;
            haptic.light();
            onSelectInpost?.();
          }}
        >
          <img
            className="deliveryPromoBannerImg"
            src={inpostPolandBanner}
            alt=""
            draggable={false}
          />
          <div className="deliveryPromoBannerCopy">
            <span className="deliveryPromoBannerLine">
              {t("ДОСТАВКА", "DOSTAWA")}
            </span>
            <span className="deliveryPromoBannerLine">
              {t("ПО ПОЛЬШЕ", "PO POLSCE")}
            </span>
            <span className="deliveryPromoBannerLine">
              {t("И ЗА ГРАНИЦУ", "I ZA GRANICĘ")}
            </span>
          </div>
        </button>
      ) : null}
    </div>
  );
}
