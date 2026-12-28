import mongoose from "mongoose";
import BroadcastCampaign from "../../models/BroadcastCampaign.js";
import { buildPushAudiencePreview } from "../crm/pushAudience.js";
import { getPeriodRange } from "../crm/datetime.js";
import { getCrmBroadcastRunner } from "../crm/pushAutomations.js";
import {
  getDefaultGiveawaySettings,
  resolveGiveawaySettings,
  sumPrizePoolZl,
  formatGiveawayPrizePoolLabel,
} from "./config.js";
import {
  ensureGiveawayMonth,
  isGiveawayMonthLive,
  startGiveawayMonth,
} from "./service.js";
import {
  getActiveGiveawayMonthKey,
  getWarsawParts,
  isGiveawayParticipationWindow,
} from "./schedule.js";
import { getGiveawayMediaPublicBaseUrl } from "./winnerBannerMedia.js";

export const GIVEAWAY_REMINDER_DAYS = [1, 8, 15, 22];
export const GIVEAWAY_REMINDER_HOUR_WARSAW = 12;

const GIVEAWAY_MONTHS = "crm_giveaway_months";

function monthsCol() {
  return mongoose.connection.collection(GIVEAWAY_MONTHS);
}

export function isGiveawayReminderDay(date = new Date()) {
  const { day } = getWarsawParts(date);
  return GIVEAWAY_REMINDER_DAYS.includes(day);
}

export function shouldSendGiveawayReminderNow(date = new Date()) {
  if (!isGiveawayParticipationWindow(date)) return false;
  if (!isGiveawayReminderDay(date)) return false;
  const { hour } = getWarsawParts(date);
  return hour >= GIVEAWAY_REMINDER_HOUR_WARSAW;
}

export function getDefaultGiveawayHomeBannerUrl(lang = "ru") {
  const file =
    String(lang || "ru").toLowerCase() === "pl"
      ? "giveaway-home-pl.webp"
      : "giveaway-home-ru.webp";
  return `${getGiveawayMediaPublicBaseUrl()}/giveaway-media/${file}`;
}

function prizeLine(settings, lang) {
  const cfg = resolveGiveawaySettings(settings);
  const isPl = lang === "pl";
  return (cfg.prizeTiers || [])
    .map((tier) => {
      const from = Number(tier.fromPlace || 0);
      const to = Number(tier.toPlace || from);
      const amount = Number(tier.amountZl || 0);
      if (from === to) {
        return isPl
          ? `miejsce ${from} — ${amount} zł`
          : `${from}-е место — ${amount} zł`;
      }
      return isPl
        ? `miejsca ${from}–${to} — po ${amount} zł`
        : `места ${from}–${to} — по ${amount} zł`;
    })
    .join(isPl ? ", " : ", ");
}

export function buildGiveawayReminderMessage(settings = null) {
  const cfg = resolveGiveawaySettings(settings || getDefaultGiveawaySettings());
  const pool = formatGiveawayPrizePoolLabel(sumPrizePoolZl(cfg));
  const prizesRu = prizeLine(cfg, "ru");
  const prizesPl = prizeLine(cfg, "pl");

  const textRu = [
    `**ELF DUCK раздаёт ${pool} zł** 💸`,
    "",
    "Розыгрыш идёт с 1-го по 25-е число.",
    "Один оплаченный заказ = один шанс. Сумма заказа не важна.",
    "",
    `${cfg.winnerCount} победителей: ${prizesRu}.`,
    "",
    "Участвуй в приложении 👇",
  ].join("\n");

  const textPl = [
    `**ELF DUCK rozdaje ${pool} zł** 💸`,
    "",
    "Losowanie trwa od 1. do 25. dnia miesiąca.",
    "Jedno opłacone zamówienie = jedna szansa. Kwota zamówienia nie ma znaczenia.",
    "",
    `${cfg.winnerCount} zwycięzców: ${prizesPl}.`,
    "",
    "Weź udział w aplikacji 👇",
  ].join("\n");

  const photoUrlRu = getDefaultGiveawayHomeBannerUrl("ru");
  const photoUrlPl = getDefaultGiveawayHomeBannerUrl("pl");
  const buttonsRu = [
    { text: "Участвовать", kind: "web_app", path: "/", url: "" },
  ];
  const buttonsPl = [
    { text: "Weź udział", kind: "web_app", path: "/", url: "" },
  ];

  return {
    title: "",
    text: textRu,
    textRu,
    textPl,
    defaultLanguage: "ru",
    promo: "",
    photoUrl: photoUrlRu,
    photoFileId: "",
    photoUrlRu,
    photoUrlPl,
    photoFileIdRu: "",
    photoFileIdPl: "",
    buttons: buttonsRu,
    buttonsRu,
    buttonsPl,
    buttonText: "",
    buttonUrl: "",
  };
}

