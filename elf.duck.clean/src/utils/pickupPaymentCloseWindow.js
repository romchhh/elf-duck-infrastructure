import { showAppNotice } from "./appNotice.js";
import {
  getScheduleForDateKey,
  getWarsawDateKey,
  getWarsawNowSeconds,
  isPickupScheduleDayOff,
  timeToMinutes,
} from "./pickupSchedule.js";

export const PICKUP_PAYMENT_BLOCK_SECONDS = 5 * 60;
export const PICKUP_PAYMENT_WARN_SECONDS = 10 * 60;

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

export function isPickupCheckoutOrder(order) {
  const deliveryType = String(
    order?.checkoutDeliveryType || order?.deliveryType || ""
  )
    .trim()
    .toLowerCase();
  const methodLabel = String(order?.methodLabel || "")
    .trim()
    .toLowerCase();
  return (
    deliveryType === "pickup" ||
    methodLabel.includes("самовывоз") ||
    methodLabel.includes("odbiór") ||
    methodLabel.includes("odbior")
  );
}

export function isTestPickupPoint(point) {
  if (point?.isTestPoint === true) return true;
  return normalizePointKey(point?.key) === "elfduck-test";
}

export function resolvePickupManagerUrl(point, order) {
  const key = normalizePointKey(
    point?.key || order?.pickupPointKey || order?.pickupPoint?.key || ""
  );
  return MANAGER_LINKS[key] || "";
}

function getTodayCloseSeconds(point, now = new Date()) {
  const schedule = getScheduleForDateKey(point, getWarsawDateKey(now));
  if (!schedule || isPickupScheduleDayOff(schedule)) return null;

  const periods =
    (Array.isArray(schedule?.periods) && schedule.periods) ||
    (Array.isArray(schedule?.timePeriods) && schedule.timePeriods) ||
    [];
  const lastTo = String(
    periods[periods.length - 1]?.openTo ||
      periods[periods.length - 1]?.to ||
      schedule?.openTo ||
      schedule?.to ||
      ""
  ).trim();
  if (!lastTo) return null;
  return timeToMinutes(lastTo) * 60;
}

export function formatCloseCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mm = String(Math.floor(safe / 60)).padStart(2, "0");
  const ss = String(safe % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

/**
 * Pickup payment window vs today's close.
 * mode: skip | ok | warn | block | closed
 */
export function getPickupPaymentCloseWindow(point, now = new Date()) {
  if (!point || isTestPickupPoint(point)) {
    return {
      mode: "skip",
      secondsUntilClose: null,
      closeLabel: "",
    };
  }

  const closeSeconds = getTodayCloseSeconds(point, now);
  if (closeSeconds == null) {
    return {
      mode: "skip",
      secondsUntilClose: null,
      closeLabel: "",
    };
  }

  const nowSeconds = getWarsawNowSeconds(now);
  const secondsUntilClose = closeSeconds - nowSeconds;
  const closeLabel = `${String(Math.floor(closeSeconds / 3600)).padStart(2, "0")}:${String(
    Math.floor((closeSeconds % 3600) / 60)
  ).padStart(2, "0")}`;

  if (secondsUntilClose <= 0) {
    return { mode: "closed", secondsUntilClose, closeLabel };
  }
  if (secondsUntilClose <= PICKUP_PAYMENT_BLOCK_SECONDS) {
    return { mode: "block", secondsUntilClose, closeLabel };
  }
  if (secondsUntilClose <= PICKUP_PAYMENT_WARN_SECONDS) {
    return { mode: "warn", secondsUntilClose, closeLabel };
  }
  return { mode: "ok", secondsUntilClose, closeLabel };
}

export function showPickupPaymentBlockedNotice({ point, order, t }) {
  const windowState = getPickupPaymentCloseWindow(point);
  const closeLabel = windowState.closeLabel || "—";
  const managerUrl = resolvePickupManagerUrl(point, order);
  const place =
    point?.address || point?.title || t("точка самовывоза", "punkt odbioru");

  showAppNotice({
    tone: "warning",
    title: t("Точка скоро закрывается", "Punkt wkrótce się zamyka"),
    message: t(
      `До закрытия «${place}» осталось меньше 5 минут (до ${closeLabel}). Оплату сейчас открыть нельзя.\n\nНапишите менеджеру точки — он подскажет, как завершить заказ.`,
      `Do zamknięcia „${place}” zostało mniej niż 5 minut (do ${closeLabel}). Płatności teraz nie otworzymy.\n\nNapisz do menedżera punktu — podpowie, jak dokończyć zamówienie.`
    ),
    okLabel: t("Понятно", "Rozumiem"),
    actionLabel: managerUrl
      ? t("Связаться с менеджером", "Napisz do menedżera")
      : "",
    actionUrl: managerUrl,
  });
}

export function showPickupPaymentWarnNotice({ point, t, secondsUntilClose }) {
  const closeLabel = getPickupPaymentCloseWindow(point).closeLabel || "—";
  const left = formatCloseCountdown(secondsUntilClose);
  const place =
    point?.address || point?.title || t("точка самовывоза", "punkt odbioru");

  showAppNotice({
    tone: "warning",
    title: t("Точка скоро закрывается", "Punkt wkrótce się zamyka"),
    message: t(
      `До закрытия «${place}» осталось около ${left} (до ${closeLabel}). Успейте выбрать оплату и подтвердить время прибытия до закрытия.`,
      `Do zamknięcia „${place}” zostało około ${left} (do ${closeLabel}). Zdąż wybrać płatność i potwierdzić godzinę przybycia przed zamknięciem.`
    ),
  });
}

/** false = do not open payment page. */
export function guardPickupPaymentNavigation({ order, point, t }) {
  if (!isPickupCheckoutOrder(order)) return true;
  if (!point) return true;

  const windowState = getPickupPaymentCloseWindow(point);
  if (windowState.mode === "block" || windowState.mode === "closed") {
    showPickupPaymentBlockedNotice({ point, order, t });
    return false;
  }
  return true;
}
