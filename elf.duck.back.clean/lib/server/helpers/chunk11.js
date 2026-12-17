import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config({
  path: path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../../.env"
  ),
});
import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import compression from "compression";
import { Telegraf, Markup } from "telegraf";
import crypto from "crypto";

import User from "../../../models/User.js";
import Category from "../../../models/Category.js";
import Product from "../../../models/Product.js";
import PickupPoint from "../../../models/PickupPoint.js"; 
import Cart from "../../../models/Cart.js";
import Order from "../../../models/Order.js";
import BroadcastCampaign from "../../../models/BroadcastCampaign.js";
import crmRouter from "../../../routes/crm.js";
import {
  formatOrderFlavorCharacteristicLabel,
  formatCartridgeManagerItemTitle,
  isOrderItemCartridge,
} from "../../orderFlavorLabel.js";

function formatManagerCashChangeLines(order, escapeHtmlFn) {
  if (String(order?.payment?.method || "").trim().toLowerCase() !== "cash") {
    return [];
  }
  if (order.payment?.cashChangeType === "need_change" && order.payment?.cashAmount) {
    const amount = escapeHtmlFn(order.payment.cashAmount);
    return [
      "────────",
      `💵 <b>СДАЧА С ${amount} zł</b>`,
      "────────",
      "",
    ];
  }
  if (order.payment?.cashChangeType === "no_change") {
    return [
      "────────",
      `💵 <b>СДАЧА: без сдачи</b>`,
      "────────",
      "",
    ];
  }
  return [];
}

function flavorLineChargeZl(f) {
  const qty = Math.max(0, Number(f?.qty || 0));
  const giftQty = Math.min(qty, Math.max(0, Number(f?.giftQty || 0)));
  const paid = Math.max(0, qty - giftQty);
  return Number((paid * Number(f?.unitPrice || 0)).toFixed(2));
}

function nyOfferManagerTitle(offerKey) {
  if (offerKey === "ny-pod-liquid") return "POD + любая жидкость";
  if (offerKey === "ny-111") return "Акция 1+1=3";
  return "";
}

function formatManagerOrderItemsHtml(orderItems, escapeHtmlFn) {
  const items = Array.isArray(orderItems) ? orderItems : [];
  const blocks = [];
  const seenNyBundles = new Set();

  // Спочатку згруповані NY-офери (як у кошику / thanks).
  for (const it of items) {
    const flavors = Array.isArray(it?.flavors) ? it.flavors : [];
    for (const f of flavors) {
      const offerKey = String(f?.offerKey || "").trim();
      const bundleGroupId = String(f?.bundleGroupId || "").trim();
      if (
        (offerKey !== "ny-pod-liquid" && offerKey !== "ny-111") ||
        !bundleGroupId
      ) {
        continue;
      }
      const bundleId = `${offerKey}@@${bundleGroupId}`;
      if (seenNyBundles.has(bundleId)) continue;
      seenNyBundles.add(bundleId);

      const members = [];
      for (const row of items) {
        const rowFlavors = Array.isArray(row?.flavors) ? row.flavors : [];
        for (const flavor of rowFlavors) {
          if (
            String(flavor?.offerKey || "").trim() !== offerKey ||
            String(flavor?.bundleGroupId || "").trim() !== bundleGroupId
          ) {
            continue;
          }
          members.push({ item: row, flavor });
        }
      }

      const chargeZl = Number(
        members
          .reduce((sum, m) => sum + flavorLineChargeZl(m.flavor), 0)
          .toFixed(2)
      );
      const title = nyOfferManagerTitle(offerKey);
      const lines = members
        .map(({ item, flavor }) => {
          const productTitle =
            [item.productTitle1, item.productTitle2]
              .filter(Boolean)
              .join(" ")
              .trim() ||
            item.productKey ||
            "Товар";
          const flavorLabel = formatOrderFlavorCharacteristicLabel(
            item,
            flavor
          );
          const giftQty = Math.min(
            Math.max(0, Number(flavor.qty || 0)),
            Math.max(0, Number(flavor.giftQty || 0))
          );
          const giftText =
            giftQty > 0 || Boolean(flavor.nyGift)
              ? ` • подарок${giftQty > 1 ? ` ×${giftQty}` : ""}`
              : "";
          return `• ${escapeHtmlFn(productTitle)} / ${escapeHtmlFn(
            flavorLabel
          )} — ${Number(flavor.qty || 0)} шт.${giftText}`;
        })
        .join("\n");

      blocks.push(
        `📦 <b>${escapeHtmlFn(title)}</b> — ${chargeZl.toFixed(2)} zł\n${lines}`
      );
    }
  }

  for (const it of items) {
    const flavors = Array.isArray(it.flavors) ? it.flavors : [];
    const isCartridge = isOrderItemCartridge(it);
    const regularFlavors = flavors.filter((f) => {
      const offerKey = String(f?.offerKey || "").trim();
      const bundleGroupId = String(f?.bundleGroupId || "").trim();
      if (
        (offerKey === "ny-pod-liquid" || offerKey === "ny-111") &&
        bundleGroupId
      ) {
        return false;
      }
      return true;
    });
    if (!regularFlavors.length) continue;

    if (isCartridge) {
      blocks.push(
        regularFlavors
          .map((f) => {
            const title = formatCartridgeManagerItemTitle(it, f);
            const giftQty = Math.min(
              Math.max(0, Number(f.qty || 0)),
              Math.max(0, Number(f.giftQty || 0))
            );
            const charge = flavorLineChargeZl(f);
            const priceText =
              charge > 0 ? ` • ${Number(f.unitPrice || 0)} zł/шт.` : "";
            const giftText =
              giftQty > 0 ? ` • подарок ×${giftQty} (0 zł)` : "";
            return `📦 <b>${escapeHtmlFn(title)}</b> — ${Number(
              f.qty || 0
            )} шт.${priceText}${giftText}`;
          })
          .join("\n")
      );
      continue;
    }

    const productTitle =
      [it.productTitle1, it.productTitle2].filter(Boolean).join(" ").trim() ||
      it.productKey ||
      "Товар";

    const flavorsText = regularFlavors
      .map((f) => {
        const flavor = formatOrderFlavorCharacteristicLabel(it, f);
        const giftQty = Math.min(
          Math.max(0, Number(f.qty || 0)),
          Math.max(0, Number(f.giftQty || 0))
        );
        const charge = flavorLineChargeZl(f);
        const priceText =
          charge > 0 ? ` • ${Number(f.unitPrice || 0)} zł/шт.` : "";
        const giftText =
          giftQty > 0 ? ` • подарок ×${giftQty} (0 zł)` : "";
        return `• ${escapeHtmlFn(flavor)} — ${Number(
          f.qty || 0
        )} шт.${priceText}${giftText}`;
      })
      .join("\n");

    blocks.push(
      `📦 <b>${escapeHtmlFn(productTitle)}</b>\n${flavorsText}`
    );
  }

  return blocks.filter(Boolean).join("\n\n");
}
import {
  buildAlmostReadyClientMessage,
  buildArrivalConfirmWebAppKeyboard,
  buildPayOrderWebAppKeyboard,
  buildPaymentSubmittedClientMessage,
  getClientAppLanguage,
} from "../../telegram/clientOrderMessages.js";

const APP_URL = String(
  process.env.APP_URL ||
    process.env.WEBAPP_URL ||
    "https://elfduck.telebots.site"
).trim();
// const GOOGLE_STATS_WEBHOOK_URL = String(process.env.GOOGLE_STATS_WEBHOOK_URL || "").trim();

const GOOGLE_STATS_WEBHOOK_URL_PRAGA = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_PRAGA ||  ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_MOKOTOW = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_MOKOTOW || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_WOLA = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_WOLA || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_SRODMIESCIE = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_SRODMIESCIE || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_COURIER = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_COURIER || ""

).trim();

const GOOGLE_STATS_WEBHOOK_URL_INPOST = String(

  process.env.GOOGLE_STATS_WEBHOOK_URL_INPOST || ""

).trim();

const CART_AUTO_CLEAR_AFTER_MINUTES = Number(process.env.CART_AUTO_CLEAR_AFTER_MINUTES || 10);
const CART_AUTO_CLEAR_INTERVAL_MS = Number(process.env.CART_AUTO_CLEAR_INTERVAL_MS || 60 * 1000);

import { bot, userBots } from "../botRegistry.js";
import { deleteOrderManagerTelegramCards } from "../../telegram/deleteGroupMessageWithShopBots.js";

import * as __chunk00 from "./chunk00.js";
import * as __chunk01 from "./chunk01.js";
import * as __chunk02 from "./chunk02.js";
import * as __chunk03 from "./chunk03.js";
import * as __chunk04 from "./chunk04.js";
import * as __chunk05 from "./chunk05.js";
import * as __chunk06 from "./chunk06.js";
import * as __chunk07 from "./chunk07.js";
import * as __chunk08 from "./chunk08.js";
import * as __chunk09 from "./chunk09.js";
import * as __chunk10 from "./chunk10.js";
import { resolveTelegramMediaUrl } from "../../config/rootConfig.js";
Object.assign(globalThis, { ...__chunk00, ...__chunk01, ...__chunk02, ...__chunk03, ...__chunk04, ...__chunk05, ...__chunk06, ...__chunk07, ...__chunk08, ...__chunk09, ...__chunk10 });

