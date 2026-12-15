/** Нормалізація / збереження останніх даних кур’єра (Варшава) для повторних замовлень. */

export function normalizeSavedCourierData(raw) {
  const d = raw && typeof raw === "object" ? raw : {};
  const address = String(d.address || d.courierAddress || "").trim() || null;
  const phone = String(d.phone || d.courierContactPhone || "").trim() || null;
  const comment = String(d.comment || "").trim().slice(0, 500) || null;
  const district = String(d.district || d.courierDistrict || "").trim() || null;

  if (!address && !phone) return null;

  return {
    address,
    phone,
    comment,
    district,
  };
}

export function hasUsableSavedCourierData(raw) {
  const d = normalizeSavedCourierData(raw);
  return Boolean(d?.address);
}

/**
 * User.savedCourierData → або останнє courier-замовлення.
 */
export async function resolveSavedCourierData({ User, Order, telegramId }) {
  const tid = String(telegramId || "").trim();
  if (!tid) return null;

  const user = await User.findOne({ telegramId: tid })
    .select({ savedCourierData: 1 })
    .lean();

  const fromUser = normalizeSavedCourierData(user?.savedCourierData);
  if (hasUsableSavedCourierData(fromUser)) {
    return fromUser;
  }

  const lastOrder = await Order.findOne({
    userTelegramId: tid,
    deliveryType: "delivery",
    deliveryMethod: "courier",
    courierAddress: { $type: "string", $ne: "" },
  })
    .sort({ createdAt: -1 })
    .select({
      courierAddress: 1,
      courierContactPhone: 1,
      comment: 1,
      courierDistrict: 1,
    })
    .lean();

  if (!lastOrder) return null;

  return normalizeSavedCourierData({
    address: lastOrder.courierAddress,
    phone: lastOrder.courierContactPhone,
    comment: lastOrder.comment,
    district: lastOrder.courierDistrict,
  });
}

export async function persistSavedCourierData({ User, telegramId, data }) {
  const tid = String(telegramId || "").trim();
  const normalized = normalizeSavedCourierData(data);
  if (!tid || !hasUsableSavedCourierData(normalized)) {
    return { ok: false, reason: "EMPTY" };
  }

  await User.updateOne(
    { telegramId: tid },
    {
      $set: {
        savedCourierData: {
          ...normalized,
          updatedAt: new Date(),
        },
      },
    },
    { upsert: false }
  );

  return { ok: true };
}
