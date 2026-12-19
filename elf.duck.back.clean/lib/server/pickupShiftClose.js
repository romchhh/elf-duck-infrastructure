/**
 * Самовывоз / курʼєр:
 *  - за ~10 хв до кінця зміни — нагадування закрити відкриті чеки / відмітити доставки;
 *  - «СТАТИСТИКА ДНЯ» йде в час закриття (:00) через daily stats cron.
 *  - якщо всі чеки закриті раніше (менеджер) — рання відправка лишається.
 */
import Order from "../../models/Order.js";
import PickupPoint from "../../models/PickupPoint.js";
import { bot } from "./botRegistry.js";
import {
  claimDailyStatsDispatch,
  isDailyStatsDispatchBlocking,
  isDailyStatsDispatchRecorded,
  releaseDailyStatsDispatch,
} from "./dailyStatsDedupe.js";
import { addDays, getWarsawParts, warsawLocalToUtc } from "../crm/datetime.js";
import {
  buildStatsOrdersMongoFilter,
  orderBelongsToStatsDay,
  STATS_ORDERS_LOOKBACK_MS,
  STATS_ORDER_LIST_PROJECTION,
} from "./helpers/orderStatsDay.js";
import {
  getOrderPointMatch,
  getPointStatsSendTime,
  getScheduleEndHHMM,
  getWarsawDayKey,
  getWarsawTimeMinutes,
  parseWarsawTimeToMinutes,
} from "./helpers/chunk08.js";

const DONE_STATUSES = new Set(["completed", "done"]);
const SKIP_SHIFT_STATUSES = new Set(["canceled", "annulled"]);
const OPEN_SHIFT_STATUSES = new Set(["processing", "assembled"]);
const SUBMITTED_PAYMENT_STATUSES = new Set(["checking", "awaiting", "paid"]);

/** За скільки хвилин до кінця зміни слати «Завершение смены» (5–10 хв). */
const SHIFT_CLOSE_REMINDER_LEAD_MINUTES = Math.min(
  30,
  Math.max(
    5,
    Number(process.env.SHIFT_CLOSE_REMINDER_LEAD_MINUTES || 10)
  )
);
/** Якщо джоб спізнився — ще кілька хвилин після «вікна до закриття». */
const SHIFT_CLOSE_REMINDER_CATCHUP_MINUTES = 5;

function normalizePointKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");
}

function getWarsawCalendarDayBounds(dateLike = new Date()) {
  const parts = getWarsawParts(dateLike);
  const start = warsawLocalToUtc({
    year: parts.year,
    month: parts.month,
    day: parts.day,
  });
  const end = addDays(start, 1);
  const dayKey = getWarsawDayKey(dateLike);
  return { start, end, dayKey };
}

/** Кінець зміни на точці (графік «до»), не час відправки статистики. */
export function getPointShiftEndTime(point, dateLike = new Date()) {
  const todayKey = getWarsawDayKey(dateLike);
  const rawSchedule =
    point?.scheduleByDate?.[todayKey] ||
    point?.scheduleByDate?.get?.(todayKey) ||
    null;

  if (rawSchedule?.isOpen === false) {
    return null;
  }

  return getScheduleEndHHMM(rawSchedule) || "20:00";
}

function managerMessageIdOf(order) {
  const raw = String(
    order?.payment?.managerMessageId || order?.managerMessageId || ""
  ).trim();
  const id = Number(raw);
  return Number.isFinite(id) && id > 0 ? id : 0;
}

/**
 * Чек зміни — лише те, що менеджер бачить у групі.
 * Голий status=created без оплати і без повідомлення в чат не рахується:
 * клієнт відкрив оформлення і не дійшов до точки.
 */
export function isPickupShiftOrder(order) {
  const status = String(order?.status || "").trim().toLowerCase();
  if (!status || SKIP_SHIFT_STATUSES.has(status)) return false;
  if (DONE_STATUSES.has(status) || OPEN_SHIFT_STATUSES.has(status)) return true;
  if (managerMessageIdOf(order) > 0) return true;

  const paymentStatus = String(order?.payment?.status || "").trim().toLowerCase();
  return SUBMITTED_PAYMENT_STATUSES.has(paymentStatus);
}

