import Cart from "../../models/Cart.js";

const LOCK_MS = 60_000;

export async function acquireCartOrderConfirmLock(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return { ok: false, reason: "NO_TELEGRAM_ID" };

  const now = new Date();
  const lockUntil = new Date(Date.now() + LOCK_MS);

  const updated = await Cart.findOneAndUpdate(
    {
      telegramId: id,
      $or: [
        { orderConfirmLockAt: { $exists: false } },
        { orderConfirmLockAt: null },
        { orderConfirmLockAt: { $lte: now } },
      ],
    },
    { $set: { orderConfirmLockAt: lockUntil } },
    { new: true, projection: { telegramId: 1 } }
  ).lean();

  if (updated) return { ok: true };
  return { ok: false, reason: "LOCK_HELD" };
}

export async function releaseCartOrderConfirmLock(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return;
  await Cart.updateOne({ telegramId: id }, { $set: { orderConfirmLockAt: null } });
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}