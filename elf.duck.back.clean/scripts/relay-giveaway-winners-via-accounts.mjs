/**
 * Дубль привітань переможцям розіграшу з Telegram-акаунтів (Tegger).
 * Usage: node scripts/relay-giveaway-winners-via-accounts.mjs [YYYY-MM]
 */
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });
dotenv.config({ path: path.join(root, "..", ".env") });

const monthKey = String(process.argv[2] || "2026-12").trim();

const { default: BroadcastCampaign } = await import("../models/BroadcastCampaign.js");
const { default: User } = await import("../models/User.js");
const {
  resolveGiveawaySettings,
  GIVEAWAY_WINNER_MESSAGE_RU,
  GIVEAWAY_WINNER_MESSAGE_PL,
} = await import("../lib/giveaway/config.js");
const { getDefaultGiveawayWinnerBannerUrl } = await import(
  "../lib/giveaway/winnerBannerMedia.js"
);
const { pushMarkdownToHtml } = await import("../lib/crm/pushMessageFormat.js");

function teggerBase() {
  return String(
    process.env.TEGGER_API_URL ||
      process.env.TEGGER_PUBLIC_URL ||
      "https://tegger.telebots.site"
  ).replace(/\/$/, "");
}

async function sendViaTegger({ targets, captionRu, captionPl, photoUrlRu, photoUrlPl }) {
  const token = String(process.env.TEGGER_CRM_INGEST_TOKEN || "").trim();
  if (!token) throw new Error("TEGGER_CRM_INGEST_TOKEN missing");
  const response = await fetch(`${teggerBase()}/api/internal/mailings/from-crm`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tegger-ingest-token": token,
    },
    body: JSON.stringify({
      captionRu,
      captionPl,
      photoUrlRu,
      photoUrlPl: photoUrlPl || photoUrlRu,
      buttonUrl: "https://t.me/elfduck_store_bot?startapp",
      buttonTextRu: "Открыть магазин",
      buttonTextPl: "Otwórz sklep",
      targets,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      String(payload?.detail || payload?.error || `Tegger ${response.status}`)
    );
  }
  return payload;
}

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;
const month = await db.collection("crm_giveaway_months").findOne({ monthKey });
if (!month) throw new Error(`Month ${monthKey} not found`);
const settings = resolveGiveawaySettings(month);
const winners = await db
  .collection("crm_giveaway_winners")
  .find({ monthKey })
  .sort({ place: 1 })
  .toArray();
if (!winners.length) throw new Error("No winners");

const photoUrlRu =
  String(settings.winnerPhotoUrlRu || settings.winnerPhotoUrl || "").trim() ||
  getDefaultGiveawayWinnerBannerUrl("ru");
const photoUrlPl =
  String(settings.winnerPhotoUrlPl || settings.winnerPhotoUrl || "").trim() ||
  getDefaultGiveawayWinnerBannerUrl("pl");

const users = await User.find({
  telegramId: { $in: winners.map((w) => String(w.telegramId)) },
})
  .select({ telegramId: 1, username: 1, language: 1 })
  .lean();
const userMap = new Map(users.map((u) => [String(u.telegramId), u]));

const jobs = [];
let ok = 0;
let failed = 0;

for (const row of winners) {
  const tg = String(row.telegramId || "").trim();
  const user = userMap.get(tg);
  const lang = String(user?.language || "ru").toLowerCase() === "pl" ? "pl" : "ru";
  const templateRu = settings.winnerMessageRu || GIVEAWAY_WINNER_MESSAGE_RU;
  const templatePl = settings.winnerMessagePl || GIVEAWAY_WINNER_MESSAGE_PL;
  const amount = String(row.amountZl ?? "");
  const captionRu = pushMarkdownToHtml(templateRu.replaceAll("{amount}", amount));
  const captionPl = pushMarkdownToHtml(templatePl.replaceAll("{amount}", amount));

  const username = String(user?.username || "")
    .trim()
    .replace(/^@/, "");
  const usernameOk = /^[A-Za-z0-9_]{5,32}$/.test(username);
  const targets = usernameOk ? [`@${username}`] : [tg];

  try {
    const payload = await sendViaTegger({
      targets,
      captionRu,
      captionPl,
      photoUrlRu,
      photoUrlPl,
    });
    jobs.push({ place: row.place, telegramId: tg, jobId: payload.id, ok: true });
    ok += 1;
    console.log(`OK place ${row.place} tg=${tg} job=${payload.id}`);
  } catch (error) {
    jobs.push({
      place: row.place,
      telegramId: tg,
      ok: false,
      error: String(error?.message || error),
    });
    failed += 1;
    console.error(`FAIL place ${row.place} tg=${tg}`, error?.message || error);
  }
}

const campaign = await BroadcastCampaign.findOne({
  source: "giveaway",
  name: `Розыгрыш · ${monthKey}`,
}).sort({ createdAt: -1 });

if (campaign) {
  const accountJobs = { ...(campaign.accountJobs || {}) };
  for (const job of jobs) {
    if (job.jobId) {
      accountJobs[job.jobId] = {
        sent: 0,
        failed: job.ok ? 0 : 1,
        recipients: 1,
        status: job.ok ? "running" : "failed",
      };
    }
  }
  await BroadcastCampaign.updateOne(
    { _id: campaign._id },
    {
      $set: {
        relayViaAccounts: true,
        accountStatus: ok > 0 ? "running" : "failed",
        accountError: failed ? `Дубль з акаунтів: ${failed} помилок старту` : "",
        accountRecipients: winners.length,
        accountSent: 0,
        accountFailed: failed,
        accountJobs,
        "message.textRu": settings.winnerMessageRu || GIVEAWAY_WINNER_MESSAGE_RU,
        "message.textPl": settings.winnerMessagePl || GIVEAWAY_WINNER_MESSAGE_PL,
        "message.photoUrlRu": photoUrlRu,
        "message.photoUrlPl": photoUrlPl,
      },
      $addToSet: {
        accountTargetIds: { $each: winners.map((w) => String(w.telegramId)) },
      },
    }
  );
  console.log("Updated campaign", String(campaign._id));
}

console.log(JSON.stringify({ monthKey, ok, failed, total: winners.length }, null, 2));
await mongoose.disconnect();