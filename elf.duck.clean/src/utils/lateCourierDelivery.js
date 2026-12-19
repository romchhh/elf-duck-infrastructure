/** Поздняя курьерская доставка: Alert с 20:00 до конца приёма заказов в 22:00 (Варшава). */

export const LATE_COURIER_DELIVERY_ALERT_FROM_MINUTES = 20 * 60;
export const LATE_COURIER_DELIVERY_ALERT_UNTIL_MINUTES = 22 * 60;

export const DELIVERY_MANAGER_TELEGRAM_URL = "https://t.me/elfduck_dostawa";

export function isLateCourierDeliveryAlertDue(nowMinutes) {
  const minutes = Number(nowMinutes);
  if (!Number.isFinite(minutes)) return false;
  return (
    minutes >= LATE_COURIER_DELIVERY_ALERT_FROM_MINUTES &&
    minutes < LATE_COURIER_DELIVERY_ALERT_UNTIL_MINUTES
  );
}

export function openDeliveryManagerChat() {
  const url = DELIVERY_MANAGER_TELEGRAM_URL;
  const tg = typeof window !== "undefined" ? window?.Telegram?.WebApp : null;

  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
    return;
  }

  if (tg?.openLink) {
    tg.openLink(url);
    return;
  }

  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
