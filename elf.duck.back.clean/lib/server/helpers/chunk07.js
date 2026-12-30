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
import {
  getOrderStatsFulfillmentKind,
  getWarsawDayKey,
  isPickupArrivalNotifyStale,
} from "./orderStatsDay.js";
import { isOrderEligibleForEarnedCashback } from "../../cashback/eligibility.js";
import { compareCashbackLedgerSpendOrder } from "../../cashback/ledgerSpendOrder.js";
import crmRouter from "../../../routes/crm.js";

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

import * as __chunk00 from "./chunk00.js";
import * as __chunk01 from "./chunk01.js";
import * as __chunk02 from "./chunk02.js";
import * as __chunk03 from "./chunk03.js";
import * as __chunk04 from "./chunk04.js";
import * as __chunk05 from "./chunk05.js";
import * as __chunk06 from "./chunk06.js";
Object.assign(globalThis, { ...__chunk00, ...__chunk01, ...__chunk02, ...__chunk03, ...__chunk04, ...__chunk05, ...__chunk06 });

export async function sendCashbackExpiredNotification(user, expiredRows) {
  try {
    if (
      !user?.telegramId ||
      !getActiveUserBots().length ||
      !Array.isArray(expiredRows) ||
      !expiredRows.length
    ) {
      return;
    }

    const {
      getClientAppLanguage,
      buildCashbackExpiredClientMessage,
      formatCashbackExpireDateLocalized,
    } = await import("../../telegram/clientOrderMessages.js");

    const lang = await getClientAppLanguage(user.telegramId);

    const sortedExpired = [...expiredRows].sort(
      (a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime()
    );

    const expiredSum = Number(
      sortedExpired.reduce((sum, row) => sum + Number(row?.expiredAmountZl || 0), 0).toFixed(2)
    );

    const activeRows = (Array.isArray(user?.cashbackLedger) ? user.cashbackLedger : [])
      .filter((row) => !row?.expiredAt && Number(row?.remainingZl || 0) > 0)
      .sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime());

    const activeBalance = Number(
      activeRows.reduce((sum, row) => sum + Number(row?.remainingZl || 0), 0).toFixed(2)
    );

    const expiredRowsText = sortedExpired
      .map((row) => {
        const expireText = formatCashbackExpireDateLocalized(
          row?.expiresAt,
          lang
        );
        return lang === "pl"
          ? `• ${Number(row?.expiredAmountZl || 0).toFixed(2)} zł — wygasło ${expireText}`
          : `• ${Number(row?.expiredAmountZl || 0).toFixed(2)} zł — сгорело ${expireText}`;
      })
      .join("\n");

    const activeRowsText = activeRows.length
      ? lang === "pl"
        ? `\n\nPozostałe części cashbacku:\n${activeRows
            .map((row) => {
              const expireText = formatCashbackExpireDateLocalized(
                row?.expiresAt,
                lang
              );
              return `• ${Number(row?.remainingZl || 0).toFixed(2)} zł — ${expireText}`;
            })
            .join("\n")}`
        : `\n\nОставшиеся части кэшбека:\n${activeRows
            .map((row) => {
              const expireText = formatCashbackExpireDateLocalized(
                row?.expiresAt,
                lang
              );
              return `• ${Number(row?.remainingZl || 0).toFixed(2)} zł — ${expireText}`;
            })
            .join("\n")}`
      : lang === "pl"
        ? `\n\nAktywnego cashbacku już nie ma.`
        : `\n\nАктивного кэшбека больше не осталось.`;

    const text = buildCashbackExpiredClientMessage({
      lang,
      expiredSum: expiredSum.toFixed(2),
      expiredRowsText,
      activeBalance: activeBalance.toFixed(2),
      activeRowsText,
    });

    await sendClientTelegramMessage(
      user.telegramId,
      text,
      {
        parse_mode: "HTML",
        disable_web_page_preview: true,
      },
      { user }
    );
    return {
      ok: true,
      skipped: false,
    };
} catch (e) {
  if (isUserChatUnavailableTelegramError(e)) {
    const errorCode = Number(e?.response?.error_code || 0);
    const description = String(
      e?.response?.description || e?.description || e?.message || ""
    );

    console.warn(
      "sendCashbackExpiredNotification skipped: user chat unavailable",
      {
        telegramId: String(
          user?.telegramId || ""
        ),
        errorCode,
        description,
      }
    );

    return {
      ok: false,
      skipped: true,
      reason: "USER_CHAT_UNAVAILABLE",
    };
  }

  console.error(
    "sendCashbackExpiredNotification error:",
    e
  );

  return {
    ok: false,
    skipped: false,
    reason: "SEND_FAILED",
  };
}
}

export async function processCashbackLedgerExpirations() {
  try {
    const now = new Date();

    const users = await User.find({
      cashbackLedger: { $exists: true, $ne: [] },
    });

    for (const user of users) {
      let changed = false;
      const ledger = Array.isArray(user.cashbackLedger) ? user.cashbackLedger : [];
      const rowsToWarn = [];
      const rowsJustExpired = [];

      for (const row of ledger) {
        if (!row || row.expiredAt) continue;

        const remaining = Math.max(0, Number(row.remainingZl || 0));
        if (remaining <= 0) continue;

        const expiresAt = row.expiresAt ? new Date(row.expiresAt) : null;
        if (!expiresAt) continue;

        if (expiresAt.getTime() <= now.getTime()) {
          const expiredAmount = Math.max(0, Number(row.remainingZl || 0));

          row.expiredAt = now;
          row.expiredAmountZl = expiredAmount;
          row.remainingZl = 0;
          changed = true;

          if (expiredAmount > 0) {
            rowsJustExpired.push({
              _id: row._id,
              expiredAmountZl: expiredAmount,
              expiresAt: expiresAt,
            });
          }

          continue;
        }

        const daysLeft = daysUntilDate(expiresAt);
        if (daysLeft >= 1 && daysLeft <= 5 && !row.warnedAt) {
          rowsToWarn.push(row);
        }
      }

      recalcUserCashbackBalanceFromLedger(user);

      if (changed) {
        // Nested remainingZl/expiredAt on subdocs — force dirty for prize stats.
        user.markModified?.("cashbackLedger");
        await user.save();
      }

      if (rowsToWarn.length) {
        try {
          const { notifyCashbackExpiringAutomation } = await import(
            "../../crm/pushAutomations.js"
          );
          const sent = await notifyCashbackExpiringAutomation(user, rowsToWarn);
          if (sent?.ok) {
            const warnedAt = new Date();
            const warnedIds = new Set(
              rowsToWarn.map((row) => String(row?._id || ""))
            );
            for (const row of ledger) {
              if (warnedIds.has(String(row?._id || ""))) {
                row.warnedAt = warnedAt;
              }
            }
            user.markModified?.("cashbackLedger");
            await user.save();
          }
        } catch (promoErr) {
          console.error("cashback expiring automation error:", promoErr);
        }
      }

      if (rowsJustExpired.length) {
        await sendCashbackExpiredNotification(user, rowsJustExpired);
      }
    }
  } catch (e) {
    console.error("processCashbackLedgerExpirations error:", e);
  }
}

