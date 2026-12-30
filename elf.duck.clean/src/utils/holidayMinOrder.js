import { getWarsawDateKey } from "./pickupSchedule.js";

export const HOLIDAY_MIN_ORDER_DAY = "2026-12-31";
export const HOLIDAY_MIN_ORDER_TOTAL_ZL = 80;

export function isHolidayMinOrderActive(date = new Date()) {
  return getWarsawDateKey(date) === HOLIDAY_MIN_ORDER_DAY;
}

export function holidayMinOrderShortfallZl(itemsTotalZl, date = new Date()) {
  if (!isHolidayMinOrderActive(date)) return 0;
  const total = Number(itemsTotalZl || 0);
  if (!Number.isFinite(total)) return HOLIDAY_MIN_ORDER_TOTAL_ZL;
  return Math.max(0, Number((HOLIDAY_MIN_ORDER_TOTAL_ZL - total).toFixed(2)));
}
