/** Мінімум замовлення в боті лише 31.12.2026 (Europe/Warsaw). */

export const HOLIDAY_MIN_ORDER_DAY = "2026-12-31";
export const HOLIDAY_MIN_ORDER_TOTAL_ZL = 80;

export function warsawDayKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function isHolidayMinOrderActive(date = new Date()) {
  return warsawDayKey(date) === HOLIDAY_MIN_ORDER_DAY;
}

export function holidayMinOrderViolation(itemsTotalZl, date = new Date()) {
  if (!isHolidayMinOrderActive(date)) return null;
  const total = Number(itemsTotalZl || 0);
  if (Number.isFinite(total) && total >= HOLIDAY_MIN_ORDER_TOTAL_ZL) return null;
  return {
    error: "HOLIDAY_MIN_ORDER_NOT_REACHED",
    field: "holidayMinOrder",
    minOrderZl: HOLIDAY_MIN_ORDER_TOTAL_ZL,
    day: HOLIDAY_MIN_ORDER_DAY,
    message:
      "31.12 заказ можно оформить минимум на 80 zł. Это ограничение действует только в этот день.",
  };
}