let reminderInFlight = false;

export async function processGiveawayReminderMailing(date = new Date()) {
  if (reminderInFlight) return { skipped: "in_flight" };
  if (!shouldSendGiveawayReminderNow(date)) return { skipped: "not_due" };

  reminderInFlight = true;
  const monthKey = getActiveGiveawayMonthKey(date);
  const { day } = getWarsawParts(date);

  try {
    let month = await ensureGiveawayMonth(monthKey);
    if (!isGiveawayMonthLive(month, date)) {
      return { skipped: "not_live", monthKey };
    }

    if (!month.startedAt) {
      await startGiveawayMonth(monthKey);
      month = await monthsCol().findOne({ monthKey });
    }

    const claimed = await monthsCol().findOneAndUpdate(
      {
        monthKey,
        reminderSentDays: { $ne: day },
      },
      {
        $addToSet: { reminderSentDays: day },
        $set: { lastReminderAt: new Date(), updatedAt: new Date() },
      },
      { returnDocument: "after" }
    );

    if (!claimed) {
      return { skipped: "already_sent", monthKey, day };
    }

    const runner = getCrmBroadcastRunner();
    if (typeof runner !== "function") {
      await monthsCol().updateOne(
        { monthKey },
        { $pull: { reminderSentDays: day } }
      );
      return { skipped: "broadcast_unavailable", monthKey, day };
    }

    const audienceResult = await buildPushAudiencePreview({
      range: getPeriodRange("year"),
      includeTelegramIds: true,
      audience: "all",
    });
    const telegramIds = Array.from(
      new Set(
        (Array.isArray(audienceResult?.telegramIds)
          ? audienceResult.telegramIds
          : []
        )
          .map((value) => String(value || "").trim())
          .filter(Boolean)
      )
    );

    if (!telegramIds.length) {
      await monthsCol().updateOne(
        { monthKey },
        { $pull: { reminderSentDays: day } }
      );
      return { skipped: "audience_empty", monthKey, day };
    }

    const message = buildGiveawayReminderMessage(month?.settings);
    const campaign = await BroadcastCampaign.create({
      name: `Розыгрыш · напоминание ${monthKey} · ${day}`,
      audience: "all",
      source: "giveaway",
      status: "queued",
      relayViaAccounts: true,
      recipients: telegramIds.length,
      recipientTelegramIds: telegramIds,
      processed: 0,
      sent: 0,
      failed: 0,
      blocked: 0,
      purchases: 0,
      revenue: 0,
      conversion: 0,
      message,
    });

    await runner({
      campaignId: String(campaign._id),
      telegramIds,
      message,
    });

    console.log(
      `[giveaway] reminder sent month=${monthKey} day=${day} recipients=${telegramIds.length}`
    );
    return {
      ok: true,
      monthKey,
      day,
      campaignId: String(campaign._id),
      recipients: telegramIds.length,
    };
  } catch (error) {
    await monthsCol()
      .updateOne({ monthKey }, { $pull: { reminderSentDays: day } })
      .catch(() => {});
    throw error;
  } finally {
    reminderInFlight = false;
  }
}
