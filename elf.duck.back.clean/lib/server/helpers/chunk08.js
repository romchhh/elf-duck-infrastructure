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
import {
  lineChargeZl,
  merryGiftSheetsDiscountZl,
} from "../../promos/merryOnePlusOne.js";
import { nyOfferSheetsDiscountZl } from "../../promos/newYearOffers.js";
import BroadcastCampaign from "../../../models/BroadcastCampaign.js";
import crmRouter from "../../../routes/crm.js";
import {
  buildPayOrderWebAppKeyboard,
  buildUnpaidPaymentReminderClientMessage,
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

import { bot, userBots, getActiveUserBots } from "../botRegistry.js";

import * as __chunk00 from "./chunk00.js";
import * as __chunk01 from "./chunk01.js";
import * as __chunk02 from "./chunk02.js";
import * as __chunk03 from "./chunk03.js";
import * as __chunk04 from "./chunk04.js";
import * as __chunk05 from "./chunk05.js";
import * as __chunk06 from "./chunk06.js";
import * as __chunk07 from "./chunk07.js";
Object.assign(globalThis, { ...__chunk00, ...__chunk01, ...__chunk02, ...__chunk03, ...__chunk04, ...__chunk05, ...__chunk06, ...__chunk07 });

const {
  isExemptFromPaymentTimeoutAnnul,
  annulOrderBecauseNoPaymentConfirm,
  getCartStockContextId,
  processHeldCashbackRefunds,
} = __chunk07;

function releaseOrderReservedStockSafe(order, options) {
  const fn =
    typeof globalThis.releaseOrderReservedStock === "function"
      ? globalThis.releaseOrderReservedStock
      : null;
  if (!fn) {
    throw new Error("releaseOrderReservedStock unavailable");
  }
  return fn(order, options);
}

const LIQUIDS_SMART_DISCOUNT_PER_ITEM = new Set([5, 10, 15]);
/** Картриджі: ціна з сходинки (30→25/23/20), не бейдж SALE */
const CARTRIDGE_SMART_DISCOUNT_PER_ITEM = new Set([5, 7, 10, 12, 15]);

function isLiquidLikeOrderItem(item = {}) {
  const categoryKey = String(item?.categoryKey || "")
    .trim()
    .toLowerCase();
  if (categoryKey === "liquids") return true;

  const title = `${item?.productTitle1 || ""} ${item?.productTitle2 || ""}`;
  return /\b30\s*ml\b/i.test(title);
}

/** Merry Mi на листі завжди повна ціна (55 / 110), без сходинки 5/10/15. SALE 55→45 має йти в «Скидки». */
function isMerryFixedSheetPriceItem(item = {}) {
  const pk = String(item?.productKey || "")
    .trim()
    .toLowerCase();
  return (
    pk === "merry-mi" ||
    pk === "merry-mi-30k" ||
    pk === "merry-mi-blade-30k"
  );
}

function isSalePromoFlavorForItem(item = {}, flavor = {}) {
  if (flavor?.salePromo === true) return true;

  const categoryKey = String(item?.categoryKey || "")
    .trim()
    .toLowerCase();
  const perItem = Number(flavor?.smartDiscountPerItem || 0);
  const base = Number(flavor?.baseUnitPrice || 0);
  const unit = Number(flavor?.unitPrice || 0);

  if (categoryKey === "cartridges" || categoryKey === "disposables") {
    return false;
  }

  if (isMerryFixedSheetPriceItem(item)) {
    if (base > unit + 0.001) return true;
    if (perItem > 0) return true;
    return false;
  }

  if (isLiquidLikeOrderItem(item)) {
    if (LIQUIDS_SMART_DISCOUNT_PER_ITEM.has(perItem)) return false;
    if (base > unit + 0.001) return true;
    if (perItem > 15) return true;
    return false;
  }

  if (
    LIQUIDS_SMART_DISCOUNT_PER_ITEM.has(perItem) ||
    CARTRIDGE_SMART_DISCOUNT_PER_ITEM.has(perItem)
  ) {
    return false;
  }

  return perItem > 15;
}

export function getCartItemFlavorRows(item = {}) {
  const flavors = Array.isArray(item?.flavors) ? item.flavors : [];

  if (flavors.length) {
    return flavors
      .map((flavor) => ({
        flavorKey: String(
          flavor?.flavorKey ||
            flavor?.key ||
            flavor?.id ||
            flavor?.flavorId ||
            ""
        ).trim(),
        qty: Math.max(0, Number(flavor?.qty || flavor?.quantity || 0)),
      }))
      .filter((row) => row.flavorKey && row.qty > 0);
  }

  const fallbackFlavorKey = String(
    item?.flavorKey ||
      item?.key ||
      item?.flavorId ||
      ""
  ).trim();

  const fallbackQty = Math.max(0, Number(item?.qty || item?.quantity || 0));

  return fallbackFlavorKey && fallbackQty > 0
    ? [{ flavorKey: fallbackFlavorKey, qty: fallbackQty }]
    : [];
}

export async function releaseReservedStockForCart(cart) {
  if (!cart || !Array.isArray(cart?.items) || !cart.items.length) {
    return { ok: true, released: 0 };
  }

  const contextId = getCartStockContextId(cart);

  if (!contextId) {
    return { ok: false, reason: "NO_CONTEXT_ID", released: 0 };
  }

  const pickupPointIds = await getSyncedPickupPointIdsByAnyPoint(contextId);

  if (!pickupPointIds.length) {
    return { ok: false, reason: "NO_PICKUP_POINT_IDS", released: 0 };
  }

  let released = 0;

  for (const item of cart.items) {
    const productKey = String(item?.productKey || "").trim();
    if (!productKey) continue;

    const flavorRows = getCartItemFlavorRows(item);
    if (!flavorRows.length) continue;

    const product = await Product.findOne({ productKey });
    if (!product) continue;

    let changed = false;
    const productFlavors = Array.isArray(product?.flavors) ? product.flavors : [];

    for (const cartFlavor of flavorRows) {
      const flavorKey = String(cartFlavor?.flavorKey || "").trim();
      const qty = Math.max(0, Number(cartFlavor?.qty || 0));

      if (!flavorKey || qty <= 0) continue;

      const productFlavor = productFlavors.find((flavor) => {
        return String(
          flavor?.flavorKey ||
            flavor?.key ||
            flavor?._id ||
            ""
        ).trim() === flavorKey;
      });

      if (!productFlavor) continue;

      productFlavor.stockByPickupPoint = Array.isArray(productFlavor?.stockByPickupPoint)
        ? productFlavor.stockByPickupPoint
        : [];

      for (const pickupPointId of pickupPointIds) {
        const stockRow = productFlavor.stockByPickupPoint.find((row) => {
          return String(row?.pickupPointId || "").trim() === String(pickupPointId || "").trim();
        });

        if (!stockRow) continue;

        const currentReserved = Math.max(0, Number(stockRow?.reservedQty || 0));
        const nextReserved = Math.max(0, currentReserved - qty);
        const diff = currentReserved - nextReserved;

        if (diff > 0) {
          stockRow.reservedQty = nextReserved;
          released += diff;
          changed = true;
        }
      }
    }

    if (changed) {
      product.markModified("flavors");
      await product.save();
      cacheInvalidate("products:");
    }
  }

  return { ok: true, released };
}

export async function processStaleCarts() {
  // Бронювання в кошику вимкнено — автоочищення за таймером не потрібне.
  return;

  try {
    const timeoutMinutes = Math.max(1, Number(CART_AUTO_CLEAR_AFTER_MINUTES || 10));
    const cutoff = new Date(Date.now() - timeoutMinutes * 60 * 1000);

    const now = new Date();

    const staleCarts = await Cart.find({
      items: { $exists: true, $ne: [] },
      $or: [
        { cartAutoClearAt: { $lte: now } },
        {
          cartAutoClearAt: { $exists: false },
          updatedAt: { $lte: cutoff },
        },
        {
          cartAutoClearAt: null,
          updatedAt: { $lte: cutoff },
        },
      ],
    });

    for (const cart of staleCarts) {
      try {
        const releaseResult = await releaseReservedStockForCart(cart);

        console.log("[CART AUTO CLEAR] release result", {
          cartId: String(cart?._id || ""),
          ok: releaseResult?.ok,
          reason: releaseResult?.reason || "",
          released: Number(releaseResult?.released || 0),
          checkout: cart?.checkout || {},
          firstItem: Array.isArray(cart?.items) && cart.items.length ? cart.items[0] : null,
        });

        if (releaseResult?.ok === false && cart?.checkoutPickupPointId) {
          releaseResult = await releaseReservedStockForCart({
            ...cart.toObject?.() ? cart.toObject() : cart,
            stockContextId: String(cart.checkoutPickupPointId),
            reservedContextId: String(cart.checkoutPickupPointId),
          });
          console.log("[CART AUTO CLEAR] release retry via checkoutPickupPointId", {
            cartId: String(cart?._id || ""),
            ok: releaseResult?.ok,
            released: Number(releaseResult?.released || 0),
          });
        }

        if (releaseResult?.ok === false) {
          console.warn("[CART AUTO CLEAR] release failed — cart cleared anyway (check reservedQty)", {
            cartId: String(cart?._id || ""),
            reason: releaseResult?.reason || "",
            telegramId: String(cart?.telegramId || ""),
          });
        }

        cart.items = [];

        cart.checkout = {};

        cart.stockContextId = "";

        cart.reservedContextId = "";

        cart.cartAutoClearAt = null;

        cart.staleClearedAt = new Date();

        await cart.save();
      } catch (cartErr) {
        console.error("processStaleCarts cart error:", cartErr);
      }
    }

    if (staleCarts.length > 0) {
      console.log(`[CART AUTO CLEAR] cleared stale carts: ${staleCarts.length}`);
    }
  } catch (e) {
    console.error("processStaleCarts error:", e);
  }
}

export async function processOrdersWithoutPaymentConfirm() {
  let annulled = 0;
  let orphansReleased = 0;

  try {
    const rawTimeout = Number(
      process.env.ORDER_PAYMENT_CONFIRM_TIMEOUT_MINUTES || 10
    );
    const timeoutMinutes = Number.isFinite(rawTimeout) && rawTimeout > 0
      ? rawTimeout
      : 10;

    const now = Date.now();

    const timeoutMs =
      timeoutMinutes * 60 * 1000;

    const fiveMinutesMs =
      5 * 60 * 1000;

    const nineMinutesMs =
      9 * 60 * 1000;

    /*
     * Берём только заказы старше 5 минут.
     * Более свежие пока не требуют ни напоминания,
     * ни аннуляции.
     */
    const pendingOrders = await Order.find({
      status: {
        $in: ["created", "processing"],
      },

      "payment.status": "unpaid",

      $or: [
        { "payment.method": { $exists: false } },
        { "payment.method": null },
        { "payment.method": "" },
      ],

      createdAt: {
        $lte: new Date(
          now - fiveMinutesMs
        ),
      },
    });

    for (const order of pendingOrders) {
      try {
        const createdAtMs =
          new Date(
            order?.createdAt
          ).getTime();

        if (!Number.isFinite(createdAtMs)) {
          console.warn(
            "processOrdersWithoutPaymentConfirm invalid createdAt:",
            {
              orderId: String(
                order?._id || ""
              ),

              orderNo: String(
                order?.orderNo || ""
              ),

              createdAt:
                order?.createdAt,
            }
          );

          continue;
        }

        const orderAgeMs =
          now - createdAtMs;

        if (isExemptFromPaymentTimeoutAnnul(order)) {
          continue;
        }

        /*
         * Сначала проверяем аннуляцию.
         *
         * Если заказу уже 10 минут
         * или значение из env,
         * старое поведение сохраняется.
         */
        if (orderAgeMs >= timeoutMs) {
          const annulResult = await annulOrderBecauseNoPaymentConfirm(
            order,
            {
              reason:
                "NO_PAYMENT_CONFIRM_TIMEOUT",
            }
          );
          if (annulResult?.ok) {
            annulled += 1;
            console.log("[PAYMENT TIMEOUT ANNUL]", {
              orderNo: String(order?.orderNo || ""),
              ageMin: Math.round(orderAgeMs / 60000),
            });
          }

          continue;
        }

        const payment =
          order?.payment?.toObject?.() ||
          order?.payment ||
          {};

        /*
         * Первое напоминание:
         * после 5 минут,
         * но до 9 минут.
         */
        const shouldSendFiveMinuteReminder =
          orderAgeMs >= fiveMinutesMs &&
          orderAgeMs < nineMinutesMs &&
          !payment
            ?.paymentReminder5SentAt;

        /*
         * Второе напоминание:
         * после 9 минут,
         * но до аннуляции.
         */
        const shouldSendNineMinuteReminder =
          orderAgeMs >= nineMinutesMs &&
          orderAgeMs < timeoutMs &&
          !payment
            ?.paymentReminder9SentAt;

        if (
          !shouldSendFiveMinuteReminder &&
          !shouldSendNineMinuteReminder
        ) {
          continue;
        }

        const freshOrder = await Order.findById(
          order._id
        );

        if (!freshOrder) {
          continue;
        }

        const freshOrderStatus = String(
          freshOrder?.status || ""
        )
          .trim()
          .toLowerCase();

        const freshPaymentStatus = String(
          freshOrder?.payment?.status || ""
        )
          .trim()
          .toLowerCase();

        const freshPaymentMethod = String(
          freshOrder?.payment?.method || ""
        ).trim();

        const canSendPaymentReminder =
          ["created", "processing"].includes(
            freshOrderStatus
          ) &&
          freshPaymentStatus === "unpaid" &&
          !freshPaymentMethod;

        if (!canSendPaymentReminder) {
          continue;
        }

        if (!freshOrder?.userTelegramId) {
          console.warn(
            "processOrdersWithoutPaymentConfirm reminder skipped:",
            {
              orderId: String(
                freshOrder?._id || ""
              ),

              orderNo: String(
                freshOrder?.orderNo || ""
              ),

              reason: "NO_TELEGRAM_ID",
            }
          );

          continue;
        }

        if (!getActiveUserBots().length) {
          console.warn(
            "processOrdersWithoutPaymentConfirm reminder skipped:",
            {
              orderId: String(freshOrder?._id || ""),
              orderNo: String(freshOrder?.orderNo || ""),
              reason: "NO_USER_BOT",
            }
          );
          continue;
        }

        const clientLang = await getClientAppLanguage(
          freshOrder?.userTelegramId
        );
        const reminderText = buildUnpaidPaymentReminderClientMessage({
          lang: clientLang,
          orderNo: freshOrder?.orderNo || "—",
          urgent: shouldSendNineMinuteReminder,
        });
        const reminderReplyMarkup = buildPayOrderWebAppKeyboard(
          clientLang,
          freshOrder?._id
        );

        /*
         * Сначала отправляем.
         * Только после успешной отправки
         * сохраняем отметку.
         */

        const stillUnpaidOrder =
          await Order.findOne({
            _id: freshOrder._id,

            status: {
              $in: ["created", "processing"],
            },

            "payment.status": "unpaid",

            $or: [
              { "payment.method": { $exists: false } },
              { "payment.method": null },
              { "payment.method": "" },
            ],
          });

        if (!stillUnpaidOrder) {
          continue;
        }

        const reminderPreferredBotIndex = Number(
          stillUnpaidOrder?.shopBotIndex
        );

        const reminderSend = await sendViaUserShopBot(
          stillUnpaidOrder.userTelegramId,
          (clientBot) =>
            clientBot.telegram.sendMessage(
              String(stillUnpaidOrder.userTelegramId),
              reminderText,
              {
                parse_mode: "HTML",
                disable_web_page_preview: true,
                ...(reminderReplyMarkup
                  ? { reply_markup: reminderReplyMarkup }
                  : {}),
              }
            ),
          {
            preferredBotIndex: Number.isFinite(reminderPreferredBotIndex)
              ? reminderPreferredBotIndex
              : undefined,
          }
        );

        const freshPayment =
          stillUnpaidOrder?.payment
            ?.toObject?.() ||
          stillUnpaidOrder?.payment ||
          {};

        if (
          shouldSendNineMinuteReminder
        ) {
          stillUnpaidOrder.payment = {
            ...freshPayment,

            paymentReminder9SentAt:
              new Date(),
          };
        } else {
          stillUnpaidOrder.payment = {
            ...freshPayment,

            paymentReminder5SentAt:
              new Date(),
          };
        }

        stillUnpaidOrder.markModified?.(
          "payment"
        );

        await stillUnpaidOrder.save();

        console.log(
          "[PAYMENT REMINDER SENT]",
          {
            orderId: String(
              stillUnpaidOrder?._id || ""
            ),

            orderNo: String(
              stillUnpaidOrder?.orderNo || ""
            ),

            reminderMinute:
              shouldSendNineMinuteReminder
                ? 9
                : 5,

            userTelegramId: String(
              stillUnpaidOrder?.userTelegramId || ""
            ),

            shopBotIndex: reminderSend?.botIndex,
          }
        );
      } catch (orderError) {
        console.error(
          "processOrdersWithoutPaymentConfirm order error:",
          {
            orderId: String(
              order?._id || ""
            ),

            orderNo: String(
              stillUnpaidOrder?.orderNo || ""
            ),

            error:
              orderError?.response
                ?.description ||
              orderError?.message ||
              orderError,
          }
        );
      }
    }

    /*
     * Після вибору способу оплати замовлення лишається у менеджера.
     * Повернення в асортимент: таймаут без способу оплати, відхилення або «заказ отменен».
     */

    // Аннульовані, але резерв так і не зняли (збій release / рестарт mid-job)
    const orphanAnnulled = await Order.find({
      status: "annulled",
      stockReservedAt: { $ne: null },
      $and: [
        {
          $or: [
            { stockReleasedAt: null },
            { stockReleasedAt: { $exists: false } },
          ],
        },
        {
          $or: [
            { stockCommittedAt: null },
            { stockCommittedAt: { $exists: false } },
          ],
        },
      ],
    })
      .sort({ createdAt: 1 })
      .limit(40);

    for (const orphan of orphanAnnulled) {
      try {
        const ok = await releaseOrderReservedStockSafe(orphan, { force: true });
        if (!ok) continue;
        orphan.stockReleasedAt = new Date();
        await orphan.save();
        orphansReleased += 1;
        console.log("[PAYMENT TIMEOUT] released orphan annulled reserve", {
          orderNo: String(orphan?.orderNo || ""),
        });
      } catch (orphanErr) {
        console.error(
          "processOrdersWithoutPaymentConfirm orphan release error:",
          orphanErr
        );
      }
    }

    // Додатковий прохід (основний швидкий цикл — processHeldCashbackRefunds кожні 10с).
    const held = await processHeldCashbackRefunds();

    return {
      ok: true,
      annulled,
      orphansReleased,
      cashbackRefunded: Number(held?.refunded || 0),
    };
  } catch (e) {
    console.error(
      "processOrdersWithoutPaymentConfirm error:",
      e
    );
    return { ok: false, annulled, orphansReleased, error: String(e?.message || e) };
  }
}

// async function updateManagerOrderChannelMessage(order, options = {}) {
//   try {
//     if (!bot || !order) return false;

//     const messageChatId = String(
//       order?.payment?.managerMessageChatId ||
//       order?.managerMessageChatId ||
//       order?.managerChannelChatId ||
//       order?.notificationChatId ||
//       order?.managerNotificationChatId ||
//       order?.managerChatId ||
//       ""
//     ).trim();

//     const messageId = Number(
//       order?.payment?.managerMessageId ||
//       order?.managerMessageId ||
//       order?.managerChannelMessageId ||
//       order?.notificationMessageId ||
//       order?.managerNotificationMessageId ||
//       order?.managerMsgId ||
//       0
//     );

//     console.log("[MANAGER MSG UPDATE]", {
//       orderId: String(order?._id || ""),
//       messageChatId,
//       messageId,
//       paymentManagerMessageChatId: order?.payment?.managerMessageChatId,
//       paymentManagerMessageId: order?.payment?.managerMessageId,
//       managerMessageChatId: order?.managerMessageChatId,
//       managerMessageId: order?.managerMessageId,
//     });

//     if (!messageChatId || !messageId) return false;

//     const cancelSource = String(options?.cancelSource || "").trim().toLowerCase();

//     const statusLabel =
//       cancelSource === "client"
//         ? "❌ Отменен клиентом"
//         : cancelSource === "manager"
//         ? "❌ Отменен менеджером"
//         : "❌ Отменен";

//     const dateText = formatOrderDate(order?.createdAt || new Date());
//     const orderNo = escapeHtml(order?.orderNo || order?._id || "Заказ");
//     const totalText = Number(order?.totalZl || 0).toFixed(2);

//     const deliveryType = String(order?.deliveryType || "").trim();
//     const deliveryMethod = String(order?.deliveryMethod || "").trim();

//     const pickupTitle = escapeHtml(
//       order?.pickupPointTitle || order?.pickupPointAddress || ""
//     );
//     const courierAddress = escapeHtml(order?.courierAddress || "");
//     const arrivalTime = escapeHtml(order?.arrivalTime || "");
//     const inpostData = order?.inpostData || {};

//     const userName = escapeHtml(
//       order?.userSnapshot?.displayName ||
//       order?.userSnapshot?.firstName ||
//       order?.userFirstName ||
//       order?.userName ||
//       "Клиент"
//     );

//     const userTelegramId = escapeHtml(order?.userTelegramId || "");

//     const lines = [];
//     lines.push(`🧾 <b>Заказ ${orderNo}</b>`);
//     lines.push(`Статус: <b>${statusLabel}</b>`);
//     lines.push(`Создан: <b>${dateText}</b>`);
//     lines.push(
//       `Клиент: <b>${userName}</b>${userTelegramId ? ` (${userTelegramId})` : ""}`
//     );
//     lines.push(`Сумма: <b>${totalText} zł</b>`);

//     if (deliveryType === "pickup") {
//       lines.push(`Получение: <b>Самовывоз</b>${pickupTitle ? ` — ${pickupTitle}` : ""}`);
//       if (arrivalTime) lines.push(`Время прибытия: <b>${arrivalTime}</b>`);
//     } else if (deliveryType === "delivery") {
//       if (deliveryMethod === "inpost") {
//         lines.push(`Получение: <b>Доставка · InPost</b>`);

//         const fullName = escapeHtml(inpostData?.fullName || "");
//         const phone = escapeHtml(inpostData?.phone || "");
//         const email = escapeHtml(inpostData?.email || "");
//         const city = escapeHtml(inpostData?.city || "");
//         const lockerAddress = escapeHtml(inpostData?.lockerAddress || "");

//         if (fullName) lines.push(`Имя: <b>${fullName}</b>`);
//         if (phone) lines.push(`Телефон: <b>${phone}</b>`);
//         if (email) lines.push(`Email: <b>${email}</b>`);
//         if (city) lines.push(`Город: <b>${city}</b>`);
//         if (lockerAddress) lines.push(`Пачкомат: <b>${lockerAddress}</b>`);
//       } else {
//         lines.push(`Получение: <b>Доставка · Курьер</b>`);
//         if (courierAddress) lines.push(`Адрес: <b>${courierAddress}</b>`);
//       }
//     }

//     const items = Array.isArray(order?.items) ? order.items : [];
//     if (items.length) {
//       lines.push("");
//       lines.push("<b>Позиции:</b>");

//       for (const item of items) {
//         const productTitle = escapeHtml(
//           item?.productTitle1 ||
//           item?.productTitle ||
//           item?.title ||
//           item?.productKey ||
//           "Товар"
//         );

//         const flavorRows = Array.isArray(item?.flavors) ? item.flavors : [];

//         if (flavorRows.length) {
//           for (const fl of flavorRows) {
//             const flavorLabel = escapeHtml(
//               fl?.flavorLabel || fl?.label || fl?.flavorKey || "Вкус"
//             );
//             const qty = Math.max(1, Number(fl?.qty || 1));
//             const unitPrice = Number(fl?.unitPrice || item?.unitPrice || 0).toFixed(2);

//             lines.push(`• ${productTitle} — ${flavorLabel} × ${qty} (${unitPrice} zł)`);
//           }
//         } else {
//           const flavorLabel = escapeHtml(item?.flavorLabel || item?.flavorKey || "");
//           const qty = Math.max(1, Number(item?.qty || 1));
//           const unitPrice = Number(item?.unitPrice || 0).toFixed(2);

//           lines.push(
//             `• ${productTitle}${flavorLabel ? ` — ${flavorLabel}` : ""} × ${qty} (${unitPrice} zł)`
//           );
//         }
//       }
//     }

//   const nextText = lines.join("\n");

//   try {
//     await bot.telegram.editMessageText(
//       messageChatId,
//       messageId,
//       undefined,
//       nextText,
//       {
//         parse_mode: "HTML",
//         disable_web_page_preview: true,
//         reply_markup: { inline_keyboard: [] },
//       }
//     );
//   } catch (editTextErr) {
//     console.error("updateManagerOrderChannelMessage editMessageText error:", editTextErr);

//     try {
//       await bot.telegram.editMessageReplyMarkup(messageChatId, messageId, undefined, {
//         inline_keyboard: [],
//       });
//     } catch (editMarkupErr) {
//       console.error("updateManagerOrderChannelMessage editMessageReplyMarkup error:", editMarkupErr);
//     }

//     try {
//       await bot.telegram.sendMessage(messageChatId, nextText, {
//         parse_mode: "HTML",
//         disable_web_page_preview: true,
//       });
//     } catch (sendFallbackErr) {
//       console.error("updateManagerOrderChannelMessage fallback sendMessage error:", sendFallbackErr);
//     }
//   }

//     return true;
//   } catch (e) {
//     console.error("updateManagerOrderChannelMessage error:", e);
//     return false;
//   }
// }

/** Чат для вечірньої СТАТИСТИКИ ДНЯ; якщо statsChatId порожній — канал замовлень. */
export function getPointStatsChatId(point) {
  const statsChatId = String(point?.statsChatId || "").trim();
  if (statsChatId) return statsChatId;
  return String(point?.notificationChatId || "").trim();
}

export function getWarsawDayKey(dateLike = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(dateLike));

  const year = parts.find((p) => p.type === "year")?.value || "0000";
  const month = parts.find((p) => p.type === "month")?.value || "00";
  const day = parts.find((p) => p.type === "day")?.value || "00";

  return `${year}-${month}-${day}`;
}