export function getOrderClientUsername(
  order,
  user = null
) {
  return normalizeTelegramUsername(
    user?.username ||
      order?.username ||
      order?.userUsername ||
      order?.clientUsername ||
      order?.customerUsername ||
      order?.user?.username ||
      ""
  );
}

export function buildManagerClientContactUrl(telegramId, username) {
  const safeUsername = normalizeTelegramUsername(username);
  if (safeUsername) {
    return `https://t.me/${safeUsername}`;
  }

  const safeTelegramId = String(telegramId || "").trim();
  if (safeTelegramId) {
    return `tg://user?id=${encodeURIComponent(safeTelegramId)}`;
  }

  return "";
}

export function formatManagerOrderClientLabel(user, order, username = "") {
  const safeUsername = normalizeTelegramUsername(
    username || getOrderClientUsername(order, user)
  );
  const telegramId = String(
    order?.userTelegramId || user?.telegramId || ""
  ).trim();
  const firstName = String(user?.firstName || "").trim();

  if (safeUsername) {
    return `@${safeUsername}`;
  }

  if (firstName && telegramId) {
    return `${firstName} (${telegramId})`;
  }

  if (firstName) return firstName;
  if (telegramId) return `ID ${telegramId}`;
  return "—";
}

/** Перший активний заказ клієнта в боті (без скасованих/анульованих попередніх). */
export async function isCustomerFirstBotOrder(order) {
  const userTelegramId = String(order?.userTelegramId || "").trim();
  if (!userTelegramId || !order?._id) return false;

  const previousOrders = await Order.countDocuments({
    userTelegramId,
    _id: { $ne: order._id },
    status: { $nin: ["canceled", "annulled"] },
  });

  return previousOrders === 0;
}

export function buildManagerOrderClientChannelLine(
  customerName,
  isFirstOrder = false,
  staffRatingSummary = null
) {
  const label = escapeHtml(String(customerName || "—"));
  const badge = isFirstOrder ? " 🆕 NEW" : "";
  let ratingSuffix = "";
  if (staffRatingSummary && typeof staffRatingSummary === "string") {
    ratingSuffix = staffRatingSummary;
  } else if (staffRatingSummary && Number(staffRatingSummary.total || 0) > 0) {
    const score = Number(staffRatingSummary.score);
    if (Number.isFinite(score)) {
      ratingSuffix = ` ⭐ ${score.toFixed(1)}/5`;
    }
  }
  return `👤 <b>Клиент:</b> ${label}${ratingSuffix}${badge}`;
}

export async function resolveManagerOrderClientContact(order) {
  const telegramId = String(order?.userTelegramId || "").trim();
  let user = null;

  if (telegramId) {
    user = await User.findOne(
      { telegramId },
      { telegramId: 1, username: 1, firstName: 1 }
    ).lean();
  }

  let username = getOrderClientUsername(order, user);

  if (!username && telegramId) {
    try {
      let chat = null;
      for (const activeBot of getActiveUserBots()) {
        try {
          chat = await activeBot.telegram.getChat(telegramId);
          break;
        } catch {
          /* try next bot */
        }
      }
      if (!chat) {
        throw new Error("GET_CHAT_FAILED");
      }
      username = normalizeTelegramUsername(chat?.username || "");
      if (username) {
        await User.updateOne(
          { telegramId },
          { $set: { username } }
        );
        user = {
          ...(user || {}),
          telegramId,
          username,
        };
      }
    } catch {
      // getChat fails if the client never opened the bot
    }
  }

  return {
    user,
    username,
    telegramId,
    displayLabel: formatManagerOrderClientLabel(
      user,
      order,
      username
    ),
    contactUrl: buildManagerClientContactUrl(
      telegramId,
      username
    ),
  };
}

/** Only client-profile links — never Mini App (?startapp=) or bot ?start= deep links. */
function isManagerClientContactButtonUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  if (
    lower.startsWith("tg://user?id=") ||
    lower.startsWith("tg://openmessage?user_id=")
  ) {
    return true;
  }
  if (!lower.startsWith("https://t.me/") && !lower.startsWith("http://t.me/")) {
    return false;
  }
  // Reviews / shop Mini App buttons must keep their startapp URL.
  if (
    lower.includes("startapp=") ||
    lower.includes("?start=") ||
    lower.includes("&start=")
  ) {
    return false;
  }
  try {
    const path = new URL(raw).pathname.replace(/\/+$/, "");
    const parts = path.split("/").filter(Boolean);
    // https://t.me/username — single path segment
    return parts.length === 1 && /^[a-z0-9_]{4,}$/i.test(parts[0]);
  } catch {
    return false;
  }
}

export function applyManagerClientContactUrl(replyMarkup, contactUrl) {
  const safeUrl = String(contactUrl || "").trim();
  if (!safeUrl || !replyMarkup) {
    return replyMarkup;
  }

  const rows = Array.isArray(replyMarkup?.inline_keyboard)
    ? replyMarkup.inline_keyboard
    : [];

  return {
    ...(replyMarkup || {}),
    inline_keyboard: rows.map((row) =>
      (Array.isArray(row) ? row : []).map((button) => {
        if (isManagerClientContactButtonUrl(button?.url)) {
          return {
            ...button,
            url: safeUrl,
          };
        }

        return button;
      })
    ),
  };
}

export function removeTelegramUserContactButtons(
  replyMarkup
) {
  const rows = Array.isArray(
    replyMarkup?.inline_keyboard
  )
    ? replyMarkup.inline_keyboard
    : [];

  return {
    ...(replyMarkup || {}),

    inline_keyboard: rows
      .map((row) =>
        (Array.isArray(row) ? row : []).filter(
          (button) => {
            const url = String(
              button?.url || ""
            )
              .trim()
              .toLowerCase();

            return !(
              url.startsWith("tg://user?id=") ||
              url.startsWith(
                "tg://openmessage?user_id="
              )
            );
          }
        )
      )
      .filter((row) => row.length > 0),
  };
}

export function replaceTelegramUserButtonWithUsername(
  replyMarkup,
  username
) {
  const safeUsername =
    normalizeTelegramUsername(username);

  if (!safeUsername) {
    return removeTelegramUserContactButtons(
      replyMarkup
    );
  }

  const rows = Array.isArray(
    replyMarkup?.inline_keyboard
  )
    ? replyMarkup.inline_keyboard
    : [];

  return {
    ...(replyMarkup || {}),

    inline_keyboard: rows.map((row) =>
      (Array.isArray(row) ? row : []).map(
        (button) => {
          const url = String(
            button?.url || ""
          )
            .trim()
            .toLowerCase();

          if (
            url.startsWith("tg://user?id=") ||
            url.startsWith(
              "tg://openmessage?user_id="
            )
          ) {
            return {
              ...button,
              url: `https://t.me/${safeUsername}`,
            };
          }

          return button;
        }
      )
    ),
  };
}

export function appendManagerBotContactButton(
  replyMarkup,
  order
) {
  const orderId = String(
    order?._id || ""
  ).trim();

  if (!orderId) {
    return replyMarkup;
  }

  const rows = Array.isArray(
    replyMarkup?.inline_keyboard
  )
    ? replyMarkup.inline_keyboard.map(
        (row) => [
          ...(Array.isArray(row) ? row : []),
        ]
      )
    : [];

  const callbackData =
    `manager_message_client:${orderId}`;

  const alreadyExists = rows.some((row) =>
    row.some(
      (button) =>
        String(
          button?.callback_data || ""
        ) === callbackData
    )
  );

  if (!alreadyExists) {
    rows.push([
      {
        text: "✉️ Написать клиенту через бота",
        callback_data: `manager_message_client:${orderId}`,
      },
    ]);
  }

  return {
    ...(replyMarkup || {}),
    inline_keyboard: rows,
  };
}

export function buildSafeFallbackManagerMarkup(
  replyMarkup,
  order
) {
  return appendManagerBotContactButton(
    removeTelegramUserContactButtons(
      replyMarkup
    ),
    order
  );
}

const MANAGER_ORDER_NOTIFICATION_LOCK = "__sending__";

function parseManagerTelegramMessageId(value) {
  const numeric = Number(String(value || "").trim());
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
}

async function claimManagerOrderNotification(orderId) {
  if (!orderId) return null;

  return Order.findOneAndUpdate(
    {
      _id: orderId,
      $or: [
        { "payment.managerMessageId": { $exists: false } },
        { "payment.managerMessageId": null },
        { "payment.managerMessageId": "" },
      ],
    },
    {
      $set: {
        "payment.managerMessageId": MANAGER_ORDER_NOTIFICATION_LOCK,
      },
    },
    { new: true }
  ).lean();
}

async function releaseManagerOrderNotificationLock(orderId) {
  if (!orderId) return;

  await Order.updateOne(
    {
      _id: orderId,
      "payment.managerMessageId": MANAGER_ORDER_NOTIFICATION_LOCK,
    },
    {
      $set: {
        "payment.managerMessageId": "",
      },
    }
  );
}