export async function applyOrderCashback(order) {
  if (!order) return { applied: false, cashbackZl: 0, percent: 0 };

  const orderId = String(order._id || "").trim();
  if (!orderId) return { applied: false, cashbackZl: 0, percent: 0 };

  const freshOrder = await Order.findById(orderId, {
    _id: 1,
    totalZl: 1,
    cashbackAppliedAt: 1,
    cashbackZl: 1,
    userTelegramId: 1,
    payment: 1,
    deliveryType: 1,
    deliveryMethod: 1,
    completedAt: 1,
    shippedAt: 1,
  });

  if (!freshOrder) return { applied: false, cashbackZl: 0, percent: 0 };

  await markReferralFirstOrderDoneIfNeeded(
    freshOrder.userTelegramId,
    freshOrder
  );

  if (!isOrderEligibleForEarnedCashback(freshOrder)) {
    return { applied: false, cashbackZl: 0, percent: 0, reason: "BLIK_CASHBACK_INPOST_ONLY" };
  }

  // защита от повторного начисления
  if (freshOrder.cashbackAppliedAt) {
    return {
      applied: false,
      cashbackZl: Number(freshOrder.cashbackZl || 0),
      percent: getCashbackPercentByTotal(freshOrder.totalZl),
    };
  }

  const percent = getCashbackPercentByTotal(freshOrder.totalZl);
  const cashbackZl = Number(((Number(freshOrder.totalZl || 0) * percent) / 100).toFixed(2));

  const user = await User.findOne({ telegramId: String(freshOrder.userTelegramId || "") });
  if (!user) return { applied: false, cashbackZl: 0, percent };

  user.cashbackLedger = Array.isArray(user.cashbackLedger) ? user.cashbackLedger : [];

  user.cashbackLedger.push({
    sourceOrderId: freshOrder._id,
    source: "order_earned_cashback",
    amountZl: cashbackZl,
    remainingZl: cashbackZl,
    earnedAt: new Date(),
    expiresAt: addDays(new Date(), 40),
    warnedAt: null,
    expiredAt: null,
  });

  recalcUserCashbackBalanceFromLedger(user);

  await user.save();

  await Order.updateOne(

    {

      _id: freshOrder._id,

      $or: [

        { cashbackAppliedAt: null },

        { cashbackAppliedAt: { $exists: false } },

      ],

    },

    {

      $set: {

        cashbackPercent: percent,

        cashbackZl,

        cashbackAppliedAt: new Date(),

      },

    }

  );

  return { applied: true, cashbackZl, percent };
}

