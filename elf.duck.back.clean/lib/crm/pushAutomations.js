import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import Order from "../../models/Order.js";
import BroadcastCampaign from "../../models/BroadcastCampaign.js";
import { getCompletedOrderMatch, buildCustomerSalesStats } from "./sales.js";
import {
  getCustomerIntervalDays,
  getMeanCustomerIntervalDays,
  isCustomerSleeping,
} from "./analytics/customers.js";
import {
  normalizePushButtons,
  promoAlreadyInPushText,
  pushTitleForTelegram,
} from "./pushMessageFormat.js";
import { formatCashbackExpireDateLocalized } from "../telegram/clientOrderMessages.js";
import { getWarsawDateKey } from "./datetime.js";
import {
  getPushMediaPublicBaseUrl,
  getPushUploadDir,
} from "./pushMediaStorage.js";

const SLEEPING_COURIER_BANNER_NAME = "sleeping-courier-welcome.png";
const SLEEPING_COURIER_BANNER_ASSET = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../assets/push",
  SLEEPING_COURIER_BANNER_NAME
);

export const SLEEPING_DEFAULT_PICKUP_MESSAGE = {
  textRu:
    "Давно не виделись 👀\n\nЖдём вас на самовывозе — загляните за новыми вкусами.",
  textPl:
    "Dawno się nie widzieliśmy 👀\n\nZapraszamy po odbiór osobisty — zajrzyj po nowe smaki.",
  promo: "",
};

export const SLEEPING_DEFAULT_COURIER_MESSAGE = {
  textRu:
    "Давно не виделись 👀\n\nДоставка по Варшаве за наш счёт при заказе от 200 zł.\n+15 zł бонусом по промокоду WELCOME_15",
  textPl:
    "Dawno się nie widzieliśmy 👀\n\nDostawa po Warszawie na nasz koszt przy zamówieniu od 200 zł.\n+15 zł bonusem z kodem WELCOME_15",
  promo: "WELCOME_15",
};

/** Публічний URL банера доставки для «спящий клиент»; синхронізує файл у push-uploads. */
export async function ensureSleepingCourierBannerUrl() {
  const dir = getPushUploadDir();
  const dest = path.join(dir, SLEEPING_COURIER_BANNER_NAME);
  await fs.mkdir(dir, { recursive: true });
  let needsCopy = true;
  try {
    const [srcStat, destStat] = await Promise.all([
      fs.stat(SLEEPING_COURIER_BANNER_ASSET),
      fs.stat(dest),
    ]);
    needsCopy =
      destStat.size !== srcStat.size ||
      destStat.mtimeMs < srcStat.mtimeMs;
  } catch {
    needsCopy = true;
  }
  if (needsCopy) {
    await fs.copyFile(SLEEPING_COURIER_BANNER_ASSET, dest);
  }
  return `${getPushMediaPublicBaseUrl()}/push-media/${SLEEPING_COURIER_BANNER_NAME}`;
}

function messageHasContent(message = {}) {
  return Boolean(
    message?.title ||
      message?.text ||
      message?.textPl ||
      message?.textRu ||
      message?.promo ||
      message?.photoUrl ||
      message?.photoFileId ||
      message?.photoUrlRu ||
      message?.photoUrlPl ||
      message?.photoFileIdRu ||
      message?.photoFileIdPl
  );
}

export const CRM_PUSH_AUTOMATIONS_COLLECTION = "crm_push_automations";
export const CRM_PUSH_AUTOMATION_SENDS_COLLECTION =
  "crm_push_automation_sends";

export const PUSH_AUTOMATION_TRIGGERS = {
  FIRST_PURCHASE: "first_purchase",
  LEAD_FOLLOWUP: "lead_followup",
  CASHBACK_EXPIRING: "cashback_expiring",
  CUSTOMER_SLEEPING: "customer_sleeping",
};

const MAX_DELAY_MINUTES = 14 * 24 * 60;

const AUTOMATION_LABELS = {
  first_purchase: "Авто · первая покупка",
  lead_followup: "Авто · лиды",
  cashback_expiring: "Авто · кэшбек сгорает",
  customer_sleeping: "Авто · спящий клиент",
};

let broadcastRunner = null;

export function registerCrmBroadcastRunner(fn) {
  broadcastRunner = typeof fn === "function" ? fn : null;
}

export function getCrmBroadcastRunner() {
  return broadcastRunner;
}