async function waitForManagerOrderNotificationMessage(orderId, maxWaitMs = 6000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < maxWaitMs) {
    const fresh = await Order.findById(orderId).lean();
    const messageId = parseManagerTelegramMessageId(
      fresh?.payment?.managerMessageId
    );

    if (messageId > 0) {
      return fresh;
    }

    const raw = String(fresh?.payment?.managerMessageId || "").trim();
    if (raw !== MANAGER_ORDER_NOTIFICATION_LOCK) {
      return null;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return null;
}

export async function sendOrderCreatedNotification(order, options = {}) {
  const skipClientNotification =
  options?.skipClientNotification === true;
  let notificationLockAcquired = false;
  let notificationOrderId = null;
  try {
    if (!bot || !order) return;

    notificationOrderId = order._id;

    const existingManagerMessageId = parseManagerTelegramMessageId(
      order?.payment?.managerMessageId
    );
    if (existingManagerMessageId > 0) {
      await refreshManagerOrderMessage(order);
      return;
    }

    const claimedOrder = await claimManagerOrderNotification(notificationOrderId);
    if (!claimedOrder) {
      const freshAfterWait = await waitForManagerOrderNotificationMessage(
        notificationOrderId
      );
      if (freshAfterWait) {
        await refreshManagerOrderMessage({
          ...order,
          ...freshAfterWait,
          payment: freshAfterWait.payment,
        });
        return;
      }

      console.warn("[sendOrderCreatedNotification] duplicate send skipped", {
        orderNo: String(order?.orderNo || ""),
        orderId: String(notificationOrderId || ""),
      });
      return;
    }

    notificationLockAcquired = true;

    const point = await resolveOrderNotificationPoint(order);
    if (!point?.notificationChatId) {
      await releaseManagerOrderNotificationLock(notificationOrderId);
      notificationLockAcquired = false;
      return;
    }

    const clientContact =
      await resolveManagerOrderClientContact(order);
    const customerName = clientContact.displayLabel;
    const user = clientContact.user;
    const isFirstOrder = await isCustomerFirstBotOrder(order);

    const managerAmountText = escapeHtml(formatManagerOrderTotalZlText(order));
    const managerForeignPaymentSubline = formatManagerForeignPaymentSubline(order);

    const itemsText = formatManagerOrderItemsHtml(order.items, escapeHtml);

    const paymentMethodLabel =
      order?.payment?.method === "blik"
        ? "BLIK"
        : order?.payment?.method === "crypto"
        ? "Криптовалюта"
        : order?.payment?.method === "ua_card"
        ? "Украинская карта"
        : order?.payment?.method === "cash"
        ? "Наличные"
        : "—";

    const referralFirstOrderDiscountAppliedZl = Number(order?.payment?.referralFirstOrderDiscountTotalZl || 0);
    const referralFirstOrderDiscountPercent = Number(order?.payment?.referralFirstOrderDiscountPercent || 0);
    const referralUsedCode = String(order?.payment?.referralUsedCode || "").trim();
    const hasReferralFirstOrderDiscount = order?.payment?.referralFirstOrderDiscountApplied === true;

    let inviterLabel = "";
    if (referralUsedCode) {
      const inviterUser = await User.findOne(
        { "referral.code": referralUsedCode },
        { username: 1, firstName: 1, telegramId: 1 }
      ).lean();

      inviterLabel = inviterUser?.username
        ? `@${String(inviterUser.username).trim()}`
        : String(inviterUser?.firstName || "").trim() || String(inviterUser?.telegramId || "").trim();
    }

    const isCashOrderNotification =
      String(order?.payment?.method || "")
        .trim()
        .toLowerCase() === "cash";

    let staffRatingSummaryForNotify = null;
    try {
      const { getClientStaffRatingSummary } = await import(
        "../../crm/clientStaffRating.js"
      );
      staffRatingSummaryForNotify = await getClientStaffRatingSummary(
        order?.userTelegramId
      );
    } catch (ratingErr) {
      console.warn("[staff rating] notify summary error:", ratingErr);
    }

    const lines = [
      isCashOrderNotification
        ? `🛒 <b>НОВЫЙ ЗАКАЗ — ОПЛАТА НАЛИЧНЫМИ</b>`
        : `🛒 <b>ОПЛАТА ОТПРАВЛЕНА НА ПРОВЕРКУ</b>`,
      ``,
      `🔢 <b>Номер:</b> #${escapeHtml(order.orderNo)}`,
      ``,
      buildManagerOrderClientChannelLine(
        customerName,
        isFirstOrder,
        staffRatingSummaryForNotify
      ),
      `🕒 <b>Создан:</b> ${escapeHtml(formatOrderDate(order.createdAt))}`,
      ``,
      `📋 <b>Состав заказа:</b>`,
      ``,
      itemsText || "—",
      ``,
      `💰 <b>Сумма заказа:</b> ${Number(order.totalZl || 0).toFixed(2)} zł`,
      `💳 <b>Способ оплаты:</b> ${
        order?.payment?.cashbackFullyPaid
          ? "Кэшбек"
          : escapeHtml(paymentMethodLabel)
      }`,
      managerForeignPaymentSubline
        ? escapeHtml(managerForeignPaymentSubline)
        : null,
      ``,
      order?.payment?.promoDiscountZl > 0
        ? `🏷 <b>Оплачено промокодом${String(order?.payment?.promoCode || "").trim() ? ` ${escapeHtml(String(order.payment.promoCode).trim())}` : ""}:</b> ${Number(order.payment.promoDiscountZl || 0).toFixed(2)} ${escapeHtml(order.currency || "PLN")}`
        : null,
      order?.payment?.cashbackAppliedZl > 0
        ? `🪙 <b>Оплачено кэшбеком:</b> ${Number(order.payment.cashbackAppliedZl || 0).toFixed(2)} ${escapeHtml(order.currency || "PLN")}`
        : null,
      (Number(order?.payment?.promoDiscountZl || 0) > 0 || Number(order?.payment?.cashbackAppliedZl || 0) > 0) &&
      getOrderPayablePlnZl(order) > 0
        ? `💸 <b>Остаток к оплате:</b> ${getOrderPayablePlnZl(order).toFixed(2)} ${escapeHtml(order.currency || "PLN")}`
        : null,
      hasReferralFirstOrderDiscount
        ? `🎁 <b>Реферальная скидка:</b> ${referralFirstOrderDiscountPercent || 10}% на первый заказ${referralFirstOrderDiscountAppliedZl > 0 ? ` (${referralFirstOrderDiscountAppliedZl.toFixed(2)} PLN)` : ""}${inviterLabel ? `\n👤 <b>Пригласитель:</b> ${escapeHtml(inviterLabel)}` : ""}`
        : null,
      ``,
      order?.payment?.cashbackFullyPaid
        ? `💳 <b>Статус оплаты:</b> ✅ Полностью оплачено`
        : isCashOrderNotification
        ? `💳 <b>Статус оплаты:</b> 🕒 Оплата при встрече (наличные)`
        : `💳 <b>Статус оплаты:</b> 🟠 Оплата на проверке`,
      ``,
    ];

    {
      const { buildDeliveryDetailLines } = await import(
        "../../delivery/formatDeliveryLines.js"
      );
      const deliveryLines = buildDeliveryDetailLines(order);
      if (deliveryLines.length) {
        lines.push(...deliveryLines);
        lines.push("");
      }
    }

    if (order.comment) {
      lines.push(`💬 <b>Комментарий:</b> ${escapeHtml(order.comment)}`);
      lines.push("");
    }

    lines.push(...formatManagerCashChangeLines(order, escapeHtml));

    const text = lines.filter((line) => line !== null && line !== undefined).join("\n");

    // const contactClientButton = {
    //   text: "💬 Написать клиенту",

    //   url: `tg://user?id=${encodeURIComponent(
    //     String(
    //       order?.userTelegramId || ""
    //     )
    //   )}`,
    // };

const isCourierOrder =
  String(order?.deliveryType || "")
    .trim()
    .toLowerCase() === "delivery" &&
  String(order?.deliveryMethod || "")
    .trim()
    .toLowerCase() === "courier";

const isCashPayment =
  String(order?.payment?.method || "")
    .trim()
    .toLowerCase() === "cash";

let staffReviewsNotifyButton = null;
{
  const statusKey = String(order?.status || "").trim().toLowerCase();
  const showStaffReviewBtn =
    statusKey === "completed" ||
    Number(staffRatingSummaryForNotify?.total || 0) > 0;
  if (showStaffReviewBtn) {
    try {
      const { buildStaffClientLeaveReviewButton } = await import(
        "../../crm/clientStaffRating.js"
      );
      const reviewsBtn = buildStaffClientLeaveReviewButton(
        order,
        staffRatingSummaryForNotify
      );
      if (reviewsBtn) {
        staffReviewsNotifyButton = [reviewsBtn];
      }
    } catch (urlErr) {
      console.warn("[staff rating] reviews url error:", urlErr);
    }
  }
}

const initialReplyMarkup = applyManagerClientContactUrl(
  String(order?.deliveryType || "") === "pickup" &&
  String(order?.payment?.method || "") === "cash"
    ? {
        inline_keyboard: [
          [
            {
              text: "🕒 Ожидаю",
              callback_data:
                `mgr_pay_paid:${order._id}`,
            },
            {
              text: "❌ Отклонить",
              callback_data:
                `mgr_pay_unpaid:${order._id}`,
            },
          ],
          [
            {
              text: "💬 Написать клиенту",
              url: `tg://user?id=${encodeURIComponent(
                String(
                  order?.userTelegramId || ""
                )
              )}`,
            },
          ],
          ...(staffReviewsNotifyButton
            ? [staffReviewsNotifyButton]
            : []),
          [

            {

              text: "✉️ Написать через бота",

              callback_data:

                `manager_message_client:${order._id}`,

            },

          ],
          [
            {
              text: "🔄 Изменить статус",
              callback_data:
                `mgr_change_status:${order._id}`,
            },
          ],
        ],
      }
  : {
      inline_keyboard: [
        [
          {
            text:
              isCourierOrder && isCashPayment
                ? "✅ Принят"
                : "✅ Оплачено",

            callback_data:
              `mgr_pay_paid:${order._id}`,
          },
          {
            text: "❌ Отклонить",

            callback_data:
              `mgr_pay_unpaid:${order._id}`,
          },
        ],
        [
          {
            text: "💬 Написать клиенту",

            url: `tg://user?id=${encodeURIComponent(
              String(
                order?.userTelegramId || ""
              )
            )}`,
          },
        ],
        ...(staffReviewsNotifyButton
          ? [staffReviewsNotifyButton]
          : []),
        [

          {

            text: "✉️ Написать через бота",

            callback_data:

              `manager_message_client:${order._id}`,

          },

        ],
        [
          {
            text: "🔄 Изменить статус",

            callback_data:
              `mgr_change_status:${order._id}`,
          },
        ],
      ],
    },
  clientContact.contactUrl
);

const pickupPoint = order?.pickupPointId
  ? await PickupPoint.findById(order.pickupPointId).lean().catch(() => null)
  : null;

const photoPoint = point || pickupPoint || null;

const managerOrderPhotoUrl = "";
let clientOrderPhotoUrl = firstNonEmptyString(
  getCustomerOrderPhotoByPickupPoint(order, photoPoint),
  getManagerOrderPhotoByPickupPoint(order, photoPoint),
  resolveTelegramMediaUrl("clientOrderPhotoDefault"),
  resolveTelegramMediaUrl("orderPhotoDefault")
);

const pointKeyRaw = String(
  photoPoint?.key ||
  photoPoint?.title ||
  photoPoint?.address ||
  order?.pickupPointTitle ||
  order?.pickupPointAddress ||
  order?.methodLabel ||
  ""
).trim();

const pointKeyNormalized = normalizePhotoLookupText(pointKeyRaw);

let clientPhotoSource = "";

if (String(order?.deliveryType || "").trim().toLowerCase() === "delivery") {
  const deliveryMethodNorm = normalizePhotoLookupText(order?.deliveryMethod);

  if (deliveryMethodNorm.includes("courier")) {
    clientOrderPhotoUrl = firstNonEmptyString(
      resolveTelegramMediaUrl("clientOrderPhoto.courier"),
      resolveTelegramMediaUrl("orderPhoto.courier"),
      resolveTelegramMediaUrl("clientOrderPhotoDefault"),
      resolveTelegramMediaUrl("orderPhotoDefault")
    );
    clientPhotoSource = "courier";
  } else if (deliveryMethodNorm.includes("inpost")) {
    clientOrderPhotoUrl = firstNonEmptyString(
      resolveTelegramMediaUrl("clientOrderPhoto.inpost"),
      resolveTelegramMediaUrl("orderPhoto.inpost"),
      resolveTelegramMediaUrl("clientOrderPhotoDefault"),
      resolveTelegramMediaUrl("orderPhotoDefault")
    );
    clientPhotoSource = "inpost";
  }
}

if (!clientOrderPhotoUrl) {
  if (pointKeyNormalized.includes("praga")) {
    clientOrderPhotoUrl = firstNonEmptyString(
      resolveTelegramMediaUrl("clientOrderPhoto.praga"),
      resolveTelegramMediaUrl("orderPhoto.praga"),
      resolveTelegramMediaUrl("clientOrderPhotoDefault"),
      resolveTelegramMediaUrl("orderPhotoDefault")
    );
    clientPhotoSource = "praga";
  } else if (pointKeyNormalized.includes("mokotow")) {
    clientOrderPhotoUrl = firstNonEmptyString(
      resolveTelegramMediaUrl("clientOrderPhoto.mokotow"),
      resolveTelegramMediaUrl("orderPhoto.mokotow"),
      resolveTelegramMediaUrl("clientOrderPhotoDefault"),
      resolveTelegramMediaUrl("orderPhotoDefault")
    );
    clientPhotoSource = "mokotow";
  } else if (pointKeyNormalized.includes("wola")) {
    clientOrderPhotoUrl = firstNonEmptyString(
      resolveTelegramMediaUrl("clientOrderPhoto.wola"),
      resolveTelegramMediaUrl("orderPhoto.wola"),
      resolveTelegramMediaUrl("clientOrderPhotoDefault"),
      resolveTelegramMediaUrl("orderPhotoDefault")
    );
    clientPhotoSource = "wola";
  } else if (pointKeyNormalized.includes("srodmiescie")) {
    clientOrderPhotoUrl = firstNonEmptyString(
      resolveTelegramMediaUrl("clientOrderPhoto.srodmiescie"),
      resolveTelegramMediaUrl("orderPhoto.srodmiescie"),
      resolveTelegramMediaUrl("clientOrderPhotoDefault"),
      resolveTelegramMediaUrl("orderPhotoDefault")
    );
    clientPhotoSource = "srodmiescie";
  }
}

if (!clientOrderPhotoUrl) {
  clientOrderPhotoUrl = firstNonEmptyString(
    resolveTelegramMediaUrl("clientOrderPhotoDefault"),
    resolveTelegramMediaUrl("orderPhotoDefault"),
    managerOrderPhotoUrl
  );
  clientPhotoSource = clientPhotoSource || "default";
}

console.log("[order-photo-select]", {
  orderNo: String(order?.orderNo || ""),
  deliveryType: String(order?.deliveryType || ""),
  deliveryMethod: String(order?.deliveryMethod || ""),
  pickupPointId: String(order?.pickupPointId || ""),
  pointKey: String(point?.key || ""),
  pointTitle: String(point?.title || ""),
  pointAddress: String(point?.address || ""),
  pickupPointKey: String(pickupPoint?.key || ""),
  pickupPointTitle: String(pickupPoint?.title || ""),
  pickupPointAddress: String(pickupPoint?.address || ""),
  pointKeyRaw,
  pointKeyNormalized,
  managerOrderPhotoUrl,
  clientOrderPhotoUrl,
  clientPhotoSource,
});

const sendManagerMessage = async (safeReplyMarkup) => {
  return bot.telegram.sendMessage(
    point.notificationChatId,
    text,
    {
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: safeReplyMarkup,
    }
  );
};

let sent;

try {
  // Первая попытка: кнопка через Telegram ID
  sent = await sendManagerMessage(
    initialReplyMarkup
  );
} catch (error) {
  if (!isTelegramUserButtonError(error)) {
    throw error;
  }

  const clientUsername =
    normalizeTelegramUsername(
      clientContact.username || user?.username || ""
    );

  // Вторая попытка: ссылка через username
  if (clientUsername) {
    try {
      sent = await sendManagerMessage(
        replaceTelegramUserButtonWithUsername(
          initialReplyMarkup,
          clientUsername
        )
      );
    } catch (usernameError) {
      if (
        !isTelegramUserButtonError(
          usernameError
        )
      ) {
        throw usernameError;
      }
    }
  }

  // Третья попытка: заказ без tg:// ссылки,
  // но с кнопкой отправки сообщения через бота
  if (!sent) {
    sent = await sendManagerMessage(
      buildSafeFallbackManagerMarkup(
        initialReplyMarkup,
        order
      )
    );
  }
}

if (!sent?.message_id) {
  await releaseManagerOrderNotificationLock(notificationOrderId);
  notificationLockAcquired = false;
  console.error("sendOrderCreatedNotification manager message not sent", {
    orderNo: String(order?.orderNo || ""),
    orderId: String(notificationOrderId || ""),
  });
  return;
}

    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "payment.managerMessageChatId": String(point.notificationChatId || ""),
          "payment.managerMessageId": String(sent?.message_id || ""),
        },
      }
    );
    notificationLockAcquired = false;

    const safeTelegramId = String(order?.userTelegramId || "").trim();

    if (safeTelegramId) {
      const clientLang = await getClientAppLanguage(safeTelegramId);
      const clientText = buildAlmostReadyClientMessage({
        lang: clientLang,
        orderNo: order.orderNo,
        amountText: managerAmountText,
      });
      const clientReplyMarkup = buildPayOrderWebAppKeyboard(
        clientLang,
        order?._id
      );

if (!skipClientNotification) {
  const clientNotifyContext = { order };
  if (clientOrderPhotoUrl) {
    try {
      await sendClientTelegramPhoto(
        safeTelegramId,
        { url: clientOrderPhotoUrl },
        {
          caption: clientText,
          parse_mode: "HTML",
          reply_markup: clientReplyMarkup,
        },
        clientNotifyContext
      );
    } catch (clientPhotoErr) {
      console.error(
        "sendOrderCreatedNotification client photo send failed:",
        {
          orderNo: String(
            order?.orderNo || ""
          ),
          safeTelegramId,
          clientOrderPhotoUrl,
          error:
            clientPhotoErr?.response
              ?.description ||
            clientPhotoErr?.message ||
            String(clientPhotoErr),
        }
      );

      await sendClientTelegramMessage(
        safeTelegramId,
        clientText,
        {
          parse_mode: "HTML",
          disable_web_page_preview:
            true,
          reply_markup:
            clientReplyMarkup,
        },
        clientNotifyContext
      );
    }
  } else {
    await sendClientTelegramMessage(
      safeTelegramId,
      clientText,
      {
        parse_mode: "HTML",
        disable_web_page_preview:
          true,
        reply_markup:
          clientReplyMarkup,
      },
      clientNotifyContext
    );
  }
}
    }
  } catch (e) {
    if (notificationLockAcquired && notificationOrderId) {
      try {
        await releaseManagerOrderNotificationLock(notificationOrderId);
      } catch (releaseErr) {
        console.error(
          "sendOrderCreatedNotification release lock error:",
          releaseErr
        );
      }
    }
    console.error("sendOrderCreatedNotification error:", e);
  }
}