export async function refundOrderCashback(order) {
  if (!order?._id) {
    return {
      refunded: false,
      amount: 0,
      cashbackBalance: null,
    };
  }

  const orderId = String(order._id || "");

  /*
   * Атомарно «забираємо» утриманий кешбек з замовлення,
   * щоб скасування / ануляція / фоновий цикл не подвоїли повернення.
   */
  const claimed = await Order.findOneAndUpdate(
    {
      _id: orderId,
      "payment.cashbackAppliedZl": { $gt: 0 },
    },
    {
      $set: {
        "payment.cashbackAppliedZl": 0,
        "payment.cashbackRefundedAt": new Date(),
        "payment.cashbackAppliedAt": null,
        "payment.cashbackFullyPaid": false,
        "payment.cashbackRefundFailedAt": null,
        "payment.cashbackRefundFailReason": "",
      },
    },
    { new: false }
  );

  const freshOrder = claimed || (await Order.findById(orderId));
  if (!freshOrder) {
    return {
      refunded: false,
      amount: 0,
      cashbackBalance: null,
    };
  }

  const payment =
    freshOrder.payment?.toObject
      ? freshOrder.payment.toObject()
      : freshOrder.payment || {};

  const heldZl = Number(payment?.cashbackAppliedZl || 0);
  const originalAppliedZl = Number(
    (
      payment?.cashbackOriginalAppliedZl ||
      heldZl ||
      payment?.cashbackRefundedAmountZl ||
      0
    ).toFixed(2)
  );

  if (!(originalAppliedZl > 0) && !(heldZl > 0)) {
    const userBalance = await User.findOne(
      { telegramId: String(freshOrder.userTelegramId || "") },
      { cashbackBalance: 1 }
    ).lean();
    return {
      refunded: false,
      amount: 0,
      cashbackBalance: Number(userBalance?.cashbackBalance || 0),
    };
  }

  /*
   * Уже повернули і на замовленні більше нічого не утримується.
   */
  if (!claimed && payment?.cashbackRefundedAt && !(heldZl > 0)) {
    const userBalance = await User.findOne(
      { telegramId: String(freshOrder.userTelegramId || "") },
      { cashbackBalance: 1 }
    ).lean();
    return {
      refunded: false,
      amount: originalAppliedZl,
      cashbackBalance: Number(userBalance?.cashbackBalance || 0),
    };
  }

  const user = await User.findOne({
    telegramId: String(freshOrder.userTelegramId || ""),
  });

  if (!user) {
    if (claimed) {
      await Order.updateOne(
        { _id: orderId },
        {
          $set: {
            "payment.cashbackRefundedAt": null,
            "payment.cashbackRefundFailedAt": new Date(),
            "payment.cashbackRefundFailReason": "USER_NOT_FOUND",
          },
        }
      ).catch(() => {});
    }
    return {
      refunded: false,
      amount: 0,
      cashbackBalance: null,
    };
  }

  user.cashbackLedger = Array.isArray(user.cashbackLedger)
    ? user.cashbackLedger
    : [];

  const refundAmount = Number(
    Math.max(originalAppliedZl, heldZl).toFixed(2)
  );
  const alreadyReturnedZl = Number(
    user.cashbackLedger
      .filter(
        (row) =>
          String(row?.sourceOrderId || row?.orderId || "") === orderId &&
          String(row?.source || "") === "order_payment_refund" &&
          !row?.expiredAt
      )
      .reduce(
        (sum, row) => sum + Math.max(0, Number(row?.remainingZl || 0)),
        0
      )
      .toFixed(2)
  );
  const stillMissingZl = Number(
    Math.max(0, refundAmount - alreadyReturnedZl).toFixed(2)
  );

  // Повторне списання на вже закрите замовлення з'їдає попередній повернення.
  // Докидаємо лише різницю, щоб не нарахувати кешбек двічі.
  if (stillMissingZl > 0) {
    user.cashbackLedger.push({
      sourceOrderId: freshOrder._id,
      orderId: freshOrder._id,
      source: "order_payment_refund",
      type: "refund",
      amountZl: stillMissingZl,
      remainingZl: stillMissingZl,
      earnedAt: new Date(),
      expiresAt: addDays(new Date(), 40),
      warnedAt: null,
      expiredAt: null,
      expiredAmountZl: 0,
    });
  }

  recalcUserCashbackBalanceFromLedger(user);
  user.markModified?.("cashbackLedger");
  await user.save();

  await Order.updateOne(
    { _id: orderId },
    {
      $set: {
        "payment.cashbackOriginalAppliedZl": refundAmount,
        "payment.cashbackRefundedAmountZl": refundAmount,
        "payment.cashbackRefundedAt": new Date(),
        "payment.cashbackAppliedZl": 0,
        "payment.cashbackRemainingToPayZl": Number(freshOrder.totalZl || 0),
        "payment.cashbackFullyPaid": false,
        "payment.cashbackAppliedAt": null,
        "payment.cashbackRefundFailedAt": null,
        "payment.cashbackRefundFailReason": "",
        ...(payment?.method === "cashback"
          ? { "payment.method": null }
          : {}),
      },
    }
  );

  return {
    refunded: stillMissingZl > 0 || Boolean(claimed),
    amount: refundAmount,
    cashbackBalance: Number(user.cashbackBalance || 0),
  };
}

/** Швидке повернення кешбеку на скасованих / анульованих замовленнях. */
export async function processHeldCashbackRefunds() {
  let refunded = 0;
  let scanned = 0;

  try {
    const heldCashbackOrders = await Order.find({
      status: { $in: ["canceled", "annulled"] },
      "payment.cashbackAppliedZl": { $gt: 0 },
    })
      .sort({ updatedAt: 1 })
      .limit(80);

    scanned = heldCashbackOrders.length;

    for (const heldOrder of heldCashbackOrders) {
      try {
        const result = await refundOrderCashback(heldOrder);
        if (result?.refunded) {
          refunded += 1;
          console.log("[CASHBACK REFUND CLOSED ORDER]", {
            orderNo: String(heldOrder?.orderNo || ""),
            amount: result.amount,
          });
        }
      } catch (refundErr) {
        console.error(
          "processHeldCashbackRefunds order error:",
          String(heldOrder?._id || ""),
          refundErr
        );
      }
    }

    return { ok: true, scanned, refunded };
  } catch (e) {
    console.error("processHeldCashbackRefunds error:", e);
    return {
      ok: false,
      scanned,
      refunded,
      error: String(e?.message || e),
    };
  }
}