export function getWarsawTimeHHMM(dateLike = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    hour12: false,
  }).formatToParts(new Date(dateLike));

  let hour = parts.find((p) => p.type === "hour")?.value || "00";
  const minute = parts.find((p) => p.type === "minute")?.value || "00";
  // Деякі ICU віддають 24:00 замість 00:00 — інакше порівняння часу зриває звіт.
  if (hour === "24") hour = "00";

  return `${hour}:${minute}`;
}

function normalizeStatsClockHHMM(raw) {
  const match = String(raw || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return "";
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Найпізніший кінець графіка на день (to / openTo / periods). */
export function getScheduleEndHHMM(rawSchedule) {
  if (!rawSchedule || rawSchedule.isOpen === false) return "";

  const candidates = [rawSchedule.to, rawSchedule.openTo];
  const periods = Array.isArray(rawSchedule.periods) ? rawSchedule.periods : [];
  for (const period of periods) {
    candidates.push(period?.to, period?.openTo);
  }

  let best = "";
  let bestMinutes = -1;
  for (const value of candidates) {
    const hhmm = normalizeStatsClockHHMM(value);
    if (!hhmm) continue;
    const minutes = parseWarsawTimeToMinutes(hhmm);
    if (minutes == null || minutes < bestMinutes) continue;
    bestMinutes = minutes;
    best = hhmm;
  }
  return best;
}

export function parseWarsawTimeToMinutes(hhmm) {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function getWarsawTimeMinutes(dateLike = new Date()) {
  return parseWarsawTimeToMinutes(getWarsawTimeHHMM(dateLike)) ?? 0;
}

/** Сума позицій замовлення (без доставки і без подарунків 1+1=3). */
export function getOrderItemsSubtotalZl(order) {
  let sum = 0;
  for (const row of order?.items || []) {
    for (const flavor of row?.flavors || []) {
      sum += lineChargeZl(flavor);
    }
  }
  return Number(sum.toFixed(2));
}

/**
 * Номінал подарунків 1+1=3. У «Скидки» не йде: штуки вже в «Брак»,
 * а каса рахує лише оплачені позиції за каталожною ціною.
 */
export function getOrderMerryGiftDiscountZl(order) {
  return merryGiftSheetsDiscountZl(order?.items || []);
}

export function getPointStatsSendTime(point, dateLike = new Date()) {
  const todayKey = getWarsawDayKey(dateLike);

  const rawSchedule =
    point?.scheduleByDate?.[todayKey] ||
    point?.scheduleByDate?.get?.(todayKey) ||
    null;

  if (rawSchedule?.isOpen === false) {
    return null;
  }

  const pointKey = String(point?.key || "")
    .split(/[,;]/)[0]
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");

  /*
   * Курʼєр: звіт / закриття зміни завжди о 00:00 (Варшава),
   * незалежно від openTo у графіку (раніше підтягувало 22:00).
   */
  if (pointKey === "delivery") {
    return "00:00";
  }

  // Самовывіз / InPost: звіт у час закриття графіка (:00), не за 10 хв і не в statsSendTime.
  const scheduleEnd = getScheduleEndHHMM(rawSchedule);
  if (scheduleEnd) return scheduleEnd;

  const fallback = normalizeStatsClockHHMM(
    point?.statsSendTime ||
      point?.workEnd ||
      point?.closeTime ||
      point?.workingHours?.to ||
      point?.schedule?.endTime ||
      "23:59"
  );

  return fallback || "23:59";
}

export function getOrderPointMatch(point) {
  const pointKey = String(point?.key || "").trim().replace(/,+$/, "");

  if (pointKey === "delivery") {
    return { deliveryType: "delivery", deliveryMethod: "courier" };
  }

  if (pointKey === "delivery-2") {
    return { deliveryType: "delivery", deliveryMethod: "inpost" };
  }

  return {
    deliveryType: "pickup",
    pickupPointId: point?._id,
  };
}

export { shouldCountOrderInDailyStats } from "./orderStatsDay.js";

/** Smart price + SALE (base − paid), без реферальной части */
export function getOrderSmartDiscountTotalZl(order) {
  return Number(
    (Array.isArray(order?.items) ? order.items : [])
      .reduce((orderSum, item) => {
        const flavors = Array.isArray(item?.flavors) ? item.flavors : [];
        return (
          orderSum +
          flavors.reduce((flavorSum, flavor) => {
            const offerKey = String(flavor?.offerKey || "").trim();
            if (offerKey === "ny-pod-liquid" || offerKey === "ny-111") {
              return flavorSum;
            }
            const explicitSmartDiscount = Number(flavor?.smartDiscountTotalZl || 0);
            if (explicitSmartDiscount > 0) {
              return flavorSum + explicitSmartDiscount;
            }

            const qty = Math.max(1, Number(flavor?.qty || 1));
            const originalBasePrice = Number(flavor?.baseUnitPrice || 0);
            const finalUnitPrice = Number(flavor?.unitPrice || 0);
            const referralDiscountTotal = Number(
              flavor?.referralFirstOrderDiscountTotalZl || 0
            );

            if (originalBasePrice <= 0 || finalUnitPrice <= 0) {
              return flavorSum;
            }

            const totalPriceDelta = Math.max(
              0,
              (originalBasePrice - finalUnitPrice) * qty
            );
            const smartOnlyDiscount = Math.max(
              0,
              totalPriceDelta - referralDiscountTotal
            );

            return flavorSum + smartOnlyDiscount;
          }, 0)
        );
      }, 0)
      .toFixed(2)
  );
}

/** SALE (бейдж SALE, напр. 55→30): у «Скидки», не в колонках 1/2/3-4/5. */
export function getOrderSalePromoDiscountTotalZl(order) {
  return Number(
    (Array.isArray(order?.items) ? order.items : [])
      .reduce((orderSum, item) => {
        const flavors = Array.isArray(item?.flavors) ? item.flavors : [];
        return (
          orderSum +
          flavors.reduce((flavorSum, flavor) => {
            const offerKey = String(flavor?.offerKey || "").trim();
            if (offerKey === "ny-pod-liquid" || offerKey === "ny-111") {
              return flavorSum;
            }
            if (!isSalePromoFlavorForItem(item, flavor)) return flavorSum;

            const qty = Math.max(1, Number(flavor?.qty || 1));
            const gift = Math.min(qty, Math.max(0, Number(flavor?.giftQty || 0)));
            const paidQty = Math.max(0, qty - gift);
            const base = Number(flavor?.baseUnitPrice || 0);
            const unit = Number(flavor?.unitPrice || 0);
            const referral = Number(
              flavor?.referralFirstOrderDiscountTotalZl || 0
            );

            const explicit = Number(flavor?.smartDiscountTotalZl || 0);
            if (explicit > 0) return flavorSum + explicit;

            if (base > 0 && unit > 0) {
              const fromPrices = Math.max(0, (base - unit) * paidQty - referral);
              if (fromPrices > 0) return flavorSum + fromPrices;
            }

            const perItem = Number(flavor?.smartDiscountPerItem || 0);
            if (
              perItem > 0 &&
              !LIQUIDS_SMART_DISCOUNT_PER_ITEM.has(perItem)
            ) {
              return flavorSum + Math.max(0, perItem * paidQty - referral);
            }

            return flavorSum;
          }, 0)
        );
      }, 0)
      .toFixed(2)
  );
}

/**
 * Сумма для колонки «Скидки» в Google Sheets и Telegram-статистике.
 * Реф + кешбек + промокод + акція SALE (60→30).
 * Смарт-сходинка [1]/[2]/[3-4]/[5] і подарунки Merry Mi (вони в «Брак») — не тут.
 * Окремі колонки кешбеку і промокоду — з наступного місяця, зараз усе в «Скидки».
 */
export function getOrderSheetsDiscountTotalZl(order) {
  const cashback = Number(order?.payment?.cashbackAppliedZl || 0);
  const referral = Number(order?.payment?.referralFirstOrderDiscountTotalZl || 0);
  const promoCode = Math.max(0, Number(order?.payment?.promoDiscountZl || 0));
  const salePromo = getOrderSalePromoDiscountTotalZl(order);
  const nyBundle = nyOfferSheetsDiscountZl(order);
  return Number((cashback + referral + promoCode + salePromo + nyBundle).toFixed(2));
}

const KASA_PLN_SANITY_RATIO = 1.15;

/** Сума до оплати в PLN: total − промокод − кешбек. */
export function getOrderPayablePlnZl(order) {
  const payment = order?.payment || {};
  const totalZl = Number(order?.totalZl || 0);
  const promoZl = Math.max(0, Number(payment?.promoDiscountZl || 0));
  const cashbackZl = Math.max(0, Number(payment?.cashbackAppliedZl || 0));

  if (payment?.cashbackFullyPaid === true) {
    return 0;
  }

  return Number(Math.max(0, totalZl - promoZl - cashbackZl).toFixed(2));
}

function isLikelyPlnMislabeledAsForeign(displayAmount, payablePln) {
  const amount = Number(displayAmount || 0);
  const pln = Number(payablePln || 0);
  if (amount <= 0 || pln <= 0) return false;
  return amount >= pln * 0.95;
}

/**
 * Сума в USDT для відображення (реквізити / Telegram під способом оплати).
 * Якщо в БД збережли PLN як USDT — рахуємо з курсу.
 */
export function resolveOrderUsdtPaymentAmount(order) {
  const payment = order?.payment || {};
  const payablePln = getOrderPayablePlnZl(order);
  const amount = Number(payment?.managerDisplayAmount || 0);
  const rate = Number(payment?.managerDisplayRate || 0);
  const currency = String(payment?.managerDisplayCurrency || "")
    .trim()
    .toUpperCase();

  if (String(payment?.method || "").trim().toLowerCase() !== "crypto") {
    return null;
  }

  if (currency === "USDT" && amount > 0 && !isLikelyPlnMislabeledAsForeign(amount, payablePln)) {
    return Number(amount.toFixed(2));
  }

  if (rate > 0 && payablePln > 0) {
    return Number((payablePln / rate).toFixed(2));
  }

  return null;
}

export function resolveOrderUahPaymentAmount(order) {
  const payment = order?.payment || {};
  const payablePln = getOrderPayablePlnZl(order);
  const amount = Number(payment?.managerDisplayAmount || 0);
  const rate = Number(payment?.managerDisplayRate || 0);
  const currency = String(payment?.managerDisplayCurrency || "")
    .trim()
    .toUpperCase();

  if (String(payment?.method || "").trim().toLowerCase() !== "ua_card") {
    return null;
  }

  if (currency === "UAH" && amount > 0 && !isLikelyPlnMislabeledAsForeign(amount, payablePln)) {
    return Number(amount.toFixed(2));
  }

  if (rate > 0 && payablePln > 0) {
    return Number((payablePln * rate).toFixed(2));
  }

  return null;
}

/** «Сумма заказа» у повідомленнях менеджеру — завжди в zł. */
export function formatManagerOrderTotalZlText(order) {
  const pln = getOrderPayablePlnZl(order);
  return `${pln.toFixed(2)} zł`;
}

/** Другий рядок під способом оплати (USDT / UAH), або null. */
export function formatManagerForeignPaymentSubline(order) {
  const usdt = resolveOrderUsdtPaymentAmount(order);
  if (usdt != null) {
    return `${usdt.toFixed(2)} USDT`;
  }

  const uah = resolveOrderUahPaymentAmount(order);
  if (uah != null) {
    return `${uah.toFixed(2)} UAH`;
  }

  return null;
}

function clampKasaToOrderTotalZl(kasaPln, totalZl) {
  const kasa = Number(kasaPln || 0);
  const total = Number(totalZl || 0);
  if (total <= 0 || kasa <= 0) return kasa;
  if (kasa > total * KASA_PLN_SANITY_RATIO) {
    return Number(total.toFixed(2));
  }
  return Number(kasa.toFixed(2));
}

/**
 * PLN «Касса» для Telegram / звірок.
 * База — order.totalZl (і залишок після кешбеку); foreign display конвертується в PLN.
 * Якщо в payment лишилось UAH-суму з currency=PLN — обрізаємо до totalZl.
 */
export function getOrderKasaPlnZl(order) {
  const payment = order?.payment || {};
  const totalZl = Number(order?.totalZl || 0);

  if (payment?.cashbackFullyPaid === true) {
    return 0;
  }

  const cashbackAppliedZl = Number(payment?.cashbackAppliedZl || 0);
  const promoZl = Math.max(0, Number(payment?.promoDiscountZl || 0));
  const netAfterPromoZl = Math.max(0, totalZl - promoZl);

  if (cashbackAppliedZl > 0) {
    return clampKasaToOrderTotalZl(getOrderPayablePlnZl(order), netAfterPromoZl);
  }

  const managerDisplayCurrency = String(payment?.managerDisplayCurrency || "PLN")
    .trim()
    .toUpperCase();

  const managerDisplayAmount = Number(payment?.managerDisplayAmount || 0);
  const managerDisplayRate = Number(payment?.managerDisplayRate || 0);

  if (managerDisplayCurrency === "UAH") {
    if (managerDisplayAmount > 0 && managerDisplayRate > 0) {
      return clampKasaToOrderTotalZl(
        managerDisplayAmount / managerDisplayRate,
        totalZl
      );
    }
    return Number(totalZl.toFixed(2));
  }

  if (managerDisplayCurrency === "USDT") {
    const payablePln = getOrderPayablePlnZl(order);
    if (managerDisplayAmount > 0 && managerDisplayRate > 0) {
      if (isLikelyPlnMislabeledAsForeign(managerDisplayAmount, payablePln)) {
        return clampKasaToOrderTotalZl(managerDisplayAmount, totalZl);
      }
      return clampKasaToOrderTotalZl(
        managerDisplayAmount * managerDisplayRate,
        totalZl
      );
    }
    return Number(totalZl.toFixed(2));
  }

  if (managerDisplayAmount > 0) {
    return clampKasaToOrderTotalZl(managerDisplayAmount, netAfterPromoZl);
  }

  return Number(netAfterPromoZl.toFixed(2));
}

export function allocateCashbackBySubtotal(orderTotal, orderCashback, itemSubtotal) {
  const total = Number(orderTotal || 0);
  const cashback = Number(orderCashback || 0);
  const subtotal = Number(itemSubtotal || 0);

  if (total <= 0 || cashback <= 0 || subtotal <= 0) return 0;
  return Number(((cashback * subtotal) / total).toFixed(2));
}

export function normalizeStatsSheetModelName(input) {
  return String(input || "")
    .trim()
    .toUpperCase()
    .replace(/🦆/g, "")
    .replace(/\bELF\s+DUCK\s+D3\b/g, "ELF D3")
    .replace(/\bELF\s+DUCK\s+1500\b/g, "1500")
    .replace(/\bELF\s+DUCK\s+2000\b/g, "2000")
    .replace(/\bELF\s+DUCK\s+3000\s+RI\b/g, "3000 RI")
    .replace(/\bELF\s+DUCK\s+3000\b/g, "3000 RI")
    .replace(/\bELF\s+3000\b/g, "3000 RI")
    .replace(/\bCHASER\s+BLACK\b/g, "BLACK")
    .replace(/\bCHASER\s+FOR\s+PODS\b/g, "FOR PODS")
    .replace(/\b30\s*ML\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

