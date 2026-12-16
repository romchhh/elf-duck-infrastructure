import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { API_URL } from "../../api.js";
import ArrivalTimeWheels from "../../components/checkout/ArrivalTimeWheels.jsx";
import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
import { appPath } from "../../utils/appMode.js";
import {
  getPointOpenStateNow,
  getWarsawNowMinutes,
  timeToMinutes,
} from "../../utils/pickupSchedule.js";
import {
  isOrderClosedApiError,
  orderClosedKindFromError,
} from "../../utils/orderClosedFeedback.js";
import OrderClosedModal from "../../components/OrderClosedModal.jsx";
import duckArrivalHero from "../../assets/checkout/duck-arrival.webp";
import "../../styles/OrdersPage.css";
import "../../styles/checkoutTimePickers.css";
import CheckoutPageShell from "./CheckoutPageShell.jsx";
import useCheckoutOrder from "./useCheckoutOrder.js";
import { checkoutThanksPath } from "./checkoutPaths.js";

const minutesToTimeLabel = (totalMinutes) => {
  const safe = Math.max(0, Math.min(24 * 60 - 1, Number(totalMinutes) || 0));
  const hh = String(Math.floor(safe / 60)).padStart(2, "0");
  const mm = String(safe % 60).padStart(2, "0");
  return `${hh}:${mm}`;
};

const showTgAlert = (text) => {
  const msg = String(text || "").trim();
  if (!msg) return;
  try {
    window?.Telegram?.WebApp?.showAlert?.(msg);
  } catch {
    window.alert(msg);
  }
};