export async function deductRefundedOrderCashback(order) {
  if (!order?._id) {
    return {
      deducted: false,
      amount: 0,
    };
  }

  const freshOrder = await Order.findById(
    String(order._id || "")
  );

  if (!freshOrder) {
    return {
      deducted: false,
      amount: 0,
    };
  }

  const payment =
    freshOrder.payment?.toObject
      ? freshOrder.payment.toObject()
      : freshOrder.payment || {};

  /*
   * Если возврата не было — повторно
   * снимать ничего не нужно.
   */
  if (!payment?.cashbackRefundedAt) {
    return {
      deducted: false,
      amount: 0,
    };
  }

  const user = await User.findOne({
    telegramId: String(
      freshOrder.userTelegramId || ""
    ),
  });

  if (!user) {
    throw new Error(
      "USER_NOT_FOUND_FOR_CASHBACK_REDEDUCT"
    );
  }

  user.cashbackLedger = Array.isArray(
    user.cashbackLedger
  )
    ? user.cashbackLedger
    : [];

  const orderId = String(
    freshOrder._id || ""
  );

  const refundRows =
    user.cashbackLedger
      .filter(
        (row) =>
          String(
            row?.sourceOrderId || ""
          ) === orderId &&

          String(
            row?.source || ""
          ) ===
            "order_payment_refund" &&

          !row?.expiredAt &&

          Number(
            row?.remainingZl || 0
          ) > 0
      )
      .sort(
        (a, b) =>
          new Date(
            b?.earnedAt || 0
          ).getTime() -
          new Date(
            a?.earnedAt || 0
          ).getTime()
      );

  const amountFromLedger = Number(
    refundRows
      .reduce(
        (sum, row) =>
          sum +
          Math.max(
            0,
            Number(
              row?.remainingZl || 0
            )
          ),
        0
      )
      .toFixed(2)
  );

  const amountFromPayment = Number(
    Math.max(
      0,
      Number(
        payment?.cashbackRefundedAmountZl ||
          payment?.cashbackOriginalAppliedZl ||
          0
      )
    ).toFixed(2)
  );

  const amount = Number(
    Math.max(
      amountFromLedger,
      amountFromPayment
    ).toFixed(2)
  );

  if (!(amount > 0)) {
    throw new Error(
      "CASHBACK_REFUND_AMOUNT_NOT_FOUND"
    );
  }

  let leftToDeduct = amount;

  for (const row of refundRows) {
    if (leftToDeduct <= 0) break;

    const available = Math.max(
      0,
      Number(row?.remainingZl || 0)
    );

    const used = Math.min(
      available,
      leftToDeduct
    );

    row.remainingZl = Number(
      (available - used).toFixed(2)
    );

    leftToDeduct = Number(
      (leftToDeduct - used).toFixed(2)
    );
  }

  if (leftToDeduct > 0) {
    const otherActiveRows =
      user.cashbackLedger
        .filter(
          (row) =>
            !row?.expiredAt &&
            Number(
              row?.remainingZl || 0
            ) > 0 &&
            !refundRows.includes(row)
        )
        .sort(compareCashbackLedgerSpendOrder);

    for (
      const row of otherActiveRows
    ) {
      if (leftToDeduct <= 0) break;

      const available = Math.max(
        0,
        Number(row?.remainingZl || 0)
      );

      const used = Math.min(
        available,
        leftToDeduct
      );

      row.remainingZl = Number(
        (available - used).toFixed(2)
      );

      leftToDeduct = Number(
        (leftToDeduct - used).toFixed(2)
      );
    }
  }

  if (leftToDeduct > 0) {
    throw new Error(
      "INSUFFICIENT_CASHBACK_BALANCE_FOR_STATUS_CHANGE"
    );
  }

  recalcUserCashbackBalanceFromLedger(
    user
  );

  user.markModified?.(
    "cashbackLedger"
  );

  await user.save();

  freshOrder.payment = {
    ...payment,

    cashbackAppliedZl: amount,

    cashbackOriginalAppliedZl:
      amount,

    cashbackRemainingToPayZl:
      Number(
        Math.max(
          0,
          Number(
            freshOrder.totalZl || 0
          ) - amount
        ).toFixed(2)
      ),

    cashbackFullyPaid:
      Number(
        freshOrder.totalZl || 0
      ) -
        amount <=
      0,

    cashbackAppliedAt:
      new Date(),

    /*
     * Критическое исправление:
     * после повторного выполнения
     * возврат больше не активен.
     */
    cashbackRefundedAt: null,

    cashbackRefundedAmountZl: 0,

    method:
      Number(
        freshOrder.totalZl || 0
      ) -
          amount <=
        0
        ? "cashback"
        : payment?.method || null,
  };

  await freshOrder.save();

  return {
    deducted: true,
    amount,
  };
}

export async function rollbackEarnedOrderCashback(order) {
  if (!order?._id) {
    return {
      rolledBack: false,
      amount: 0,
    };
  }

  const freshOrder = await Order.findById(
    String(order._id || "")
  );

  if (!freshOrder) {
    return {
      rolledBack: false,
      amount: 0,
    };
  }

  /*
   * Единственный источник суммы текущего
   * начисления — поле самого заказа.
   *
   * После успешного отката оно становится 0,
   * поэтому повторная отмена ничего не снимает.
   */
  const earnedCashbackZl = Number(
    Math.max(
      0,
      Number(freshOrder.cashbackZl || 0)
    ).toFixed(2)
  );

  if (!(earnedCashbackZl > 0)) {
    return {
      rolledBack: false,
      amount: 0,
    };
  }

  const user = await User.findOne({
    telegramId: String(
      freshOrder.userTelegramId || ""
    ),
  });

  if (!user) {
    throw new Error(
      "USER_NOT_FOUND_FOR_EARNED_CASHBACK_ROLLBACK"
    );
  }

  user.cashbackLedger = Array.isArray(
    user.cashbackLedger
  )
    ? user.cashbackLedger
    : [];

  const orderId = String(
    freshOrder._id || ""
  );

  let leftToDeduct =
    earnedCashbackZl;

  /*
   * Берём только активные начисления
   * за покупку. Возврат оплаты исключаем.
   *
   * Новейшие строки идут первыми — это важно
   * после повторного выполнен → отменён.
   */
  const activeEarnedRows =
    user.cashbackLedger
      .filter(
        (row) =>
          String(
            row?.sourceOrderId || ""
          ) === orderId &&

          String(
            row?.source || ""
          ) !==
            "order_payment_refund" &&

          !row?.expiredAt &&

          Number(
            row?.remainingZl || 0
          ) > 0
      )
      .sort(
        (a, b) =>
          new Date(
            b?.earnedAt || 0
          ).getTime() -
          new Date(
            a?.earnedAt || 0
          ).getTime()
      );

  for (
    const row of activeEarnedRows
  ) {
    if (leftToDeduct <= 0) break;

    const available = Math.max(
      0,
      Number(row?.remainingZl || 0)
    );

    const used = Math.min(
      available,
      leftToDeduct
    );

    row.remainingZl = Number(
      (available - used).toFixed(2)
    );

    leftToDeduct = Number(
      (leftToDeduct - used).toFixed(2)
    );
  }

  /*
   * Если клиент потратил часть начисления,
   * добираем из другого активного баланса.
   */
  if (leftToDeduct > 0) {
    const otherActiveRows =
      user.cashbackLedger
        .filter(
          (row) =>
            !row?.expiredAt &&
            Number(
              row?.remainingZl || 0
            ) > 0 &&
            !activeEarnedRows.includes(row)
        )
        .sort(compareCashbackLedgerSpendOrder);

    for (
      const row of otherActiveRows
    ) {
      if (leftToDeduct <= 0) break;

      const available = Math.max(
        0,
        Number(row?.remainingZl || 0)
      );

      const used = Math.min(
        available,
        leftToDeduct
      );

      row.remainingZl = Number(
        (available - used).toFixed(2)
      );

      leftToDeduct = Number(
        (leftToDeduct - used).toFixed(2)
      );
    }
  }

  if (leftToDeduct > 0) {
    throw new Error(
      "INSUFFICIENT_CASHBACK_BALANCE_FOR_ORDER_CANCELLATION"
    );
  }

  recalcUserCashbackBalanceFromLedger(
    user
  );

  user.markModified?.(
    "cashbackLedger"
  );

  await user.save();

  await Order.updateOne(
    {
      _id: freshOrder._id,
    },
    {
      $set: {
        cashbackAppliedAt: null,
        cashbackPercent: 0,
        cashbackZl: 0,
      },
    }
  );

  return {
    rolledBack: true,
    amount: earnedCashbackZl,
  };
}

