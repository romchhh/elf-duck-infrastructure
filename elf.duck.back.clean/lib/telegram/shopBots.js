import mongoose from "mongoose";
import { Telegraf, Markup } from "telegraf";
import User from "../../models/User.js";
import Category from "../../models/Category.js";
import Product from "../../models/Product.js";
import PickupPoint from "../../models/PickupPoint.js";
import Cart from "../../models/Cart.js";
import Order from "../../models/Order.js";
import BroadcastCampaign from "../../models/BroadcastCampaign.js";
import { getServerContext } from "../server/context.js";
import {
  managerClientStaffRatingState,
  managerClientStaffRatingStateByChat,
} from "../server/runtimeState.js";

function escapeHtmlStaffRating(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
import {
  setUserBots,
  refreshPrimaryShopBot,
  bot,
  userBots,
} from "../server/botRegistry.js";
import { getTelegramBotTokens } from "./botTokens.js";
import {
  handleGiveawayTestAdminCommandSafe,
  handleServiceReviewTestCommandSafe,
} from "./testShopBot.js";
import {
  getActiveUserBots,
  getShopBotByIndex,
  sendViaUserShopBot,
} from "./clientBotDelivery.js";
import { setShopBotUsername, getShopBotUsername, getExplicitBotUsernamesFromEnv, seedShopBotUsernamesFromEnv } from "./shopBotReferralLink.js";
import { getStartBannerUrl } from "../config/rootConfig.js";
import {
  botStartErrorText,
  buildBotStartCaption,
  buildCashAwaitingClientMessage,
  buildCourierAcceptedClientMessage,
  buildCourierArrivedClientMessage,
  buildCourierSoonClientMessage,
  buildInpostPaymentConfirmedClientMessage,
  buildPaymentConfirmedClientMessage,
  buildShopBotMovedClientMessage,
  contactManagerButtonText,
  fallbackArrivalTime,
  fallbackDeliveryWindow,
  fallbackPickupPoint,
  getClientAppLanguage,
  openNewShopBotButtonText,
  visitShopButtonText,
} from "./clientOrderMessages.js";
import { normalizeAppLanguage } from "../crm/userLanguage.js";
import {
  getPrimaryShopBotDeepLink,
  getPrimaryShopBotIndex,
  getPrimaryShopBotUsername,
  isPrimaryShopBotIndex,
  LEGACY_SHOP_BOT_USERNAME,
} from "./shopBotPrimary.js";

export async function bootstrapShopTelegramBots(app) {
  Object.assign(globalThis, getServerContext());

// ==== Telegram бот ====

function normalizeManagerCallbackOrderId(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (mongoose.isValidObjectId(trimmed)) {
    return String(trimmed);
  }
  const hexPrefix = trimmed.match(/^([a-f0-9]{24})/i);
  return hexPrefix ? hexPrefix[1] : trimmed;
}

async function findOrderForManagerCallback(orderIdRaw, ctx) {
  const orderId = normalizeManagerCallbackOrderId(orderIdRaw);
  if (!orderId) {
    await ctx.answerCbQuery("Заказ не найден").catch(() => {});
    return null;
  }

  let order = null;
  if (mongoose.isValidObjectId(orderId)) {
    order = await Order.findById(orderId);
  }
  if (!order && /^ED[-\d]/i.test(orderId)) {
    order = await Order.findOne({
      orderNo: orderId.toUpperCase(),
    });
  }

  if (!order) {
    console.error("[manager-bot] order not found for callback", {
      orderId,
      orderIdLength: orderId.length,
      dbName: mongoose.connection?.db?.databaseName || "",
      mongoReadyState: mongoose.connection?.readyState,
      from: ctx?.from?.id,
      callbackData: ctx?.callbackQuery?.data,
    });
    await ctx.answerCbQuery("Заказ не найден").catch(() => {});
    return null;
  }

  return order;
}

async function answerManagerCallbackQuery(ctx, text, extra) {
  try {
    if (text) {
      await ctx.answerCbQuery(text, extra);
    } else {
      await ctx.answerCbQuery(extra);
    }
  } catch (_) {}
}

/** Оновити картку тим ботом, який отримав callback (важливо для старих карток @elfduck_shop_bot). */
async function refreshManagerOrderCard(order, ctx, extra = {}) {
  return refreshManagerOrderMessage(order, {
    ...extra,
    telegramApi: ctx?.telegram,
  });
}

function getCallbackMessageIds(ctx) {
  const msg = ctx?.callbackQuery?.message;
  const chatId = msg?.chat?.id;
  const messageId = msg?.message_id;
  if (chatId == null || messageId == null) return null;
  return { chatId, messageId };
}

async function editManagerCallbackKeyboard(ctx, inlineKeyboard) {
  const ids = getCallbackMessageIds(ctx);
  if (!ids) {
    throw new Error("CALLBACK_MESSAGE_MISSING");
  }

  const replyMarkup = { inline_keyboard: inlineKeyboard };

  await ctx.telegram.editMessageReplyMarkup(
    ids.chatId,
    ids.messageId,
    undefined,
    replyMarkup
  );
}

const TG_BOT_TOKENS = getTelegramBotTokens();
const WEBAPP_URL = process.env.WEBAPP_URL || "";
const START_BANNER_URL = getStartBannerUrl();

if (TG_BOT_TOKENS.length) {
  const __botInstances = TG_BOT_TOKENS.map((token) => new Telegraf(token));
  setUserBots(__botInstances);
  seedShopBotUsernamesFromEnv();
  if (
    TG_BOT_TOKENS.length > 1 &&
    !getExplicitBotUsernamesFromEnv()?.length &&
    !process.env.TELEGRAM_BOT_USERNAME_1 &&
    !process.env.TELEGRAM_BOT_USERNAME
  ) {
    console.warn(
      "[bot] Кілька токенів без username. Задайте TELEGRAM_BOT_USERNAME=elfduck_store_bot і TELEGRAM_BOT_USERNAME_1=elfduck_shop_bot"
    );
  }
  console.log(
    `[bot] Configured ${userBots.length} user bot token(s) for polling`
  );

  app.locals.uploadCrmBroadcastPhoto =
  async ({
    buffer,
    contentType,
  }) => {
    const uploadBot =
      getShopBotByIndex(getPrimaryShopBotIndex()) ||
      getActiveUserBots()[0] ||
      bot;

    if (!uploadBot) {
      throw new Error(
        "BOT_DISABLED"
      );
    }

    // Чат для тимчасового upload → file_id.
    // Fallback: перший SUPER_ADMIN / ADMIN, щоб не вимагати окремий CRM_MEDIA_UPLOAD_CHAT_ID.
    const adminChatId = String(
      process.env.CRM_MEDIA_UPLOAD_CHAT_ID ||
        process.env.ADMIN_CHAT_ID ||
        process.env.ADMIN_TELEGRAM_ID ||
        String(process.env.SUPER_ADMIN_IDS || "")
          .split(",")
          .map((id) => id.trim())
          .find(Boolean) ||
        String(process.env.ADMIN_IDS || "")
          .split(",")
          .map((id) => id.trim())
          .find(Boolean) ||
        ""
    ).trim();

    if (!adminChatId) {
      throw new Error(
        "CRM_MEDIA_UPLOAD_CHAT_NOT_CONFIGURED"
      );
    }

    const extension =
      contentType ===
      "image/png"
        ? "png"
        : contentType ===
            "image/webp"
          ? "webp"
          : "jpg";

    const sent =
      await uploadBot.telegram.sendPhoto(
        adminChatId,
        {
          source: buffer,
          filename:
            `crm-push-${Date.now()}.${extension}`,
        }
      );

    const photos =
      Array.isArray(
        sent?.photo
      )
        ? sent.photo
        : [];

    const fileId =
      String(
        photos[
          photos.length - 1
        ]?.file_id || ""
      ).trim();

    if (!fileId) {
      throw new Error(
        "TELEGRAM_FILE_ID_MISSING"
      );
    }

    const fileLink =
  await uploadBot.telegram
    .getFileLink(
      fileId
    );

const photoPreviewUrl =
  String(
    fileLink || ""
  ).trim();

    try {
      await uploadBot.telegram
        .deleteMessage(
          adminChatId,
          sent.message_id
        );
    } catch {}

return {
  fileId,
  photoPreviewUrl,
};
  };

function formatPushSendError(error) {
  const description = String(
    error?.response?.description ||
      error?.message ||
      error ||
      "SEND_FAILED"
  );
  const lower = description.toLowerCase();

  if (lower.includes("chat not found")) {
    return `${description} — нет диалога с @elfduck_store_bot (клиент должен нажать Start в новом боте)`;
  }
  if (lower.includes("bot was blocked")) {
    return `${description} — пользователь заблокировал бота`;
  }
  if (lower.includes("user is deactivated")) {
    return `${description} — аккаунт Telegram деактивирован`;
  }
  if (lower.includes("wrong file identifier") || lower.includes("file_id")) {
    return `${description} — file_id от другого бота, загрузите фото заново`;
  }

  return description;
}

async function startAccountRelay(campaignId) {
  try {
    const existing = await BroadcastCampaign.findById(campaignId)
      .select({ source: 1 })
      .lean();
    if (!existing || String(existing.source || "") === "tegger") {
      return { ok: false, skipped: true };
    }
    const { relayCampaignViaAccounts } = await import(
      "../crm/relayPushViaAccounts.js"
    );
    const relay = await relayCampaignViaAccounts(campaignId);
    if (!relay?.ok) {
      const current = await BroadcastCampaign.findById(campaignId)
        .select({ relayMailingId: 1 })
        .lean();
      const message = String(relay?.error || "RELAY_FAILED").slice(0, 240);
      await BroadcastCampaign.updateOne(
        { _id: campaignId },
        {
          $set: current?.relayMailingId
            ? { accountError: message }
            : {
                relayViaAccounts: true,
                accountStatus: "failed",
                accountError: message,
              },
        }
      );
    }
    return relay;
  } catch (error) {
    const message = String(error?.message || error || "RELAY_FAILED").slice(0, 240);
    console.error("[CRM push] account relay", campaignId, error);
    await BroadcastCampaign.updateOne(
      { _id: campaignId },
      {
        $set: {
          relayViaAccounts: true,
          accountStatus: "failed",
          accountError: message,
        },
      }
    ).catch(() => {});
    return { ok: false, error: message };
  }
}

app.locals.runCrmBroadcastCampaign =
  async ({
    campaignId,
    telegramIds = [],
    message = {},
  }) => {
    const safeCampaignId =
      String(
        campaignId || ""
      ).trim();

    const safeTelegramIds =
      Array.from(
        new Set(
          (
            Array.isArray(
              telegramIds
            )
              ? telegramIds
              : []
          )
            .map((value) =>
              String(
                value || ""
              ).trim()
            )
            .filter(Boolean)
        )
      );

    if (!safeCampaignId) {
      throw new Error(
        "CAMPAIGN_ID_REQUIRED"
      );
    }

    if (!getActiveUserBots().length) {
      throw new Error(
        "BOT_DISABLED"
      );
    }

    const campaign =
      await BroadcastCampaign
        .findById(
          safeCampaignId
        )
        .lean();

    if (!campaign) {
      throw new Error(
        "CAMPAIGN_NOT_FOUND"
      );
    }

    /*
     * Telegram ID, которые уже
     * были обработаны до возможного
     * рестарта Railway.
     */
    const processedTelegramIds =
      new Set(
        (
          Array.isArray(
            campaign
              ?.processedTelegramIds
          )
            ? campaign
                .processedTelegramIds
            : []
        )
          .map((value) =>
            String(
              value || ""
            ).trim()
          )
          .filter(Boolean)
      );

      const sentTelegramIds = new Set(
  (
    Array.isArray(
      campaign?.sentTelegramIds
    )
      ? campaign.sentTelegramIds
      : []
  )
    .map((value) =>
      String(value || "").trim()
    )
    .filter(Boolean)
);

    /*
     * После рестарта отправляем
     * только тем, кого ещё
     * не обрабатывали.
     */
    const pendingTelegramIds =
      safeTelegramIds.filter(
        (telegramId) =>
          !processedTelegramIds.has(
            telegramId
          )
      );

    const {
      buildPushMessageHtmlByLanguage,
      buildPushReplyMarkup,
      resolvePushPhotoForLanguage,
    } = await import("../crm/pushMessageFormat.js");
    const { normalizeAppLanguage } = await import(
      "../crm/userLanguage.js"
    );

    const htmlByLang = buildPushMessageHtmlByLanguage(message);
    const messageTextPl = htmlByLang.pl;
    const messageTextRu = htmlByLang.ru;
    const defaultMessageText =
      htmlByLang.defaultLanguage === "ru"
        ? messageTextRu
        : messageTextPl;

    if (!messageTextPl && !messageTextRu && !defaultMessageText) {
      throw new Error("MESSAGE_REQUIRED");
    }

    // Мови отримувачів — щоб слати PL/RU варіант
    const languageByTelegramId = new Map();
    if (pendingTelegramIds.length > 0) {
      const langRows = await User.find({
        telegramId: { $in: pendingTelegramIds },
      })
        .select({ telegramId: 1, language: 1 })
        .lean();
      for (const row of langRows) {
        const id = String(row?.telegramId || "").trim();
        if (!id) continue;
        languageByTelegramId.set(
          id,
          normalizeAppLanguage(row?.language)
        );
      }
    }

    /*
     * Продолжаем старые counters,
     * а не начинаем с нуля.
     */
    let processed =
      Number(
        campaign?.processed || 0
      );

    let sent =
      Number(
        campaign?.sent || 0
      );

    let failed =
      Number(
        campaign?.failed || 0
      );

    let blocked =
      Number(
        campaign?.blocked || 0
      );

    let lastErrors =
      Array.isArray(
        campaign?.lastErrors
      )
        ? campaign.lastErrors.slice(
            -20
          )
        : [];

    let deliveryLog = Array.isArray(campaign?.deliveryLog)
      ? campaign.deliveryLog.slice(-500)
      : [];

    const primaryBotUsername = String(
      getShopBotUsername(getPrimaryShopBotIndex()) ||
        getPrimaryShopBotUsername()
    )
      .replace(/^@/, "")
      .trim();

    const usernameByTelegramId = new Map();
    if (pendingTelegramIds.length > 0) {
      const profileRows = await User.find({
        telegramId: { $in: pendingTelegramIds },
      })
        .select({ telegramId: 1, username: 1 })
        .lean();
      for (const row of profileRows) {
        const id = String(row?.telegramId || "").trim();
        if (!id) continue;
        usernameByTelegramId.set(
          id,
          String(row?.username || "").trim()
        );
      }
    }

    console.log(
      `[CRM push] campaign=${safeCampaignId} bot=@${primaryBotUsername} pending=${pendingTelegramIds.length}`
    );

    /** Tegger relay у фоні — не блокує відповідь CRM на великій аудиторії. */
  let relayResult = {
    ok: true,
    async: true,
    note: "ACCOUNT_RELAY_STARTED",
  };
  void startAccountRelay(safeCampaignId)
    .then((relay) => {
      relayResult = relay;
    })
    .catch((error) => {
      relayResult = {
        ok: false,
        error: String(error?.message || error || "RELAY_FAILED"),
      };
    });

    /*
     * Если всех уже обработали,
     * просто закрываем кампанию.
     */
    if (
      pendingTelegramIds.length ===
      0
    ) {
      await BroadcastCampaign
        .updateOne(
          {
            _id:
              safeCampaignId,
          },

          {
            $set: {
              status:
                "completed",

              processed,
              sent,
              failed,
              blocked,

              processedTelegramIds:
                Array.from(
                  processedTelegramIds
                ),

              finishedAt:
                campaign
                  ?.finishedAt ||
                new Date(),
            },
          }
        );

      const relayDone = await startAccountRelay(safeCampaignId);
      return { relay: relayDone };
    }

    const runningUpdate = {
      status:
        "running",

      finishedAt:
        null,

      deliveryBotUsername:
        primaryBotUsername,
    };

    /*
     * При resume сохраняем
     * первоначальный startedAt.
     */
    if (!campaign?.startedAt) {
      runningUpdate.startedAt =
        new Date();
    }

    await BroadcastCampaign
      .updateOne(
        {
          _id:
            safeCampaignId,
        },

        {
          $set:
            runningUpdate,
        }
      );

    setImmediate(
      async () => {
        try {
          let cancelCheckAt = 0;
          for (
            const telegramId of
            pendingTelegramIds
          ) {
            if (processed === 0 || processed - cancelCheckAt >= 5) {
              cancelCheckAt = processed;
              const liveStatus = await BroadcastCampaign.findById(safeCampaignId)
                .select({ status: 1 })
                .lean();
              if (String(liveStatus?.status || "") === "cancelled") {
                await BroadcastCampaign.updateOne(
                  { _id: safeCampaignId },
                  {
                    $set: {
                      status: "cancelled",
                      finishedAt: new Date(),
                      processed,
                      sent,
                      failed,
                      blocked,
                      processedTelegramIds: Array.from(processedTelegramIds),
                      sentTelegramIds: Array.from(sentTelegramIds),
                      deliveryBotUsername: primaryBotUsername,
                      deliveryLog,
                      lastErrors,
                    },
                  }
                );
                console.log(`[CRM push] campaign=${safeCampaignId} cancelled by admin`);
                return;
              }
            }
            try {
const userLang = languageByTelegramId.get(telegramId) || "";
const messageText =
  userLang === "ru"
    ? messageTextRu || defaultMessageText
    : userLang === "pl"
      ? messageTextPl || defaultMessageText
      : defaultMessageText;
const sendLang =
  userLang === "pl" || userLang === "ru"
    ? userLang
    : htmlByLang.defaultLanguage;
const {
  photoUrl,
  photoFileId,
} = resolvePushPhotoForLanguage(message, sendLang);
const replyMarkup = buildPushReplyMarkup(message, {
  campaignId: safeCampaignId,
  language: sendLang,
});

if (!messageText) {
  throw new Error("MESSAGE_REQUIRED");
}

// file_id надёжнее URL (CDN/прокси могут отвалиться mid-campaign)
const sendResult = await sendViaUserShopBot(telegramId, (clientBot) => {
  if (photoFileId) {
    return clientBot.telegram.sendPhoto(telegramId, photoFileId, {
      caption: messageText,
      parse_mode: "HTML",
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }
  if (photoUrl) {
    return clientBot.telegram.sendPhoto(
      telegramId,
      { url: photoUrl },
      {
        caption: messageText,
        parse_mode: "HTML",
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }
    );
  }
  return clientBot.telegram.sendMessage(telegramId, messageText, {
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
});

              deliveryLog.push({
                telegramId,
                username: usernameByTelegramId.get(telegramId) || "",
                botUsername:
                  sendResult?.botUsername || primaryBotUsername,
                ok: true,
                error: "",
                at: new Date(),
              });
              deliveryLog = deliveryLog.slice(-500);

              sentTelegramIds.add(

                telegramId

              );

              sent += 1;
            } catch (error) {
              failed += 1;

              const description =
                formatPushSendError(error);

              const lower =
                description
                  .toLowerCase();

              const isBlocked =
                lower.includes(
                  "bot was blocked"
                ) ||
                lower.includes(
                  "user is deactivated"
                ) ||
                lower.includes(
                  "chat not found"
                ) ||
                lower.includes(
                  "forbidden"
                );

              if (isBlocked) {
                blocked += 1;
              }

              deliveryLog.push({
                telegramId,
                username: usernameByTelegramId.get(telegramId) || "",
                botUsername: primaryBotUsername,
                ok: false,
                error: description,
                at: new Date(),
              });
              deliveryLog = deliveryLog.slice(-500);

              console.error(
                `[CRM push] fail campaign=${safeCampaignId} tg=${telegramId} @${usernameByTelegramId.get(telegramId) || "?"} bot=@${primaryBotUsername} ${description}`
              );

              lastErrors.push(
                `${telegramId}${usernameByTelegramId.get(telegramId) ? ` @${usernameByTelegramId.get(telegramId)}` : ""}: ${description}`
              );

              lastErrors =
                lastErrors.slice(
                  -20
                );
            }

            /*
             * ВАЖНО:
             * добавляем ID после
             * попытки отправки.
             *
             * Даже failed не нужно
             * бесконечно повторять
             * после каждого рестарта.
             */
            processedTelegramIds.add(
              telegramId
            );

            processed += 1;

            /*
             * Сохраняем checkpoint
             * каждые 20 пользователей.
             */
            if (
              processedTelegramIds
                .size %
                  20 ===
                0 ||
              telegramId ===
                pendingTelegramIds[
                  pendingTelegramIds.length -
                    1
                ]
            ) {
              await BroadcastCampaign
                .updateOne(
                  {
                    _id:
                      safeCampaignId,
                  },

                  {
                    $set: {
                      processed,
                      sent,
                      failed,
                      blocked,

                      processedTelegramIds:
                        Array.from(
                          processedTelegramIds
                        ),

                      sentTelegramIds:
                        Array.from(
                          sentTelegramIds
                        ),

                      deliveryBotUsername:
                        primaryBotUsername,

                      deliveryLog,

                      lastErrors,
                    },
                  }
                );
            }

            await new Promise(
              (resolve) =>
                setTimeout(
                  resolve,
                  60
                )
            );
          }

          await BroadcastCampaign
            .updateOne(
              {
                _id:
                  safeCampaignId,
              },

              {
                $set: {
                  status:
                    "completed",

                  processed,
                  sent,
                  failed,
                  blocked,

                  processedTelegramIds:
                    Array.from(
                      processedTelegramIds
                    ),

                  sentTelegramIds:
                    Array.from(
                      sentTelegramIds
                    ),

                  deliveryBotUsername:
                    primaryBotUsername,

                  deliveryLog,

                  lastErrors,

                  finishedAt:
                    new Date(),
                },
              }
            );

          console.log(
            `[CRM push] done campaign=${safeCampaignId} bot=@${primaryBotUsername} sent=${sent} failed=${failed} blocked=${blocked}`
          );
        } catch (error) {
          const description =
            String(
              error?.message ||
                error ||
                "BROADCAST_FAILED"
            );

          lastErrors.push(
            description
          );

          lastErrors =
            lastErrors.slice(
              -20
            );

          await BroadcastCampaign
            .updateOne(
              {
                _id:
                  safeCampaignId,
              },

              {
                $set: {
                  /*
                   * Оставляем running.
                   *
                   * Тогда после
                   * рестарта/startup
                   * система попробует
                   * продолжить кампанию.
                   */
                  status:
                    "running",

                  processed,
                  sent,
                  failed,
                  blocked,

                  processedTelegramIds:
                    Array.from(
                      processedTelegramIds
                    ),

                  lastErrors,
                },
              }
            );
        }
      }
    );
    return { relay: relayResult };
  };

  async function resumeCrmBroadcastCampaigns() {
  const campaigns =
    await BroadcastCampaign
      .find({
        status: {
          $in: [
            "queued",
            "running",
          ],
        },
      })
      .sort({
        createdAt: 1,
      })
      .lean();

  if (!campaigns.length) {
    return;
  }

  console.log(
    `CRM broadcast recovery: ${campaigns.length} campaign(s)`
  );

  for (const campaign of campaigns) {
    const campaignId =
      String(
        campaign?._id || ""
      );

    const telegramIds =
      Array.isArray(
        campaign
          ?.recipientTelegramIds
      )
        ? campaign
            .recipientTelegramIds
        : [];

    if (!telegramIds.length) {
      await BroadcastCampaign
        .updateOne(
          {
            _id:
              campaign._id,
          },

          {
            $set: {
              status:
                "failed",

              finishedAt:
                new Date(),

              lastErrors: [
                ...(
                  Array.isArray(
                    campaign
                      ?.lastErrors
                  )
                    ? campaign
                        .lastErrors
                    : []
                ),

                "EMPTY_RECIPIENTS",
              ].slice(-20),
            },
          }
        );

      continue;
    }

    try {
      await app.locals
        .runCrmBroadcastCampaign({
          campaignId,

          telegramIds,

          message:
            campaign?.message ||
            {},
        });

      console.log(
        `CRM broadcast resumed: ${campaignId}`
      );
    } catch (error) {
      const description =
        String(
          error?.message ||
            error ||
            "RESUME_FAILED"
        );

      console.error(
        "CRM broadcast resume error:",
        campaignId,
        error
      );

      await BroadcastCampaign
        .updateOne(
          {
            _id:
              campaign._id,
          },

          {
            $set: {
              status:
                "failed",

              finishedAt:
                new Date(),

              lastErrors: [
                ...(
                  Array.isArray(
                    campaign
                      ?.lastErrors
                  )
                    ? campaign
                        .lastErrors
                    : []
                ),

                description,
              ].slice(-20),
            },
          }
        );
    }
  }
}

  app.locals.resumeCrmBroadcastCampaigns =
    resumeCrmBroadcastCampaigns;

  try {
    const { registerCrmBroadcastRunner } = await import(
      "../crm/pushAutomations.js"
    );
    registerCrmBroadcastRunner(app.locals.runCrmBroadcastCampaign);
  } catch (error) {
    console.error("registerCrmBroadcastRunner failed:", error);
  }

  const registerLegacyShopBotMovedHandlers = (activeBot) => {
    const replyMoved = async (ctx) => {
      try {
        const lang =
          (await getClientAppLanguage(ctx.from?.id, ctx.from?.language_code)) ||
          "ru";
        const username = getPrimaryShopBotUsername();
        const text = buildShopBotMovedClientMessage({
          lang,
          newBotUsername: username,
        });
        const keyboard = Markup.inlineKeyboard([
          [
            Markup.button.url(
              openNewShopBotButtonText(lang),
              getPrimaryShopBotDeepLink()
            ),
          ],
        ]);
        if (ctx.callbackQuery) {
          try {
            await ctx.answerCbQuery();
          } catch {}
        }
        await ctx.reply(text, {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          ...keyboard,
        });
      } catch (error) {
        console.error("[bot] legacy moved reply failed:", error?.message || error);
      }
    };

    // Особисті чати старого бота → «переїхали».
    activeBot.use(async (ctx, next) => {
      const chatType = String(
        ctx.chat?.type || ctx.callbackQuery?.message?.chat?.type || ""
      );
      if (chatType !== "private") {
        return next();
      }
      if (!ctx.from?.id) {
        return next();
      }
      await replyMoved(ctx);
    });
  };

  const registerUserBotHandlers = (activeBot, shopBotIndex = 0) => {
  const isPrimary = isPrimaryShopBotIndex(shopBotIndex);

  if (!isPrimary) {
    registerLegacyShopBotMovedHandlers(activeBot);
    console.log(
      `[bot] Legacy shop bot index=${shopBotIndex} → private: «переїхали»; groups: mgr callbacks (старые карточки)`
    );
  } else {
    activeBot.use(handleManagerClientMessageText);

    console.log(

      "[MANAGER CLIENT MESSAGE] middleware registered"

    );

    activeBot.start(async (ctx) => {
    try {
      const payload = String(ctx.startPayload || "").trim();
      const tgId = String(ctx.from?.id || "").trim();
      const username = String(ctx.from?.username || "").trim() || null;
      const firstName = String(ctx.from?.first_name || "").trim() || null;
      const lastName = String(ctx.from?.last_name || "").trim() || null;

      if (!tgId) {
        throw new Error("TG_ID_MISSING");
      }

      let me = await User.findOne({ telegramId: tgId });

      if (!me) {
        me = await User.create({
          telegramId: tgId,
          username,
          firstName,
          lastName,
          language:
            normalizeAppLanguage(ctx.from?.language_code) || "",
          cashbackBalance: 0,
          cashbackLedger: [],
          shopBotIndex: Number(shopBotIndex) || 0,
          shopBotKnown: true,
          referral: {
            code: "",
            usedCode: "",
            rewardGroups: [],
          },
        });
      } else {
        let changed = false;

        if (me.username !== username) {
          me.username = username;
          changed = true;
        }

        if (me.firstName !== firstName) {
          me.firstName = firstName;
          changed = true;
        }

        if (me.lastName !== lastName) {
          me.lastName = lastName;
          changed = true;
        }

        if (!me.referral || typeof me.referral !== "object") {
          me.referral = {
            code: "",
            usedCode: "",
            rewardGroups: [],
          };
          changed = true;
        }

        if (!Array.isArray(me.referral.rewardGroups)) {
          me.referral.rewardGroups = [];
          changed = true;
        }

        const safeBotIndex = Number(shopBotIndex);
        if (Number.isFinite(safeBotIndex) && safeBotIndex >= 0) {
          if (me.shopBotIndex !== safeBotIndex || me.shopBotKnown !== true) {
            me.shopBotIndex = safeBotIndex;
            me.shopBotKnown = true;
            changed = true;
          }
        }

        if (changed) {
          await me.save();
        }
      }

      // Attach referral from /start payload (t.me/bot?start=ref_CODE)
      let referralAttached = false;
      if (payload && typeof attachReferralIfAny === "function") {
        try {
          referralAttached = Boolean(await attachReferralIfAny(me, payload));
          if (referralAttached) {
            me = await User.findOne({ telegramId: tgId });
          }
        } catch (refErr) {
          console.error("[BOT_START] attachReferralIfAny failed:", refErr);
        }
      }

      let myRefCode = String(me?.referral?.code || "").trim();

      if (!myRefCode) {
        if (typeof ensureUserRefCode === "function") {
          myRefCode = await ensureUserRefCode(me);
        } else {
          myRefCode = genRefCode();
          me.referral = me.referral || {};
          me.referral.code = myRefCode;
          if (!Array.isArray(me.referral.rewardGroups)) {
            me.referral.rewardGroups = [];
          }
          await me.save();
        }
      }

      let openLink = String(WEBAPP_URL || "").trim();
      if (!openLink) {
        throw new Error("WEBAPP_URL_MISSING");
      }

      try {
        const u = new URL(openLink);
        if (myRefCode) u.searchParams.set("ref", myRefCode);
        const mailingKey = String(payload || "").match(/^m([a-f0-9]{32})$/i);
        const campaignKey = String(payload || "").match(/^c([a-f0-9]{24})$/i);
        if (mailingKey) u.searchParams.set("pc", `mailing-${mailingKey[1]}`);
        else if (campaignKey) u.searchParams.set("pc", campaignKey[1]);
        openLink = u.toString();
      } catch {
        const params = new URLSearchParams();
        if (myRefCode) params.set("ref", myRefCode);
        openLink = `${String(WEBAPP_URL || "").trim()}${params.toString() ? "?" + params.toString() : ""}`;
      }

      const hasReferralBonus =
        referralAttached || Boolean(String(me?.referral?.usedCode || "").trim());

      // Свіжий language з БД (мінiап міг зберегти pl після останнього open)
      const freshLangRow = await User.findOne({ telegramId: tgId })
        .select({ language: 1 })
        .lean();
      const savedLang = normalizeAppLanguage(
        freshLangRow?.language ?? me?.language
      );

      const startLang =
        savedLang ||
        normalizeAppLanguage(ctx.from?.language_code) ||
        "ru";

      // Telegram language_code — лише якщо в User ще порожньо (не затирати pl з мініапу)
      if (!savedLang && startLang) {
        User.updateOne(
          { telegramId: tgId },
          { $set: { language: startLang } }
        ).catch(() => {});
      }

      const caption = buildBotStartCaption({
        lang: startLang,
        hasReferralBonus,
      });
      const keyboard = Markup.inlineKeyboard([
        [Markup.button.webApp(visitShopButtonText(startLang), openLink)],
      ]);

      if (START_BANNER_URL) {
        try {
          await ctx.replyWithPhoto(START_BANNER_URL, { caption, ...keyboard });
          return;
        } catch (photoErr) {
          console.error("[BOT_START] replyWithPhoto failed:", photoErr);
        }
      }

      await ctx.reply(caption, keyboard);
    } catch (e) {
      console.error("bot.start error:", e);
      try {
        const errLang =
          normalizeAppLanguage(ctx.from?.language_code) || "ru";
        await ctx.reply(botStartErrorText(errLang));
      } catch {}
    }
  });

    activeBot.command(["testbotadmin", "test"], handleGiveawayTestAdminCommandSafe);
    activeBot.command("testreview", handleServiceReviewTestCommandSafe);
  }

  async function notifyPickupClientAfterManagerPaymentStatus(
    order,
    managerTelegramId
  ) {
    if (!order || !getActiveUserBots().length) {
      return false;
    }

    if (
      String(order?.deliveryType || "")
        .trim()
        .toLowerCase() !== "pickup"
    ) {
      return false;
    }

    const clientTelegramId = String(
      order?.userTelegramId || ""
    ).trim();

    if (!clientTelegramId) {
      return false;
    }

    const point =
      await resolveOrderNotificationPoint(
        order
      );

    const clientLang = await getClientAppLanguage(clientTelegramId);

    const arrivalTime =
      String(
        order?.arrivalTime || ""
      ).trim() || fallbackArrivalTime(clientLang);

    const pointAddress = String(
      point?.address ||
        order?.pickupPointAddress ||
        order?.methodLabel ||
        fallbackPickupPoint(clientLang)
    ).trim();

    const paymentMethod = String(
      order?.payment?.method || ""
    )
      .trim()
      .toLowerCase();

    const paymentStatus = String(
      order?.payment?.status || ""
    )
      .trim()
      .toLowerCase();

    let text = "";

    /*
    * Наличные:
    * менеджер нажал «Ожидаю».
    */
    if (
      paymentMethod === "cash" &&
      paymentStatus === "awaiting"
    ) {
      const remainingToPayZl = Number(
        order?.payment
          ?.cashbackRemainingToPayZl ||
          order?.totalZl ||
          0
      );

      text = buildCashAwaitingClientMessage({
        lang: clientLang,
        arrivalTime,
        pointAddress,
        remainingToPayZl,
      });
    }

    /*
    * BLIK / крипта / украинская карта:
    * менеджер нажал «Оплачено».
    */
    else if (
      paymentStatus === "paid"
    ) {
      text = buildPaymentConfirmedClientMessage({
        lang: clientLang,
        arrivalTime,
        pointAddress,
      });
    } else {
      return false;
    }

    /*
    * Получаем ссылку именно для точки,
    * где был оформлен заказ.
    */
    const managerTelegramUrl =
      await getOrderManagerTelegramUrl(
        order
      );

    console.log(
      "[PICKUP MANAGER LINK]",
      {
        orderNo: String(
          order?.orderNo || ""
        ),

        pickupPointId: String(
          order?.pickupPointId || ""
        ),

        pointKey: String(
          point?.key || ""
        ),

        pointTitle: String(
          point?.title || ""
        ),

        managerTelegramId: String(
          managerTelegramId || ""
        ),

        managerTelegramUrl,
      }
    );

    const replyMarkup =
      managerTelegramUrl
        ? {
            inline_keyboard: [
              [
                {
                  text: contactManagerButtonText(clientLang),

                  url:
                    managerTelegramUrl,
                },
              ],
            ],
          }
        : undefined;

    await sendClientTelegramMessage(
      clientTelegramId,
      text,
      {
        parse_mode: "HTML",

        disable_web_page_preview:
          true,

        ...(replyMarkup
          ? {
              reply_markup:
                replyMarkup,
            }
          : {}),
      },
      { order }
    );

    return true;
  }

  async function sendCourierClientMessage(
    order,
    type
  ) {
    if (!order || !getActiveUserBots().length) {
      return false;
    }

    const clientTelegramId = String(
      order?.userTelegramId || ""
    ).trim();

    if (!clientTelegramId) {
      return false;
    }

      const notifyPoint =
        await resolveOrderNotificationPoint(order).catch(() => null);

      const pointManagerTelegramId = String(
        Array.isArray(
          notifyPoint?.allowedAdminTelegramIds
        )
          ? notifyPoint.allowedAdminTelegramIds[0] || ""
          : ""
      ).trim();

      const pointManagerUser =
        pointManagerTelegramId
          ? await User.findOne(
              {
                telegramId: pointManagerTelegramId,
              },
              {
                username: 1,
                firstName: 1,
                telegramId: 1,
              }
            ).lean()
          : null;

      const managerContactUsernameRaw = String(
        pointManagerUser?.username ||
        pointManagerUser?.firstName ||
        ""
      ).trim();

      const managerContactUsername =
        pointManagerUser?.username
          ? (
              managerContactUsernameRaw.startsWith("@")
                ? managerContactUsernameRaw
                : `@${managerContactUsernameRaw}`
            )
          : managerContactUsernameRaw || "—";

    const clientLang = await getClientAppLanguage(clientTelegramId);

    const deliveryWindow = String(
      order?.deliveryTimeWindow ||
      order?.arrivalTime ||
      fallbackDeliveryWindow(clientLang)
    ).trim();

    let text = "";

    if (type === "accepted") {
      text = buildCourierAcceptedClientMessage({
        lang: clientLang,
        deliveryWindow,
      });
    }

    if (type === "soon") {
      text = buildCourierSoonClientMessage({ lang: clientLang });
    }

    if (type === "arrived") {
      text = buildCourierArrivedClientMessage({ lang: clientLang });
    }

    if (!text) {
      return false;
    }

  const replyMarkup =
    pointManagerTelegramId
        ? {
            inline_keyboard: [
              [
                {
                  text: contactManagerButtonText(clientLang),
                  url:
                    `tg://user?id=${encodeURIComponent(
                      pointManagerTelegramId
                    )}`,
                },
              ],
            ],
          }
        : undefined;

    const preferredBotIndex = Number(order?.shopBotIndex);

    await sendViaUserShopBot(
      clientTelegramId,
      (clientBot) =>
        clientBot.telegram.sendMessage(clientTelegramId, text, {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      {
        preferredBotIndex: Number.isFinite(preferredBotIndex)
          ? preferredBotIndex
          : undefined,
      }
    );

    return true;
  }

  activeBot.action(/mgr_courier_soon:(.+)/, async (ctx) => {
      try {
        const orderId = String(
          ctx.match?.[1] || ""
        ).trim();

        const order =
          await Order.findById(
            orderId
          );

        if (!order) {
          await ctx.answerCbQuery(
            "Заказ не найден"
          );

          return;
        }

        const isCourierOrder =
          String(
            order?.deliveryType || ""
          )
            .trim()
            .toLowerCase() ===
            "delivery" &&
          String(
            order?.deliveryMethod || ""
          )
            .trim()
            .toLowerCase() ===
            "courier";

        if (!isCourierOrder) {
          await ctx.answerCbQuery(
            "Доступно только для курьерской доставки",
            {
              show_alert: true,
            }
          );

          return;
        }

        order.courierUsername =
          String(
            ctx.from?.username || ""
          ).trim();

        order.courierTelegramId =
          String(
            ctx.from?.id || ""
          ).trim();

        order.handledByTelegramId =
          String(
            ctx.from?.id || ""
          ).trim();

        await order.save();

        await sendCourierClientMessage(
          order,
          "soon"
        );

        await ctx.answerCbQuery(
          "Клиент уведомлён"
        );
      } catch (error) {
        console.error(
          "mgr_courier_soon error:",
          error
        );

        try {
          await ctx.answerCbQuery(
            "Не удалось уведомить клиента",
            {
              show_alert: true,
            }
          );
        } catch {}
      }
    }
  );

  activeBot.action(/mgr_courier_arrived:(.+)/, async (ctx) => {
      try {
        const orderId = String(
          ctx.match?.[1] || ""
        ).trim();

        const order =
          await Order.findById(
            orderId
          );

        if (!order) {
          await ctx.answerCbQuery(
            "Заказ не найден"
          );

          return;
        }

        const isCourierOrder =
          String(
            order?.deliveryType || ""
          )
            .trim()
            .toLowerCase() ===
            "delivery" &&
          String(
            order?.deliveryMethod || ""
          )
            .trim()
            .toLowerCase() ===
            "courier";

        if (!isCourierOrder) {
          await ctx.answerCbQuery(
            "Доступно только для курьерской доставки",
            {
              show_alert: true,
            }
          );

          return;
        }

        order.courierUsername =
          String(
            ctx.from?.username || ""
          ).trim();

        order.courierTelegramId =
          String(
            ctx.from?.id || ""
          ).trim();

        order.handledByTelegramId =
          String(
            ctx.from?.id || ""
          ).trim();

        await order.save();

        await sendCourierClientMessage(
          order,
          "arrived"
        );

        await ctx.answerCbQuery(
          "Клиент уведомлён"
        );
      } catch (error) {
        console.error(
          "mgr_courier_arrived error:",
          error
        );

        try {
          await ctx.answerCbQuery(
            "Не удалось уведомить клиента",
            {
              show_alert: true,
            }
          );
        } catch {}
      }
    }
  );

  activeBot.action(/mgr_pay_paid:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(
        ctx.match?.[1],
        ctx
      );
      if (!order) return;

      const annulledStatus = String(order?.status || "")
        .trim()
        .toLowerCase();
      if (annulledStatus === "annulled") {
        const restored = await restoreAnnulledOrderForManagerPayment(order);
        if (!restored) {
          await ctx.answerCbQuery(
            "Заказ аннулирован — восстановление недоступно",
            { show_alert: true }
          ).catch(() => {});
          return;
        }
      }

      const previousPaymentStatus =
      String(
        order?.payment?.status || ""
      )
        .trim()
        .toLowerCase();

      const isCourierOrder =
        String(order?.deliveryType || "")
          .trim()
          .toLowerCase() ===
          "delivery" &&
        String(order?.deliveryMethod || "")
          .trim()
          .toLowerCase() ===
          "courier";

      const isInpostOrder =

        String(order?.deliveryType || "")

          .trim()

          .toLowerCase() === "delivery" &&

        ["inpost", "dpd"].includes(
          String(order?.deliveryMethod || "")
            .trim()
            .toLowerCase()
        );

      const isCashPayment =
        String(order?.payment?.method || "")
          .trim()
          .toLowerCase() ===
          "cash";

      const shouldMarkAwaiting =
        (
          String(
            order?.deliveryType || ""
          )
            .trim()
            .toLowerCase() ===
            "pickup" ||
          isCourierOrder
        ) &&
        isCashPayment;

      order.payment = {
        ...(order.payment?.toObject ? order.payment.toObject() : order.payment || {}),
        status: shouldMarkAwaiting
          ? "awaiting"
          : "paid",

        paidAt: shouldMarkAwaiting
          ? null
          : new Date(),
        checkedAt: new Date(),
        checkedByTelegramId: String(ctx.from?.id || ""),
      };

      if (isCourierOrder) {
        order.courierUsername = String(ctx.from?.username || "").trim();
        order.courierTelegramId = String(ctx.from?.id || "").trim();
      }

      // После подтверждения оплаты заказ остается "assembled"
      // и только потом отдельно отмечается как shipped/completed.
      order.status = "assembled";
      // --- PATCH 1: replace block ---
      await order.save();

      // await applyOrderCashback(order);

      const freshPaidOrder = await Order.findById(order._id);
      if (!freshPaidOrder) {
        throw new Error("ORDER_NOT_FOUND_AFTER_PAY");
      }

      await answerManagerCallbackQuery(
        ctx,
        shouldMarkAwaiting ? "Клиент ожидается на точке" : "Оплата подтверждена"
      );

      await refreshManagerOrderCard(freshPaidOrder, ctx);
      stopPaymentReminder(order._id);

      const nextPaymentStatus =
        String(
          freshPaidOrder?.payment?.status ||
            ""
        )
          .trim()
          .toLowerCase();

      /*
      * Не отправляем одинаковое сообщение
      * повторно при повторном нажатии кнопки.
      */

      if (
        previousPaymentStatus !==
        nextPaymentStatus
      ) {
        try {
          if (isCourierOrder) {
            await sendCourierClientMessage(
              freshPaidOrder,
              "accepted"
            );
          } else if (isInpostOrder) {
            await notifyClientAboutInpostPaymentConfirmed(freshPaidOrder);
          } else {
            await notifyPickupClientAfterManagerPaymentStatus(
              freshPaidOrder,
              String(ctx.from?.id || "")
            );
          }
        } catch (notifyError) {
          console.error(
            "mgr_pay_paid client notification error:",
            notifyError
          );
        }
      }

      // --- END PATCH 1 ---

      // Для доставки отправляем отдельное сообщение-напоминание менеджеру
      if (

        String(
          order?.deliveryType || ""
        ) === "delivery" &&

        ["inpost", "dpd"].includes(
          String(order?.deliveryMethod || "").trim().toLowerCase()
        )

      ) {
        try {
          const managerChatId = String(order?.payment?.managerMessageChatId || "").trim();
          const managerMessageId = Number(order?.payment?.managerMessageId || 0);
          const orderNo = escapeHtml(order?.orderNo || "—");
          const shipMethod = String(order?.deliveryMethod || "").trim().toLowerCase();
          const isShipment = shipMethod === "inpost" || shipMethod === "dpd";

          const deliveryTitle = isShipment
            ? `📦 <b>ЗАКАЗ ГОТОВ К ОТПРАВКЕ</b>`
            : `🚚 <b>ЗАКАЗ ГОТОВ К ДОСТАВКЕ</b>`;

          const deliveryText = isShipment
            ? `Когда вы отправите этот заказ (<b>#${orderNo}</b>) нажмите кнопку <b>ЗАКАЗ ОТПРАВЛЕН</b>, чтобы клиент был уведомлен. Дальше введите только трекинг-номер.`
            : `Когда вы прибудете на адрес по заказу <b>#${orderNo}</b>, нажмите кнопку <b>ЗАКАЗ ДОСТАВЛЕН</b>, чтобы клиент был уведомлен.`;

          const deliveryButton = isShipment
            ? { text: "📦 ЗАКАЗ ОТПРАВЛЕН", callback_data: `mgr_order_shipped:${order._id}` }
            : { text: "🚚 ЗАКАЗ ДОСТАВЛЕН", callback_data: `mgr_order_delivered:${order._id}` };

          const { buildDeliveryDetailLines } = await import(
            "../delivery/formatDeliveryLines.js"
          );
          const deliveryDetails = buildDeliveryDetailLines(order);
          if (order.comment) {
            deliveryDetails.push(
              `💬 <b>Комментарий:</b> ${escapeHtml(order.comment)}`
            );
          }

          if (managerChatId && managerMessageId) {
            const sent = await ctx.telegram.sendMessage(
              managerChatId,
              [
                deliveryTitle,
                ``,
                ...(deliveryDetails.length ? [...deliveryDetails, ``] : []),
                deliveryText,
              ].join("\n"),
              {
                parse_mode: "HTML",
                reply_to_message_id: managerMessageId,
                allow_sending_without_reply: true,
                reply_markup: {
                  inline_keyboard: [[deliveryButton]],
                },
              }
            );

            await Order.updateOne(
              { _id: order._id },
              {
                $push: {
                  managerDeliveryMessageIds: String(sent?.message_id || ""),
                },
              }
            );
          }
        } catch (e) {
          console.error("mgr_pay_paid delivery notify error:", e);
        }
      }

    } catch (e) {
      console.error("mgr_pay_paid error:", e);
      try {
        await ctx.answerCbQuery("Ошибка");
      } catch {}
    }
  });

  activeBot.action(/mgr_pay_unpaid:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(
        ctx.match?.[1],
        ctx
      );
      if (!order) return;

      // снимаем резерв только один раз
      if (!order.stockReleasedAt) {
        await releaseOrderReservedStock(order);
        order.stockReleasedAt = new Date();
      }

      // возвращаем кэшбек, если он был применён
      await refundOrderCashback(order);

      const freshOrderAfterRefund = await Order.findById(order._id);
      if (!freshOrderAfterRefund) {
        throw new Error("ORDER_NOT_FOUND_AFTER_REFUND");
      }

      order.payment = {
        ...(freshOrderAfterRefund.payment?.toObject
          ? freshOrderAfterRefund.payment.toObject()
          : freshOrderAfterRefund.payment || {}),
        status: "unpaid",
        paidAt: null,
        checkedAt: new Date(),
        checkedByTelegramId: String(ctx.from?.id || ""),
      };

      order.status = "canceled";

      order.canceledAt =
        new Date();

      order.canceledByTelegramId =
        String(
          ctx.from?.id || ""
        );

      order.managerEditedAt =
        new Date();

      order.managerEditedByTelegramId =
        String(
          ctx.from?.id || ""
        );

      // --- PATCH 3: replace block for unpaid status ---
      await order.save();

      try {
        const { releaseOrderPromoUse } = await import("../crm/promoOrderUse.js");
        await releaseOrderPromoUse(order);
      } catch (promoErr) {
        console.error("mgr_pay_unpaid releaseOrderPromoUse error:", promoErr);
      }

      try {
        const { revokeGiveawayEntryForOrder } = await import("../giveaway/service.js");
        await revokeGiveawayEntryForOrder(order);
      } catch (giveawayErr) {
        console.error("mgr_pay_unpaid revokeGiveawayEntryForOrder error:", giveawayErr);
      }

      const freshUnpaidOrder = await Order.findById(order._id);
      if (!freshUnpaidOrder) {
        throw new Error("ORDER_NOT_FOUND_AFTER_UNPAID");
      }

      await answerManagerCallbackQuery(
        ctx,
        "Оплата отклонена, кэшбек возвращён"
      );

      await refreshManagerOrderCard(freshUnpaidOrder, ctx);

      stopPaymentReminder(order._id);
    } catch (e) {
      console.error("mgr_pay_unpaid error:", e);
      try {
        await ctx.answerCbQuery("Ошибка");
      } catch {}
    }
  });

  activeBot.action(/mgr_order_shipped:(.+)/, async (ctx) => {
    try {
      const orderId = String(
        ctx.match?.[1] || ""
      ).trim();

      const order = await Order.findById(
        orderId
      );

      if (!order) {
        await ctx.answerCbQuery(
          "Заказ не найден"
        );
        return;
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

      if (
        deliveryType !== "delivery" ||
        !["inpost", "dpd"].includes(deliveryMethod)
      ) {
        await ctx.answerCbQuery(
          "Этот заказ не относится к отправке InPost/DPD"
        );
        return;
      }

      const trackingNumber =
        normalizeInpostTrackingNumber(
          order?.inpostTrackingNumber || ""
        );

      if (trackingNumber) {
        await completeInpostShipment(
          order,
          String(ctx.from?.id || "")
        );

        const callbackChatId = String(
          ctx?.callbackQuery?.message?.chat?.id ||
          ctx?.chat?.id ||
          ""
        ).trim();

        const callbackMessageId = Number(
          ctx?.callbackQuery?.message?.message_id ||
          0
        );

        if (
          callbackChatId &&
          callbackMessageId
        ) {
          try {
            await bot.telegram.editMessageText(
              callbackChatId,
              callbackMessageId,
              undefined,
              [
                "✅ <b>ЗАКАЗ ОТПРАВЛЕН</b>",
                "",
                `📦 Трекинг-номер: <code>${escapeHtml(
                  order?.inpostTrackingNumber ||
                  "—"
                )}</code>`,
                "",
                "Заказ отмечен как отправленный.",
              ].join("\n"),
              {
                parse_mode: "HTML",
                disable_web_page_preview: true,

                reply_markup: {
                  inline_keyboard: [],
                },
              }
            );
          } catch (editError) {
            const description = String(
              editError?.response?.description ||
              editError?.message ||
              ""
            ).toLowerCase();

            if (
              !description.includes(
                "message is not modified"
              ) &&
              !description.includes(
                "message to edit not found"
              )
            ) {
              console.error(
                "[INPOST SHIPMENT][READY MESSAGE EDIT FAILED]",
                editError
              );
            }
          }
        }

        await ctx.answerCbQuery(
          "Заказ отмечен как отправленный"
        );

        return;
      }

      const stateKey = String(

        ctx.from?.id ||

        ctx.chat?.id ||

        ""

      );

      await ctx.answerCbQuery();

      const shipCarrier =
        String(order?.deliveryMethod || "").trim().toLowerCase() === "dpd"
          ? "DPD"
          : "InPost";

      const promptMessage = await ctx.reply(

        [

          `📦 <b>Введите трекинг-номер ${shipCarrier}</b>`,

          "",

          `Заказ: <b>#${escapeHtml(

            order?.orderNo || "—"

          )}</b>`,

          "",

          "Отправьте трекинг-номер следующим сообщением.",

        ].join("\n"),

        {

          parse_mode: "HTML",

          reply_markup: {

            inline_keyboard: [

              [

                {

                  text: "❌ Отмена",

                  callback_data:

                    `mgr_inpost_tracking_cancel:${order._id}`,

                },

              ],

            ],

          },

        }

      );

      inpostTrackingInputState.set(

        stateKey,

        {

          orderId: String(order._id),

          chatId: String(

            ctx.chat?.id || ""

          ),

          requestedAt: Date.now(),

          promptMessageId: Number(

            promptMessage?.message_id || 0

          ),

          readyMessageId: Number(

            ctx.callbackQuery

              ?.message

              ?.message_id || 0

          ),

        }

      );
    } catch (error) {
      console.error(
        "mgr_order_shipped error:",
        error
      );

      try {
        await ctx.answerCbQuery(
          "Не удалось начать отправку заказа",
          {
            show_alert: true,
          }
        );
      } catch {}
    }
  });

  activeBot.action(/mgr_inpost_tracking_cancel:(.+)/, async (ctx) => {
      try {
        const orderId = String(
          ctx.match?.[1] || ""
        ).trim();

        const stateKey = String(
          ctx.from?.id ||
          ctx.chat?.id ||
          ""
        );

        const currentState =
          inpostTrackingInputState.get(
            stateKey
          );

        if (
          currentState &&
          String(
            currentState?.orderId || ""
          ) === orderId
        ) {
          inpostTrackingInputState.delete(
            stateKey
          );
        }

        await ctx.answerCbQuery(
          "Ввод трекинга отменён"
        );

        try {
          await ctx.editMessageText(
            "❌ Ввод трекинг-номера отменён."
          );
        } catch {}
      } catch (error) {
        console.error(
          "mgr_inpost_tracking_cancel error:",
          error
        );

        try {
          await ctx.answerCbQuery(
            "Не удалось отменить ввод",
            {
              show_alert: true,
            }
          );
        } catch {}
      }
    }
  );

  activeBot.action(/mgr_inpost_tracking_confirm:(.+)/, async (ctx) => {
      try {
        const orderId = String(
          ctx.match?.[1] || ""
        ).trim();

        const stateKey = String(
          ctx.from?.id ||
          ctx.chat?.id ||
          ""
        );

        const currentState =
          inpostTrackingInputState.get(
            stateKey
          );

        if (
          !currentState ||
          String(
            currentState?.orderId || ""
          ) !== orderId
        ) {
          await ctx.answerCbQuery(
            "Данные ввода устарели",
            {
              show_alert: true,
            }
          );

          return;
        }

        const trackingNumber =
          normalizeInpostTrackingNumber(
            currentState?.trackingNumber ||
              ""
          );

        if (!trackingNumber) {
          await ctx.answerCbQuery(
            "Трекинг-номер не найден",
            {
              show_alert: true,
            }
          );

          return;
        }

        const order =
          await Order.findById(orderId);

        if (!order) {
          inpostTrackingInputState.delete(
            stateKey
          );

          await ctx.answerCbQuery(
            "Заказ не найден",
            {
              show_alert: true,
            }
          );

          return;
        }

        order.inpostTrackingNumber =
          trackingNumber;

        order.inpostTrackingAddedAt =
          new Date();

        order.inpostTrackingAddedByTelegramId =
          String(ctx.from?.id || "");

        order.inpostShippedNotifiedAt =
          null;

        await order.save();

        await completeInpostShipment(
          order,
          String(ctx.from?.id || "")
        );

        const readyMessageId = Number(
  currentState?.readyMessageId || 0
);

const readyMessageChatId = String(
  currentState?.chatId ||
  ctx.chat?.id ||
  ""
).trim();

if (
  readyMessageChatId &&
  readyMessageId
) {
  try {
    await ctx.telegram.editMessageText(
      readyMessageChatId,
      readyMessageId,
      undefined,
      [
        "✅ <b>ЗАКАЗ ОТПРАВЛЕН</b>",
        "",
        `📦 <b>Заказ:</b> #${escapeHtml(
          order?.orderNo || "—"
        )}`,
        `📦 <b>Трекинг-номер:</b> <code>${escapeHtml(
          trackingNumber
        )}</code>`,
        "",
        "Заказ отмечен как отправленный.",
      ].join("\n"),
      {
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [],
        },
      }
    );
  } catch (editError) {
    const description = String(
      editError?.response?.description ||
      editError?.message ||
      ""
    ).toLowerCase();

    if (
      !description.includes(
        "message is not modified"
      ) &&
      !description.includes(
        "message to edit not found"
      )
    ) {
      console.error(
        "[INPOST SHIPMENT][READY MESSAGE EDIT FAILED]",
        editError
      );
    }
  }
}

        const chatId = String(
          ctx.chat?.id ||
          currentState?.chatId ||
          ""
        );

        const messageIdsToDelete = [
          Number(
            currentState?.promptMessageId || 0
          ),

          Number(
            currentState?.inputMessageId || 0
          ),

          // Number(
          //   currentState?.readyMessageId || 0
          // ),

          Number(
            ctx.callbackQuery
              ?.message
              ?.message_id || 0
          ),
        ].filter(Boolean);

        for (
          const messageId of new Set(
            messageIdsToDelete
          )
        ) {
          try {
            if (chatId && messageId) {
              await ctx.telegram.deleteMessage(
                chatId,
                messageId
              );
            }
          } catch {}
        }

        inpostTrackingInputState.delete(
          stateKey
        );

        await ctx.answerCbQuery(
          "Заказ отправлен"
        );

        const resultText = [
          "✅ <b>Заказ отмечен как отправленный</b>",
          "",
          `Трекинг-номер: <code>${escapeHtml(
            trackingNumber
          )}</code>`,
          "",
          "Клиент получил уведомление со ссылкой на отслеживание.",
        ].join("\n");

        const originalOrderMessageId =
          Number(
            order?.payment
              ?.managerMessageId || 0
          );

        await ctx.telegram.sendMessage(
          chatId,
          resultText,
          {
            parse_mode: "HTML",

            disable_web_page_preview:
              true,

            ...(originalOrderMessageId
              ? {
                  reply_parameters: {
                    message_id:
                      originalOrderMessageId,

                    allow_sending_without_reply:
                      true,
                  },
                }
              : {}),
          }
        );
      } catch (error) {
        console.error(
          "mgr_inpost_tracking_confirm error:",
          error
        );

        try {
          await ctx.answerCbQuery(
            "Не удалось отправить заказ",
            {
              show_alert: true,
            }
          );
        } catch {}
      }
    }
  );

  // Ввод трекинга — только primary: в группе могут стоять store + legacy shop,
  // иначе оба бота шлют «Проверьте трекинг-номер» на одно сообщение менеджера.
  if (isPrimary) {
  activeBot.on("text", async (ctx, next) => {
//       const managerTelegramId = String(
//         ctx?.from?.id || ""
//       ).trim();

//   const clientMessageState =
//     managerClientMessageState.get(
//       managerTelegramId
//     );

//   if (clientMessageState) {
//     const currentChatId = String(
//       ctx?.chat?.id || ""
//     );

//     const expectedChatId = String(
//       clientMessageState
//         ?.managerChatId || ""
//     );

//     if (
//       expectedChatId &&
//       currentChatId !== expectedChatId
//     ) {
//       return next();
//     }

//     const messageText = String(
//       ctx?.message?.text || ""
//     ).trim();

//     if (!messageText) {
//       return next();
//     }

//     managerClientMessageState.delete(
//       managerTelegramId
//     );

//     console.log(
//       "[MANAGER CLIENT MESSAGE][SEND]",
//       {
//         orderId:
//           clientMessageState.orderId,
//         orderNo:
//           clientMessageState.orderNo,
//         managerTelegramId,
//         clientTelegramId:
//           clientMessageState
//             .clientTelegramId,
//       }
//     );

//     try {
//     await bot.telegram.sendMessage(
//     clientMessageState.clientTelegramId,
//     [
//       "💬 <b>Сообщение от менеджера</b>",
//       "",
//       `Заказ: <b>#${escapeHtml(
//         clientMessageState.orderNo || "—"
//       )}</b>`,
//       "",
//       escapeHtml(messageText),
//     ].join("\n"),
//     {
//     parse_mode: "HTML",
//   }
// );

// const confirmationMessage =
//   await ctx.reply(
//     "✅ Сообщение отправлено клиенту."
//   );

// /*
//  * Небольшая задержка, чтобы менеджер
//  * успел увидеть подтверждение.
//  */
// await new Promise((resolve) =>
//   setTimeout(resolve, 100)
// );

// const managerChatId = String(
//   clientMessageState.managerChatId ||
//     ctx?.chat?.id ||
//     ""
// ).trim();

// const messageIdsToDelete = [
//   /*
//    * Сообщение-инструкция.
//    */
//   Number(
//     clientMessageState
//       .instructionMessageId || 0
//   ),

//   /*
//    * Текст, который написал менеджер.
//    */
//   Number(
//     ctx?.message?.message_id || 0
//   ),

//   /*
//    * Подтверждение успешной отправки.
//    */
//   Number(
//     confirmationMessage?.message_id || 0
//   ),
// ].filter(Boolean);

// if (managerChatId) {
//   const deleteResults =
//     await Promise.allSettled(
//       messageIdsToDelete.map(
//         (messageId) =>
//           bot.telegram.deleteMessage(
//             managerChatId,
//             messageId
//           )
//       )
//     );

//   deleteResults.forEach(
//     (result, index) => {
//       if (result.status === "rejected") {
//         console.warn(
//           "manager client message cleanup failed:",
//           {
//             managerChatId,

//             messageId:
//               messageIdsToDelete[index],

//             error:
//               result.reason?.response
//                 ?.description ||
//               result.reason?.message ||
//               result.reason,
//           }
//         );
//       }
//     }
//   );
// }
//     } catch (error) {
//       console.error(
//         "manager client message send error:",
//         error
//       );

//       await ctx.reply(
//         "❌ Не удалось отправить сообщение клиенту. Возможно, клиент заблокировал бота или не запускал его."
//       );
//     }

//     return;
//   }

      const stateKey = String(
        ctx.from?.id ||
        ctx.chat?.id ||
        ""
      );

      const currentState =
        inpostTrackingInputState.get(
          stateKey
        );

      if (!currentState) {
        return next();
      }

      try {
        const currentChatId = String(
          ctx.chat?.id || ""
        );

        const expectedChatId = String(
          currentState?.chatId || ""
        );

        if (
          expectedChatId &&
          currentChatId !== expectedChatId
        ) {
          return next();
        }

        const requestedAt = Number(
          currentState?.requestedAt || 0
        );

        if (
          requestedAt > 0 &&
          Date.now() - requestedAt >
            15 * 60 * 1000
        ) {
          inpostTrackingInputState.delete(
            stateKey
          );

          await ctx.reply(
            "⌛ Время ввода трекинг-номера истекло. Нажмите «Отправлен» ещё раз."
          );

          return;
        }

        const orderId = String(
          currentState?.orderId || ""
        ).trim();

        const trackingNumber =
          normalizeInpostTrackingNumber(
            ctx.message?.text || ""
          );

        if (!orderId) {
          inpostTrackingInputState.delete(
            stateKey
          );

          return next();
        }

        if (
          !trackingNumber ||
          trackingNumber.length < 8
        ) {
          await ctx.reply(
            [
              "⚠️ <b>Некорректный трекинг-номер</b>",
              "",
              "Проверьте номер и отправьте его ещё раз.",
            ].join("\n"),
            {
              parse_mode: "HTML",
            }
          );

          return;
        }

        const order =
          await Order.findById(orderId);

        if (!order) {
          inpostTrackingInputState.delete(
            stateKey
          );

          await ctx.reply(
            "Заказ не найден."
          );

          return;
        }

        inpostTrackingInputState.set(
          stateKey,
          {
            ...currentState,

            trackingNumber,

            receivedAt: Date.now(),

            inputMessageId: Number(
              ctx.message?.message_id || 0
            ),
          }
        );

        const trackingUrl =
          getShipmentTrackingUrl(
            order,
            trackingNumber
          );

        await ctx.reply(
          [
            "📦 <b>Проверьте трекинг-номер</b>",
            "",
            `Заказ: <b>#${escapeHtml(
              order?.orderNo || "—"
            )}</b>`,
            `Трекинг: <code>${escapeHtml(
              trackingNumber
            )}</code>`,
            "",
            "После подтверждения заказ получит статус «Отправлен», а клиенту придёт уведомление.",
          ].join("\n"),
          {
            parse_mode: "HTML",
            disable_web_page_preview:
              true,

            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text:
                      "✅ Подтвердить отправку",

                    callback_data:
                      `mgr_inpost_tracking_confirm:${order._id}`,
                  },
                ],
                [
                  {
                    text:
                      "📦 Проверить трекинг",

                    url: trackingUrl,
                  },
                ],
                [
                  {
                    text: "❌ Отмена",

                    callback_data:
                      `mgr_inpost_tracking_cancel:${order._id}`,
                  },
                ],
              ],
            },
          }
        );
      } catch (error) {
        console.error(
          "inpost tracking text input error:",
          error
        );

        await ctx.reply(
          "Не удалось обработать трекинг-номер. Попробуйте ещё раз."
        );
      }
    }
  );
  }

  activeBot.action(/mgr_order_delivered:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(
        ctx.match?.[1],
        ctx
      );
      if (!order) return;

      if (String(order.status || "") === "completed") {
        await ctx.answerCbQuery("Заказ уже доставлен");
        return;
      }

      const deliveryMessageIds = Array.isArray(order.managerDeliveryMessageIds)
        ? order.managerDeliveryMessageIds.filter(Boolean)
        : [];

      const deliveryChatId = String(order?.payment?.managerMessageChatId || "").trim();

      for (const messageId of deliveryMessageIds) {
        try {
          if (deliveryChatId && messageId) {
            await ctx.telegram.deleteMessage(deliveryChatId, Number(messageId));
          }
        } catch (_) {}
      }

      if (deliveryMessageIds.length) {
        order.managerDeliveryMessageIds = [];
        await order.save();
      }

      const freshDeliveredOrder = await Order.findById(order._id);
      if (!freshDeliveredOrder) {
        throw new Error("ORDER_NOT_FOUND_AFTER_DELIVERED");
      }

      await answerManagerCallbackQuery(ctx, "Заказ доставлен");

      await refreshManagerOrderCard(freshDeliveredOrder, ctx);

      try {
        const mainChatId = String(freshDeliveredOrder?.payment?.managerMessageChatId || "").trim();
        const mainMessageId = Number(freshDeliveredOrder?.payment?.managerMessageId || 0);

        if (mainChatId && mainMessageId) {
          await ctx.telegram.editMessageReplyMarkup(mainChatId, mainMessageId, undefined, {
            inline_keyboard: [
              [{ text: "🚚 Заказ доставлен", callback_data: `mgr_order_completed_done:${freshDeliveredOrder._id}` }],
            ],
          });
        }
      } catch (e) {
        const msg = String(e?.response?.description || e?.message || "").toLowerCase();

        if (!msg.includes("message is not modified")) {
          console.error("mgr_order_delivered main message markup error:", e);
        }
      }

    try {
      const safeTelegramId = String(order?.userTelegramId || "").trim();

      if (safeTelegramId && getActiveUserBots().length) {

        const orderNo = escapeHtml(order?.orderNo || "—");
        const notifyPoint = await resolveOrderNotificationPoint(freshDeliveredOrder || order).catch(() => null);

        const pointManagerTelegramId = String(
          Array.isArray(notifyPoint?.allowedAdminTelegramIds)
            ? notifyPoint.allowedAdminTelegramIds[0] || ""
            : ""
        ).trim();

        const pointManagerUser = pointManagerTelegramId
          ? await User.findOne(
              { telegramId: pointManagerTelegramId },
              { username: 1, firstName: 1, telegramId: 1 }
            ).lean()
          : null;

        const courierTelegramId = String(
          order?.courierTelegramId || ""
        ).trim();

        const courierUser = courierTelegramId
          ? await User.findOne(
              { telegramId: courierTelegramId },
              {
                telegramId: 1,
                username: 1,
                firstName: 1,
              }
            ).lean()
          : null;

        const managerContactUsernameRaw = String(
          pointManagerUser?.username ||
          notifyPoint?.managerUsername ||
          freshDeliveredOrder?.courierUsername ||
          order?.courierUsername ||
          ""
        ).trim();

        const managerContactUsername =
          managerContactUsernameRaw
            ? (
                managerContactUsernameRaw.startsWith("@")
                  ? managerContactUsernameRaw
                  : `@${managerContactUsernameRaw}`
              )
            : "—";

          const clientLang = await getClientAppLanguage(safeTelegramId);
          await sendClientTelegramMessage(
            safeTelegramId,
            buildCourierArrivedClientMessage({
              lang: clientLang,
              orderNo,
              managerContact: managerContactUsername,
            }),
            {
              parse_mode: "HTML",
              disable_web_page_preview: true,
            },
            { order: freshDeliveredOrder || order }
          );
        } else {
          console.warn("mgr_order_delivered client notify skipped:", {
            hasBot: getActiveUserBots().length > 0,
            safeTelegramId,
            orderId: String(order?._id || ""),
            orderNo: String(order?.orderNo || ""),
          });
        }
      } catch (e) {
        console.error("mgr_order_delivered client notify error:", {
          orderId: String(order?._id || ""),
          orderNo: String(order?.orderNo || ""),
          userTelegramId: String(order?.userTelegramId || ""),
          error: e?.response?.description || e?.message || String(e),
        });
      }

      try {
        await ctx.deleteMessage();
      } catch (_) {}
    } catch (e) {
      console.error("mgr_order_delivered error:", e);
      try {
        await ctx.answerCbQuery("Не удалось отметить заказ как доставленный");
      } catch {}
    }
  });

  activeBot.action(/^mgr_change_status:(.+)$/, async (ctx) => {
    const orderIdRaw = ctx.match?.[1];

    try {
      const order = await findOrderForManagerCallback(orderIdRaw, ctx);
      if (!order) {
        return;
      }

      const deliveryType = String(order?.deliveryType || "")
        .trim()
        .toLowerCase();
      const deliveryMethod = String(order?.deliveryMethod || "")
        .trim()
        .toLowerCase();

      const canManagerChangeStatus =
        deliveryType === "pickup" ||
        (deliveryType === "delivery" &&
          ["inpost", "courier"].includes(deliveryMethod));

      if (!canManagerChangeStatus) {
        await answerManagerCallbackQuery(ctx, "Изменение статуса недоступно для этого заказа", {
          show_alert: true,
        });
        return;
      }

      const orderKey = String(order._id || orderIdRaw || "").trim();

      // Одразу знімаємо «годинник» на кнопці (інакше при 502/slow edit здається, що бот завис).
      await answerManagerCallbackQuery(ctx);

      await editManagerCallbackKeyboard(ctx, [
        [
          {
            text: "✅ Заказ выполнен",
            callback_data: `mgr_change_status_apply:completed:${orderKey}`,
          },
        ],
        [
          {
            text: "❌ Заказ отменён",
            callback_data: `mgr_change_status_apply:canceled:${orderKey}`,
          },
        ],
        [
          {
            text: "⬅️ Назад",
            callback_data: `mgr_change_status_back:${orderKey}`,
          },
        ],
      ]);
    } catch (error) {
      console.error("mgr_change_status error:", {
        error: error?.response?.description || error?.message || error,
        callbackData: ctx?.callbackQuery?.data,
        from: ctx?.from?.id,
        chatId: ctx?.callbackQuery?.message?.chat?.id,
        messageId: ctx?.callbackQuery?.message?.message_id,
      });

      await answerManagerCallbackQuery(ctx, "Не удалось открыть смену статуса", {
        show_alert: true,
      });
    }
  });

  activeBot.action(
    /mgr_change_status_back:(.+)/,
    async (ctx) => {
      try {
        const orderId = String(
          ctx.match?.[1] || ""
        ).trim();

        const order =
          await Order.findById(orderId);

        if (!order) {
          await ctx.answerCbQuery(
            "Заказ не найден"
          );

          return;
        }

        await answerManagerCallbackQuery(ctx);

        await refreshManagerOrderCard(order, ctx);
      } catch (error) {
        console.error(
          "mgr_change_status_back error:",
          error
        );

        try {
          await ctx.answerCbQuery(
            "Не удалось вернуться"
          );
        } catch {}
      }
    }
  );

  activeBot.action(
    /mgr_change_status_apply:(completed|canceled):(.+)/,
    async (ctx) => {
      try {
        const nextStatus = String(
          ctx.match?.[1] || ""
        ).trim();

        const orderId = String(
          ctx.match?.[2] || ""
        ).trim();

        const order =
          await Order.findById(orderId);

        if (!order) {
          await ctx.answerCbQuery(
            "Заказ не найден"
          );

          return;
        }

        await answerManagerCallbackQuery(
          ctx,
          nextStatus === "completed"
            ? "Заказ отмечен как выполненный"
            : "Заказ отмечен как отменённый"
        );

        const changedOrder =
          await changePickupOrderStatusByManager(
            order,
            nextStatus,
            String(ctx.from?.id || "")
          );

        await refreshManagerOrderCard(changedOrder, ctx);
      } catch (error) {
      const errorCode = String(

        error?.message || ""

      );

      const message =

        errorCode ===

        "INSUFFICIENT_CASHBACK_BALANCE_FOR_STATUS_CHANGE"

          ? "У клиента недостаточно кэшбека для возврата статуса"

          : errorCode ===

            "INSUFFICIENT_CASHBACK_BALANCE_FOR_ORDER_CANCELLATION"

          ? "Клиент уже потратил начисленный за заказ кэшбек. Отмена заблокирована"

          : "Не удалось изменить статус";

        try {
          await ctx.answerCbQuery(
            message,
            {
              show_alert: true,
            }
          );
        } catch {}
      }
    }
  );

  activeBot.action(/mgr_order_completed_done:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(
        ctx.match?.[1],
        ctx
      );
      if (!order) return;

      const isCourier =
        String(order?.deliveryType || "").trim().toLowerCase() ===
          "delivery" &&
        String(order?.deliveryMethod || "").trim().toLowerCase() ===
          "courier";

      if (!isCourier) {
        await answerManagerCallbackQuery(ctx, "Статус уже обновлён");
        return;
      }

      if (order?.deliveredAt) {
        await answerManagerCallbackQuery(ctx, "Заказ уже доставлен");
        return;
      }

      const updated = await markCourierOrderDeliveredByManager(
        order,
        String(ctx.from?.id || "")
      );

      await answerManagerCallbackQuery(ctx, "Заказ отмечен как доставленный");
      await refreshManagerOrderCard(updated, ctx);
    } catch (e) {
      console.error("mgr_order_completed_done error:", e);
      await answerManagerCallbackQuery(
        ctx,
        "Не удалось отметить доставку",
        { show_alert: true }
      );
    }
  });

  activeBot.action(/mgr_order_shipped_done:(.+)/, async (ctx) => {
    await answerManagerCallbackQuery(ctx, "Заказ уже отправлен");
  });

  activeBot.action(/mgr_order_completed:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(
        ctx.match?.[1],
        ctx
      );
      if (!order) return;

      if (String(order.status || "") === "completed") {
        await ctx.answerCbQuery("Заказ уже выполнен");
        return;
      }

      const arrivalMessageIds = Array.isArray(order.managerArrivalMessageIds)
        ? order.managerArrivalMessageIds.filter(Boolean)
        : [];

      const arrivalChatId = String(order?.payment?.managerMessageChatId || "").trim();

      const changedOrder = await changePickupOrderStatusByManager(
        order,
        "completed",
        String(ctx.from?.id || "")
      );

      for (const messageId of arrivalMessageIds) {
        try {
          if (arrivalChatId && messageId) {
            await ctx.telegram.deleteMessage(arrivalChatId, Number(messageId));
          }
        } catch (_) {}
      }

      if (arrivalMessageIds.length) {
        changedOrder.managerArrivalMessageIds = [];
        await changedOrder.save();
      }

      await ctx.answerCbQuery("Заказ отмечен как выполненный");
      await refreshManagerOrderCard(changedOrder, ctx);

      try {
        const { onPickupOrderCompletedByManager } = await import(
          "../server/pickupShiftClose.js"
        );
        await onPickupOrderCompletedByManager(changedOrder);
      } catch (shiftErr) {
        console.error("onPickupOrderCompletedByManager error:", shiftErr);
      }

      try {
        await ctx.deleteMessage();
      } catch (_) {}
    } catch (e) {
      console.error("mgr_order_completed error:", e);
      await ctx.answerCbQuery("Не удалось завершить заказ");
    }
  });

  activeBot.action(/mgr_done:(.+)/, async (ctx) => {
    try {
      await ctx.answerCbQuery("Статус уже обновлён");
    } catch {}
  });

  activeBot.action(/^manager_message_client:(.+)$/, async (ctx) => {
    try {
      const orderDoc = await findOrderForManagerCallback(
        ctx.match?.[1],
        ctx
      );

      if (!orderDoc) {
        return;
      }

      await ctx.answerCbQuery();

      const order =
        orderDoc?.toObject ? orderDoc.toObject() : orderDoc;

      const clientTelegramId = String(
        order?.userTelegramId || ""
      ).trim();

      if (!clientTelegramId) {
        return ctx.reply(
          "❌ У клиента отсутствует Telegram ID."
        );
      }

      const managerTelegramId = String(
        ctx?.from?.id || ""
      ).trim();

      if (!managerTelegramId) {
        return;
      }

      console.log(
        "[MANAGER CLIENT MESSAGE][OPEN]",
        {
          orderId: String(order?._id || ""),
          orderNo: String(
            order?.orderNo || ""
          ),
          managerTelegramId,
          clientTelegramId,
        }
      );

      const clientContact =
        await resolveManagerOrderClientContact(order);

const instructionMessage =
  await ctx.reply(
    [
      "✉️ <b>СООБЩЕНИЕ КЛИЕНТУ</b>",
      "",
      `Заказ: <b>#${escapeHtml(
        order?.orderNo || "—"
      )}</b>`,
      `Клиент: <b>${escapeHtml(
        clientContact.displayLabel
      )}</b>`,
      "",
      "Ответьте на это сообщение текстом, который нужно передать клиенту.",
    ].join("\n"),
    {
      parse_mode: "HTML",

      reply_markup: {
        force_reply: true,
        selective: true,

        input_field_placeholder:
          "Введите сообщение клиенту",
      },
    }
  );

managerClientMessageState.set(
  managerTelegramId,
  {
    orderId: String(order._id),

    orderNo: String(
      order?.orderNo || ""
    ),

    clientTelegramId,
    managerTelegramId,

    managerChatId: String(
      ctx?.chat?.id || ""
    ),

    instructionMessageId: Number(
      instructionMessage?.message_id || 0
    ),
  }
);

managerClientMessageStateByChat.set(

  String(ctx?.chat?.id || ""),

  {

    orderId: String(order._id),

    orderNo: String(

      order?.orderNo || ""

    ),

    clientTelegramId,

    managerTelegramId,

    managerChatId: String(

      ctx?.chat?.id || ""

    ),

    instructionMessageId: Number(

      instructionMessage

        ?.message_id || 0

    ),

  }

);

return instructionMessage;
    } catch (error) {
      console.error(
        "manager_message_client action error:",
        error
      );

      try {
        await ctx.answerCbQuery(
          "Не удалось открыть отправку сообщения",
          {
            show_alert: true,
          }
        );
      } catch {}
    }
  }
);

  // ===== #15 Internal client staff rating =====
  activeBot.action(/mgr_client_rate_good:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(ctx.match?.[1], ctx);
      if (!order) return;

      const {
        saveClientStaffRating,
      } = await import("../crm/clientStaffRating.js");

      await saveClientStaffRating({
        order,
        rating: "good",
        manager: {
          telegramId: ctx.from?.id,
          username: ctx.from?.username,
          firstName: ctx.from?.first_name,
          lastName: ctx.from?.last_name,
        },
      });

      await answerManagerCallbackQuery(ctx, "Оценка «Хороший» сохранена");
      const fresh = await Order.findById(order._id);
      await refreshManagerOrderCard(fresh, ctx);
    } catch (error) {
      const code = String(error?.message || "");
      const msg =
        code === "STAFF_RATING_ALREADY_EXISTS"
          ? "Оценка уже сохранена"
          : "Не удалось сохранить оценку";
      console.error("mgr_client_rate_good error:", error);
      await answerManagerCallbackQuery(ctx, msg, { show_alert: true });
    }
  });

  activeBot.action(/mgr_client_rate_bad:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(ctx.match?.[1], ctx);
      if (!order) return;

      if (String(order.staffRatingStatus || "").trim().toLowerCase() === "done") {
        await answerManagerCallbackQuery(ctx, "Оценка уже сохранена");
        return;
      }

      const managerTelegramId = String(ctx?.from?.id || "").trim();
      const chatId = String(ctx?.chat?.id || "").trim();

      const instructionMessage = await ctx.reply(
        [
          "👎 <b>ОТРИЦАТЕЛЬНАЯ ОЦЕНКА</b>",
          "",
          `Заказ: <b>#${escapeHtmlStaffRating(order?.orderNo || "—")}</b>`,
          "",
          "Отправьте следующим сообщением обязательный комментарий.",
          "Без комментария оценка не сохранится.",
        ].join("\n"),
        {
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "Отмена",
                  callback_data: `mgr_client_rate_cancel:${order._id}`,
                },
              ],
            ],
          },
        }
      );

      managerClientStaffRatingState.set(managerTelegramId, {
        orderId: String(order._id),
        orderNo: String(order?.orderNo || ""),
        managerTelegramId,
        managerChatId: chatId,
        instructionMessageId: Number(instructionMessage?.message_id || 0),
        username: ctx.from?.username || "",
        firstName: ctx.from?.first_name || "",
        lastName: ctx.from?.last_name || "",
      });
      managerClientStaffRatingStateByChat.set(chatId, {
        orderId: String(order._id),
        orderNo: String(order?.orderNo || ""),
        managerTelegramId,
        managerChatId: chatId,
        instructionMessageId: Number(instructionMessage?.message_id || 0),
        username: ctx.from?.username || "",
        firstName: ctx.from?.first_name || "",
        lastName: ctx.from?.last_name || "",
      });

      await answerManagerCallbackQuery(ctx, "Введите комментарий");
    } catch (error) {
      console.error("mgr_client_rate_bad error:", error);
      await answerManagerCallbackQuery(ctx, "Не удалось запросить комментарий", {
        show_alert: true,
      });
    }
  });

  activeBot.action(/mgr_client_rate_cancel:(.+)/, async (ctx) => {
    try {
      const orderId = String(ctx.match?.[1] || "").trim();
      const managerTelegramId = String(ctx?.from?.id || "").trim();
      const chatId = String(ctx?.chat?.id || "").trim();

      managerClientStaffRatingState.delete(managerTelegramId);
      managerClientStaffRatingStateByChat.delete(chatId);

      await answerManagerCallbackQuery(ctx, "Оценка отменена");
      try {
        await ctx.deleteMessage();
      } catch (_) {}

      if (orderId) {
        const order = await Order.findById(orderId);
        if (order) await refreshManagerOrderCard(order, ctx);
      }
    } catch (error) {
      console.error("mgr_client_rate_cancel error:", error);
      await answerManagerCallbackQuery(ctx, "Не удалось отменить");
    }
  });

  activeBot.action(/mgr_client_rate_fix:(.+)/, async (ctx) => {
    try {
      const order = await findOrderForManagerCallback(ctx.match?.[1], ctx);
      if (!order) return;

      const {
        resetClientStaffRatingForCorrection,
        isStaffRatingAdmin,
      } = await import("../crm/clientStaffRating.js");

      const adminId = String(ctx.from?.id || "").trim();
      if (!isStaffRatingAdmin(adminId)) {
        await answerManagerCallbackQuery(
          ctx,
          "Исправлять оценку может только администратор",
          { show_alert: true }
        );
        return;
      }

      await resetClientStaffRatingForCorrection({
        order,
        adminTelegramId: adminId,
      });

      const fresh = await Order.findById(order._id);
      await answerManagerCallbackQuery(ctx, "Можно выставить оценку заново");
      await refreshManagerOrderCard(fresh, ctx);
    } catch (error) {
      const code = String(error?.message || "");
      console.error("mgr_client_rate_fix error:", error);
      await answerManagerCallbackQuery(
        ctx,
        code === "STAFF_RATING_ADMIN_ONLY"
          ? "Исправлять оценку может только администратор"
          : "Не удалось сбросить оценку",
        { show_alert: true }
      );
    }
  });

  activeBot.action(/mgr_client_reviews:(.+)/, async (ctx) => {
    try {
      const tid = String(ctx.match?.[1] || "").trim();
      if (!tid) {
        await answerManagerCallbackQuery(ctx, "Клиент не найден");
        return;
      }

      const { buildStaffClientReviewsMiniAppOpenUrl } = await import(
        "../crm/clientStaffRating.js"
      );
      const url = buildStaffClientReviewsMiniAppOpenUrl(tid);
      if (!url) {
        await answerManagerCallbackQuery(ctx, "Ссылка недоступна", {
          show_alert: true,
        });
        return;
      }

      await answerManagerCallbackQuery(ctx);
      await ctx.reply(`⭐ <b>История отзывов</b>\n\nОткройте в мини-приложении:`, {
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[{ text: "Открыть отзывы", url }]],
        },
      });
    } catch (error) {
      console.error("mgr_client_reviews error:", error);
      await answerManagerCallbackQuery(ctx, "Не удалось открыть отзывы", {
        show_alert: true,
      });
    }
  });

  };

  seedShopBotUsernamesFromEnv();

  await Promise.all(
    userBots.map(async (activeBot, botIndex) => {
      try {
        const me = await activeBot.telegram.getMe();
        setShopBotUsername(botIndex, me?.username);
      } catch (error) {
        console.error(
          "[bot] getMe before handlers failed:",
          botIndex,
          error?.message || error
        );
      }
    })
  );

  refreshPrimaryShopBot();

  const primaryIdx = getPrimaryShopBotIndex();
  const primaryAt = String(getShopBotUsername(primaryIdx) || "")
    .replace(/^@/, "")
    .toLowerCase();
  const primaryExpected = getPrimaryShopBotUsername();
  if (primaryAt && primaryAt !== primaryExpected) {
    console.error(
      `[bot] Primary token mismatch: bot[${primaryIdx}]=@${primaryAt}, expected @${primaryExpected} — fix TELEGRAM_BOT_USERNAMES / token order`
    );
  }

  console.log(
    `[bot] Primary shop bot index=${getPrimaryShopBotIndex()} (@${getPrimaryShopBotUsername()}) — client DMs, order groups, stats groups`
  );

  userBots.forEach((activeBot, botIndex) => {
    registerUserBotHandlers(activeBot, botIndex);

    activeBot.catch((err, ctx) => {
      console.error("[bot] unhandled error:", {
        updateType: ctx?.updateType,
        callbackData: ctx?.callbackQuery?.data,
        error: err?.response?.description || err?.message || err,
      });

      if (ctx?.callbackQuery) {
        answerManagerCallbackQuery(
          ctx,
          "Внутренняя ошибка бота. Проверьте docker compose logs api",
          { show_alert: true }
        );
      }
    });
  });

  async function launchUserBotPolling() {
    const dbName =
      mongoose.connection?.db?.databaseName || "unknown";

    await Promise.all(
      userBots.map(async (activeBot, botIndex) => {
        try {
          const webhookInfo = await activeBot.telegram.getWebhookInfo();
          if (String(webhookInfo?.url || "").trim()) {
            console.warn(
              `[bot] Webhook was set (${webhookInfo.url}) — clearing for long polling`
            );
            await activeBot.telegram.deleteWebhook({
              drop_pending_updates: false,
            });
          }

          const me = await activeBot.telegram.getMe();
          setShopBotUsername(botIndex, me.username);
          refreshPrimaryShopBot();
          const role = isPrimaryShopBotIndex(botIndex)
            ? "primary-client"
            : "legacy-migration";
          console.log(
            `[bot] Launching polling as @${me.username} (id ${me.id}, ${role}), pid=${process.pid}, db=${dbName}`
          );

          // launch() never resolves while polling — do not await in a serial loop
          activeBot
            .launch()
            .then(() => {
              console.log(
                `✅ User bot polling stopped @${me.username}`
              );
            })
            .catch((e) => {
              console.error(
                `❌ bot.launch error @${me.username}:`,
                e
              );
            });

          console.log(
            `✅ User bot launched @${me.username}`
          );
        } catch (e) {
          console.error("❌ bot pre-launch error:", e);
        }
      })
    );
  }

  if (String(process.env.TELEGRAM_BOT_POLLING || "").trim() === "0") {
    console.warn(
      "[bot] polling skipped (TELEGRAM_BOT_POLLING=0) — callbacks stay on the server that owns these bots"
    );
  } else {
    launchUserBotPolling();
  }

  const stopAllUserBots = (signal) => {
    for (const activeBot of userBots) {
      try {
        activeBot?.stop(signal);
      } catch {}
    }
  };

  process.once("SIGINT", () => stopAllUserBots("SIGINT"));
  process.once("SIGTERM", () => stopAllUserBots("SIGTERM"));

} else {
  console.warn("⚠️ TELEGRAM_BOT_TOKEN(S) not set — bot disabled");
}
}
