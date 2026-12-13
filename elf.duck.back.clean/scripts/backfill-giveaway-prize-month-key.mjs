/**
 * Backfill giveawayMonthKey (+ giveawayPlace) on legacy giveaway_prize ledger rows
 * that were credited without the field (stripped / never written).
 *
 * Usage:
 *   node scripts/backfill-giveaway-prize-month-key.mjs [--month=2026-11] [--dry]
 */
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import User from "../models/User.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const monthArg = args.find((a) => a.startsWith("--month="));
const monthKey = String(monthArg?.split("=")[1] || "2026-11").trim();

if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI missing");
  process.exit(1);
}

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;

const winners = await db
  .collection("crm_giveaway_winners")
  .find({ monthKey })
  .sort({ place: 1 })
  .toArray();

console.log(`month=${monthKey} winners=${winners.length} dry=${dry}`);

let patched = 0;
let skipped = 0;
let missing = 0;

for (const w of winners) {
  const tg = String(w.telegramId || "").trim();
  const user = await User.findOne({ telegramId: tg });
  if (!user) {
    missing += 1;
    console.log(`MISS_USER place=${w.place} tg=${tg}`);
    continue;
  }

  user.cashbackLedger = Array.isArray(user.cashbackLedger)
    ? user.cashbackLedger
    : [];

  const wantAmt = Number(w.amountZl || 0);
  const candidates = user.cashbackLedger.filter((entry) => {
    if (String(entry?.source || "") !== "giveaway_prize") return false;
    const key = String(entry?.giveawayMonthKey || "").trim();
    if (key === monthKey) return false; // already tagged
    if (key) return false; // other month
    return Math.abs(Number(entry?.amountZl || 0) - wantAmt) < 0.02;
  });

  if (!candidates.length) {
    const already = user.cashbackLedger.some(
      (entry) =>
        String(entry?.source || "") === "giveaway_prize" &&
        String(entry?.giveawayMonthKey || "").trim() === monthKey
    );
    if (already) {
      skipped += 1;
      continue;
    }
    missing += 1;
    console.log(`NO_LEGACY_ROW place=${w.place} tg=${tg} amt=${wantAmt}`);
    continue;
  }

  const row = [...candidates].sort(
    (a, b) =>
      new Date(b?.earnedAt || 0).getTime() - new Date(a?.earnedAt || 0).getTime()
  )[0];

  row.giveawayMonthKey = monthKey;
  if (row.giveawayPlace == null && w.place != null) {
    row.giveawayPlace = Number(w.place);
  }

  console.log(
    `PATCH place=${w.place} tg=${tg} amt=${row.amountZl} rem=${row.remainingZl} → key=${monthKey}`
  );
  patched += 1;

  if (!dry) {
    user.markModified("cashbackLedger");
    await user.save();
  }
}

console.log({ patched, skipped, missing, dry });
await mongoose.disconnect();