export async function refreshManagerOrderMessage(order, options = {}) {
  try {
    const editTelegram = options?.telegramApi || bot?.telegram;
    if (!editTelegram || !order) {
      return { ok: false, reason: "NO_BOT_OR_ORDER" };
    }

    const forceRepost = options?.forceRepost === true;

    const point = await resolveOrderNotificationPoint(order);
    const chatId = String(order?.payment?.managerMessageChatId || point?.notificationChatId || "").trim();
    const messageChatId = String(
      order?.payment?.managerMessageChatId ||
      order?.managerMessageChatId ||
      order?.managerChannelChatId ||
      order?.notificationChatId ||
      order?.managerNotificationChatId ||
      order?.managerChatId ||
      ""
    ).trim();

    const messageId = Number(
      order?.payment?.managerMessageId ||
      order?.managerMessageId ||
      order?.managerChannelMessageId ||
      order?.notificationMessageId ||
      order?.managerNotificationMessageId ||
      order?.managerMsgId ||
      0
    );

    if (!forceRepost && (!messageChatId || !messageId)) {
      return { ok: false, reason: "NO_MANAGER_MESSAGE" };
    }

    const clientContact =
      await resolveManagerOrderClientContact(order);
    const customerName = clientContact.displayLabel;
    const user = clientContact.user;
    const isFirstOrder = await isCustomerFirstBotOrder(order);

    const itemsText = formatManagerOrderItemsHtml(order.items, escapeHtml);

    const paymentMethodLabel =
      order?.payment?.method === "blik"
        ? "BLIK"
        : order?.payment?.method === "crypto"
        ? "Криптовалюта"
        : order?.payment?.method === "ua_card"
        ? "Украинская карта"
        : order?.payment?.method === "cash"
        ? "Наличные"
        : "—";

    const referralFirstOrderDiscountAppliedZl = Number(order?.payment?.referralFirstOrderDiscountTotalZl || 0);
    const referralFirstOrderDiscountPercent = Number(order?.payment?.referralFirstOrderDiscountPercent || 0);
    const referralUsedCode = String(order?.payment?.referralUsedCode || "").trim();
    const hasReferralFirstOrderDiscount = order?.payment?.referralFirstOrderDiscountApplied === true;

    let inviterLabel = "";
    if (referralUsedCode) {
      const inviterUser = await User.findOne(
        { "referral.code": referralUsedCode },
        { username: 1, firstName: 1, telegramId: 1 }
      ).lean();

      inviterLabel = inviterUser?.username
        ? `@${String(inviterUser.username).trim()}`
        : String(inviterUser?.firstName || "").trim() || String(inviterUser?.telegramId || "").trim();
    }

    const managerAmountText = escapeHtml(formatManagerOrderTotalZlText(order));
    const managerForeignPaymentSubline = formatManagerForeignPaymentSubline(order);

    const orderStatusKey = String(order?.status || "").trim().toLowerCase();
    const canceledByTelegramId = String(order?.canceledByTelegramId || "").trim();
    const userTelegramId = String(order?.userTelegramId || "").trim();

    const canceledByClient =
      orderStatusKey === "canceled" &&
      canceledByTelegramId &&
      canceledByTelegramId === userTelegramId;

    const paymentStatusKey = String(order?.payment?.status || "").trim().toLowerCase();

    const isCashOrderCard =
      String(order?.payment?.method || "")
        .trim()
        .toLowerCase() === "cash";

    const isPickupOrderCard =
      String(order?.deliveryType || "")
        .trim()
        .toLowerCase() === "pickup";

    const isRecoverableAnnul =
      orderStatusKey === "annulled" &&
      (isPickupOrderCard || isCashOrderCard);

    const paymentStatusLabel =
      isRecoverableAnnul
        ? isCashOrderCard
          ? "🕒 Оплата наличными при встрече"
          : "🕒 Ожидаем клиента на точке"
        : orderStatusKey === "annulled"
        ? "⌛️ Аннулирован из-за отсутствия подтверждения оплаты"
        : orderStatusKey === "canceled"
        ? canceledByClient
          ? "❌ Отменен клиентом"
          : "❌ Отклонен менеджером"
          : paymentStatusKey === "paid"
          ? "✅ Оплачено"
          : paymentStatusKey === "awaiting"
          ? "🕒 Ожидаю клиента"
          : paymentStatusKey === "checking"
          ? "🟠 Оплата на проверке"
          : "❌ Не оплачено";

    const orderStatusLabel =
      orderStatusKey === "completed"
        ? String(order?.deliveryType || "") === "delivery" && String(order?.deliveryMethod || "") === "courier"
          ? "🚚 Доставлен"
          : "✅ Выполнен"
        : orderStatusKey === "shipped"
        ? "📦 Отправлен"
        : isRecoverableAnnul
        ? "🕒 Ожидаем клиента"
        : orderStatusKey === "annulled"
        ? "⌛️ Аннулирован"
        : orderStatusKey === "canceled"
        ? canceledByClient
          ? "❌ Отменен клиентом"
          : "❌ Отклонен менеджером"
        : orderStatusKey === "assembled"
        ? "🟠 Заказ собран"
        : orderStatusKey === "processing"
        ? "🟠 В процессе"
        : "⚪️ Создан";

    const managerHeader =
      isCashOrderCard && !isRecoverableAnnul
        ? `🛒 <b>НОВЫЙ ЗАКАЗ — ОПЛАТА НАЛИЧНЫМИ</b>`
        : isRecoverableAnnul
        ? `🛒 <b>ЗАКАЗ (САМОВЫВОЗ / НАЛИЧНЫЕ)</b>`
        : `🛒 <b>ОПЛАТА ОТПРАВЛЕНА НА ПРОВЕРКУ</b>`;

    let staffRatingSummary = null;
    try {
      const { getClientStaffRatingSummary } = await import(
        "../../crm/clientStaffRating.js"
      );
      staffRatingSummary = await getClientStaffRatingSummary(
        order?.userTelegramId
      );
    } catch (ratingErr) {
      console.warn("[staff rating] refresh summary error:", ratingErr);
    }

    const lines = [
      managerHeader,
      ``,
      `🔢 <b>Номер:</b> #${escapeHtml(order.orderNo)}`,
      ``,
      buildManagerOrderClientChannelLine(
        customerName,
        isFirstOrder,
        staffRatingSummary
      ),
      `🕒 <b>Создан:</b> ${escapeHtml(formatOrderDate(order.createdAt))}`,
      ``,
      `📋 <b>Состав заказа:</b>`,
      ``,
      itemsText || "—",
      ``,
      `💰 <b>Сумма заказа:</b> ${Number(order.totalZl || 0).toFixed(2)} zł`,
      `💳 <b>Способ оплаты:</b> ${
        order?.payment?.cashbackFullyPaid
          ? "Кэшбек"
          : escapeHtml(paymentMethodLabel)
      }`,
      managerForeignPaymentSubline
        ? escapeHtml(managerForeignPaymentSubline)
        : null,
      ``,
      order?.payment?.promoDiscountZl > 0
        ? `🏷 <b>Оплачено промокодом${String(order?.payment?.promoCode || "").trim() ? ` ${escapeHtml(String(order.payment.promoCode).trim())}` : ""}:</b> ${Number(order.payment.promoDiscountZl || 0).toFixed(2)} ${escapeHtml(order.currency || "PLN")}`
        : null,
      order?.payment?.cashbackAppliedZl > 0
        ? `🪙 <b>Оплачено кэшбеком:</b> ${Number(order.payment.cashbackAppliedZl || 0).toFixed(2)} ${escapeHtml(order.currency || "PLN")}`
        : null,
      (Number(order?.payment?.promoDiscountZl || 0) > 0 || Number(order?.payment?.cashbackAppliedZl || 0) > 0) &&
      getOrderPayablePlnZl(order) > 0
        ? `💸 <b>Остаток к оплате:</b> ${getOrderPayablePlnZl(order).toFixed(2)} ${escapeHtml(order.currency || "PLN")}`
        : null,
      hasReferralFirstOrderDiscount
        ? `🎁 <b>Реферальная скидка:</b> ${referralFirstOrderDiscountPercent || 10}% на первый заказ${referralFirstOrderDiscountAppliedZl > 0 ? ` (${referralFirstOrderDiscountAppliedZl.toFixed(2)} PLN)` : ""}${inviterLabel ? `\n👤 <b>Пригласитель:</b> ${escapeHtml(inviterLabel)}` : ""}`
        : null,
      ``,
      isRecoverableAnnul
        ? `💳 <b>Статус оплаты:</b> ${escapeHtml(paymentStatusLabel)}`
        : orderStatusKey === "annulled"
        ? `💳 <b>Статус оплаты:</b> ⌛️ Аннулирован из-за отсутствия подтверждения оплаты`
        : order?.payment?.cashbackFullyPaid
        ? `💳 <b>Статус оплаты:</b> ✅ Полностью оплачено`
        : String(order?.payment?.status || "") === "paid"
        ? `💳 <b>Статус оплаты:</b> ✅ Оплачено`
        : String(order?.payment?.status || "") === "awaiting"
        ? `💳 <b>Статус оплаты:</b> 🕒 Ожидаю клиента`
        : String(order?.payment?.status || "") === "checking"
        ? `💳 <b>Статус оплаты:</b> 🟠 Оплата на проверке`
        : `💳 <b>Статус оплаты:</b> ❌ Не оплачено`,
      `📦 <b>Статус заказа:</b> ${orderStatusLabel}`,
      ``,
    ];

    {
      const { buildDeliveryDetailLines } = await import(
        "../../delivery/formatDeliveryLines.js"
      );
      const deliveryLines = buildDeliveryDetailLines(order);
      if (deliveryLines.length) {
        lines.push(...deliveryLines);
        lines.push("");
      }
    }

    if (order.comment) {
      lines.push(`💬 <b>Комментарий:</b> ${escapeHtml(order.comment)}`);
      lines.push("");
    }

    lines.push(...formatManagerCashChangeLines(order, escapeHtml));

    const text = lines.filter((line) => line !== null && line !== undefined).join("\n");

    const isCourierOrder =
      String(order?.deliveryType || "")
        .trim()
        .toLowerCase() === "delivery" &&
      String(order?.deliveryMethod || "")
        .trim()
        .toLowerCase() === "courier";

    const isCashPayment =
      String(order?.payment?.method || "")
        .trim()
        .toLowerCase() === "cash";

    const permanentManagerButtons = [
      [
        {
          text: "💬 Написать клиенту",

          url: `tg://user?id=${encodeURIComponent(
            String(
              order?.userTelegramId || ""
            )
          )}`,
        },
      ],

      [
        {
          text: "✉️ Написать через бота",

          callback_data:
            `manager_message_client:${order._id}`,
        },
      ],

      [
        {
          text: "🔄 Изменить статус",

          callback_data:
            `mgr_change_status:${order._id}`,
        },
      ],
    ];

    const needsStaffRating =
      orderStatusKey === "completed" &&
      String(order?.staffRatingStatus || "").trim().toLowerCase() !== "done";

    let staffLeaveReviewButton = null;
    try {
      const { buildStaffClientLeaveReviewButton } = await import(
        "../../crm/clientStaffRating.js"
      );
      staffLeaveReviewButton = buildStaffClientLeaveReviewButton(
        order,
        staffRatingSummary
      );
      // Pending rating: button lives in base keyboard only (no duplicate).
      if (staffLeaveReviewButton && !needsStaffRating) {
        permanentManagerButtons.splice(1, 0, [staffLeaveReviewButton]);
      }
    } catch (urlErr) {
      console.warn("[staff rating] refresh reviews url error:", urlErr);
    }

    const completedDoneButton = {
      text: isCourierOrder ? "🚚 Заказ доставлен" : "✅ Заказ выполнен",
      callback_data: `mgr_order_completed_done:${order._id}`,
    };

    const leaveReviewRow = staffLeaveReviewButton
      ? [staffLeaveReviewButton]
      : [
          {
            text: "Оставить отзыв",
            callback_data: `mgr_client_reviews:${order.userTelegramId}`,
          },
        ];

    const baseInlineKeyboard =
      orderStatusKey === "completed"
        ? needsStaffRating
          ? [
              // Status first, review below (manager UX).
              [completedDoneButton],
              leaveReviewRow,
            ]
          : [
              [completedDoneButton],
              [
                {
                  text: "✏️ Исправить оценку",
                  callback_data: `mgr_client_rate_fix:${order._id}`,
                },
              ],
            ]

        : orderStatusKey === "shipped"
        ? [
            [
              {
                text: "📦 Заказ отправлен",

                callback_data:
                  `mgr_order_shipped_done:${order._id}`,
              },
            ],
          ]

        : isRecoverableAnnul
        ? [
            [
              {
                text: "🕒 Ожидаю",

                callback_data:
                  `mgr_pay_paid:${order._id}`,
              },

              {
                text: "❌ Отклонить",

                callback_data:
                  `mgr_pay_unpaid:${order._id}`,
              },
            ],
          ]

        : orderStatusKey === "annulled"
        ? [
            [
              {
                text: "⌛️ Заказ аннулирован",

                callback_data:
                  `mgr_order_annulled_done:${order._id}`,
              },
            ],
          ]

        : orderStatusKey === "canceled"
        ? [
            [
              {
                text: canceledByClient
                  ? "❌ Заказ отменен клиентом"
                  : "❌ Заказ отклонен менеджером",

                callback_data:
                  `mgr_order_canceled_done:${order._id}`,
              },
            ],
          ]

        /*
        * Курьерский заказ уже принят
        * или оплата подтверждена.
        */
        : isCourierOrder &&
          ["paid", "awaiting"].includes(
            paymentStatusKey
          )
        ? [
            [
              {
                text:
                  "🚗 Буду через 15 минут",

                callback_data:
                  `mgr_courier_soon:${order._id}`,
              },
            ],

            [
              {
                text: "📍 Я на месте",

                callback_data:
                  `mgr_courier_arrived:${order._id}`,
              },
            ],

            [
              {
                text: "✅ Заказ выполнен",

                callback_data:
                  `mgr_change_status_apply:completed:${order._id}`,
              },
            ],
          ]

        /*
        * Курьер и оплата на месте.
        */
        : isCourierOrder &&
          isCashPayment
        ? [
            [
              {
                text: "✅ Принят",

                callback_data:
                  `mgr_pay_paid:${order._id}`,
              },

              {
                text: "❌ Отклонить",

                callback_data:
                  `mgr_pay_unpaid:${order._id}`,
              },
            ],
          ]

        /*
        * Самовывоз с наличными.
        */
        : String(
            order?.payment?.status || ""
          ) === "awaiting"
        ? [
            [
              {
                text: "🕒 Ожидаю",

                callback_data:
                  `mgr_done:${order._id}`,
              },
            ],
          ]

        : String(
            order?.deliveryType || ""
          ) === "pickup" &&
          isCashPayment
        ? [
            [
              {
                text: "🕒 Ожидаю",

                callback_data:
                  `mgr_pay_paid:${order._id}`,
              },

              {
                text: "❌ Отклонить",

                callback_data:
                  `mgr_pay_unpaid:${order._id}`,
              },
            ],
          ]

        : String(
            order?.payment?.status || ""
          ) === "paid"
        ? [
            [
              {
                text:
                isCourierOrder && isCashPayment
                  ? "✅ Принят"
                  : "✅ Оплачено",

                callback_data:
                  `mgr_done:${order._id}`,
              },
            ],
          ]

        /*
        * BLIK / крипта / украинская карта.
        */
        : [
            [
              {
                text: "✅ Оплатил",

                callback_data:
                  `mgr_pay_paid:${order._id}`,
              },

              {
                text: "❌ Отклонить",

                callback_data:
                  `mgr_pay_unpaid:${order._id}`,
              },
            ],
          ];

    const replyMarkup = applyManagerClientContactUrl(
      {
        inline_keyboard: [
          ...baseInlineKeyboard,
          ...permanentManagerButtons,
        ],
      },
      clientContact.contactUrl
    );

    const publishFreshManagerOrderMessage = async () => {
      const targetPoint =
        point || (await resolveOrderNotificationPoint(order));
      const fallbackChatId = String(
        targetPoint?.notificationChatId ||
          targetPoint?.ordersChatId ||
          messageChatId ||
          chatId ||
          ""
      ).trim();

      if (!fallbackChatId) {
        return { ok: false, reason: "NO_CHAT" };
      }

      const sendFresh = async (safeReplyMarkup) =>
        bot.telegram.sendMessage(fallbackChatId, text, {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: safeReplyMarkup,
        });

      let recreated = null;
      try {
        recreated = await sendFresh(replyMarkup);
      } catch (error) {
        if (!isTelegramUserButtonError(error)) {
          throw error;
        }

        const clientUsername = normalizeTelegramUsername(
          clientContact.username || user?.username || ""
        );

        if (clientUsername) {
          try {
            recreated = await sendFresh(
              replaceTelegramUserButtonWithUsername(
                replyMarkup,
                clientUsername
              )
            );
          } catch (usernameError) {
            if (!isTelegramUserButtonError(usernameError)) {
              throw usernameError;
            }
          }
        }

        if (!recreated) {
          recreated = await sendFresh(
            buildSafeFallbackManagerMarkup(replyMarkup, order)
          );
        }
      }

      if (!recreated?.message_id) {
        return { ok: false, reason: "SEND_FAILED" };
      }

      order.managerMessageChatId = fallbackChatId;
      order.managerMessageId = recreated.message_id;
      order.payment = order.payment || {};
      order.payment.managerMessageChatId = fallbackChatId;
      order.payment.managerMessageId = String(recreated.message_id || "");

      await order.save();

      return {
        ok: true,
        chatId: fallbackChatId,
        messageId: recreated.message_id,
        reposted: true,
      };
    };

    if (forceRepost) {
      const del = await deleteOrderManagerTelegramCards(order).catch((error) => ({
        anyDeleted: false,
        error: error?.message || String(error),
      }));
      console.log("[repost] delete via all shop bots", {
        orderNo: String(order?.orderNo || ""),
        ...del,
      });
      return publishFreshManagerOrderMessage();
    }

    const clientUsername =
  normalizeTelegramUsername(
    clientContact.username || user?.username || ""
  );

  const editCaptionWithContactFallback =
    async () => {
      const editTextFallback = async (
        safeReplyMarkup
      ) => {
        return editTelegram.editMessageText(
          messageChatId,
          messageId,
          undefined,
          text,
          {
            parse_mode: "HTML",
            disable_web_page_preview: true,
            reply_markup: safeReplyMarkup,
          }
        );
      };

      const tryCaptionEdit = async (
        safeReplyMarkup
      ) => {
        try {
          await editTelegram.editMessageCaption(
            messageChatId,
            messageId,
            undefined,
            text,
            {
              parse_mode: "HTML",
              reply_markup: safeReplyMarkup,
            }
          );

          return true;
        } catch (error) {
          const errorMessage = String(
            error?.response?.description ||
              error?.message ||
              ""
          ).toLowerCase();

          if (
            errorMessage.includes(
              "message is not modified"
            ) ||
            errorMessage.includes(
              "message content is not modified"
            )
          ) {
            await editReplyMarkupWithContactFallback();
            return true;
          }

          /*
          * Главное исправление:
          * сообщение оказалось обычным текстом,
          * а не фото с caption.
          */
          if (
            errorMessage.includes(
              "there is no caption in the message to edit"
            )
          ) {
            try {
              await editTextFallback(
                safeReplyMarkup
              );

              return true;
              } catch (textEditError) {
                const textErrorMessage = String(
                  textEditError?.response
                    ?.description ||
                    textEditError?.message ||
                    ""
                ).toLowerCase();

                if (
                  textErrorMessage.includes(
                    "message is not modified"
                  ) ||
                  textErrorMessage.includes(
                    "message content is not modified"
                  )
                ) {
                  await editReplyMarkupWithContactFallback();
                  return true;
                }

                /*
                * Если текст обновить можно,
                * но Telegram не принимает кнопку
                * tg://user?id=...
                *
                * Возвращаем false, чтобы код ниже
                * попробовал username, а затем
                * safe fallback без проблемной кнопки.
                */
                if (
                  isTelegramUserButtonError(
                    textEditError
                  )
                ) {
                  return false;
                }

                throw textEditError;
              }
          }

          /*
          * Если проблема только в кнопке
          * tg://user?id=...
          */
          if (
            !isTelegramUserButtonError(
              error
            )
          ) {
            throw error;
          }

          return false;
        }
      };

      /*
      * 1. Сначала обычная кнопка
      * через Telegram ID.
      */
      if (
        await tryCaptionEdit(
          replyMarkup
        )
      ) {
        return;
      }

      /*
      * 2. Если Telegram запрещает кнопку
      * по ID — пробуем username.
      */
      if (clientUsername) {
        const usernameMarkup =
          replaceTelegramUserButtonWithUsername(
            replyMarkup,
            clientUsername
          );

        if (
          await tryCaptionEdit(
            usernameMarkup
          )
        ) {
          return;
        }
      }

      /*
      * 3. Последний fallback —
      * убираем проблемную кнопку
      * и оставляем связь через бота.
      */
      const fallbackMarkup =
        buildSafeFallbackManagerMarkup(
          replyMarkup,
          order
        );

      if (
        await tryCaptionEdit(
          fallbackMarkup
        )
      ) {
        return;
      }

      /*
      * На всякий случай окончательная
      * попытка как обычного текста.
      */
      await editTextFallback(
        fallbackMarkup
      );
    };

// const editCaptionWithContactFallback =
//   async () => {
//     try {
//       // 1. Сначала кнопка по Telegram ID
//       await bot.telegram.editMessageCaption(
//         messageChatId,
//         messageId,
//         undefined,
//         text,
//         {
//           parse_mode: "HTML",
//           reply_markup: replyMarkup,
//         }
//       );

//       return;
//     } catch (error) {
//       const errorMessage = String(
//         error?.response?.description ||
//           error?.message ||
//           ""
//       ).toLowerCase();

//       if (
//         errorMessage.includes(
//           "message is not modified"
//         ) ||
//         errorMessage.includes(
//           "message content is not modified"
//         )
//       ) {
//         await editReplyMarkupWithContactFallback();
//         return;
//       }

//       if (!isTelegramUserButtonError(error)) {
//         throw error;
//       }
//     }

//     if (clientUsername) {
//       try {
//         // 2. Затем ссылка по username
//         await bot.telegram.editMessageCaption(
//           messageChatId,
//           messageId,
//           undefined,
//           text,
//           {
//             parse_mode: "HTML",
//             reply_markup:
//               replaceTelegramUserButtonWithUsername(
//                 replyMarkup,
//                 clientUsername
//               ),
//           }
//         );

//         return;
//       } catch (error) {
//         const errorMessage = String(
//           error?.response?.description ||
//             error?.message ||
//             ""
//         ).toLowerCase();

//         if (
//           errorMessage.includes(
//             "message is not modified"
//           ) ||
//           errorMessage.includes(
//             "message content is not modified"
//           )
//         ) {
//           await editReplyMarkupWithContactFallback();
//           return;
//         }

//         if (!isTelegramUserButtonError(error)) {
//           throw error;
//         }
//       }
//     }

//     // 3. В конце — кнопка отправки через бота
//     await bot.telegram.editMessageCaption(
//       messageChatId,
//       messageId,
//       undefined,
//       text,
//       {
//         parse_mode: "HTML",
//         reply_markup:
//           buildSafeFallbackManagerMarkup(
//             replyMarkup,
//             order
//           ),
//       }
//     );
//   };

const editReplyMarkupWithContactFallback =
  async () => {
    try {
      // 1. Сначала кнопка по Telegram ID
      await editTelegram.editMessageReplyMarkup(
        messageChatId,
        messageId,
        undefined,
        replyMarkup
      );

      return;
    } catch (error) {
      const errorMessage = String(
        error?.response?.description ||
          error?.message ||
          ""
      ).toLowerCase();

      if (
        errorMessage.includes(
          "message is not modified"
        )
      ) {
        return;
      }

      if (!isTelegramUserButtonError(error)) {
        throw error;
      }
    }

    if (clientUsername) {
      try {
        // 2. Затем ссылка по username
        await editTelegram.editMessageReplyMarkup(
          messageChatId,
          messageId,
          undefined,
          replaceTelegramUserButtonWithUsername(
            replyMarkup,
            clientUsername
          )
        );

        return;
      } catch (error) {
        const errorMessage = String(
          error?.response?.description ||
            error?.message ||
            ""
        ).toLowerCase();

        if (
          errorMessage.includes(
            "message is not modified"
          )
        ) {
          return;
        }

        if (!isTelegramUserButtonError(error)) {
          throw error;
        }
      }
    }

    // 3. В конце — кнопка отправки через бота
    await editTelegram.editMessageReplyMarkup(
      messageChatId,
      messageId,
      undefined,
      buildSafeFallbackManagerMarkup(
        replyMarkup,
        order
      )
    );
  };
try {
  const editManagerMessage = async (
    safeReplyMarkup
  ) => {
    return editTelegram.editMessageText(
      messageChatId,
      messageId,
      undefined,
      text,
      {
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: safeReplyMarkup,
      }
    );
  };

  try {
    // Первая попытка:
    // текущая кнопка через Telegram ID
    await editManagerMessage(
      replyMarkup
    );
  } catch (buttonError) {
    if (
      !isTelegramUserButtonError(
        buttonError
      )
    ) {
      throw buttonError;
    }

    const clientUsername =
      normalizeTelegramUsername(
        clientContact.username || user?.username || ""
      );

    let edited = false;

    // Вторая попытка:
    // ссылка через username
    if (clientUsername) {
      try {
        await editManagerMessage(
          replaceTelegramUserButtonWithUsername(
            replyMarkup,
            clientUsername
          )
        );

        edited = true;
      } catch (usernameError) {
        if (
          !isTelegramUserButtonError(
            usernameError
          )
        ) {
          throw usernameError;
        }
      }
    }

    // Третья попытка:
    // убираем проблемную ссылку
    // и добавляем отправку через бота
    if (!edited) {
      await editManagerMessage(
        buildSafeFallbackManagerMarkup(
          replyMarkup,
          order
        )
      );
    }
  }

  return { ok: true };
} catch (editErr) {
      const editMsg = String(editErr?.response?.description || editErr?.message || "").toLowerCase();

      if (editMsg.includes("message to edit not found")) {
  console.warn(
    "[REFRESH MANAGER ORDER MESSAGE][RECREATE]",
    {
      orderId: String(order?._id || ""),
      orderNo: String(order?.orderNo || ""),
      previousChatId: String(messageChatId || ""),
      previousMessageId: Number(messageId || 0),
    }
  );

  const point =
    await resolveOrderNotificationPoint(order);

  const fallbackChatId = String(
    messageChatId ||
    point?.notificationChatId ||
    point?.ordersChatId ||
    ""
  ).trim();

  if (!fallbackChatId) {
    throw editErr;
  }

  return publishFreshManagerOrderMessage();
}

      if (
        editMsg.includes("there is no text in the message to edit") ||
        editMsg.includes("message content is not modified") ||
        editMsg.includes("message is not modified") ||
        editMsg.includes("message can't be edited")
      ) {
try {
  await editCaptionWithContactFallback();

  return { ok: true };
} catch (captionErr) {
  console.error(
    "refreshManagerOrderMessage editMessageCaption error:",
    captionErr
  );
}
      } else {
        console.error("refreshManagerOrderMessage editMessageText error:", editErr);
      }

try {
  await editReplyMarkupWithContactFallback();
} catch (e) {
  const msg = String(
    e?.response?.description ||
      e?.message ||
      ""
  ).toLowerCase();

  if (
    !msg.includes(
      "message is not modified"
    )
  ) {
    console.error(
      "refreshManagerOrderMessage editMessageReplyMarkup error:",
      e
    );
  }
}
    }

    return { ok: true };
  } catch (e) {
    const msg = String(e?.response?.description || e?.message || "").toLowerCase();

    if (msg.includes("message is not modified")) {
      return { ok: true };
    }

    console.error("refreshManagerOrderMessage error:", e);
    return { ok: false, reason: "EDIT_FAILED" };
  }
}