export async function restoreCommittedOrderStock(
  order
) {
  if (!order || !order?.stockCommittedAt) {
    return false;
  }

  const pickupPointIds =
    await resolveOrderReservePickupPointIds(
      order
    );

  if (!pickupPointIds.length) {
    return false;
  }

  const pointObjIds =
    pickupPointIds.map(
      (pickupPointId) =>
        pickupPointId instanceof
        mongoose.Types.ObjectId
          ? pickupPointId
          : new mongoose.Types.ObjectId(
              String(pickupPointId)
            )
    );

  const normFlavorKey = (value) =>
    String(value || "")
      .trim()
      .replace(/,+$/, "");

  for (const item of order.items || []) {
    const productKey = String(
      item?.productKey || ""
    ).trim();

    if (!productKey) continue;

    for (
      const flavor of item?.flavors || []
    ) {
      const qty = Math.max(
        0,
        Number(flavor?.qty || 0)
      );

      if (!qty) continue;

      const normalizedFlavorKey =
        normFlavorKey(
          flavor?.flavorKey
        );

      const flavorKeyCandidates =
        Array.from(
          new Set(
            [
              String(
                flavor?.flavorKey || ""
              ).trim(),

              normalizedFlavorKey,

              `${normalizedFlavorKey},`,
            ].filter(Boolean)
          )
        );

      for (
        const pointObjId of pointObjIds
      ) {
        await Product.updateOne(
          {
            productKey,

            "flavors.flavorKey": {
              $in: flavorKeyCandidates,
            },

            "flavors.stockByPickupPoint.pickupPointId":
              pointObjId,
          },
          {
            $inc: {
              "flavors.$[f].stockByPickupPoint.$[s].totalQty":
                qty,
            },
          },
          {
            arrayFilters: [
              {
                "f.flavorKey": {
                  $in: flavorKeyCandidates,
                },
              },
              {
                "s.pickupPointId":
                  pointObjId,
              },
            ],
          }
        );
      }
    }
  }

  cacheInvalidate("products:");

  try {
    const { reverseOrderOnGoogleSheets, queueStockPullForOrder } = await import(
      "../../googleSheets/orderSync.js"
    );
    const { reverseOrderReportOnGoogleSheets } = await import(
      "../../googleSheets/reportOrderSync.js"
    );
    const freshForSheets = (await Order.findById(order._id)) || order;

    const assortmentReverse = await reverseOrderOnGoogleSheets(freshForSheets);
    if (assortmentReverse?.ok === false) {
      console.error("[googleSheets] cancel assortment reverse failed:", {
        orderNo: String(order?.orderNo || ""),
        assortmentReverse,
      });
    }

    const reportReverse = await reverseOrderReportOnGoogleSheets(
      (await Order.findById(order._id)) || freshForSheets
    );
    if (reportReverse?.ok === false) {
      console.error("[googleSheets] cancel report reverse failed:", {
        orderNo: String(order?.orderNo || ""),
        reportReverse,
      });
    }

    await queueStockPullForOrder(order);
  } catch (e) {
    console.error(
      "restoreCommittedOrderStock googleSheets hook error:",
      e
    );
  }

  return true;
}

/** Кур’єр: опційно оновити deliveredAt (день у статистиці вже є з completedAt). */
export async function markCourierOrderDeliveredByManager(
  order,
  managerTelegramId = ""
) {
  if (!order) {
    throw new Error("ORDER_NOT_FOUND");
  }

  if (getOrderStatsFulfillmentKind(order) !== "courier") {
    throw new Error("ORDER_IS_NOT_COURIER");
  }

  const fresh = await Order.findById(order._id);
  if (!fresh) {
    throw new Error("ORDER_NOT_FOUND");
  }

  if (fresh.deliveredAt) {
    return fresh;
  }

  const status = String(fresh.status || "").trim().toLowerCase();
  if (!["completed", "done"].includes(status)) {
    throw new Error("COURIER_ORDER_NOT_COMPLETED");
  }

  fresh.deliveredAt = new Date();
  fresh.managerEditedAt = new Date();
  fresh.managerEditedByTelegramId = String(managerTelegramId || "").trim();
  await fresh.save();

  return await Order.findById(fresh._id);
}

