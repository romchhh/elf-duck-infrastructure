import { useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
import { appPath } from "../../utils/appMode.js";
import { API_URL } from "../../api.js";
import duckConfirmedHero from "../../assets/checkout/duck-confirmed.webp";
import googlePinIcon from "../../assets/googlePinIcon.webp";
import zlotyIcon from "../../assets/zlotyIcon.webp";
import "../../styles/OrdersPage.css";
import CheckoutPageShell from "./CheckoutPageShell.jsx";
import useCheckoutOrder from "./useCheckoutOrder.js";
import { useEffect, useState } from "react";

const formatMoney = (v) => Number(Number(v || 0).toFixed(2)).toFixed(2);

export default function OrderThanksPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { order: thanksOrder, loading, error } = useCheckoutOrder(orderId);
  const [pickupPoints, setPickupPoints] = useState([]);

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

  const getOrderPickupPoint = (order = {}) => {
    const id = String(order?.pickupPointId || order?.pickupPoint?._id || "").trim();
    if (!id) return null;
    return pickupPoints.find((p) => String(p?._id || "") === id) || null;
  };

  const thanksItems = useMemo(() => {
    const raw = Array.isArray(thanksOrder?.items)
      ? thanksOrder.items
      : Array.isArray(thanksOrder?.lines)
        ? thanksOrder.lines
        : [];
    return raw.flatMap((it) => {
      const productTitle = String(
        it?.productTitle ||
          it?.title ||
          it?.name ||
          it?.product?.title ||
          it?.snapshot?.productTitle ||
          it?.snapshot?.title ||
          it?.productKey ||
          "ELF DUCK"
      ).trim();
      const flavorLabel = String(
        it?.flavorLabel ||
          it?.flavor?.label ||
          it?.snapshot?.flavorLabel ||
          it?.snapshot?.label ||
          ""
      ).trim();
      const qty = Math.max(1, Number(it?.qty || it?.quantity || 1) || 1);
      const unitPrice = Number(
        it?.unitPrice || it?.price || it?.snapshot?.unitPrice || 0
      );
      const thumb =
        it?.orderImgUrl ||
        it?.cardDuckUrl ||
        it?.cardBgUrl ||
        it?.snapshot?.orderImgUrl ||
        it?.snapshot?.cardDuckUrl ||
        it?.product?.orderImgUrl ||
        "";
      const gradient = Array.isArray(it?.flavor?.gradient)
        ? it.flavor.gradient.slice(0, 2)
        : Array.isArray(it?.gradient)
          ? it.gradient.slice(0, 2)
          : Array.isArray(it?.snapshot?.gradient)
            ? it.snapshot.gradient.slice(0, 2)
            : null;
      if (Array.isArray(it?.flavors) && it.flavors.length) {
        return it.flavors.map((fl) => ({
          key: `${productTitle}-${fl?.flavorKey || fl?.label || Math.random()}`,
          productTitle,
          flavorLabel: String(
            fl?.flavorLabel || fl?.label || fl?.snapshot?.flavorLabel || ""
          ).trim(),
          qty: Math.max(1, Number(fl?.qty || fl?.quantity || 1) || 1),
          unitPrice: Number(fl?.unitPrice || it?.unitPrice || it?.price || 0),
          thumb:
            fl?.orderImgUrl ||
            fl?.cardDuckUrl ||
            it?.orderImgUrl ||
            it?.cardDuckUrl ||
            "",
          gradient: Array.isArray(fl?.gradient)
            ? fl.gradient.slice(0, 2)
            : gradient,
        }));
      }
      return [
        {
          key: `${productTitle}-${flavorLabel}-${qty}`,
          productTitle,
          flavorLabel,
          qty,
          unitPrice,
          thumb,
          gradient,
        },
      ];
    });
  }, [thanksOrder]);

  const goHome = () => {
    haptic.light();
    navigate(appPath("/"), { replace: true });
  };

  if (loading) {
    return (
      <CheckoutPageShell showBack={false} onBack={goHome}>
        <div className="checkoutPageLoading">
          {t("Загрузка…", "Ładowanie…")}
        </div>
      </CheckoutPageShell>
    );
  }

  if (!thanksOrder || error) {
    return (
      <CheckoutPageShell showBack={false} onBack={goHome}>
        <div className="checkoutPageError">
          <p>{t("Заказ не найден", "Nie znaleziono zamówienia")}</p>
          <button type="button" className="checkoutPageErrorBtn" onClick={goHome}>
            {t("Вернуться", "Wróć")}
          </button>
        </div>
      </CheckoutPageShell>
    );
  }

  return (
    <CheckoutPageShell showBack={false} onBack={goHome}>
      <div className="checkoutContent checkoutContentStack orderThanksContent">
        <div className="orderThanksStatus">
          <div className="orderThanksCheck" aria-hidden>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 12.5l4.2 4.2L19 7.5"
                stroke="#fff"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h2 className="orderThanksTitle">
            {t(
              "Спасибо! Заказ подтверждён",
              "Dziękujemy! Zamówienie potwierdzone"
            )}
          </h2>
        </div>

        <div className="nyCheckoutHero orderThanksHero">
          <img src={duckConfirmedHero} className="orderThanksDuck" alt="" />
        </div>

        <div className="orderThanksMetaCard">
          <div className="orderThanksMetaRow">
            <span className="orderThanksMetaLeft">
              <span className="orderThanksMetaIcon" aria-hidden>
                ▦
              </span>
              <span>
                {t("Номер заказа", "Numer zamówienia")} #
                {thanksOrder?.orderNo || "—"}
              </span>
            </span>
            <button
              type="button"
              className="orderThanksIconBtn"
              aria-label={t("Скопировать", "Kopiuj")}
              onClick={() => {
                const no = String(thanksOrder?.orderNo || "").trim();
                if (!no) return;
                navigator.clipboard?.writeText?.(no);
                haptic.light();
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
          </div>
          {(() => {
            const point = getOrderPickupPoint(thanksOrder);
            const pointTitle = String(
              point?.title ||
                thanksOrder?.pickupPointTitle ||
                thanksOrder?.pickupPoint?.title ||
                ""
            ).trim();
            if (!pointTitle) return null;
            return (
              <div className="orderThanksMetaRow">
                <span className="orderThanksMetaLeft">
                  <span className="orderThanksMetaIcon" aria-hidden>
                    ⌂
                  </span>
                  <span>
                    {t("Точка самовывоза", "Punkt odbioru")} {pointTitle}
                  </span>
                </span>
                <img src={googlePinIcon} className="orderThanksPin" alt="" />
              </div>
            );
          })()}
          {thanksOrder?.arrivalTime ? (
            <div className="orderThanksMetaRow">
              <span className="orderThanksMetaLeft">
                <span className="orderThanksMetaIcon" aria-hidden>
                  ◷
                </span>
                <span>
                  {t("Время прибытия", "Godzina przybycia")}{" "}
                  {thanksOrder.arrivalTime}
                </span>
              </span>
              <span className="orderThanksMetaIconSoft" aria-hidden>
                ▦
              </span>
            </div>
          ) : null}
        </div>

        <div className="orderThanksItemsCard">
          {thanksItems.map((it) => (
            <div className="orderThanksItemRow" key={it.key}>
              <div className="orderThanksItemLeft">
                <div className="orderThanksThumb">
                  {it.thumb ? <img src={it.thumb} alt="" /> : null}
                </div>
                <div className="orderThanksItemText">
                  <div className="orderThanksItemName">{it.productTitle}</div>
                  {it.flavorLabel ? (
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
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="orderThanksItemRight">
                <span className="orderThanksQty">×{it.qty}</span>
                <span className="orderThanksItemPrice">
                  {formatMoney(Number(it.unitPrice || 0) * it.qty)}
                  <img src={zlotyIcon} alt="" />
                </span>
              </div>
            </div>
          ))}
          <div className="orderThanksTotalRow">
            <span className="orderThanksTotalLeft">
              <span className="orderThanksMetaIcon" aria-hidden>
                ✦
              </span>
              {t("Итого к оплате:", "Razem do zapłaty:")}
            </span>
            <span className="orderThanksTotalPill">
              {formatMoney(
                Math.max(
                  0,
                  Number(thanksOrder?.totalZl || 0) -
                    Number(thanksOrder?.payment?.promoDiscountZl || 0) -
                    Number(thanksOrder?.payment?.cashbackAppliedZl || 0)
                ) || Number(thanksOrder?.totalZl || 0)
              )}
              <img src={zlotyIcon} alt="" />
            </span>
          </div>
        </div>

        <button
          type="button"
          className="paymentInputBtn primary nyCheckoutPrimaryBtn"
          onClick={goHome}
        >
          {t("Вернуться", "Wróć")}
          <span aria-hidden> →</span>
        </button>
      </div>
    </CheckoutPageShell>
  );
}