/** Нова картка замовлення в групі точки (@elfduck_store_bot), без редагування старого повідомлення. */
export async function repostManagerOrderToGroup(orderRef) {
  const raw = String(orderRef?._id || orderRef?.orderNo || orderRef || "").trim();
  if (!raw) return { ok: false, reason: "NO_REF" };

  let order = null;
  if (orderRef?._id || /^[a-f0-9]{24}$/i.test(raw)) {
    order = await Order.findById(orderRef?._id || raw);
  }
  if (!order) {
    const orderNo = raw.replace(/^#/, "").toUpperCase();
    order = await Order.findOne({
      orderNo: new RegExp(`^${orderNo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    });
  }
  if (!order) return { ok: false, reason: "NOT_FOUND", ref: raw };

  return refreshManagerOrderMessage(order, { forceRepost: true });
}

export async function sendClientOrderCreatedInfo(order) {
  try {
    if (!order?.userTelegramId || !getActiveUserBots().length) return;

    const orderId = String(order?._id || "").trim();
    const fresh = orderId
      ? await Order.findById(orderId)
          .select({
            userTelegramId: 1,
            orderNo: 1,
            totalZl: 1,
            currency: 1,
            shopBotIndex: 1,
            pickupPointId: 1,
            deliveryType: 1,
            deliveryMethod: 1,
            payment: 1,
            status: 1,
          })
          .lean()
          .catch(() => null)
      : null;

    const live = fresh || order;
    const paymentStatus = String(live?.payment?.status || "unpaid")
      .trim()
      .toLowerCase();
    const paymentMethod = String(live?.payment?.method || "").trim();
    const managerMessageId = Number(
      String(live?.payment?.managerMessageId || "").trim()
    );

    // Якщо клієнт уже встиг обрати оплату в мініапі — не шлемо «виберіть оплату».
    if (
      paymentStatus !== "unpaid" ||
      paymentMethod ||
      (Number.isFinite(managerMessageId) && managerMessageId > 0)
    ) {
      return;
    }

    const orderNo = String(live.orderNo || "").trim();

    const point = await resolveOrderNotificationPoint(live).catch(() => null);
    const pickupPoint = live?.pickupPointId
      ? await PickupPoint.findById(live.pickupPointId).lean().catch(() => null)
      : null;

    const photoPoint = point || pickupPoint || null;

    const photoUrl = firstNonEmptyString(
      getCustomerOrderPhotoByPickupPoint(live, photoPoint),
      getManagerOrderPhotoByPickupPoint(live, photoPoint),
      resolveTelegramMediaUrl("clientOrderPhotoDefault"),
      resolveTelegramMediaUrl("orderPhotoDefault")
    );

    const amountText = `${Number(live.totalZl || 0)} ${escapeHtml(live.currency || "PLN")}`;
    const clientLang = await getClientAppLanguage(live.userTelegramId);
    const clientText = buildAlmostReadyClientMessage({
      lang: clientLang,
      orderNo,
      amountText,
    });

    const extra = {
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };

    const payKeyboard = buildPayOrderWebAppKeyboard(clientLang, live?._id);
    if (payKeyboard) {
      extra.reply_markup = payKeyboard;
    }

    const preferredBotIndex = Number(live?.shopBotIndex);

    const delivery = await sendViaUserShopBot(
      live.userTelegramId,
      async (clientBot) => {
        if (photoUrl) {
          return clientBot.telegram.sendPhoto(
            String(live.userTelegramId),
            { url: photoUrl },
            {
              caption: clientText,
              ...extra,
            }
          );
        }

        return clientBot.telegram.sendMessage(
          String(live.userTelegramId),
          clientText,
          extra
        );
      },
      {
        preferredBotIndex: Number.isFinite(preferredBotIndex)
          ? preferredBotIndex
          : undefined,
      }
    );

    const sentMessageId = String(delivery?.result?.message_id || "").trim();
    if (orderId && sentMessageId) {
      await Order.updateOne(
        { _id: orderId },
        {
          $set: {
            "payment.clientPaymentPromptMessageId": sentMessageId,
            "payment.clientPaymentPromptChatId": String(
              live.userTelegramId || ""
            ),
          },
        }
      ).catch(() => {});
    }
  } catch (e) {
    if (isUserChatUnavailableTelegramError(e)) {
      const errorCode = Number(e?.response?.error_code || 0);
      const description = String(
        e?.response?.description || e?.description || e?.message || ""
      );
      console.warn("sendClientOrderCreatedInfo skipped: user chat is unavailable", {
        orderNo: order?.orderNo,
        telegramId: String(order?.userTelegramId || ""),
        errorCode,
        description,
      });
      return;
    }

    console.error("sendClientOrderCreatedInfo error:", e);
  }
}

/** Прибрати кнопку «Перейти к оплате» після успішного payment-check. */
export async function clearClientPaymentPromptButtons(order) {
  try {
    if (!order?.userTelegramId || !getActiveUserBots().length) return;

    const messageId = Number(
      String(order?.payment?.clientPaymentPromptMessageId || "").trim()
    );
    const chatId = String(
      order?.payment?.clientPaymentPromptChatId ||
        order?.userTelegramId ||
        ""
    ).trim();

    if (!Number.isFinite(messageId) || messageId <= 0 || !chatId) return;

    const clientLang = await getClientAppLanguage(order.userTelegramId);
    const awaitingArrivalConfirm = Boolean(
      order?.payment?.awaitingArrivalConfirm
    ) && !String(order?.arrivalTime || "").trim();
    const updatedText = buildPaymentSubmittedClientMessage({
      lang: clientLang,
      orderNo: order?.orderNo || "",
      awaitingArrivalConfirm,
    });
    const replyMarkup = awaitingArrivalConfirm
      ? buildArrivalConfirmWebAppKeyboard(clientLang, order?._id) || {
          inline_keyboard: [],
        }
      : { inline_keyboard: [] };

    const preferredBotIndex = Number(order?.shopBotIndex);

    await sendViaUserShopBot(
      order.userTelegramId,
      async (clientBot) => {
        try {
          await clientBot.telegram.editMessageCaption(
            chatId,
            messageId,
            undefined,
            updatedText,
            {
              parse_mode: "HTML",
              reply_markup: replyMarkup,
            }
          );
          return true;
        } catch {
          try {
            await clientBot.telegram.editMessageText(
              chatId,
              messageId,
              undefined,
              updatedText,
              {
                parse_mode: "HTML",
                disable_web_page_preview: true,
                reply_markup: replyMarkup,
              }
            );
            return true;
          } catch {
            await clientBot.telegram.editMessageReplyMarkup(
              chatId,
              messageId,
              undefined,
              replyMarkup
            ).catch(() => {});
            return false;
          }
        }
      },
      {
        preferredBotIndex: Number.isFinite(preferredBotIndex)
          ? preferredBotIndex
          : undefined,
      }
    );
  } catch (e) {
    console.error("clearClientPaymentPromptButtons error:", e);
  }
}

const ORDER_PAYMENT_REMINDER_START_DELAY_MS = 5 * 60 * 1000; // 5 минут
const ORDER_PAYMENT_REMINDER_INTERVAL_MS = 35 * 1000; // 35 секунд

Object.assign(globalThis, {
  ORDER_PAYMENT_REMINDER_START_DELAY_MS,
  ORDER_PAYMENT_REMINDER_INTERVAL_MS,
});

