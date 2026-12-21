import { useMemo, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { haptic } from "../../utils/haptics";
import { showAppAlert } from "../../utils/appNotice";
import { t, getCurrentLanguage } from "../../utils/i18n";
import { appPath } from "../../utils/appMode.js";
import { API_URL } from "../../api.js";
import duckConfirmedHero from "../../assets/checkout/duck-confirmed.webp";
import thanksMokotow from "../../assets/checkout/thanks/thanks-mokotow.webp";
import thanksPraga from "../../assets/checkout/thanks/thanks-praga.webp";
import thanksWola from "../../assets/checkout/thanks/thanks-wola.webp";
import thanksSrodmiescie from "../../assets/checkout/thanks/thanks-srodmiescie.webp";
import thanksInpost from "../../assets/checkout/thanks/thanks-inpost.webp";
import thanksCourier from "../../assets/checkout/thanks/thanks-courier.webp";
import googlePinIcon from "../../assets/googlePinIcon.webp";
import telegramIcon from "../../assets/telegramIcon.webp";
import supportIcon from "../../assets/supportIcon.webp";
import zlotyIcon from "../../assets/zlotyIcon.webp";
import {
  enrichProductVisuals,
  resolveLocalProductCardDuckUrl,
} from "../../lib/productImages.js";
import { buildOrderDisplayRows } from "../../utils/orderDisplayLines.js";
import nyBundleCartPod from "../../assets/ny/cart-pod-liquid.webp";
import nyBundleCart111 from "../../assets/ny/cart-111.webp";
import { NY_OFFER_POD } from "../../utils/nyOffers.js";
import "../../styles/OrdersPage.css";
import CheckoutPageShell from "./CheckoutPageShell.jsx";
import useCheckoutOrder from "./useCheckoutOrder.js";

const formatMoney = (v) => Number(Number(v || 0).toFixed(2)).toFixed(2);

const MANAGER_LINKS = {
  praga: "https://t.me/elfduck_praga",
  "mokot-w": "https://t.me/elfduck_mokotow",
  mokotow: "https://t.me/elfduck_mokotow",
  wola: "https://t.me/elfduck_wola",
  "r-dmie-cie": "https://t.me/elfduck_srodmiescie",
  srodmiescie: "https://t.me/elfduck_srodmiescie",
  delivery: "https://t.me/elfduck_dostawa",
  "delivery-2": "https://t.me/elfduck_inpost",
};

const normalizePointKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");

const normalizePickupVisualKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\br dmie cie\b/g, "srodmiescie")
    .replace(/\bsr dmie cie\b/g, "srodmiescie")
    .replace(/\bsrod miescie\b/g, "srodmiescie");

function resolveThanksHeroBanner(order, pickupPoint) {
  const deliveryType = normalizePointKey(order?.deliveryType);
  const deliveryMethod = normalizePointKey(order?.deliveryMethod);

  if (deliveryType === "delivery") {
    if (deliveryMethod === "inpost") return thanksInpost;
    if (deliveryMethod === "courier" || deliveryMethod === "dpd") {
      return thanksCourier;
    }
  }

  const blob = normalizePickupVisualKey(
    [
      pickupPoint?.key,
      pickupPoint?.address,
      pickupPoint?.title,
      pickupPoint?.name,
      pickupPoint?.label,
      order?.pickupPointKey,
      order?.pickupPoint?.key,
      order?.pickupPointTitle,
      order?.methodLabel,
    ]
      .filter(Boolean)
      .join(" | ")
  );

  if (blob.includes("mokot")) return thanksMokotow;
  if (blob.includes("wola")) return thanksWola;
  if (blob.includes("srodmiescie")) return thanksSrodmiescie;
  if (blob.includes("praga")) return thanksPraga;

  return duckConfirmedHero;
}

function showTgAlert(text) {
  showAppAlert(text);
}

function openExternal(url) {
  const safe = String(url || "").trim();
  if (!safe) return;
  const tg = window.Telegram?.WebApp;
  try {
    if (tg?.openTelegramLink && /t\.me\//i.test(safe)) {
      tg.openTelegramLink(safe);
      return;
    }
    if (tg?.openLink) {
      tg.openLink(safe);
      return;
    }
  } catch {
    /* fall through */
  }
  window.open(safe, "_blank", "noopener,noreferrer");
}