export async function changePickupOrderStatusByManager(
  order,
  nextStatus,
  managerTelegramId
) {
  if (!order) {
    throw new Error(
      "ORDER_NOT_FOUND"
    );
  }

  const deliveryType = String(
    order?.deliveryType || ""
  )
    .trim()
    .toLowerCase();

  const deliveryMethod = String(
    order?.deliveryMethod || ""
  )
    .trim()
    .toLowerCase();

  const canManagerChangeStatus =
    deliveryType === "pickup" ||
    (
      deliveryType === "delivery" &&
      ["inpost", "courier"].includes(
        deliveryMethod
      )
    );

  if (!canManagerChangeStatus) {
    throw new Error(
      "ORDER_STATUS_CHANGE_NOT_ALLOWED"
    );
  }

  const target = String(
    nextStatus || ""
  )
    .trim()
    .toLowerCase();

  if (
    ![
      "completed",
      "canceled",
    ].includes(target)
  ) {
    throw new Error(
      "INVALID_ORDER_STATUS"
    );
  }

  const current = String(
    order?.status || ""
  )
    .trim()
    .toLowerCase();

  if (current === target) {
    return order;
  }

  /*
   * ПЕРЕХОД В ОТМЕНЁННЫЙ
   */
  if (target === "canceled") {
    if (order?.stockCommittedAt) {
      await restoreCommittedOrderStock(
        order
      );
    } else if (!order?.stockReleasedAt) {
      await releaseOrderReservedStock(
        order
      );
    }

    await rollbackEarnedOrderCashback(
      order
    );

    await refundOrderCashback(order);

    try {
      await clearReferralFirstOrderDoneIfNoPurchase(
        order?.userTelegramId
      );
    } catch (e) {
      console.error(
        "cancel clearReferralFirstOrderDoneIfNoPurchase error:",
        e
      );
    }

    const fresh =
      await Order.findById(
        order._id
      );

    if (!fresh) {
      throw new Error(
        "ORDER_NOT_FOUND_AFTER_CANCEL"
      );
    }

    fresh.status = "canceled";

    fresh.completedAt = null;

    fresh.shippedAt = null;

    fresh.canceledAt = new Date();

    fresh.canceledByTelegramId =
      String(
        managerTelegramId || ""
      );

    fresh.stockCommittedAt = null;

    fresh.stockReleasedAt =
      new Date();

    fresh.managerEditedAt =
      new Date();

    fresh.managerEditedByTelegramId =
      String(
        managerTelegramId || ""
      );

    fresh.payment = {
      ...(fresh.payment?.toObject
        ? fresh.payment.toObject()
        : fresh.payment || {}),

      status: "unpaid",

      paidAt: null,

      checkedAt: new Date(),

      checkedByTelegramId:
        String(
          managerTelegramId || ""
        ),
    };

    await fresh.save();

    try {
      const { releaseOrderPromoUse } = await import("../../crm/promoOrderUse.js");
      await releaseOrderPromoUse(fresh);
    } catch (promoErr) {
      console.error("cancel releaseOrderPromoUse error:", promoErr);
    }

    try {
      const { revokeGiveawayEntryForOrder } = await import("../../giveaway/service.js");
      await revokeGiveawayEntryForOrder(fresh);
    } catch (giveawayErr) {
      console.error("cancel revokeGiveawayEntryForOrder error:", giveawayErr);
    }

    return fresh;
  }

  /*
   * ПЕРЕХОД В ВЫПОЛНЕННЫЙ
   */

  await deductRefundedOrderCashback(
    order
  );

  const fresh =
    await Order.findById(
      order._id
    );

  if (!fresh) {
    throw new Error(
      "ORDER_NOT_FOUND_BEFORE_COMPLETE"
    );
  }

  /*
   * Склад и Google Sheets — только при «выполнен».
   * Повторно не списываем, если stockCommittedAt уже есть.
   */
  if (!fresh?.stockCommittedAt) {
    const stockOk = await commitOrderStock(fresh);
    if (stockOk) {
      fresh.stockCommittedAt = new Date();
    } else {
      console.error("[stock] commitOrderStock skipped or failed", {
        orderId: String(fresh._id || ""),
        orderNo: String(fresh.orderNo || ""),
        deliveryType: fresh.deliveryType,
        pickupPointId: fresh.pickupPointId,
      });
    }
  }

  fresh.stockReleasedAt = null;

  fresh.status = "completed";

  // #15: после завершения временно просим оценку клиента
  if (String(fresh.staffRatingStatus || "").trim().toLowerCase() !== "done") {
    fresh.staffRatingStatus = "pending";
  }

  const priorPayment = fresh.payment?.toObject
    ? fresh.payment.toObject()
    : fresh.payment || {};
  const priorPaymentStatus = String(priorPayment?.status || "")
    .trim()
    .toLowerCase();
  const priorPaidAt = priorPayment?.paidAt
    ? new Date(priorPayment.paidAt)
    : null;
  const stalePickupComplete = isPickupArrivalNotifyStale(fresh);
  const now = new Date();

  // Months-old assembled → «выполнен» must not invent today's stats day.
  fresh.completedAt =
    stalePickupComplete && fresh.stockCommittedAt
      ? new Date(fresh.stockCommittedAt)
      : now;

  if (
    getOrderStatsFulfillmentKind(fresh) === "courier" &&
    !fresh.deliveredAt
  ) {
    fresh.deliveredAt = fresh.completedAt;
  }

  fresh.shippedAt = null;

  fresh.canceledAt = null;

  fresh.canceledByTelegramId = "";

  fresh.managerEditedAt =
    new Date();

  fresh.managerEditedByTelegramId =
    String(
      managerTelegramId || ""
    );

  fresh.payment = {
    ...priorPayment,

    status: "paid",

    paidAt:
      priorPaymentStatus === "paid" && priorPaidAt
        ? priorPaidAt
        : stalePickupComplete && fresh.stockCommittedAt
          ? new Date(fresh.stockCommittedAt)
          : now,

    checkedAt: now,

    checkedByTelegramId:
      String(
        managerTelegramId || ""
      ),
  };

  await fresh.save();

  const skipTodaySideEffects =
    stalePickupComplete ||
    getWarsawDayKey(fresh.completedAt) !== getWarsawDayKey(now);

  if (!skipTodaySideEffects) {
    await applyOrderCashback(fresh);
  }

  const completedOrder = await Order.findById(fresh._id);

  if (!skipTodaySideEffects) {
    try {
      const { tryAddGiveawayEntryForOrder } = await import(
        "../../giveaway/service.js"
      );
      await tryAddGiveawayEntryForOrder(completedOrder);
    } catch (giveawayErr) {
      console.error("giveaway entry (pickup complete) error:", giveawayErr);
    }

    try {
      const { ensureGoogleSheetAssortmentForFulfilledOrder } = await import(
        "../../googleSheets/orderSync.js"
      );
      ensureGoogleSheetAssortmentForFulfilledOrder(completedOrder);

      const { ensureGoogleSheetReportForFulfilledOrder } = await import(
        "../../googleSheets/reportOrderSync.js"
      );
      ensureGoogleSheetReportForFulfilledOrder(completedOrder);
    } catch (e) {
      console.error(
        "changePickupOrderStatusByManager googleSheets hook error:",
        e
      );
    }
  } else {
    console.warn(
      "[pickup-complete] skipped today stats/sheets for stale order",
      {
        orderNo: String(completedOrder?.orderNo || ""),
        completedAt: completedOrder?.completedAt,
        stockCommittedAt: completedOrder?.stockCommittedAt,
      }
    );
  }

  if (!skipTodaySideEffects) {
    try {
      const { commitOrderPromoUse } = await import("../../crm/promoOrderUse.js");
      await commitOrderPromoUse(completedOrder);
    } catch (promoErr) {
      console.error("complete commitOrderPromoUse error:", promoErr);
    }

    try {
      const { maybeTriggerFirstPurchaseAutomation } = await import(
        "../../crm/pushAutomations.js"
      );
      maybeTriggerFirstPurchaseAutomation(completedOrder).catch((err) => {
        console.error("first purchase automation hook error:", err);
      });
    } catch (e) {
      console.error("first purchase automation import error:", e);
    }

    try {
      const { maybeScheduleFirstOrderServiceReview } = await import(
        "../../support/serviceReviewInvite.js"
      );
      maybeScheduleFirstOrderServiceReview(completedOrder).catch((err) => {
        console.error("first order service review hook error:", err);
      });
    } catch (e) {
      console.error("first order service review import error:", e);
    }
  }

  return completedOrder;
}

