import mongoose from "mongoose";
import User from "../../models/User.js";

export function getGiveawayApiPublicBaseUrl() {
  const base = String(
    process.env.APP_URL ||
      process.env.API_URL ||
      process.env.GIVEAWAY_MEDIA_PUBLIC_BASE_URL ||
      process.env.PUSH_MEDIA_PUBLIC_BASE_URL ||
      ""
  ).trim();
  if (base) return base.replace(/\/$/, "");
  const port = String(process.env.PORT || "3000");
  return `http://localhost:${port}`;
}

/** Публічний URL аватара через наш API (мініап не завжди відкриває t.me/userpic напряму). */
export function publicWinnerPhotoUrl(monthKey, place, hasPhoto) {
  if (!hasPhoto) return "";
  const key = String(monthKey || "").trim();
  const rank = Number(place || 0);
  if (!key || !rank) return "";
  return `${getGiveawayApiPublicBaseUrl()}/giveaway/winner-photo/${encodeURIComponent(
    key
  )}/${encodeURIComponent(String(rank))}`;
}

export async function streamGiveawayWinnerPhoto({ monthKey, place, res }) {
  const key = String(monthKey || "").trim();
  const rank = Number(place || 0);
  if (!/^\d{4}-\d{2}$/.test(key) || !Number.isFinite(rank) || rank < 1) {
    return res.status(400).end();
  }

  const row = await mongoose.connection
    .collection("crm_giveaway_winners")
    .findOne({ monthKey: key, place: rank });
  if (!row) return res.status(404).end();

  const user = await User.findOne({ telegramId: String(row.telegramId || "") })
    .select({ photoUrl: 1 })
    .lean();
  const source = String(user?.photoUrl || "").trim();
  if (!source || !/^https:\/\/t\.me\//i.test(source)) {
    return res.status(404).end();
  }

  const upstream = await fetch(source, {
    headers: { "User-Agent": "elfduck-giveaway-winner-photo/1.0" },
  });
  if (!upstream.ok) return res.status(404).end();

  const contentType =
    upstream.headers.get("content-type") || "image/jpeg";
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "public, max-age=86400");
  const buffer = Buffer.from(await upstream.arrayBuffer());
  return res.send(buffer);
}