const TZ = "Europe/Warsaw";

/** Участь закривається 25-го після останньої зміни (~22:00 Варшава). */
export const GIVEAWAY_CLOSE_HOUR_WARSAW = 22;

/** Список переможців у боті показуємо 24 години після оголошення. */
export const GIVEAWAY_WINNERS_VISIBLE_MS = 24 * 60 * 60 * 1000;

/** Звіт впливу переможців: 60 днів до і 60 після визначення. */
export const GIVEAWAY_IMPACT_WINDOW_DAYS = 60;

export function getWarsawParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const map = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour || 0),
    minute: Number(map.minute || 0),
    second: Number(map.second || 0),
  };
}

export function monthKeyFromParts({ year, month }) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Ключ місяця розіграшу для поточної дати (Варшава). */
export function getActiveGiveawayMonthKey(date = new Date()) {
  const parts = getWarsawParts(date);
  return monthKeyFromParts(parts);
}

/** Наступний monthKey після заданого. 2026-12 → 2027-01. */
export function nextGiveawayMonthKey(monthKey) {
  const match = String(monthKey || "").trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return "";
  let year = Number(match[1]);
  let month = Number(match[2]) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return monthKeyFromParts({ year, month });
}

/**
 * Попередні N monthKey (YYYY-MM) від заданого.
 * Наприклад, для 2025-11 і count=2 → ["2025-10", "2025-09"].
 */
export function previousGiveawayMonthKeys(monthKey, count = 2) {
  const match = String(monthKey || "").trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return [];
  let year = Number(match[1]);
  let month = Number(match[2]);
  const keys = [];
  for (let i = 0; i < Math.max(0, Number(count) || 0); i += 1) {
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    keys.push(monthKeyFromParts({ year, month }));
  }
  return keys;
}

/**
 * 1–24 повні дні; 25-го — до 22:00 Europe/Warsaw.
 * Після 22:00 25-го участь закрита.
 */
export function isGiveawayParticipationWindow(date = new Date()) {
  const { day, hour } = getWarsawParts(date);
  if (day < 1 || day > 25) return false;
  if (day < 25) return true;
  return hour < GIVEAWAY_CLOSE_HOUR_WARSAW;
}

/** Після закриття участі в цьому місяці (з 25-го 22:00 до кінця місяця). */
export function isGiveawayResultsWindow(date = new Date()) {
  const { day, hour } = getWarsawParts(date);
  if (day > 25) return true;
  if (day === 25 && hour >= GIVEAWAY_CLOSE_HOUR_WARSAW) return true;
  return false;
}

/** Мілісекунди до 1-го числа наступного місяця (00:00 Europe/Warsaw). */
export function msUntilNextGiveawayMonth(date = new Date()) {
  const parts = getWarsawParts(date);
  let nextYear = parts.year;
  let nextMonth = parts.month + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }

  const targetUtc = Date.parse(
    `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+01:00`
  );

  const probe = new Date(targetUtc);
  const probeParts = getWarsawParts(probe);
  if (probeParts.month !== nextMonth || probeParts.day !== 1) {
    return (
      Date.parse(
        `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+02:00`
      ) - date.getTime()
    );
  }

  return targetUtc - date.getTime();
}

export function giveawayWinnersVisibleUntil(drawnAt) {
  const at = drawnAt ? new Date(drawnAt) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  return new Date(at.getTime() + GIVEAWAY_WINNERS_VISIBLE_MS);
}

export function isGiveawayWinnersVisible(monthDoc, date = new Date()) {
  const status = String(monthDoc?.status || "").trim();
  if (!["drawn", "credited", "notified"].includes(status)) return false;
  const until = giveawayWinnersVisibleUntil(monthDoc?.drawnAt);
  if (!until) return true;
  return date.getTime() < until.getTime();
}

/**
 * Фази в боті / мініапі:
 * - active — «Розыгрыш открыт» (1–25 до 22:00)
 * - awaiting_draw — участь закрита, переможців ще немає
 * - results — «Победители розыгрыша» (24 год після drawnAt)
 * - waiting_next — «До начала нового розыгрыша» (таймер до 1-го)
 */
export function resolveGiveawayUiPhase(monthDoc, date = new Date()) {
  const status = String(monthDoc?.status || "open").trim();

  if (status === "drawn" || status === "credited" || status === "notified") {
    if (isGiveawayWinnersVisible(monthDoc, date)) return "results";
    return "waiting_next";
  }

  if (isGiveawayParticipationWindow(date)) {
    return "active";
  }

  return "awaiting_draw";
}