function automationsCollection() {
  return mongoose.connection.collection(CRM_PUSH_AUTOMATIONS_COLLECTION);
}

function sendsCollection() {
  return mongoose.connection.collection(CRM_PUSH_AUTOMATION_SENDS_COLLECTION);
}

export async function ensurePushAutomationIndexes() {
  try {
    await automationsCollection().createIndex({ trigger: 1 }, { unique: true });
    await sendsCollection()
      .dropIndex("trigger_1_telegramId_1")
      .catch(() => {});
    await sendsCollection().updateMany(
      { subjectId: { $exists: false } },
      { $set: { subjectId: "" } }
    );
    await sendsCollection().createIndex(
      { trigger: 1, telegramId: 1, subjectId: 1 },
      { unique: true }
    );
    await sendsCollection().createIndex({ createdAt: -1 });
    await sendsCollection().createIndex({ status: 1, runAt: 1 });
  } catch (error) {
    console.error(
      "Push automation index sync failed:",
      error?.message || error
    );
  }
}

function normalizeMessage(message = {}) {
  const textPl = String(message?.textPl || "").trim();
  const textRu = String(message?.textRu || "").trim();
  const text =
    String(message?.text || "").trim() || textPl || textRu;
  const defaultLanguage =
    String(message?.defaultLanguage || "ru").trim().toLowerCase() === "pl"
      ? "pl"
      : "ru";

  let promo = String(message?.promo || "").trim();
  const bodyForPromo = [textPl, textRu, text].filter(Boolean).join("\n");
  if (promo && promoAlreadyInPushText(bodyForPromo, promo)) {
    promo = "";
  }

  const photoUrlRu = String(message?.photoUrlRu || "").trim();
  const photoUrlPl = String(message?.photoUrlPl || "").trim();
  const photoFileIdRu = String(message?.photoFileIdRu || "").trim();
  const photoFileIdPl = String(message?.photoFileIdPl || "").trim();
  const photoUrl =
    String(message?.photoUrl || "").trim() || photoUrlRu || photoUrlPl;
  const photoFileId =
    String(message?.photoFileId || "").trim() ||
    photoFileIdRu ||
    photoFileIdPl;

  return {
    title: pushTitleForTelegram(message),
    text,
    textPl,
    textRu,
    defaultLanguage,
    promo,
    photoUrl,
    photoFileId,
    photoUrlRu,
    photoUrlPl,
    photoFileIdRu,
    photoFileIdPl,
    buttonText: String(message?.buttonText || "").trim(),
    buttonUrl: String(message?.buttonUrl || "").trim(),
    buttons: normalizePushButtons(message?.buttons || []),
    buttonsRu: normalizePushButtons(message?.buttonsRu || []),
    buttonsPl: normalizePushButtons(message?.buttonsPl || []),
    templateId: String(message?.templateId || "").trim(),
    templateIdRu: String(message?.templateIdRu || "").trim(),
    templateIdPl: String(message?.templateIdPl || "").trim(),
  };
}

async function buildSleepingAutomationView(row = null) {
  const bannerUrl = await ensureSleepingCourierBannerUrl();
  const legacy = normalizeMessage(row?.message || {});
  const pickupRaw = row?.messagePickup || row?.message || {};
  const courierRaw = row?.messageCourier || {};

  let messagePickup = normalizeMessage(
    messageHasContent(normalizeMessage(pickupRaw))
      ? pickupRaw
      : {
          ...SLEEPING_DEFAULT_PICKUP_MESSAGE,
          text: SLEEPING_DEFAULT_PICKUP_MESSAGE.textRu,
        }
  );

  let messageCourier = normalizeMessage(
    messageHasContent(normalizeMessage(courierRaw))
      ? courierRaw
      : {
          ...SLEEPING_DEFAULT_COURIER_MESSAGE,
          text: SLEEPING_DEFAULT_COURIER_MESSAGE.textRu,
          photoUrl: bannerUrl,
          photoUrlRu: bannerUrl,
          photoUrlPl: bannerUrl,
        }
  );

  if (!messageCourier.photoUrlRu && !messageCourier.photoUrlPl && !messageCourier.photoUrl) {
    messageCourier = {
      ...messageCourier,
      photoUrl: bannerUrl,
      photoUrlRu: bannerUrl,
      photoUrlPl: bannerUrl,
    };
  }

  // Legacy `message` = самовивіз (або старий єдиний креатив).
  const message = messageHasContent(legacy) ? legacy : messagePickup;

  return {
    trigger: PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING,
    enabled: row?.enabled === true,
    delayMinutes: Math.max(0, Number(row?.delayMinutes || 0)),
    message,
    messagePickup,
    messageCourier,
    creativeByLastOrder: true,
    updatedAt: row?.updatedAt || null,
  };
}