/** Курʼєрські замовлення дня, які мають потрапити в звіт після «Доставлен». */
export function isCourierShiftOrder(order) {
  const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
  const deliveryMethod = String(order?.deliveryMethod || "").trim().toLowerCase();
  if (deliveryType !== "delivery" || deliveryMethod !== "courier") return false;

  const status = String(order?.status || "").trim().toLowerCase();
  if (!status || SKIP_SHIFT_STATUSES.has(status)) return false;
  if (DONE_STATUSES.has(status) || OPEN_SHIFT_STATUSES.has(status)) return true;
  if (status === "shipped") return true;
  if (managerMessageIdOf(order) > 0) return true;

  const paymentStatus = String(order?.payment?.status || "").trim().toLowerCase();
  return SUBMITTED_PAYMENT_STATUSES.has(paymentStatus);
}

export async function countPickupShiftOrders(point, dayKey, dateLike = new Date()) {
  const bounds =
    dayKey === getWarsawDayKey(dateLike)
      ? getWarsawCalendarDayBounds(dateLike)
      : (() => {
          const [y, m, d] = dayKey.split("-").map(Number);
          const start = warsawLocalToUtc({ year: y, month: m, day: d });
          return { start, end: addDays(start, 1), dayKey };
        })();

  const orders = await Order.find(
    {
      deliveryType: "pickup",
      pickupPointId: point._id,
      createdAt: { $gte: bounds.start, $lt: bounds.end },
      status: { $nin: Array.from(SKIP_SHIFT_STATUSES) },
    },
    {
      status: 1,
      managerMessageId: 1,
      "payment.status": 1,
      "payment.managerMessageId": 1,
    }
  ).lean();

  const counted = orders.filter(isPickupShiftOrder);
  const total = counted.length;
  const done = counted.filter((o) =>
    DONE_STATUSES.has(String(o?.status || "").trim().toLowerCase())
  ).length;

  return {
    total,
    done,
    pending: Math.max(0, total - done),
    skipped: orders.length - counted.length,
    dayKey: bounds.dayKey,
  };
}

export async function countCourierShiftOrders(point, dayKey, dateLike = new Date()) {
  const bounds =
    dayKey === getWarsawDayKey(dateLike)
      ? getWarsawCalendarDayBounds(dateLike)
      : (() => {
          const [y, m, d] = dayKey.split("-").map(Number);
          const start = warsawLocalToUtc({ year: y, month: m, day: d });
          return { start, end: addDays(start, 1), dayKey };
        })();

  const orders = await Order.find(
    {
      deliveryType: "delivery",
      deliveryMethod: "courier",
      createdAt: { $gte: bounds.start, $lt: bounds.end },
      status: { $nin: Array.from(SKIP_SHIFT_STATUSES) },
    },
    {
      status: 1,
      deliveryType: 1,
      deliveryMethod: 1,
      managerMessageId: 1,
      "payment.status": 1,
      "payment.managerMessageId": 1,
    }
  ).lean();

  const counted = orders.filter(isCourierShiftOrder);
  const total = counted.length;
  const done = counted.filter((o) =>
    DONE_STATUSES.has(String(o?.status || "").trim().toLowerCase())
  ).length;

  return {
    total,
    done,
    pending: Math.max(0, total - done),
    skipped: orders.length - counted.length,
    dayKey: bounds.dayKey,
  };
}

async function loadStatsDayOrders(point, dayKey) {
  const anchor = new Date(`${dayKey}T12:00:00.000Z`);
  const ordersSince = new Date(anchor.getTime() - STATS_ORDERS_LOOKBACK_MS);

  const orders = await Order.find(
    buildStatsOrdersMongoFilter(getOrderPointMatch(point), ordersSince),
    STATS_ORDER_LIST_PROJECTION
  ).lean();

  return orders.filter((order) => orderBelongsToStatsDay(order, dayKey));
}