export default function ArrivalCheckoutPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { order, setOrder, loading, error } = useCheckoutOrder(orderId);

  const [pickupPoints, setPickupPoints] = useState([]);
  const [arrivalConfirmTime, setArrivalConfirmTime] = useState("");
  const [arrivalConfirmSubmitting, setArrivalConfirmSubmitting] = useState(false);
  const [orderClosedDialog, setOrderClosedDialog] = useState(null);
  const [nowTs, setNowTs] = useState(Date.now());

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
      } catch (e) {
        console.error("ArrivalCheckoutPage pickup points load error", e);
        if (alive) setPickupPoints([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowTs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const getOrderPickupPoint = (o = {}) => {
    const id = String(o?.pickupPointId || o?.pickupPoint?._id || "").trim();
    if (!id) return null;
    return pickupPoints.find((p) => String(p?._id || "") === id) || null;
  };

  const arrivalConfirmBounds = useMemo(() => {
    if (!order) return { min: "", max: "", suggested: "" };
    const point = getOrderPickupPoint(order);
    const openState = getPointOpenStateNow(point);
    const periods = Array.isArray(openState?.periods) ? openState.periods : [];
    const fromMin = periods.length
      ? timeToMinutes(periods[0].openFrom)
      : openState?.openFrom
        ? timeToMinutes(openState.openFrom)
        : 0;
    const toMin = periods.length
      ? timeToMinutes(periods[periods.length - 1].openTo)
      : openState?.openTo
        ? timeToMinutes(openState.openTo)
        : 24 * 60 - 1;
    const minMin = Math.max(getWarsawNowMinutes() + 10, fromMin);
    return {
      min: minutesToTimeLabel(minMin),
      max: minutesToTimeLabel(toMin),
      suggested: minutesToTimeLabel(minMin),
    };
    // nowTs keeps bounds fresh while page is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, pickupPoints, nowTs]);

  const arrivalConfirmTimeOptions = useMemo(() => {
    const minMin = timeToMinutes(arrivalConfirmBounds.min);
    const maxMin = timeToMinutes(arrivalConfirmBounds.max);
    if (!Number.isFinite(minMin) || !Number.isFinite(maxMin) || maxMin < minMin) {
      return [];
    }
    const step = 5;
    const first = Math.ceil(minMin / step) * step;
    const list = [];
    if (first !== minMin && minMin <= maxMin) {
      list.push(minutesToTimeLabel(minMin));
    }
    for (let m = first; m <= maxMin; m += step) {
      list.push(minutesToTimeLabel(m));
    }
    return Array.from(new Set(list));
  }, [arrivalConfirmBounds.min, arrivalConfirmBounds.max]);

  useEffect(() => {
    if (!arrivalConfirmTimeOptions.length) {
      if (arrivalConfirmTime) setArrivalConfirmTime("");
      return;
    }
    if (!arrivalConfirmTimeOptions.includes(arrivalConfirmTime)) {
      setArrivalConfirmTime(
        arrivalConfirmBounds.suggested || arrivalConfirmTimeOptions[0] || ""
      );
    }
  }, [
    arrivalConfirmTimeOptions,
    arrivalConfirmBounds.suggested,
    arrivalConfirmTime,
  ]);

  const goBack = () => {
    if (
      order &&
      String(order?.arrivalTime || "").trim() === ""
    ) {
      showTgAlert(
        t(
          "Пока не укажете время прибытия, заказ не уйдёт менеджеру.",
          "Dopóki nie podasz godziny przybycia, zamówienie nie trafi do menedżera."
        )
      );
    }
    navigate(appPath("/orders"), { replace: true });
  };

  const submitPickupArrivalConfirm = async () => {
    if (!order?._id || arrivalConfirmSubmitting) return;
    let nextTime = String(arrivalConfirmTime || "").trim();
    if (!nextTime) {
      haptic.heavy();
      showTgAlert(t("Укажите время прибытия", "Podaj godzinę przybycia"));
      return;
    }

    const minAllowed = timeToMinutes(arrivalConfirmBounds.min);
    const maxAllowed = timeToMinutes(arrivalConfirmBounds.max);
    if (timeToMinutes(nextTime) < minAllowed) {
      nextTime = arrivalConfirmBounds.suggested || arrivalConfirmBounds.min;
      setArrivalConfirmTime(nextTime);
      showTgAlert(
        t(
          `До выбранного времени меньше 10 минут. Ближайшее: ${nextTime}`,
          `Do wybranej godziny zostało mniej niż 10 minut. Najbliższa: ${nextTime}`
        )
      );
    }
    if (timeToMinutes(nextTime) > maxAllowed) {
      haptic.heavy();
      showTgAlert(
        t(
          `Выберите время не позже ${arrivalConfirmBounds.max}`,
          `Wybierz godzinę nie później niż ${arrivalConfirmBounds.max}`
        )
      );
      return;
    }

    try {
      setArrivalConfirmSubmitting(true);
      const r = await fetch(
        `${API_URL}/orders/${order._id}/confirm-pickup-arrival`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
          },
          body: JSON.stringify({ arrivalTime: nextTime }),
        }
      );
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data?.ok === false) {
        const code = String(data?.error || "");
        if (isOrderClosedApiError(code)) {
          setOrderClosedDialog({
            kind: orderClosedKindFromError(code),
            orderNo: String(order?.orderNo || "").trim(),
          });
          return;
        }
        if (data?.suggestedArrivalTime || data?.minArrivalTime) {
          const suggested = String(
            data.suggestedArrivalTime || data.minArrivalTime || ""
          );
          if (suggested) setArrivalConfirmTime(suggested);
        }
        throw new Error(
          data?.error ||
            t("Не удалось подтвердить время", "Nie udało się potwierdzić godziny")
        );
      }
      const updatedOrder = data?.order || {
        ...order,
        arrivalTime: nextTime,
      };
      if (updatedOrder) setOrder(updatedOrder);
      haptic.light();
      navigate(checkoutThanksPath(updatedOrder._id || order._id), {
        replace: true,
        state: { seedOrder: updatedOrder },
      });
    } catch (e) {
      console.error("confirm-pickup-arrival error", e);
      const msg = String(e?.message || "");
      if (!isOrderClosedApiError(msg)) {
        showTgAlert(
          msg ||
            t(
              "Не удалось подтвердить время",
              "Nie udało się potwierdzić godziny"
            )
        );
      }
    } finally {
      setArrivalConfirmSubmitting(false);
    }
  };

  if (loading) {
    return (
      <CheckoutPageShell
        title={t("Время прибытия", "Godzina przybycia")}
        onBack={goBack}
        footer={false}
      >
        <div className="checkoutPageLoading">
          {t("Загрузка…", "Ładowanie…")}
        </div>
      </CheckoutPageShell>
    );
  }

  if (!order || error) {
    return (
      <CheckoutPageShell
        title={t("Время прибытия", "Godzina przybycia")}
        onBack={goBack}
        footer={false}
      >
        <div className="checkoutPageError">
          <p>{t("Заказ не найден", "Nie znaleziono zamówienia")}</p>
          <button
            type="button"
            className="checkoutPageErrorBtn"
            onClick={() => navigate(appPath("/orders"), { replace: true })}
          >
            {t("К заказам", "Do zamówień")}
          </button>
        </div>
      </CheckoutPageShell>
    );
  }

  return (
    <CheckoutPageShell
      title={t("Время прибытия", "Godzina przybycia")}
      onBack={goBack}
      footer={false}
    >
      <div className="checkoutContent checkoutContentStack arrivalCheckoutStack">
        <div className="nyCheckoutHero arrivalHeroCard">
          <div className="nyCheckoutHeroCopy">
            <div className="nyCheckoutHeroTitle">
              {t(
                "УКАЖИТЕ УДОБНОЕ ВРЕМЯ ПРИБЫТИЯ",
                "PODAJ WYGODNĄ GODZINĘ PRZYBYCIA"
              )}
            </div>
            <div className="nyCheckoutHeroSub">
              {t(
                "Прокрутите часы и минуты — заказ уйдёт менеджеру только после подтверждения.",
                "Przewiń godziny i minuty — zamówienie trafi do menedżera dopiero po potwierdzeniu."
              )}
            </div>
          </div>
          <img src={duckArrivalHero} className="nyCheckoutHeroDuck" alt="" />
        </div>

        <div className="arrivalMinHint" role="note">
          <span className="arrivalMinHintIcon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="9" stroke="#7eb6ff" strokeWidth="1.8" />
              <path
                d="M12 7.5V12l3 2"
                stroke="#7eb6ff"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <p>
            {t(
              "Можно выбрать любое время, но не ранее чем",
              "Można wybrać dowolną godzinę, ale nie wcześniej niż"
            )}{" "}
            <strong>{t("через 10 минут", "za 10 minut")}</strong>{" "}
            {t("от текущего момента.", "od bieżącej chwili.")}
          </p>
        </div>

        {arrivalConfirmTimeOptions.length > 0 ? (
          <ArrivalTimeWheels
            value={arrivalConfirmTime}
            options={arrivalConfirmTimeOptions}
            onChange={setArrivalConfirmTime}
            hourLabel={t("Часы", "Godziny")}
            minuteLabel={t("Минуты", "Minuty")}
          />
        ) : (
          <p className="arrivalTimeSlotEmpty">
            {t(
              "Сейчас нет доступного времени до закрытия точки",
              "Teraz nie ma dostępnych godzin do zamknięcia punktu"
            )}
          </p>
        )}

        <div className="arrivalSelectedRow deliveryTimeSelectedRow">
          <span>{t("Время на точке:", "Godzina na punkcie:")}</span>
          <span className="deliveryTimeSelectedPill">
            {arrivalConfirmTime || "--:--"}
          </span>
        </div>

        <div className="checkoutCtaDock">
          <button
            type="button"
            className="checkoutFlowCta arrivalConfirmSubmit nyCheckoutPrimaryBtn"
            disabled={
              arrivalConfirmSubmitting ||
              !arrivalConfirmTime ||
              !arrivalConfirmTimeOptions.length
            }
            onClick={() => {
              haptic.medium();
              submitPickupArrivalConfirm();
            }}
          >
            {arrivalConfirmSubmitting
              ? t("Отправка…", "Wysyłanie…")
              : t("ПОДТВЕРДИТЬ ВРЕМЯ →", "POTWIERDŹ GODZINĘ →")}
          </button>
        </div>
      </div>

      {orderClosedDialog ? (
        <OrderClosedModal
          open
          kind={orderClosedDialog.kind}
          orderNo={orderClosedDialog.orderNo}
          onClose={() => {
            setOrderClosedDialog(null);
            navigate(appPath("/orders"), { replace: true });
          }}
        />
      ) : null}
    </CheckoutPageShell>
  );
}
