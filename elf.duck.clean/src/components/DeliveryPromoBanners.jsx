import React from "react";
import { getCurrentLanguage } from "../utils/i18n";
import courierWarsawBanner from "../assets/delivery/courierWarsawBanner.webp";
import inpostPolandBanner from "../assets/delivery/inpostPolandBanner.webp";
import "../styles/DeliveryPromoBanners.css";

/** Фіолетовий map-pin з макета (іконка + glow, не emoji). */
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
        <linearGradient
          id="deliveryPromoPinGrad"
          x1="16"
          y1="0"
          x2="16"
          y2="40"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#E0A0FF" />
          <stop offset="0.45" stopColor="#C45EFF" />
          <stop offset="1" stopColor="#8B2AE0" />
        </linearGradient>
      </defs>
      <path
        fill="url(#deliveryPromoPinGrad)"
        d="M16 0C7.7 0 1 6.7 1 15c0 10.6 12.2 23.4 13.5 24.7a2 2 0 0 0 2.9 0C18.8 38.4 31 25.6 31 15 31 6.7 24.3 0 16 0z"
      />
      <circle cx="16" cy="14.5" r="6.2" fill="#16081f" />
      <circle cx="16" cy="13.2" r="2.2" fill="#F7ECFF" opacity="0.4" />
    </svg>
  );
}

/**
 * Макет 1:1 (Frame 171):
 * КУРЬЕРСКАЯ
 * ДОСТАВКА ПО
 * [pin] ВАРШАВЕ
 */
function CourierWarsawCopy() {
  const isPl = getCurrentLanguage() === "pl";

  if (isPl) {
    return (
      <div className="deliveryPromoBannerCopy">
        <span className="deliveryPromoBannerLine">DOSTAWA</span>
        <span className="deliveryPromoBannerLine">KURIERSKA</span>
        <span className="deliveryPromoBannerLine deliveryPromoBannerLine--pin">
          <span>PO</span>
          <MapPin className="deliveryPromoBannerPin" />
          <span>WARSZAWIE</span>
        </span>
      </div>
    );
  }

  return (
    <div className="deliveryPromoBannerCopy">
      <span className="deliveryPromoBannerLine">КУРЬЕРСКАЯ</span>
      <span className="deliveryPromoBannerLine">ДОСТАВКА ПО</span>
      <span className="deliveryPromoBannerLine deliveryPromoBannerLine--pin">
        <MapPin className="deliveryPromoBannerPin" />
        <span>ВАРШАВЕ</span>
      </span>
    </div>
  );
}

/**
 * Макет 1:1 (Frame 172):
 * ДОСТАВКА
 * ПО ПОЛЬШЕ
 * И ЗА ГРАНИЦУ
 */
function InpostPolandCopy() {
  const isPl = getCurrentLanguage() === "pl";

  if (isPl) {
    return (
      <div className="deliveryPromoBannerCopy">
        <span className="deliveryPromoBannerLine">DOSTAWA</span>
        <span className="deliveryPromoBannerLine">PO POLSCE</span>
        <span className="deliveryPromoBannerLine">I ZA GRANICĘ</span>
      </div>
    );
  }

  return (
    <div className="deliveryPromoBannerCopy">
      <span className="deliveryPromoBannerLine">ДОСТАВКА</span>
      <span className="deliveryPromoBannerLine">ПО ПОЛЬШЕ</span>
      <span className="deliveryPromoBannerLine">И ЗА ГРАНИЦУ</span>
    </div>
  );
}

/**
 * Банер у блоці заповнення даних доставки.
 * variant: "courier" (Варшава) | "inpost" (Польща / за кордон)
 */
export default function DeliveryPromoBanners({ variant = "courier" }) {
  const isCourier = variant === "courier";

  return (
    <div
      className="deliveryPromoBanners deliveryPromoBanners--inForm"
      aria-hidden="true"
    >
      <div className="deliveryPromoBanner deliveryPromoBanner--static">
        <img
          className="deliveryPromoBannerImg"
          src={isCourier ? courierWarsawBanner : inpostPolandBanner}
          alt=""
          draggable={false}
        />
        {isCourier ? <CourierWarsawCopy /> : <InpostPolandCopy />}
      </div>
    </div>
  );
}