export async function resolveOrderNotificationPoint(order) {
  if (!order) return null;

  if (order.deliveryType === "pickup" && order.pickupPointId) {
    return await PickupPoint.findById(order.pickupPointId).lean();
  }

  if (order.deliveryType === "delivery") {
    const deliveryKey = order.deliveryMethod === "inpost" ? "delivery-2" : "delivery";
    return await PickupPoint.findOne({
      key: { $in: [deliveryKey, `${deliveryKey},`] }
    }).lean();
  }

  return null;
}

export async function notifyManagerClientArrived(order) {
  try {
    if (!bot || !order) return { ok: false, reason: "NO_BOT_OR_ORDER" };

    const point = await resolveOrderNotificationPoint(order);
    const chatId = String(
      order?.payment?.managerMessageChatId || point?.notificationChatId || ""
    ).trim();

    const replyToMessageId = Number(order?.payment?.managerMessageId || 0);

    if (!chatId || !replyToMessageId) {
      return { ok: false, reason: "NO_MANAGER_MESSAGE" };
    }

    const clientContact =
      await resolveManagerOrderClientContact(order);
    const customerName = clientContact.displayLabel;

    const text = [
      `📍 <b>КЛИЕНТ ПРИБЫЛ НА ТОЧКУ САМОВЫВОЗА</b>`,
      ``,
      `🔢 <b>Номер заказа:</b> #${escapeHtml(order.orderNo)}`,
      `👤 <b>Клиент:</b> ${escapeHtml(customerName)}`,
    ].join("\n");

    const sent = await bot.telegram.sendMessage(chatId, text, {
      parse_mode: "HTML",
      reply_to_message_id: replyToMessageId,
      allow_sending_without_reply: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: "✅ Заказ выполнен", callback_data: `mgr_order_completed:${order._id}` }],
        ],
      },
    });

    await Order.updateOne(
      { _id: order._id },
      {
        $push: {
          managerArrivalMessageIds: String(sent?.message_id || ""),
        },
      }
    );

    return { ok: true };
  } catch (e) {
    console.error("notifyManagerClientArrived error:", e);
    return { ok: false, reason: "SEND_ERROR" };
  }
}

export function isCashPaymentOrder(order) {
  return (
    String(order?.payment?.method || "")
      .trim()
      .toLowerCase() === "cash"
  );
}

export function isPickupOrder(order) {
  return (
    String(order?.deliveryType || "")
      .trim()
      .toLowerCase() === "pickup"
  );
}

/** Самовывоз с временем — клиент платит на точке, не по онлайн-таймеру. */
export function isPickupWithArrivalOrder(order) {
  return (
    isPickupOrder(order) &&
    Boolean(String(order?.arrivalTime || "").trim())
  );
}

/**
 * 10 хвилин — лише поки спосіб оплати не обрано.
 * Після payment-check (checking / awaiting / paid / є method) таймер не анулює.
 */
export function isExemptFromPaymentTimeoutAnnul(order) {
  if (!order) return false;

  const paymentStatus = String(order?.payment?.status || "")
    .trim()
    .toLowerCase();
  if (["paid", "checking", "awaiting"].includes(paymentStatus)) return true;

  const method = String(order?.payment?.method || "").trim();
  if (method) return true;

  return false;
}

/** Ошибочно аннулированные pickup / наличные — менеджер может снова принять оплату. */
export function isRecoverablePaymentAnnulOrder(order) {
  if (!order) return false;
  if (String(order?.status || "").trim().toLowerCase() !== "annulled") {
    return false;
  }
  return isPickupOrder(order) || isCashPaymentOrder(order);
}

export async function restoreAnnulledOrderForManagerPayment(order) {
  if (!isRecoverablePaymentAnnulOrder(order)) return false;

  order.status = "created";
  order.annulledAt = null;
  order.annulledReason = "";

  if (
    order.stockReservedAt &&
    order.stockReleasedAt &&
    !order.stockCommittedAt
  ) {
    order.stockReleasedAt = null;
    order.stockReservedAt = null;
    try {
      const reserved = await reserveOrderReservedStock(order);
      if (!reserved?.ok) {
        order.stockReleasedAt = new Date();
        return false;
      }
      order.stockReservedAt = new Date();
    } catch (e) {
      console.error("restoreAnnulledOrderForManagerPayment reserve error:", e);
      order.stockReleasedAt = new Date();
      return false;
    }
  }

  return true;
}