export async function trySendDailyStatsForPointEarly(point, dayKey, { reason = "" } = {}) {
  const pointKey = normalizePointKey(point?.key);
  const telegramDedupeKey = `${String(point?._id || "")}:${dayKey}`;
  const sheetsDedupeKey = `${String(point?._id || "")}:${dayKey}:google_sheets`;

  const sendMinutes = parseWarsawTimeToMinutes(
    getPointStatsSendTime(point) || ""
  );
  const midnightClose = sendMinutes === 0;

  if (
    await isDailyStatsDispatchBlocking(telegramDedupeKey, {
      dayKey,
      midnightClose,
    })
  ) {
    return { ok: true, skipped: true, reason: "TELEGRAM_ALREADY_SENT" };
  }

  const dayOrders = await loadStatsDayOrders(point, dayKey);

  const { sendDailyPointStats, sendDailyPointStatsToGoogleSheet } = await import(
    "./helpers/chunk10.js"
  );

  const claimedTelegram = await claimDailyStatsDispatch(telegramDedupeKey, {
    kind: "telegram_early",
    dayKey,
    pointKey,
  });

  let telegramResult = { ok: true, skipped: true };
  if (claimedTelegram) {
    telegramResult = await sendDailyPointStats(point, dayOrders, dayKey, {
      productBasePriceMap: new Map(),
      referredFirstOrderUsers: new Set(),
      userDisplayMap: new Map(),
    });

    if (!telegramResult?.ok) {
      await releaseDailyStatsDispatch(telegramDedupeKey);
    }
  }

  const sharedSkip = new Set(["wola", "delivery-2"]);
  let sheetsResult = { ok: true, skipped: true };

  if (
    !sharedSkip.has(pointKey) &&
    !(await isDailyStatsDispatchBlocking(sheetsDedupeKey, {
      dayKey,
      midnightClose,
    }))
  ) {
    const claimedSheets = await claimDailyStatsDispatch(sheetsDedupeKey, {
      kind: "google_sheets_early",
      dayKey,
      pointKey,
    });

    if (claimedSheets) {
      sheetsResult = await sendDailyPointStatsToGoogleSheet(point, dayOrders, dayKey);
      if (!sheetsResult?.ok) {
        await releaseDailyStatsDispatch(sheetsDedupeKey);
      }
    }
  }

  return {
    ok: Boolean(telegramResult?.ok !== false),
    telegramResult,
    sheetsResult,
    dayOrders: dayOrders.length,
    reason,
  };
}

export async function onPickupOrderCompletedByManager(order) {
  if (String(order?.deliveryType || "").trim().toLowerCase() !== "pickup") {
    return { ok: false, reason: "NOT_PICKUP" };
  }

  const point = order?.pickupPointId
    ? await PickupPoint.findById(order.pickupPointId).lean()
    : null;

  if (!point) {
    return { ok: false, reason: "NO_POINT" };
  }

  const { total, done, dayKey } = await countPickupShiftOrders(point);
  if (total === 0 || done < total) {
    return { ok: true, skipped: true, total, done };
  }

  const sendTime = getPointStatsSendTime(point);
  const sendMinutes = parseWarsawTimeToMinutes(sendTime || "");
  const nowMinutes = getWarsawTimeMinutes(new Date());
  if (sendMinutes != null && nowMinutes < sendMinutes) {
    return {
      ok: true,
      skipped: true,
      reason: "BEFORE_STATS_CLOCK",
      total,
      done,
      sendTime,
    };
  }

  return await trySendDailyStatsForPointEarly(point, dayKey, {
    reason: "all_shift_orders_completed",
  });
}

function previousWarsawDayKey(now = new Date()) {
  const { start } = getWarsawCalendarDayBounds(now);
  return getWarsawDayKey(new Date(start.getTime() - 60 * 1000));
}

/**
 * «СТАТИСТИКА ДНЯ» в Telegram рівно з часу закриття і далі до кінця доби (доганяє пропуск).
 * Окремо від Google Sheets, щоб важкий sync не блокував групу.
 * Якщо вчорашній звіт не пішов — доганяє його наступного дня.
 */
