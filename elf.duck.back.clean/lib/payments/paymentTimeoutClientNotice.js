import User from "../../models/User.js";
import {
  appendTelegramTextQuery,
  buildPaymentTimeoutAnnulledClientMessage,
  buildPaymentTimeoutManagerPrefill,
  contactManagerButtonText,
  getClientAppLanguage,
} from "../telegram/clientOrderMessages.js";
import {
  getGroupOperationsBot,
  sendViaUserShopBot,
} from "../telegram/clientBotDelivery.js";
import { getOrderManagerTelegramUrl } from "../server/helpers/chunk03.js";
import { resolveOrderNotificationPoint } from "../server/helpers/chunk07.js";

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function pointDisplayName(order, point) {
  const fromPoint = String(point?.title || point?.address || "").trim();
  if (fromPoint) return fromPoint;
  const fromOrder = String(
    order?.pickupPointTitle || order?.pickupPointAddress || ""
  ).trim();
  if (fromOrder) return fromOrder;
  const method = String(order?.deliveryMethod || "").trim().toLowerCase();
  if (String(order?.deliveryType || "") === "delivery") {
    return method === "inpost" ? "InPost" : "Доставка";
  }
  return "—";
}

/**
 * Після автоскасування через 10 хв: лист клієнту (навіть без username / перше замовлення)
 * і картка в чат точки з номером замовлення.
 */
export async function notifyPaymentTimeoutAnnulled(order) {
  const telegramId = String(order?.userTelegramId || "").trim();
  if (!telegramId || telegramId.startsWith("guest_")) {
    return { ok: false, reason: "NO_TELEGRAM" };
  }

  const point = await resolveOrderNotificationPoint(order).catch(() => null);
  const pointName = pointDisplayName(order, point);
  const orderNo = String(order?.orderNo || "—").trim();
  const lang = await getClientAppLanguage(telegramId);

  const prefill = buildPaymentTimeoutManagerPrefill({ lang, orderNo });
  let managerUrl = appendTelegramTextQuery(
    await getOrderManagerTelegramUrl(order).catch(() => ""),
    prefill
  );
  if (!managerUrl) {
    const adminId = String(
      (Array.isArray(point?.allowedAdminTelegramIds)
        ? point.allowedAdminTelegramIds
        : []
      ).find((id) => String(id || "").trim()) || ""
    ).trim();
    if (/^\d+$/.test(adminId)) {
      managerUrl = `tg://user?id=${encodeURIComponent(adminId)}`;
    }
  }

  const text = buildPaymentTimeoutAnnulledClientMessage({
    lang,
    orderNo,
    pointName,
  });

  const replyMarkup = managerUrl
    ? {
        inline_keyboard: [
          [
            {
              text: contactManagerButtonText(lang),
              url: managerUrl,
            },
          ],
        ],
      }
    : undefined;

  try {
    await sendViaUserShopBot(
      telegramId,
      (clientBot) =>
        clientBot.telegram.sendMessage(telegramId, text, {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      { preferredBotIndex: Number(order?.shopBotIndex) }
    );
  } catch (error) {
    console.error("notifyPaymentTimeoutAnnulled client send error:", error);
  }

  const chatId = String(
    order?.payment?.managerMessageChatId || point?.notificationChatId || ""
  ).trim();
  const groupBot = getGroupOperationsBot();
  if (chatId && groupBot) {
    let clientLabel = telegramId;
    try {
      const user = await User.findOne({ telegramId })
        .select({ username: 1, firstName: 1, lastName: 1 })
        .lean();
      const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
      const nick = String(user?.username || "").trim();
      clientLabel = [name, nick ? `@${nick.replace(/^@/, "")}` : "", `id ${telegramId}`]
        .filter(Boolean)
        .join(" · ");
    } catch {
      clientLabel = `id ${telegramId}`;
    }

    const managerText = [
      `⏱ <b>Заказ #${escapeHtml(orderNo)} отменён автоматически</b>`,
      `Истекли 10 минут на оплату.`,
      ``,
      `Точка: ${escapeHtml(pointName)}`,
      `Клиент: ${escapeHtml(clientLabel)}`,
      ``,
      `Если клиент уже оплатил — не просите повторную оплату, проверьте платёж.`,
    ].join("\n");

    try {
      await groupBot.telegram.sendMessage(chatId, managerText, {
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "Написать клиенту",
                url: `tg://user?id=${encodeURIComponent(telegramId)}`,
              },
            ],
          ],
        },
      });
    } catch (error) {
      console.error("notifyPaymentTimeoutAnnulled manager chat error:", error);
    }
  }

  return { ok: true };
}