export async function annulOrderBecauseNoPaymentConfirm(order, options = {}) {
  try {
    if (!order) return { ok: false, reason: "NO_ORDER" };

    const reason = String(options?.reason || "NO_PAYMENT_CONFIRM").trim() || "NO_PAYMENT_CONFIRM";
    const orderId = String(order._id || "").trim();
    if (!orderId) return { ok: false, reason: "NO_ORDER" };

    /*
     * Атомарно: якщо клієнт уже обрав оплату (cash → awaiting тощо),
     * не перезаписуємо замовлення і не шлемо «аннулирован».
     */
    const claimed = await Order.findOneAndUpdate(
      {
        _id: orderId,
        status: { $in: ["created", "processing"] },
        "payment.status": "unpaid",
        $or: [
          { "payment.method": { $exists: false } },
          { "payment.method": null },
          { "payment.method": "" },
        ],
        stockCommittedAt: null,
      },
      {
        $set: {
          status: "annulled",
          annulledAt: new Date(),
          annulledReason: reason,
        },
      },
      { new: false }
    );

    if (!claimed) {
      return { ok: false, reason: "PAYMENT_ALREADY_IN_PROGRESS_OR_FINAL" };
    }

    const freshOrder = await Order.findById(orderId);
    if (!freshOrder) return { ok: false, reason: "NOT_FOUND" };

    if (!freshOrder.stockReleasedAt) {
      try {
        await releaseOrderReservedStock(freshOrder);
        freshOrder.stockReleasedAt = new Date();
        await freshOrder.save();
      } catch (releaseErr) {
        console.error("annulOrderBecauseNoPaymentConfirm releaseOrderReservedStock error:", releaseErr);
      }
    }

    try {
      const { releaseOrderPromoUse } = await import("../../crm/promoOrderUse.js");
      await releaseOrderPromoUse(freshOrder);
    } catch (promoErr) {
      console.error("annul releaseOrderPromoUse error:", promoErr);
    }

    try {
      const { revokeGiveawayEntryForOrder } = await import("../../giveaway/service.js");
      await revokeGiveawayEntryForOrder(freshOrder);
    } catch (giveawayErr) {
      console.error("annul revokeGiveawayEntryForOrder error:", giveawayErr);
    }

    // Partial cashback can leave payment.method empty → timeout annul must still refund.
    // Не ковтаємо помилку мовчки: retry + мітка, інакше клієнт втрачає кэшбек.
    try {
      await refundOrderCashback(freshOrder);
    } catch (refundErr) {
      console.error(
        "annulOrderBecauseNoPaymentConfirm refundOrderCashback error:",
        refundErr
      );
      try {
        const retryOrder = await Order.findById(orderId);
        if (retryOrder) {
          await refundOrderCashback(retryOrder);
        }
      } catch (retryErr) {
        console.error(
          "CRITICAL annulOrder cashback refund retry failed:",
          orderId,
          retryErr
        );
        try {
          await Order.updateOne(
            { _id: orderId },
            {
              $set: {
                "payment.cashbackRefundFailedAt": new Date(),
                "payment.cashbackRefundFailReason": String(
                  retryErr?.message || refundErr?.message || "REFUND_FAILED"
                ).slice(0, 200),
              },
            }
          );
        } catch (markErr) {
          console.error(
            "annulOrder mark cashbackRefundFailedAt error:",
            markErr
          );
        }
      }
    }

    // Якщо refund не кинув, але кэшбек лишився «на замовленні» — теж мітимо
    try {
      const afterRefund = await Order.findById(orderId).lean();
      const pay = afterRefund?.payment || {};
      const stillHeld = Number(pay?.cashbackAppliedZl || 0) > 0;
      const wasApplied =
        Number(pay?.cashbackOriginalAppliedZl || pay?.cashbackAppliedZl || 0) >
        0;
      if (wasApplied && stillHeld && !pay?.cashbackRefundedAt) {
        await Order.updateOne(
          { _id: orderId },
          {
            $set: {
              "payment.cashbackRefundFailedAt": new Date(),
              "payment.cashbackRefundFailReason": "STILL_HELD_AFTER_ANNUL",
            },
          }
        );
      }
    } catch (checkErr) {
      console.error(
        "annulOrder cashback held-check error:",
        checkErr
      );
    }

    try {
      await clearReferralFirstOrderDoneIfNoPurchase(
        freshOrder?.userTelegramId
      );
    } catch (e) {
      console.error(
        "annul clearReferralFirstOrderDoneIfNoPurchase error:",
        e
      );
    }

    await refreshManagerOrderMessage(freshOrder);

    /*
     * Таймаут 10 хв: клієнту пишемо окремо, з кнопкою на менеджера точки
     * і номером замовлення. Інші причини аннуляції клієнту не шлемо.
     */
    if (reason === "NO_PAYMENT_CONFIRM_TIMEOUT") {
      try {
        const { notifyPaymentTimeoutAnnulled } = await import(
          "../../payments/paymentTimeoutClientNotice.js"
        );
        await notifyPaymentTimeoutAnnulled(freshOrder);
      } catch (noticeErr) {
        console.error(
          "annulOrderBecauseNoPaymentConfirm payment timeout notice error:",
          noticeErr
        );
      }
    }

    return { ok: true, order: freshOrder };
  } catch (e) {
    console.error("annulOrderBecauseNoPaymentConfirm error:", e);
    return { ok: false, reason: "INTERNAL_ERROR" };
  }
}

export function getCartStockContextId(cart) {
  const checkout = cart?.checkout || {};
  const items = Array.isArray(cart?.items) ? cart.items : [];
  const firstItem = items.length ? items[0] : {};

  const directContextId = String(
    cart?.stockContextId ||
      cart?.reservedContextId ||
      cart?.contextId ||
      cart?.pickupPointId ||
      cart?.checkoutPickupPointId ||
      checkout?.stockContextId ||
      checkout?.reservedContextId ||
      checkout?.contextId ||
      checkout?.pickupPointId ||
      firstItem?.stockContextId ||
      firstItem?.reservedContextId ||
      firstItem?.contextId ||
      firstItem?.pickupPointId ||
      firstItem?.reservedPickupPointId ||
      ""
  ).trim();

  if (directContextId) return directContextId;

  const deliveryType = String(
    cart?.checkoutDeliveryType ||
      cart?.deliveryType ||
      checkout?.deliveryType ||
      checkout?.type ||
      firstItem?.deliveryType ||
      ""
  ).trim();

  const deliveryMethod = String(
    cart?.checkoutDeliveryMethod ||
      cart?.deliveryMethod ||
      checkout?.deliveryMethod ||
      checkout?.method ||
      firstItem?.deliveryMethod ||
      ""
  ).trim();

  if (deliveryType === "pickup") {
    return String(
      cart?.checkoutPickupPointId ||
        cart?.pickupPointId ||
        checkout?.pickupPointId ||
        firstItem?.pickupPointId ||
        ""
    ).trim();
  }

  if (deliveryType === "delivery" && deliveryMethod === "inpost") {
    return "delivery-2";
  }

  if (deliveryType === "delivery") {
    return "delivery";
  }

  return "";
}