export async function getPushAutomation(trigger) {
  const key = String(trigger || "").trim();
  if (!key) return null;

  const row = await automationsCollection().findOne({ trigger: key });
  if (key === PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING) {
    return buildSleepingAutomationView(row);
  }

  if (!row) {
    return {
      trigger: key,
      enabled: false,
      delayMinutes: 0,
      message: normalizeMessage({}),
      updatedAt: null,
    };
  }

  return {
    trigger: key,
    enabled: row?.enabled === true,
    delayMinutes: Math.max(0, Number(row?.delayMinutes || 0)),
    message: normalizeMessage(row?.message || {}),
    updatedAt: row?.updatedAt || null,
  };
}

export async function upsertPushAutomation(trigger, payload = {}) {
  const key = String(trigger || "").trim();
  if (!key) {
    throw new Error("INVALID_AUTOMATION_TRIGGER");
  }

  const delayMinutes = Math.min(
    MAX_DELAY_MINUTES,
    Math.max(0, Number(payload?.delayMinutes || 0))
  );
  const now = new Date();

  if (key === PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING) {
    let messagePickup = normalizeMessage(
      payload?.messagePickup || payload?.message || {}
    );
    let messageCourier = normalizeMessage(payload?.messageCourier || {});
    if (!messageHasContent(messagePickup) && !messageHasContent(messageCourier)) {
      throw new Error("MESSAGE_REQUIRED");
    }
    if (!messageHasContent(messagePickup)) {
      messagePickup = normalizeMessage({
        ...SLEEPING_DEFAULT_PICKUP_MESSAGE,
        text: SLEEPING_DEFAULT_PICKUP_MESSAGE.textRu,
      });
    }
    if (!messageHasContent(messageCourier)) {
      const bannerUrl = await ensureSleepingCourierBannerUrl();
      messageCourier = normalizeMessage({
        ...SLEEPING_DEFAULT_COURIER_MESSAGE,
        text: SLEEPING_DEFAULT_COURIER_MESSAGE.textRu,
        photoUrl: bannerUrl,
        photoUrlRu: bannerUrl,
        photoUrlPl: bannerUrl,
      });
    } else if (
      !messageCourier.photoUrl &&
      !messageCourier.photoUrlRu &&
      !messageCourier.photoUrlPl
    ) {
      const bannerUrl = await ensureSleepingCourierBannerUrl();
      messageCourier = {
        ...messageCourier,
        photoUrl: bannerUrl,
        photoUrlRu: bannerUrl,
        photoUrlPl: bannerUrl,
      };
    }

    const doc = {
      trigger: key,
      enabled: payload?.enabled === true,
      delayMinutes,
      message: messagePickup,
      messagePickup,
      messageCourier,
      updatedAt: now,
    };

    await automationsCollection().updateOne(
      { trigger: key },
      {
        $set: doc,
        $setOnInsert: { createdAt: now },
      },
      { upsert: true }
    );

    return getPushAutomation(key);
  }

  const message = normalizeMessage(payload?.message || {});
  if (!messageHasContent(message)) {
    throw new Error("MESSAGE_REQUIRED");
  }

  const doc = {
    trigger: key,
    enabled: payload?.enabled === true,
    delayMinutes,
    message,
    updatedAt: now,
  };

  await automationsCollection().updateOne(
    { trigger: key },
    {
      $set: doc,
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );

  return getPushAutomation(key);
}

/** Останнє виконане замовлення → канал креативу для сплячого клієнта. */
export async function resolveSleepingCreativeChannel(telegramId) {
  const tg = String(telegramId || "").trim();
  if (!tg) return "pickup";

  const order = await Order.findOne({
    userTelegramId: tg,
    ...getCompletedOrderMatch(),
  })
    .sort({ completedAt: -1, shippedAt: -1, createdAt: -1 })
    .select({ deliveryType: 1, deliveryMethod: 1 })
    .lean();

  const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
  const deliveryMethod = String(order?.deliveryMethod || "").trim().toLowerCase();

  if (deliveryType === "delivery" && deliveryMethod === "courier") {
    return "courier";
  }
  return "pickup";
}

export function pickSleepingCreativeMessage(automation, channel) {
  if (channel === "courier") {
    return normalizeMessage(
      automation?.messageCourier || automation?.message || {}
    );
  }
  return normalizeMessage(
    automation?.messagePickup || automation?.message || {}
  );
}

async function countCompletedPurchases(telegramId) {
  return Order.countDocuments({
    userTelegramId: telegramId,
    ...getCompletedOrderMatch(),
  });
}

function sendKey(trigger, telegramId, subjectId = "") {
  return {
    trigger: String(trigger || "").trim(),
    telegramId: String(telegramId || "").trim(),
    subjectId: String(subjectId || ""),
  };
}

async function releaseClaimedSend(trigger, telegramId, reason, subjectId = "") {
  await sendsCollection().updateOne(
    {
      ...sendKey(trigger, telegramId, subjectId),
      status: { $in: ["queued", "running"] },
    },
    {
      $set: {
        status: "scheduled",
        runAt: new Date(Date.now() + 30_000),
        lastError: String(reason || "RETRY"),
        updatedAt: new Date(),
      },
    }
  );
}

async function sendAutomationNow({
  trigger,
  telegramId,
  orderId,
  automation,
  alreadyClaimed = false,
  subjectId = "",
  messageOverride = null,
}) {
  const key = String(trigger || "").trim();
  const subject = String(subjectId || "");
  const identity = sendKey(key, telegramId, subject);

  let resolvedOverride = messageOverride;
  let sleepingCreativeChannel = "";
  if (
    !resolvedOverride &&
    key === PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING
  ) {
    sleepingCreativeChannel = await resolveSleepingCreativeChannel(telegramId);
    resolvedOverride = pickSleepingCreativeMessage(
      automation,
      sleepingCreativeChannel
    );
    if (sleepingCreativeChannel === "courier") {
      const bannerUrl = await ensureSleepingCourierBannerUrl();
      const hasPhoto = Boolean(
        resolvedOverride?.photoUrl ||
          resolvedOverride?.photoUrlRu ||
          resolvedOverride?.photoUrlPl ||
          resolvedOverride?.photoFileId ||
          resolvedOverride?.photoFileIdRu ||
          resolvedOverride?.photoFileIdPl
      );
      if (!hasPhoto) {
        resolvedOverride = {
          ...resolvedOverride,
          photoUrl: bannerUrl,
          photoUrlRu: bannerUrl,
          photoUrlPl: bannerUrl,
        };
      }
    }
  }

  const message = normalizeMessage(
    resolvedOverride || automation?.message || {}
  );
  if (
    !message.title &&
    !message.text &&
    !message.textPl &&
    !message.textRu &&
    !message.promo &&
    !message.photoUrl &&
    !message.photoFileId &&
    !message.photoUrlRu &&
    !message.photoUrlPl &&
    !message.photoFileIdRu &&
    !message.photoFileIdPl
  ) {
    if (alreadyClaimed) {
      await sendsCollection().updateOne(
        identity,
        {
          $set: {
            status: "cancelled",
            cancelledAt: new Date(),
            lastError: "MESSAGE_EMPTY",
          },
        }
      );
    }
    return { ok: false, reason: "MESSAGE_EMPTY" };
  }

  if (typeof broadcastRunner !== "function") {
    if (alreadyClaimed) {
      await releaseClaimedSend(
        key,
        telegramId,
        "BROADCAST_ENGINE_UNAVAILABLE",
        subject
      );
    }
    return { ok: false, reason: "BROADCAST_ENGINE_UNAVAILABLE" };
  }

  let claimed = alreadyClaimed;
  if (!claimed) {
    try {
      await sendsCollection().insertOne({
        ...identity,
        orderId: String(orderId || ""),
        status: "queued",
        createdAt: new Date(),
      });
      claimed = true;
    } catch (error) {
      if (error?.code === 11000) {
        return { ok: false, reason: "ALREADY_SENT" };
      }
      throw error;
    }
  } else {
    await sendsCollection().updateOne(
      {
        ...identity,
        status: { $in: ["scheduled", "running"] },
      },
      {
        $set: {
          status: "queued",
          orderId: String(orderId || ""),
          startedAt: new Date(),
        },
      }
    );
  }

  try {
    const dayKey = getWarsawDateKey(new Date());
    const campaignName = AUTOMATION_LABELS[key] || "Авто";
    const audience =
      key === PUSH_AUTOMATION_TRIGGERS.LEAD_FOLLOWUP ? "leads" : "customers";

    let campaign = null;
    try {
      campaign = await BroadcastCampaign.findOneAndUpdate(
        {
          automation: true,
          automationTrigger: key,
          automationDayKey: dayKey,
        },
        {
          $setOnInsert: {
            name: campaignName,
            source: "automation",
            automation: true,
            automationTrigger: key,
            automationDayKey: dayKey,
            audience,
            status: "queued",
            recipients: 0,
            recipientTelegramIds: [],
            processed: 0,
            sent: 0,
            failed: 0,
            blocked: 0,
            purchases: 0,
            revenue: 0,
            conversion: 0,
          },
          $set: { message },
        },
        { upsert: true, new: true }
      );
    } catch (error) {
      if (error?.code !== 11000) throw error;
      campaign = await BroadcastCampaign.findOne({
        automation: true,
        automationTrigger: key,
        automationDayKey: dayKey,
      });
    }

    if (!campaign?._id) {
      throw new Error("AUTOMATION_CAMPAIGN_MISSING");
    }

    await BroadcastCampaign.updateOne(
      {
        _id: campaign._id,
        recipientTelegramIds: { $ne: telegramId },
      },
      {
        $addToSet: { recipientTelegramIds: telegramId },
        $inc: { recipients: 1 },
        $set: { message, status: "queued", finishedAt: null },
      }
    );

    await broadcastRunner({
      campaignId: String(campaign._id),
      telegramIds: [telegramId],
      message,
    });

    await sendsCollection().updateOne(identity, {
      $set: {
        status: "sent",
        campaignId: String(campaign._id),
        sentAt: new Date(),
        ...(sleepingCreativeChannel
          ? { creativeChannel: sleepingCreativeChannel }
          : {}),
      },
    });

    return { ok: true, campaignId: String(campaign._id) };
  } catch (error) {
    if (claimed) {
      if (alreadyClaimed) {
        await releaseClaimedSend(key, telegramId, "SEND_FAILED", subject);
      } else {
        await sendsCollection().deleteOne({
          ...identity,
          status: { $in: ["queued", "running", "scheduled"] },
        });
      }
    }
    console.error("push automation send failed:", key, error);
    return { ok: false, reason: "SEND_FAILED" };
  }
}

async function sendFirstPurchaseAutomationNow(payload) {
  return sendAutomationNow({
    ...payload,
    trigger: PUSH_AUTOMATION_TRIGGERS.FIRST_PURCHASE,
  });
}

/**
 * Після першої успішної покупки — спец. офер з промокодом.
 * Delay зберігається в Mongo (status=scheduled), не в setTimeout.
 */
export async function maybeTriggerFirstPurchaseAutomation(order) {
  try {
    const telegramId = String(order?.userTelegramId || "").trim();
    if (!telegramId || telegramId.startsWith("guest_")) {
      return { ok: false, reason: "NO_TELEGRAM" };
    }

    await sendsCollection().updateMany(
      {
        trigger: PUSH_AUTOMATION_TRIGGERS.LEAD_FOLLOWUP,
        telegramId,
        status: { $in: ["scheduled", "queued"] },
      },
      {
        $set: {
          status: "cancelled",
          cancelledAt: new Date(),
          lastError: "PURCHASED",
          updatedAt: new Date(),
        },
      }
    );

    const automation = await getPushAutomation(
      PUSH_AUTOMATION_TRIGGERS.FIRST_PURCHASE
    );

    if (!automation?.enabled) {
      return { ok: false, reason: "DISABLED" };
    }

    const purchases = await countCompletedPurchases(telegramId);
    if (purchases !== 1) {
      return { ok: false, reason: "NOT_FIRST_PURCHASE", purchases };
    }

    const already = await sendsCollection().findOne({
      trigger: PUSH_AUTOMATION_TRIGGERS.FIRST_PURCHASE,
      telegramId,
    });
    if (already) {
      return { ok: false, reason: "ALREADY_SENT" };
    }

    const delayMs =
      Math.max(0, Number(automation.delayMinutes || 0)) * 60 * 1000;

    const payload = {
      telegramId,
      orderId: String(order?._id || ""),
      automation,
    };

    if (delayMs > 0) {
      const runAt = new Date(Date.now() + delayMs);
      try {
        await sendsCollection().insertOne({
          trigger: PUSH_AUTOMATION_TRIGGERS.FIRST_PURCHASE,
          telegramId,
          subjectId: "",
          orderId: String(order?._id || ""),
          status: "scheduled",
          runAt,
          createdAt: new Date(),
        });
      } catch (error) {
        if (error?.code === 11000) {
          return { ok: false, reason: "ALREADY_SENT" };
        }
        throw error;
      }
      return {
        ok: true,
        scheduled: true,
        delayMinutes: automation.delayMinutes,
        runAt,
      };
    }

    return sendFirstPurchaseAutomationNow(payload);
  } catch (error) {
    console.error("maybeTriggerFirstPurchaseAutomation error:", error);
    return { ok: false, reason: "ERROR" };
  }
}

/**
 * Лід без покупки: один раз, через delayMinutes після відкриття мініапу.
 * Повторний захід не створює другу відправку.
 */
export async function maybeScheduleLeadFollowup(telegramId) {
  try {
    const id = String(telegramId || "").trim();
    if (!id || id.startsWith("guest_")) {
      return { ok: false, reason: "NO_TELEGRAM" };
    }

    const automation = await getPushAutomation(
      PUSH_AUTOMATION_TRIGGERS.LEAD_FOLLOWUP
    );
    if (!automation?.enabled) {
      return { ok: false, reason: "DISABLED" };
    }

    const purchases = await countCompletedPurchases(id);
    if (purchases > 0) {
      return { ok: false, reason: "ALREADY_CUSTOMER" };
    }

    const existing = await sendsCollection().findOne({
      trigger: PUSH_AUTOMATION_TRIGGERS.LEAD_FOLLOWUP,
      telegramId: id,
    });
    if (existing) {
      return { ok: false, reason: "ALREADY_SENT" };
    }

    const delayMs =
      Math.max(0, Number(automation.delayMinutes || 0)) * 60 * 1000;
    const runAt = new Date(Date.now() + delayMs);

    try {
      await sendsCollection().insertOne({
        trigger: PUSH_AUTOMATION_TRIGGERS.LEAD_FOLLOWUP,
        telegramId: id,
        subjectId: "",
        orderId: "",
        status: "scheduled",
        runAt,
        createdAt: new Date(),
      });
    } catch (error) {
      if (error?.code === 11000) {
        return { ok: false, reason: "ALREADY_SENT" };
      }
      throw error;
    }

    return { ok: true, scheduled: true, runAt };
  } catch (error) {
    console.error("maybeScheduleLeadFollowup error:", error);
    return { ok: false, reason: "ERROR" };
  }
}

const DUE_TRIGGERS = [
  PUSH_AUTOMATION_TRIGGERS.FIRST_PURCHASE,
  PUSH_AUTOMATION_TRIGGERS.LEAD_FOLLOWUP,
  PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING,
];

/**
 * Відкладені авторозсилки (після рестарту API теж підхоплює).
 */
export async function processDueFirstPurchaseAutomations() {
  try {
    if (typeof broadcastRunner !== "function") {
      return { ok: false, reason: "BROADCAST_ENGINE_UNAVAILABLE", processed: 0 };
    }

    const now = new Date();

    await sendsCollection().updateMany(
      {
        trigger: { $in: DUE_TRIGGERS },
        status: "running",
        startedAt: { $lte: new Date(Date.now() - 5 * 60 * 1000) },
      },
      {
        $set: {
          status: "scheduled",
          runAt: now,
          lastError: "STALE_RUNNING_RECOVERY",
          updatedAt: now,
        },
      }
    );

    const due = await sendsCollection()
      .find({
        trigger: { $in: DUE_TRIGGERS },
        status: "scheduled",
        runAt: { $lte: now },
      })
      .sort({ runAt: 1 })
      .limit(40)
      .toArray();

    if (!due.length) {
      return { ok: true, processed: 0 };
    }

    const automationByTrigger = new Map();
    let processed = 0;

    for (const row of due) {
      const telegramId = String(row?.telegramId || "").trim();
      const trigger = String(row?.trigger || "").trim();
      if (!telegramId || !DUE_TRIGGERS.includes(trigger)) continue;

      const claimed = await sendsCollection().findOneAndUpdate(
        { _id: row._id, status: "scheduled" },
        { $set: { status: "running", startedAt: new Date() } },
        { returnDocument: "after" }
      );

      const claimedDoc = claimed?.value || claimed;
      if (!claimedDoc?._id) continue;

      if (!automationByTrigger.has(trigger)) {
        automationByTrigger.set(trigger, await getPushAutomation(trigger));
      }
      const automation = automationByTrigger.get(trigger);

      if (!automation?.enabled) {
        await sendsCollection().updateOne(
          { _id: row._id },
          { $set: { status: "cancelled", cancelledAt: new Date() } }
        );
        continue;
      }

      if (trigger === PUSH_AUTOMATION_TRIGGERS.LEAD_FOLLOWUP) {
        const purchases = await countCompletedPurchases(telegramId);
        if (purchases > 0) {
          await sendsCollection().updateOne(
            { _id: row._id },
            {
              $set: {
                status: "cancelled",
                cancelledAt: new Date(),
                lastError: "PURCHASED",
              },
            }
          );
          continue;
        }
      }

      if (trigger === PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING) {
        const stillSleeping = await isTelegramCustomerSleeping(telegramId);
        if (!stillSleeping) {
          await sendsCollection().updateOne(
            { _id: row._id },
            {
              $set: {
                status: "cancelled",
                cancelledAt: new Date(),
                lastError: "NOT_SLEEPING",
              },
            }
          );
          continue;
        }
      }

      const result = await sendAutomationNow({
        trigger,
        telegramId,
        orderId: String(row?.orderId || ""),
        automation,
        alreadyClaimed: true,
        subjectId: String(row?.subjectId || ""),
      });

      if (result?.ok) processed += 1;
    }

    return { ok: true, processed };
  } catch (error) {
    console.error("processDueFirstPurchaseAutomations error:", error);
    return { ok: false, reason: "ERROR", processed: 0 };
  }
}

function fillExpireToken(value, { amount, days, date }) {
  return String(value || "")
    .replaceAll("{amount}", amount)
    .replaceAll("{days}", String(days))
    .replaceAll("{date}", date);
}

/**
 * Один раз на каждую порцию кэшбека, когда до сгорания остаётся 5 дней или меньше.
 * Повторная порция с другой датой уходит отдельно.
 */
export async function notifyCashbackExpiringAutomation(user, rows) {
  const telegramId = String(user?.telegramId || "").trim();
  const batch = Array.isArray(rows) ? rows.filter(Boolean) : [];
  if (!telegramId || telegramId.startsWith("guest_") || !batch.length) {
    return { ok: false, reason: "NO_TELEGRAM" };
  }

  const automation = await getPushAutomation(
    PUSH_AUTOMATION_TRIGGERS.CASHBACK_EXPIRING
  );
  if (!automation?.enabled) {
    return { ok: false, reason: "DISABLED" };
  }

  const sorted = [...batch].sort(
    (a, b) => new Date(a?.expiresAt).getTime() - new Date(b?.expiresAt).getTime()
  );
  const nearest = sorted[0];
  const expiresAt = new Date(nearest?.expiresAt);
  const days = Math.max(
    0,
    Math.ceil((expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000))
  );
  const amount = batch
    .reduce((sum, row) => sum + Math.max(0, Number(row?.remainingZl || 0)), 0)
    .toFixed(2);
  const datePl = formatCashbackExpireDateLocalized(expiresAt, "pl");
  const dateRu = formatCashbackExpireDateLocalized(expiresAt, "ru");
  const base = automation.message || {};
  const messageOverride = {
    ...base,
    title: fillExpireToken(base.title, { amount, days, date: dateRu }),
    text: fillExpireToken(base.text, { amount, days, date: dateRu }),
    textPl: fillExpireToken(base.textPl, { amount, days, date: datePl }),
    textRu: fillExpireToken(base.textRu, { amount, days, date: dateRu }),
  };

  const subjectId = sorted
    .map((row) => String(row?._id || ""))
    .filter(Boolean)
    .sort()
    .join(",")
    .slice(0, 240);

  await ensurePushAutomationIndexes();

  const result = await sendAutomationNow({
    trigger: PUSH_AUTOMATION_TRIGGERS.CASHBACK_EXPIRING,
    telegramId,
    automation,
    messageOverride,
    subjectId,
  });

  if (result?.reason === "ALREADY_SENT") {
    return { ok: true, already: true };
  }

  return result;
}

function sleepingSubjectId(lastSaleAt) {
  if (!lastSaleAt) return "no-sale";
  const ms = new Date(lastSaleAt).getTime();
  if (Number.isNaN(ms)) return "no-sale";
  return new Date(ms).toISOString().slice(0, 10);
}

async function loadSleepingCustomerContext() {
  const rangeTo = new Date();
  const salesByCustomer = await buildCustomerSalesStats(rangeTo, {});
  const telegramIds = Array.from(salesByCustomer.keys()).filter(
    (id) => String(id || "").trim() && !String(id).startsWith("guest_")
  );

  const intervalValues = [];
  for (const telegramId of telegramIds) {
    const stats = salesByCustomer.get(telegramId) || {};
    const interval = getCustomerIntervalDays(
      stats.firstSaleAt,
      stats.lastSaleAt,
      stats.purchases
    );
    if (interval != null) {
      intervalValues.push(interval);
    }
  }

  const meanCustomerIntervalDays =
    getMeanCustomerIntervalDays(intervalValues);

  return {
    rangeTo,
    salesByCustomer,
    telegramIds,
    meanCustomerIntervalDays,
  };
}

function isStatsRowSleeping(stats, meanCustomerIntervalDays, rangeTo) {
  const purchases = Number(stats?.purchases || 0);
  if (purchases <= 0) return false;

  return isCustomerSleeping({
    lastSaleAt: stats?.lastSaleAt || null,
    intervalDays: getCustomerIntervalDays(
      stats?.firstSaleAt,
      stats?.lastSaleAt,
      purchases
    ),
    averageIntervalDays: meanCustomerIntervalDays,
    range: { to: rangeTo },
  });
}

async function isTelegramCustomerSleeping(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return false;

  const ctx = await loadSleepingCustomerContext();
  const stats = ctx.salesByCustomer.get(id);
  if (!stats) return false;

  return isStatsRowSleeping(
    stats,
    ctx.meanCustomerIntervalDays,
    ctx.rangeTo
  );
}

/**
 * Когда клиент переходит в «спящий» — один пост на цикл (последняя покупка).
 * Проверка по cron; delayMinutes — отложить отправку после обнаружения.
 */
export async function processSleepingCustomerAutomations() {
  try {
    const automation = await getPushAutomation(
      PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING
    );
    if (!automation?.enabled) {
      return { ok: true, processed: 0, reason: "DISABLED" };
    }

    if (typeof broadcastRunner !== "function") {
      return { ok: false, reason: "BROADCAST_ENGINE_UNAVAILABLE", processed: 0 };
    }

    const ctx = await loadSleepingCustomerContext();
    const delayMs =
      Math.max(0, Number(automation.delayMinutes || 0)) * 60 * 1000;

    let processed = 0;
    const maxPerRun = 25;

    for (const telegramId of ctx.telegramIds) {
      if (processed >= maxPerRun) break;

      const stats = ctx.salesByCustomer.get(telegramId) || {};
      if (!isStatsRowSleeping(stats, ctx.meanCustomerIntervalDays, ctx.rangeTo)) {
        continue;
      }

      const subjectId = sleepingSubjectId(stats.lastSaleAt);
      const identity = sendKey(
        PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING,
        telegramId,
        subjectId
      );

      const existing = await sendsCollection().findOne(identity);
      if (existing) continue;

      if (delayMs > 0) {
        try {
          await sendsCollection().insertOne({
            ...identity,
            orderId: "",
            status: "scheduled",
            runAt: new Date(Date.now() + delayMs),
            createdAt: new Date(),
          });
          processed += 1;
        } catch (error) {
          if (error?.code !== 11000) throw error;
        }
        continue;
      }

      const result = await sendAutomationNow({
        trigger: PUSH_AUTOMATION_TRIGGERS.CUSTOMER_SLEEPING,
        telegramId,
        automation,
        subjectId,
      });

      if (result?.ok) processed += 1;
    }

    return { ok: true, processed };
  } catch (error) {
    console.error("processSleepingCustomerAutomations error:", error);
    return { ok: false, reason: "ERROR", processed: 0 };
  }
}
