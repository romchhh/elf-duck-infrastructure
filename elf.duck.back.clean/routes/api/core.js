import { bindApiGlobals } from "./bindApiGlobals.js";
import { normalizeAppLanguage } from "../../lib/crm/userLanguage.js";
import { isGiveawayTestAdmin } from "../../lib/telegram/testShopBot.js";

export function registerRoutes(app) {
  bindApiGlobals();

// ==== API ====

app.get("/ping", (_, res) => {
  const dbName = mongoose.connection?.db?.databaseName || null;
  const ready = mongoose.connection?.readyState === 1;
  res.json({ ok: true, mongoReady: ready, db: dbName });
});

// регистрируем юзера из mini-app
app.post("/register-user", async (req, res) => {
  try {
    const verified = verifyTelegramWebAppInitData(req.headers?.["x-telegram-init-data"]);
    const telegramId = String(verified?.telegramId || "").trim();

    if (!telegramId) {
      return res.status(401).json({ ok: false, error: "INVALID_TELEGRAM_INIT_DATA" });
    }

    const tgUser = verified?.user || {};
    const username = String(tgUser?.username || "").trim();
    const firstName = String(tgUser?.first_name || "").trim();
    const lastName = String(tgUser?.last_name || "").trim();
    const photoUrl = String(tgUser?.photo_url || "").trim();

    const { ref, pushCampaignId: pushCampaignIdRaw, language: languageRaw } =
      req.body || {};
    // Prefer body ref, fall back to signed initData start_param (more reliable than initDataUnsafe)
    const refFromBody = String(ref || "").trim();
    const refFromInit = String(verified?.startParam || "").trim();
    const normalizedRef = String(refFromBody || refFromInit || "")
      .replace(/^ref_/, "")
      .trim();
    const pushCampaignId = String(pushCampaignIdRaw || "").trim();
    // Мова з мініапу (localStorage) важливіша за Telegram language_code —
    // інакше кожен /register-user затирає PL на ru/uk з клієнта Telegram.
    const bodyLanguage = normalizeAppLanguage(languageRaw);
    const tgLanguage = normalizeAppLanguage(tgUser?.language_code);

    // Single upsert instead of findOne → create/save → findById. One round-trip
    // for the common "returning user" path.
    const setOnInsert = { telegramId };
    const set = {};
    if (username) set.username = username;
    if (firstName) set.firstName = firstName;
    if (lastName) set.lastName = lastName;
    if (photoUrl) set.photoUrl = photoUrl;
    if (bodyLanguage) set.language = bodyLanguage;
    if (verified?.botToken) {
      set.shopBotIndex = resolveShopBotIndexFromToken(verified.botToken);
      set.shopBotKnown = true;
    }

    let user = await User.findOneAndUpdate(
      { telegramId },
      { $set: set, $setOnInsert: setOnInsert },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Telegram language_code — лише якщо в User ще порожньо
    if (
      !normalizeAppLanguage(user?.language) &&
      (bodyLanguage || tgLanguage)
    ) {
      const fillLanguage = bodyLanguage || tgLanguage;
      user = await User.findOneAndUpdate(
        { telegramId },
        { $set: { language: fillLanguage } },
        { new: true }
      );
    }

    let mutated = false;
    if (!user.referral?.code) {
      await ensureUserRefCode(user);
      mutated = true;
    }
    if (normalizedRef) {
      const before = JSON.stringify(user.referral || {});
      await attachReferralIfAny(user, normalizedRef);
      if (JSON.stringify(user.referral || {}) !== before) mutated = true;
    }

    if (mutated) {
      user = await User.findById(user._id).lean();
    } else {
      user = user.toObject ? user.toObject() : user;
    }

    // Трекінг відкриття мініапу з кнопки CRM-розсилки (?pc=campaignId)
    const pushId = String(pushCampaignId || "").trim();
    const pushFilter =
      pushId && mongoose.Types.ObjectId.isValid(pushId) && pushId.length === 24
        ? { _id: new mongoose.Types.ObjectId(pushId) }
        : pushId
          ? { teggerJobId: pushId }
          : null;
    if (pushFilter) {
      BroadcastCampaign.updateOne(
        {
          ...pushFilter,
          openedTelegramIds: { $ne: telegramId },
        },
        {
          $addToSet: { openedTelegramIds: telegramId },
          $inc: { opened: 1 },
        }
      ).catch((error) => {
        console.error("push campaign open track error:", error);
      });
    }

    import("../../lib/crm/pushAutomations.js")
      .then(({ maybeScheduleLeadFollowup }) =>
        maybeScheduleLeadFollowup(telegramId)
      )
      .catch((error) => {
        console.error("lead followup schedule error:", error);
      });

    return res.json({ ok: true, user });
  } catch (e) {
    console.error("/register-user error:", e);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// мова мініапу (pl/ru) — для CRM статистики
app.post("/user/language", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);
    if (!telegramId) return;

    const language = normalizeAppLanguage(req.body?.language);
    if (!language) {
      return res.status(400).json({ ok: false, error: "INVALID_LANGUAGE" });
    }

    const user = await User.findOneAndUpdate(
      { telegramId },
      { $set: { language } },
      { new: true }
    ).lean();

    if (!user) {
      return res.status(404).json({ ok: false, error: "User not found" });
    }

    return res.json({ ok: true, language, user });
  } catch (e) {
    console.error("/user/language error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

// получить юзера
app.get("/get-user", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);

    if (!telegramId) return;

    const user = await User.findOne({ telegramId }).lean();
    if (!user) return res.status(404).json({ ok: false, error: "User not found" });

    res.json({ ok: true, user });
  } catch (e) {
    console.error("/get-user error:", e);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.get("/cart/summary", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);
    if (!telegramId) return;
    // if (!telegramId) {
    //   return res.status(400).json({ ok: false, error: "telegramId is required" });
    // }

    const cart = await Cart.findOne({ telegramId }).lean();
    const items = Array.isArray(cart?.items) ? cart.items : [];

    const totalZl = Number(
      items
        .reduce(
          (sum, item) =>
            sum + Number(item?.qty || 0) * Number(item?.unitPrice || 0),
          0
        )
        .toFixed(2)
    );

    return res.json({
      ok: true,
      totalZl,
      itemsCount: items.length,
    });
  } catch (e) {
    console.error("GET /cart/summary error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.get("/referral/status", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);
    if (!telegramId) return;
    // if (!telegramId) {
    //   return res.status(400).json({ ok: false, error: "telegramId is required" });
    // }

    const user = await User.findOne(
      { telegramId },
      {
        telegramId: 1,
        referral: 1,
        shopBotIndex: 1,
        shopBotKnown: 1,
      }
    );

    if (!user) {
      return res.status(404).json({ ok: false, error: "User not found" });
    }

    await persistShopBotIndexFromInitData(req, telegramId);

    const shopBotIndex = await resolveShopBotIndexForReferral(req, user);
    const referralStatus = attachReferralInviteToStatus(
      await buildReferralStatusForUser(user),
      shopBotIndex
    );

    return res.json({
      ok: true,
      referralStatus,
    });
  } catch (e) {
    console.error("GET /referral/status error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.post("/referral/claim", async (req, res) => {

  try {

    console.log("[REFERRAL CLAIM] NEW ROUTE HIT", {

      hasInitData: Boolean(req.headers?.["x-telegram-init-data"]),

      groupId: req.body?.groupId,

    });

    const telegramId = requireTrustedTelegramId(req, res);

    console.log("[REFERRAL CLAIM] TRUSTED TELEGRAM ID:", telegramId);

    if (!telegramId) return;

    const safeGroupId = String(req.body?.groupId || "").trim();

    if (!safeGroupId) {
      return res.status(400).json({
        ok: false,
        error: "GROUP_ID_REQUIRED",
      });
    }

    const user = await User.findOne({ telegramId });

    if (!user) {
      return res.status(404).json({ ok: false, error: "USER_NOT_FOUND" });
    }

    if (typeof splitLegacyReferralRewardGroups === "function") {
      if (splitLegacyReferralRewardGroups(user)) {
        await user.save();
      }
    }

    const referralStatus = await buildReferralStatusForUser(user);
    const groups = Array.isArray(referralStatus?.groups) ? referralStatus.groups : [];

    const selectedGroup = groups.find(
      (group) => String(group?.id || "") === safeGroupId
    );

    if (!selectedGroup) {
      return res.status(404).json({ ok: false, error: "REFERRAL_GROUP_NOT_FOUND" });
    }

    if (selectedGroup.rewardClaimed === true || selectedGroup.isClaimed === true) {
      return res.json({ ok: false, status: "ALREADY_CLAIMED" });
    }

    const memberIds = Array.isArray(selectedGroup?.members)
      ? selectedGroup.members.map((m) => String(m?.telegramId || "").trim()).filter(Boolean)
      : [];

    if (memberIds.length < 1) {
      return res.json({ ok: false, status: "NOT_ENOUGH_REFERRALS" });
    }

    const referredUsers = await User.find(
      { telegramId: { $in: memberIds } },
      { telegramId: 1, username: 1, firstName: 1, referral: 1 }
    ).lean();

    const referredById = new Map(
      referredUsers.map((row) => [String(row.telegramId || ""), row])
    );

    const paidOrderTelegramIds = await Order.distinct("userTelegramId", {
      userTelegramId: { $in: memberIds },
      status: { $nin: ["canceled", "annulled"] },
      $or: [
        { "payment.status": "paid" },
        { status: { $in: ["processing", "done", "completed", "shipped"] } },
      ],
    });

    const paidSet = new Set(
      (paidOrderTelegramIds || []).map((x) => String(x || "").trim())
    );

    const members = memberIds.map((tgId) => {
      const refUser = referredById.get(tgId);
      const completed = paidSet.has(tgId);

      return {
        telegramId: tgId,
        displayName: getReferralDisplayName(refUser || { telegramId: tgId }),
        completed,
      };
    });

    const completedMembers = members.filter((m) => m?.completed === true);
    const pendingMembers = members.filter((m) => m?.completed !== true);

    // Legacy pair groups (2 members): keep partial-progress messaging
    if (memberIds.length === 2 && completedMembers.length === 1 && pendingMembers.length === 1) {
      return res.json({
        ok: false,
        status: "ONE_COMPLETED",
        completed: completedMembers[0].displayName,
        pending: pendingMembers[0].displayName,
      });
    }

    if (completedMembers.length === 0) {
      return res.json({
        ok: false,
        status: "NONE_COMPLETED",
        users: members.map((m) => m.displayName),
      });
    }

    // Need every member in the group to have purchased (1 for new model, 2 for legacy pairs)
    if (completedMembers.length !== memberIds.length) {
      return res.json({ ok: false, status: "GROUP_NOT_READY" });
    }

    const realGroups = ensureReferralGroupsArray(user);
    const targetGroup = realGroups.find(
      (group) => String(group?._id || "") === safeGroupId
    );

    if (!targetGroup) {
      return res.status(404).json({ ok: false, error: "REFERRAL_GROUP_NOT_FOUND" });
    }

    if (targetGroup.rewardClaimed === true) {
      return res.json({ ok: false, status: "ALREADY_CLAIMED" });
    }

    targetGroup.rewardClaimed = true;
    targetGroup.rewardClaimedAt = new Date();

    user.cashbackLedger = Array.isArray(user.cashbackLedger) ? user.cashbackLedger : [];
    user.cashbackLedger.push({
      sourceOrderId: null,
      amountZl: 25,
      remainingZl: 25,
      earnedAt: new Date(),
      expiresAt: addDays(new Date(), 40),
      warnedAt: null,
      expiredAt: null,
    });

    if (typeof user.markModified === "function") {
      user.markModified("referral.rewardGroups");
      user.markModified("cashbackLedger");
    }

    recalcUserCashbackBalanceFromLedger(user);
    await user.save();

    return res.json({
      ok: true,
      status: "REWARD_GRANTED",
      amount: 25,
      groupId: safeGroupId,
      cashbackBalance: Number(user.cashbackBalance || 0),
    });
  } catch (e) {
    console.error("POST /referral/claim error:", e);
    res.status(500).json({ ok: false, error: "SERVER_ERROR" });
  }
});

const DUCK_EGG_AMOUNTS = [5, 7, 10];

function duckEggClaimAllowed(req, telegramId) {
  if (String(process.env.DUCK_EGG_ENABLED || "") === "0") return false;
  if (String(process.env.DUCK_EGG_LIVE || "") === "1") return true;

  const surface = String(req.get("x-elf-duck-egg") || "").trim();
  const referer = String(req.get("referer") || "");
  const fromTestApp =
    surface === "test" || /\/test(\/|\?|$)/.test(referer);
  if (fromTestApp) return isGiveawayTestAdmin(telegramId);

  const raw = String(req.get("origin") || referer || "").trim();
  if (!raw) return false;
  try {
    const host = new URL(raw).hostname;
    if (host === "elfduck.telebots.site" || host === "www.elfduck.telebots.site") {
      return false;
    }
  } catch {
    return false;
  }
  return false;
}

app.post("/duck-egg/claim", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);
    if (!telegramId) return;

    if (!duckEggClaimAllowed(req, telegramId)) {
      return res.status(403).json({ ok: false, error: "DUCK_EGG_DISABLED" });
    }

    const user = await User.findOne({ telegramId });
    if (!user) {
      return res.status(404).json({ ok: false, error: "USER_NOT_FOUND" });
    }

    const claimedAt = user?.duckEgg?.claimedAt;
    const previousAmount = Number(user?.duckEgg?.amountZl || 0);
    const repeat = String(process.env.DUCK_EGG_REPEAT || "") === "1";

    if (claimedAt && !repeat) {
      return res.json({
        ok: true,
        already: true,
        amountZl: previousAmount,
        cashbackBalance: Number(user.cashbackBalance || 0),
      });
    }

    const amountZl =
      DUCK_EGG_AMOUNTS[Math.floor(Math.random() * DUCK_EGG_AMOUNTS.length)];
    const now = new Date();

    user.cashbackLedger = Array.isArray(user.cashbackLedger)
      ? user.cashbackLedger
      : [];
    user.cashbackLedger.push({
      source: "duck_egg",
      amountZl,
      remainingZl: amountZl,
      earnedAt: now,
      expiresAt: addDays(now, 30),
      warnedAt: null,
      expiredAt: null,
    });
    user.duckEgg = {
      claimedAt: now,
      amountZl,
    };
    if (typeof user.markModified === "function") {
      user.markModified("cashbackLedger");
      user.markModified("duckEgg");
    }
    recalcUserCashbackBalanceFromLedger(user);
    await user.save();

    return res.json({
      ok: true,
      already: false,
      amountZl,
      cashbackBalance: Number(user.cashbackBalance || 0),
    });
  } catch (e) {
    console.error("POST /duck-egg/claim error:", e);
    return res.status(500).json({ ok: false, error: "SERVER_ERROR" });
  }
});

}
