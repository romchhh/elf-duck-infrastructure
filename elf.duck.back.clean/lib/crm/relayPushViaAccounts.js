import mongoose from "mongoose";
import BroadcastCampaign from "../../models/BroadcastCampaign.js";
import User from "../../models/User.js";

function formatRelayError(payload, status) {
  const detail = payload?.detail ?? payload?.error ?? payload?.message;
  const textOf = (value) => {
    if (typeof value === "string") return value.trim();
    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (typeof item === "string") return item.trim();
          const loc = Array.isArray(item?.loc)
            ? item.loc.filter((part) => part !== "body").join(".")
            : "";
          const msg = String(item?.msg || item?.message || "").trim();
          return [loc, msg].filter(Boolean).join(": ");
        })
        .filter(Boolean)
        .join("; ");
    }
    if (value && typeof value === "object") {
      return String(value.message || value.msg || value.error || "").trim();
    }
    return "";
  };
  return textOf(detail) || `Tegger відхилив дубль (${status})`;
}
import {
  buildPushMessageHtmlByLanguage,
  resolvePushButtonsForLanguage,
  resolvePushPhotoForLanguage,
} from "./pushMessageFormat.js";
import { miniAppButtonUrlForPushButton } from "./nyPushMailings.js";

export async function relayCampaignViaAccounts(campaignId) {
  const id = String(campaignId || "").trim();
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return { ok: false, status: 400, error: "CAMPAIGN_ID_REQUIRED" };
  }
  const campaign = await BroadcastCampaign.findById(id).lean();
  if (!campaign) {
    return { ok: false, status: 404, error: "CAMPAIGN_NOT_FOUND" };
  }
  if (String(campaign.source || "") === "tegger") {
    return { ok: false, status: 409, error: "Це вже розсилка тегера, а не бота" };
  }
  const knownTargets = new Set(
    (Array.isArray(campaign.accountTargetIds) ? campaign.accountTargetIds : [])
      .map((value) => String(value || "").trim())
      .filter(Boolean)
  );
  const freshIds = (Array.isArray(campaign.recipientTelegramIds)
    ? campaign.recipientTelegramIds
    : []
  )
    .map((value) => String(value || "").trim())
    .filter((value) => value && !knownTargets.has(value));
  if (!freshIds.length) {
    if (String(campaign.relayMailingId || "").trim()) {
      return {
        ok: true,
        status: 200,
        already: true,
        relayMailingId: campaign.relayMailingId,
      };
    }
    return { ok: false, status: 422, error: "У розсилки немає отримувачів" };
  }

  const message = campaign.message || {};
  const html = buildPushMessageHtmlByLanguage(message);
  const photoRu = resolvePushPhotoForLanguage(message, "ru");
  const photoPl = resolvePushPhotoForLanguage(message, "pl");
  const buttonsRu = resolvePushButtonsForLanguage(message, "ru");
  const buttonsPl = resolvePushButtonsForLanguage(message, "pl");
  const first = (rows) =>
    (Array.isArray(rows) ? rows : []).find((row) => String(row?.text || "").trim());
  const ruBtn = first(buttonsRu) || first(message.buttons);
  const plBtn = first(buttonsPl) || ruBtn;
  const targets = [];
  const seen = new Set();
  const pushTarget = (value) => {
    const raw = String(value || "").trim().replace(/^@/, "");
    if (!raw) return;
    const key = raw.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    if (/^\d{5,20}$/.test(raw)) targets.push(raw);
    else if (/^[A-Za-z0-9_]{5,32}$/.test(raw)) targets.push(`@${raw}`);
  };
  for (const telegramId of freshIds) pushTarget(telegramId);
  const numericIds = targets.filter((item) => /^\d{5,20}$/.test(item));
  if (numericIds.length) {
    const users = await User.find({ telegramId: { $in: numericIds } })
      .select({ telegramId: 1, username: 1 })
      .lean();
    const byId = new Map(
      users.map((user) => [
        String(user.telegramId || ""),
        String(user.username || "").trim().replace(/^@/, ""),
      ])
    );
    const unique = [];
    const uniqueKeys = new Set();
    for (const item of targets) {
      const username = /^\d{5,20}$/.test(item) ? byId.get(item) : "";
      const usernameOk = /^[A-Za-z0-9_]{5,32}$/.test(String(username || ""));
      const value = usernameOk ? `@${username}` : item;
      const key = value.toLowerCase();
      if (uniqueKeys.has(key)) continue;
      uniqueKeys.add(key);
      unique.push(value);
    }
    targets.length = 0;
    targets.push(...unique);
  }
  if (!targets.length) {
    return { ok: false, status: 422, error: "У розсилки немає отримувачів" };
  }

  const mediaBase = String(
    process.env.PUSH_MEDIA_PUBLIC_BASE_URL || process.env.APP_URL || ""
  ).replace(/\/$/, "");
  const absolutePhoto = (value) => {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith("/") && mediaBase) return `${mediaBase}${raw}`;
    return raw;
  };
  const photoUrlRu = absolutePhoto(photoRu.photoUrl);
  const photoUrlPl = absolutePhoto(photoPl.photoUrl) || photoUrlRu;
  if (!photoUrlRu) {
    return {
      ok: false,
      status: 422,
      error: "Потрібне публічне фото RU (URL), file_id бота акаунти не бачать",
    };
  }

  const base = String(process.env.TEGGER_API_URL || "http://tegger-api:8000").replace(
    /\/$/,
    ""
  );
  const token = String(process.env.TEGGER_CRM_INGEST_TOKEN || "").trim();
  if (!token) {
    return { ok: false, status: 503, error: "Не заданий TEGGER_CRM_INGEST_TOKEN" };
  }

  const response = await fetch(`${base}/api/internal/mailings/from-crm`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tegger-ingest-token": token,
    },
    body: JSON.stringify({
      campaignId: id,
      captionRu: html.ru || "",
      captionPl: html.pl || "",
      // У тексті акаунтної розсилки tegger пише @elfduck_store_bot (без ?start=).
      // Tracking start=… лишається на кнопці шаблону в mailing_relay.
      buttonUrl: miniAppButtonUrlForPushButton(ruBtn || plBtn),
      buttonTextRu: String(ruBtn?.text || message.buttonText || "Открыть магазин"),
      buttonTextPl: String(plBtn?.text || "Otwórz sklep"),
      photoUrlRu,
      photoUrlPl,
      targets: targets.slice(0, 2000),
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: formatRelayError(payload, response.status),
    };
  }
  const nextSet = {
    relayViaAccounts: true,
    accountStatus: "running",
    accountError: "",
    accountRecipients: knownTargets.size + freshIds.length,
  };
  if (!String(campaign.relayMailingId || "").trim()) {
    nextSet.relayMailingId = String(payload.id || "");
    nextSet.accountSent = 0;
    nextSet.accountFailed = 0;
  }
  await BroadcastCampaign.updateOne(
    { _id: campaign._id },
    {
      $set: nextSet,
      $addToSet: { accountTargetIds: { $each: freshIds } },
    }
  );
  return {
    ok: true,
    status: 200,
    relayMailingId: payload.id || "",
    targets: targets.length,
  };
}