export async function processDueTelegramDailyStats(now = new Date()) {
  const todayKey = getWarsawDayKey(now);
  const yesterdayKey = previousWarsawDayKey(now);
  const nowMinutes = getWarsawTimeMinutes(now);

  const points = await PickupPoint.find(
    {
      $or: [
        { statsChatId: { $exists: true, $ne: "" } },
        { notificationChatId: { $exists: true, $ne: "" } },
      ],
    },
    {
      key: 1,
      title: 1,
      address: 1,
      notificationChatId: 1,
      statsChatId: 1,
      statsSendTime: 1,
      scheduleByDate: 1,
      workEnd: 1,
      closeTime: 1,
      workingHours: 1,
      schedule: 1,
    }
  ).lean();

  const due = [];

  for (const point of points) {
    const todaySend = getPointStatsSendTime(point, now);
    const todaySendMinutes = parseWarsawTimeToMinutes(todaySend || "");
    // 00:00 = звіт за день іде вже наступної доби (як учорашній catchup),
    // інакше «сьогодні» було б due всю добу з півночі.
    if (
      todaySend &&
      todaySendMinutes != null &&
      todaySendMinutes > 0 &&
      nowMinutes >= todaySendMinutes
    ) {
      due.push({ point, dayKey: todayKey, sendTime: todaySend });
    }

    const yesterdayNoon = new Date(
      getWarsawCalendarDayBounds(now).start.getTime() - 12 * 60 * 60 * 1000
    );
    const yesterdaySend = getPointStatsSendTime(point, yesterdayNoon);
    if (yesterdaySend) {
      due.push({
        point,
        dayKey: yesterdayKey,
        sendTime: yesterdaySend,
        catchup: true,
      });
    }
  }

  for (const item of due) {
    const pointKey = normalizePointKey(item.point?.key);
    const telegramDedupeKey = `${String(item.point?._id || "")}:${item.dayKey}`;
    try {
      const sendMinutes = parseWarsawTimeToMinutes(item.sendTime || "");
      if (
        await isDailyStatsDispatchBlocking(telegramDedupeKey, {
          dayKey: item.dayKey,
          midnightClose: sendMinutes === 0,
        })
      ) {
        continue;
      }

      console.log("[DAILY STATS][TELEGRAM DUE]", {
        pointKey,
        dayKey: item.dayKey,
        sendTime: item.sendTime,
        catchup: Boolean(item.catchup),
        warsawNow: nowMinutes,
      });

      const result = await trySendDailyStatsForPointEarly(item.point, item.dayKey, {
        reason: item.catchup ? "catchup_previous_day" : "shift_clock",
      });

      if (!result?.ok) {
        console.error("[DAILY STATS][TELEGRAM NOT SENT]", {
          pointKey,
          dayKey: item.dayKey,
          reason: result?.reason || result?.telegramResult?.reason || result,
        });
      }
    } catch (error) {
      console.error("[DAILY STATS][TELEGRAM DUE ERROR]", {
        pointKey,
        dayKey: item.dayKey,
        message: error?.message || error,
      });
    }
  }
}