function Money({ value, dim = false, negative = false }) {
  const n = Number(value || 0);
  return (
    <span className={`orderThanksMoney${dim ? " is-dim" : ""}${negative ? " is-neg" : ""}`}>
      {negative ? "−" : ""}
      {formatMoney(Math.abs(n))}
      <img src={zlotyIcon} alt="" />
    </span>
  );
}

export default function OrderThanksPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { order: thanksOrder, loading, error } = useCheckoutOrder(orderId);
  const [pickupPoints, setPickupPoints] = useState([]);
  const [productsByKey, setProductsByKey] = useState({});
  const [totalOpen, setTotalOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`${API_URL}/pickup-points?active=0&_ts=${Date.now()}`);
        const data = await r.json().catch(() => ({}));
        const list = Array.isArray(data?.pickupPoints)
          ? data.pickupPoints
          : Array.isArray(data)
            ? data
            : [];
        if (alive) setPickupPoints(list);
      } catch {
        if (alive) setPickupPoints([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`${API_URL}/products`);
        const data = await r.json().catch(() => ({}));
        const list = Array.isArray(data?.products)
          ? data.products
          : Array.isArray(data)
            ? data
            : [];
        const map = {};
        for (const p of list) {
          const key = String(p?.productKey || "").trim();
          if (!key) continue;
          map[key] = enrichProductVisuals(p);
        }
        if (alive) setProductsByKey(map);
      } catch {
        if (alive) setProductsByKey({});
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const getOrderPickupPoint = (order = {}) => {
    const id = String(order?.pickupPointId || order?.pickupPoint?._id || "").trim();
    if (id) {
      const byId = pickupPoints.find((p) => String(p?._id || "") === id);
      if (byId) return byId;
    }
    const key = normalizePointKey(
      order?.pickupPointKey || order?.pickupPoint?.key || ""
    );
    if (!key) return null;
    return (
      pickupPoints.find(
        (p) => normalizePointKey(p?.key) === key
      ) || null
    );
  };

  const resolveProductVisuals = (productKey, item) => {
    const pk = String(productKey || item?.productKey || "").trim();
    const product = productsByKey[pk] || null;
    const visual =
      product || enrichProductVisuals({ productKey: pk, ...(item || {}) });
    const localCard = resolveLocalProductCardDuckUrl(pk);
    const remoteDuck = String(
      visual?.cardDuckUrl ||
        item?.cardDuckUrl ||
        item?.snapshot?.cardDuckUrl ||
        ""
    ).trim();
    // #9.2: square product thumb — prefer local duck PNG (full character), never promo banners
    let duck =
      String(localCard || "").trim() ||
      remoteDuck ||
      String(
        item?.imageUrl ||
          item?.photoUrl ||
          visual?.imageUrl ||
          visual?.productImageUrl ||
          ""
      ).trim();
    if (/promo-card/i.test(duck)) {
      duck = String(localCard || remoteDuck || "").trim();
    }
    const bg = String(
      visual?.cardBgUrl ||
        item?.cardBgUrl ||
        item?.snapshot?.cardBgUrl ||
        ""
    ).trim();
    return { duck, bg };
  };

  const thanksItems = useMemo(() => {
    const raw = Array.isArray(thanksOrder?.items)
      ? thanksOrder.items
      : Array.isArray(thanksOrder?.lines)
        ? thanksOrder.lines
        : [];

    return buildOrderDisplayRows(raw, { language: getCurrentLanguage() }).map(
      (row) => {
        if (row.kind === "ny") {
          const thumbSrc =
            row.offerKey === NY_OFFER_POD ? nyBundleCartPod : nyBundleCart111;
          const heroVisual = resolveProductVisuals(
            row.thumbLine?.productKey,
            row.thumbLine
          );
          return {
            ...row,
            thumb: thumbSrc,
            thumbBg: heroVisual.bg,
            productTitle: row.title,
            flavorLabel: "",
            unitPrice: row.chargeZl,
            baseUnitPrice: row.baseZl,
            qty: 1,
            lines: (row.lines || []).map((line) => {
              const visuals = resolveProductVisuals(line.productKey, line);
              return {
                ...line,
                thumb: visuals.duck,
                thumbBg: visuals.bg,
              };
            }),
          };
        }

        const visuals = resolveProductVisuals(row.productKey, row);
        return {
          ...row,
          thumb: visuals.duck,
          thumbBg: visuals.bg,
          productTitle: row.productTitle,
          unitPrice: row.chargeZl,
          baseUnitPrice: row.baseZl,
        };
      }
    );
  }, [thanksOrder, productsByKey]);

  const costBreakdown = useMemo(() => {
    const itemsBaseZl = thanksItems.reduce(
      (sum, it) => sum + Number(it.baseZl || it.baseUnitPrice || it.chargeZl || 0),
      0
    );
    const itemsPaidZl = thanksItems.reduce(
      (sum, it) => sum + Number(it.chargeZl || 0),
      0
    );
    const smartFromFlags = thanksItems.reduce(
      (sum, it) =>
        it.kind === "ny" ? sum : sum + Number(it.smartDiscountTotalZl || 0),
      0
    );
    const smartCenaZl = Math.max(
      0,
      smartFromFlags > 0 ? smartFromFlags : itemsBaseZl - itemsPaidZl
    );

    const promoDiscountZl = Math.max(
      0,
      Number(thanksOrder?.payment?.promoDiscountZl || 0)
    );
    const cashbackAppliedZl = Math.max(
      0,
      Number(thanksOrder?.payment?.cashbackAppliedZl || 0)
    );

    const deliveryType = String(thanksOrder?.deliveryType || "").trim();
    const deliveryMethod = String(thanksOrder?.deliveryMethod || "").trim();
    let deliveryFeeZl = 0;
    if (deliveryType === "delivery") {
      if (deliveryMethod === "courier") {
        deliveryFeeZl = Number(thanksOrder?.deliveryFeeZl || 0);
      } else if (deliveryMethod === "inpost") {
        deliveryFeeZl = Number(thanksOrder?.inpostDeliveryFeeZl || 0);
      } else if (deliveryMethod === "dpd") {
        deliveryFeeZl = Number(thanksOrder?.dpdDeliveryFeeZl || 0);
      }
    }

    const orderTotalZl = Number(thanksOrder?.totalZl || 0);
    const payableZl = Math.max(
      0,
      (orderTotalZl || itemsPaidZl + deliveryFeeZl) -
        promoDiscountZl -
        cashbackAppliedZl
    );

    return {
      itemsBaseZl: Number(itemsBaseZl.toFixed(2)),
      smartCenaZl: Number(smartCenaZl.toFixed(2)),
      promoDiscountZl: Number(promoDiscountZl.toFixed(2)),
      cashbackAppliedZl: Number(cashbackAppliedZl.toFixed(2)),
      deliveryFeeZl: Number(deliveryFeeZl.toFixed(2)),
      payableZl: Number(payableZl.toFixed(2)),
      showDelivery: deliveryType === "delivery",
    };
  }, [thanksItems, thanksOrder]);

  const managerUrl = useMemo(() => {
    if (!thanksOrder) return "";
    const deliveryType = normalizePointKey(thanksOrder.deliveryType);
    const deliveryMethod = normalizePointKey(thanksOrder.deliveryMethod);
    let pointKey = normalizePointKey(
      thanksOrder?.pickupPointKey || thanksOrder?.pickupPoint?.key
    );

    if (deliveryType === "delivery") {
      pointKey = deliveryMethod === "inpost" ? "delivery-2" : "delivery";
    } else {
      const point = getOrderPickupPoint(thanksOrder);
      pointKey = normalizePointKey(point?.key) || pointKey;
    }

    return MANAGER_LINKS[pointKey] || "";
  }, [thanksOrder, pickupPoints]);

  const goHome = () => {
    haptic.light();
    navigate(appPath("/"), { replace: true });
  };

  const openPickupMap = () => {
    const point = getOrderPickupPoint(thanksOrder);
    if (!point) return;
    haptic.light();
    const mapUrl = String(point?.mapUrl || point?.googleMapsUrl || "").trim();
    if (mapUrl) {
      openExternal(mapUrl);
      return;
    }
    const query = encodeURIComponent(
      [point?.title, point?.address].filter(Boolean).join(" ")
    );
    openExternal(`https://www.google.com/maps/search/?api=1&query=${query}`);
  };

  const openManagerChat = () => {
    if (!managerUrl) return;
    haptic.light();
    openExternal(managerUrl);
  };

  if (loading) {
    return (
      <CheckoutPageShell showBack={false} onBack={goHome} footer={false}>
        <div className="checkoutPageLoading">
          {t("Загрузка…", "Ładowanie…")}
        </div>
      </CheckoutPageShell>
    );
  }

  if (!thanksOrder || error) {
    return (
      <CheckoutPageShell showBack={false} onBack={goHome} footer={false}>
        <div className="checkoutPageError">
          <p>{t("Заказ не найден", "Nie znaleziono zamówienia")}</p>
          <button type="button" className="checkoutPageErrorBtn" onClick={goHome}>
            {t("НА ГЛАВНУЮ", "NA GŁÓWNĄ")}
          </button>
        </div>
      </CheckoutPageShell>
    );
  }

  const pickupPoint = getOrderPickupPoint(thanksOrder);
  const thanksHeroSrc = resolveThanksHeroBanner(thanksOrder, pickupPoint);
  const pickupTitle = String(
    pickupPoint?.title ||
      thanksOrder?.pickupPointTitle ||
      thanksOrder?.pickupPoint?.title ||
      ""
  ).trim();
  const isPickup = String(thanksOrder?.deliveryType || "") === "pickup";
  const deliveryMethod = normalizePointKey(thanksOrder?.deliveryMethod);
  const isCourierDelivery =
    normalizePointKey(thanksOrder?.deliveryType) === "delivery" &&
    deliveryMethod === "courier";
  const isInpostDelivery =
    normalizePointKey(thanksOrder?.deliveryType) === "delivery" &&
    deliveryMethod === "inpost";
  const isDpdDelivery =
    normalizePointKey(thanksOrder?.deliveryType) === "delivery" &&
    deliveryMethod === "dpd";
  const inpostService = normalizePointKey(thanksOrder?.inpostService);
  const inpostData =
    thanksOrder?.inpostData && typeof thanksOrder.inpostData === "object"
      ? thanksOrder.inpostData
      : {};
  const inpostRecipientName = [
    String(inpostData.firstName || "").trim(),
    String(inpostData.lastName || "").trim(),
  ]
    .filter(Boolean)
    .join(" ")
    .trim() || String(inpostData.fullName || "").trim();
  const inpostLocker = String(inpostData.lockerAddress || "").trim();
  const inpostAddressLine = [
    String(inpostData.street || "").trim(),
    String(inpostData.houseNumber || "").trim(),
    String(inpostData.apartment || "").trim()
      ? `/${String(inpostData.apartment || "").trim()}`
      : "",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+\//, "/")
    .trim();
  const inpostCityLine = [
    String(inpostData.postalCode || "").trim(),
    String(inpostData.city || "").trim(),
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
  const courierAddress = String(
    thanksOrder?.courierAddress ||
      thanksOrder?.deliveryAddress ||
      thanksOrder?.address ||
      ""
  ).trim();
  const deliveryTimeWindow = String(
    thanksOrder?.deliveryTimeWindow ||
      thanksOrder?.deliveryWindow ||
      thanksOrder?.courierTimeWindow ||
      ""
  ).trim();

  return (
    <CheckoutPageShell showBack={false} onBack={goHome} footer={false}>
      <div className="checkoutContent checkoutContentStack orderThanksContent">
        <div className="checkoutSectionTitle-pay paymentSectionTitle orderThanksPageTitle">
          <span className="checkoutSectionLine" />
          <span className="checkoutSectionText">
            {t("Заказ подтверждён", "Zamówienie potwierdzone")}
          </span>
          <span className="checkoutSectionLine" />
        </div>

        <div className="nyCheckoutHero orderThanksHero orderThanksHero--banner">
          <img
            src={thanksHeroSrc}
            className="orderThanksBanner"
            alt={t(
              "Уже готовим твой заказ. Заказ принят.",
              "Już przygotowujemy Twoje zamówienie. Zamówienie przyjęte."
            )}
          />
        </div>

        <div className="orderThanksMetaCard">
          <div className="orderThanksSectionLabel">
            {t("Детали заказа", "Szczegóły zamówienia")}
          </div>

          <div className="orderThanksMetaRow">
            <span className="orderThanksMetaLeft">
              <button
                type="button"
                className="orderThanksIconBtn orderThanksIconBtn--lead"
                aria-label={t("Скопировать номер заказа", "Kopiuj numer zamówienia")}
                onClick={() => {
                  const no = String(thanksOrder?.orderNo || "").trim();
                  if (!no) return;
                  navigator.clipboard?.writeText?.(no);
                  haptic.light();
                  showTgAlert(
                    t("Номер заказа скопирован", "Numer zamówienia skopiowany")
                  );
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <rect
                    x="8"
                    y="8"
                    width="11"
                    height="11"
                    rx="2"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
                  <path
                    d="M6 16V6a2 2 0 0 1 2-2h10"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <span>
                {t("Номер заказа", "Numer zamówienia")} #
                {thanksOrder?.orderNo || "—"}
              </span>
            </span>
          </div>

          {isPickup && pickupTitle ? (
            <button
              type="button"
              className="orderThanksMetaRow orderThanksMetaRowBtn"
              onClick={openPickupMap}
            >
              <span className="orderThanksMetaLeft">
                <span className="orderThanksMetaIcon" aria-hidden>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M4 10.5 12 5l8 5.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H5.5A1.5 1.5 0 0 1 4 19v-8.5Z"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span>
                  {t("Точка самовывоза", "Punkt odbioru")} {pickupTitle}
                </span>
              </span>
              <img src={googlePinIcon} className="orderThanksPin" alt="" />
            </button>
          ) : null}

          {isCourierDelivery && courierAddress ? (
            <div className="orderThanksMetaRow">
              <span className="orderThanksMetaLeft">
                <span>
                  {t("Адрес доставки", "Adres dostawy")} {courierAddress}
                </span>
              </span>
            </div>
          ) : null}

          {(isInpostDelivery || isDpdDelivery) && inpostRecipientName ? (
            <div className="orderThanksMetaRow">
              <span className="orderThanksMetaLeft">
                <span>
                  {t("Получатель", "Odbiorca")} {inpostRecipientName}
                </span>
              </span>
            </div>
          ) : null}

          {isInpostDelivery && inpostService !== "courier" && inpostLocker ? (
            <div className="orderThanksMetaRow">
              <span className="orderThanksMetaLeft">
                <span>
                  {t("Пачкомат", "Paczkomat")} {inpostLocker}
                </span>
              </span>
            </div>
          ) : null}

          {(isDpdDelivery ||
            (isInpostDelivery && inpostService === "courier")) &&
          (inpostAddressLine || inpostCityLine) ? (
            <div className="orderThanksMetaRow">
              <span className="orderThanksMetaLeft">
                <span>
                  {t("Адрес доставки", "Adres dostawy")}{" "}
                  {[inpostAddressLine, inpostCityLine]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
            </div>
          ) : null}

          {isPickup && thanksOrder?.arrivalTime ? (
            <div className="orderThanksMetaRow">
              <span className="orderThanksMetaLeft">
                <span className="orderThanksClockIcon" aria-hidden>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <circle
                      cx="12"
                      cy="12"
                      r="8.25"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    />
                    <path
                      d="M12 8v4.2l2.6 1.6"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span>{t("Время прибытия", "Godzina przybycia")}</span>
              </span>
              <span className="orderThanksTimePill">{thanksOrder.arrivalTime}</span>
            </div>
          ) : null}

          {isCourierDelivery && deliveryTimeWindow ? (
            <div className="orderThanksMetaRow">
              <span className="orderThanksMetaLeft">
                <span className="orderThanksClockIcon" aria-hidden>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <circle
                      cx="12"
                      cy="12"
                      r="8.25"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    />
                    <path
                      d="M12 8v4.2l2.6 1.6"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span>{t("Время доставки", "Godzina dostawy")}</span>
              </span>
              <span className="orderThanksTimePill">{deliveryTimeWindow}</span>
            </div>
          ) : null}

          {managerUrl ? (
            <button
              type="button"
              className="orderThanksMetaRow orderThanksMetaRowBtn"
              onClick={openManagerChat}
            >
              <span className="orderThanksMetaLeft">
                <img
                  src={supportIcon}
                  className="orderThanksMetaIcon"
                  alt=""
                />
                <span>{t("Связаться с менеджером", "Napisz do menedżera")}</span>
              </span>
              <img
                src={telegramIcon}
                className="orderThanksTelegram"
                alt=""
              />
            </button>
          ) : null}
        </div>

        <div className="orderThanksItemsCard">
          {thanksItems.map((it) => (
            <div
              className={`orderThanksItemRow${
                it.kind === "ny" ? " orderThanksItemRow--ny" : ""
              }`}
              key={it.key}
            >
              <div className="orderThanksItemLeft">
                <div className="orderThanksThumb">
                  {it.thumbBg ? (
                    <img
                      className="orderThanksThumbBg"
                      src={it.thumbBg}
                      alt=""
                    />
                  ) : null}
                  {it.thumb ? (
                    <img
                      className="orderThanksThumbDuck"
                      src={it.thumb}
                      alt=""
                    />
                  ) : null}
                </div>
                <div className="orderThanksItemText">
                  <div className="orderThanksItemName">{it.productTitle}</div>
                  {it.kind === "ny" && Array.isArray(it.lines) ? (
                    <div className="orderThanksNyLines">
                      {it.lines.map((line) => (
                        <div className="orderThanksNyLine" key={line.key}>
                          <span className="orderThanksNyThumb">
                            {line.thumbBg ? (
                              <img
                                className="orderThanksNyThumbBg"
                                src={line.thumbBg}
                                alt=""
                              />
                            ) : null}
                            {line.thumb ? (
                              <img
                                className="orderThanksNyThumbDuck"
                                src={line.thumb}
                                alt=""
                              />
                            ) : null}
                          </span>
                          <span className="orderThanksNyLineTitle">
                            {line.productTitle}
                            {line.flavorLabel ? ` · ${line.flavorLabel}` : ""}
                            {line.nyGift || Number(line.giftQty || 0) > 0
                              ? ` · ${t("подарок", "prezent")}`
                              : ""}
                          </span>
                          <span className="orderThanksNyLineMeta">
                            ×{line.qty}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : it.flavorLabel ? (
                    <div className="orderThanksItemFlavor">
                      <span
                        className="orderThanksFlavorDot"
                        style={
                          it.gradient?.length
                            ? {
                                background: `linear-gradient(90deg, ${it.gradient[0]}, ${it.gradient[1] || it.gradient[0]})`,
                              }
                            : undefined
                        }
                      />
                      {it.flavorLabel}
                      {it.isGift
                        ? ` · ${t("подарок", "prezent")}`
                        : ""}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="orderThanksItemRight">
                <span className="orderThanksQty">
                  {it.kind === "ny" ? "×1" : `×${it.qty}`}
                </span>
                <span className="orderThanksItemPrice">
                  {formatMoney(Number(it.chargeZl || 0))}
                  <img src={zlotyIcon} alt="" />
                </span>
              </div>
            </div>
          ))}

          <button
            type="button"
            className={`orderThanksTotalToggle${totalOpen ? " is-open" : ""}`}
            aria-expanded={totalOpen}
            onClick={() => {
              haptic.light();
              setTotalOpen((v) => !v);
            }}
          >
            <span className="orderThanksTotalLeft">
              <span className="checkoutSelectCaret orderThanksTotalCaret" aria-hidden />
              {t("Итого к оплате:", "Razem do zapłaty:")}
            </span>
            <span className="orderThanksTotalPill">
              {formatMoney(costBreakdown.payableZl)}
              <img src={zlotyIcon} alt="" />
            </span>
          </button>

          {totalOpen ? (
            <div className="orderThanksTotalDetails">
              <div className="orderThanksTotalDetailRow">
                <span>{t("Стоимость товаров", "Koszt produktów")}</span>
                <Money value={costBreakdown.itemsBaseZl} />
              </div>
              {costBreakdown.smartCenaZl > 0 ? (
                <div className="orderThanksTotalDetailRow">
                  <span>Smart Cena</span>
                  <Money value={costBreakdown.smartCenaZl} negative />
                </div>
              ) : null}
              {costBreakdown.promoDiscountZl > 0 ? (
                <div className="orderThanksTotalDetailRow">
                  <span>{t("Промокод", "Kod promocyjny")}</span>
                  <Money value={costBreakdown.promoDiscountZl} negative />
                </div>
              ) : null}
              {costBreakdown.cashbackAppliedZl > 0 ? (
                <div className="orderThanksTotalDetailRow">
                  <span>
                    {t("Использованный кэшбэк", "Wykorzystany cashback")}
                  </span>
                  <Money value={costBreakdown.cashbackAppliedZl} negative />
                </div>
              ) : null}
              {costBreakdown.showDelivery ? (
                <div className="orderThanksTotalDetailRow">
                  <span>{t("Доставка", "Dostawa")}</span>
                  <Money value={costBreakdown.deliveryFeeZl} />
                </div>
              ) : null}
              <div className="orderThanksTotalDetailRow is-final">
                <span>{t("Итого", "Razem")}</span>
                <Money value={costBreakdown.payableZl} />
              </div>
            </div>
          ) : null}
        </div>

        <div className="checkoutCtaDock">
          <button
            type="button"
            className="checkoutFlowCta nyCheckoutPrimaryBtn"
            onClick={goHome}
          >
            {t("НА ГЛАВНУЮ", "NA GŁÓWNĄ")}
          </button>
        </div>
      </div>
    </CheckoutPageShell>
  );
}
