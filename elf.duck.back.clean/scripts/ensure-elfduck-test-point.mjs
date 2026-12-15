/**
 * Upsert sandbox pickup «elfduck test» (only user 7119952932; chat -1006088184051).
 *
 *   node scripts/ensure-elfduck-test-point.mjs
 */
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { ensureElfduckTestPickupPoint } from "../lib/pickup/testPoint.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI missing");
  process.exit(1);
}

await mongoose.connect(uri);
const point = await ensureElfduckTestPickupPoint();
const { ensureElfduckTestPointUnlimitedStock } = await import(
  "../lib/pickup/testPoint.js"
);
const stock = await ensureElfduckTestPointUnlimitedStock(point._id);
console.log(
  JSON.stringify(
    {
      ok: true,
      id: String(point?._id || ""),
      key: point?.key,
      title: point?.title,
      notificationChatId: point?.notificationChatId,
      statsChatId: point?.statsChatId,
      isTestPoint: point?.isTestPoint,
      visibleToTelegramIds: point?.visibleToTelegramIds,
      stock,
    },
    null,
    2
  )
);
await mongoose.disconnect();