async function sendShiftCloseReminder(
  point,
  { total, done, shiftEnd, kind = "pickup" }
) {
  const chatId = String(point?.notificationChatId || "").trim();
  if (!chatId || !bot?.telegram) {
    return { ok: false, reason: "NO_CHAT" };
  }

  const title = String(point?.title || point?.address || point?.key || "Точка").trim();
  const closeLabel = String(shiftEnd || "").trim();
  const isCourier = kind === "courier";

  const text = [
    isCourier
      ? `📋 <b>Завершение смены — доставка</b>`
      : `📋 <b>Завершение смены — ${title}</b>`,
    closeLabel
      ? isCourier
        ? `Закрытие отчёта: <b>${closeLabel}</b>`
        : `Закрытие точки: <b>${closeLabel}</b>`
      : ``,
    ``,
    `<b>${done}/${total}</b> заказов завершены.`,
    isCourier
      ? `Отметьте все доставки кнопкой «Заказ доставлен», иначе последний заказ не попадёт в отчёт.`
      : `Для полного завершения дня закройте все завязки.`,
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  await bot.telegram.sendMessage(chatId, text, {
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });

  return { ok: true };
}

export async function processPickupShiftCloseReminders(now = new Date()) {
  const dayKey = getWarsawDayKey(now);
  const nowMinutes = getWarsawTimeMinutes(now);

  const points = await PickupPoint.find(
    {
      isActive: { $ne: false },
      notificationChatId: { $exists: true, $ne: "" },
    },
    {
      key: 1,
      title: 1,
      address: 1,
      notificationChatId: 1,
      statsChatId: 1,
      statsSendTime: 1,
      scheduleByDate: 1,
      workEnd: 1,
      closeTime: 1,
      workingHours: 1,
      schedule: 1,
    }
  ).lean();

  for (const point of points) {
    const pointKey = normalizePointKey(point?.key);
    // InPost: без нагадування «закрити чеки» (звіт по shipped).
    if (pointKey === "delivery-2") {
      continue;
    }

    const isCourierPoint = pointKey === "delivery";
    const shiftEnd = isCourierPoint
      ? getPointStatsSendTime(point, now)
      : getPointShiftEndTime(point, now);
    if (!shiftEnd) continue;

    const endMinutes = parseWarsawTimeToMinutes(shiftEnd);
    if (endMinutes === null) continue;

    // 00:00 = кінець доби: нагадування 23:50–00:00 і догін 00:00–00:05.
    const closesAtMidnight = endMinutes === 0;
    let inReminderWindow = false;
    let reminderDayKey = dayKey;
    if (closesAtMidnight) {
      const preCloseStart = 24 * 60 - SHIFT_CLOSE_REMINDER_LEAD_MINUTES;
      if (nowMinutes >= preCloseStart) {
        inReminderWindow = true;
        reminderDayKey = dayKey;
      } else if (nowMinutes < SHIFT_CLOSE_REMINDER_CATCHUP_MINUTES) {
        inReminderWindow = true;
        reminderDayKey = previousWarsawDayKey(now);
      }
    } else {
      const windowStart = Math.max(
        0,
        endMinutes - SHIFT_CLOSE_REMINDER_LEAD_MINUTES
      );
      const windowEnd = endMinutes + SHIFT_CLOSE_REMINDER_CATCHUP_MINUTES;
      inReminderWindow = nowMinutes >= windowStart && nowMinutes < windowEnd;
    }
    if (!inReminderWindow) {
      continue;
    }

    const reminderKey = `shift_close_reminder:${String(point._id)}:${reminderDayKey}`;
    if (await isDailyStatsDispatchRecorded(reminderKey)) {
      continue;
    }

    const counts = isCourierPoint
      ? await countCourierShiftOrders(point, reminderDayKey, now)
      : await countPickupShiftOrders(point, reminderDayKey, now);
    if (counts.total === 0 || counts.pending <= 0) {
      continue;
    }

    console.log("[shiftClose] reminder counts", {
      pointKey,
      dayKey: reminderDayKey,
      kind: isCourierPoint ? "courier" : "pickup",
      done: counts.done,
      total: counts.total,
      pending: counts.pending,
      skippedUnsubmitted: counts.skipped,
      shiftEnd,
    });

    const claimed = await claimDailyStatsDispatch(reminderKey, {
      kind: "shift_close_reminder",
      dayKey: reminderDayKey,
      pointKey,
      shiftEnd,
      leadMinutes: SHIFT_CLOSE_REMINDER_LEAD_MINUTES,
    });

    if (!claimed) continue;

    try {
      const minutesBeforeClose = closesAtMidnight
        ? nowMinutes >= 24 * 60 - SHIFT_CLOSE_REMINDER_LEAD_MINUTES
          ? 24 * 60 - nowMinutes
          : 0
        : Math.max(0, endMinutes - nowMinutes);
      await sendShiftCloseReminder(point, {
        ...counts,
        shiftEnd,
        kind: isCourierPoint ? "courier" : "pickup",
        minutesBeforeClose,
      });
    } catch (e) {
      await releaseDailyStatsDispatch(reminderKey);
      console.error("[shiftClose] reminder failed:", pointKey, e?.message || e);
    }
  }
}
