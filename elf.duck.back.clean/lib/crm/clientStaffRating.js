import crypto from "crypto";
import ClientStaffRating from "../../models/ClientStaffRating.js";
import Order from "../../models/Order.js";
import { getPrimaryShopBotUsername } from "../telegram/shopBotPrimary.js";

function esc(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function staffReviewsSigningSecret() {
  return String(
    process.env.STAFF_REVIEWS_URL_SECRET ||
      process.env.ADMIN_API_TOKEN ||
      process.env.BOT_TOKEN ||
      "elfduck-staff-reviews"
  ).trim();
}

function signStaffReviewsPayload(tid, exp, oid = "") {
  const safeOid = String(oid || "").trim();
  const payload = safeOid ? `${tid}.${exp}.${safeOid}` : `${tid}.${exp}`;
  return crypto
    .createHmac("sha256", staffReviewsSigningSecret())
    .update(payload)
    .digest("hex")
    .slice(0, 32);
}

export function buildStaffClientReviewsAccessParts(userTelegramId, { orderId } = {}) {
  const tid = String(userTelegramId || "").trim();
  if (!tid) return null;
  const oid = String(orderId || "").trim();
  const exp = String(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const sig = signStaffReviewsPayload(tid, exp, oid);
  return oid ? { tid, exp, sig, oid } : { tid, exp, sig };
}

/** Signed in-app path for manager review history page. */
export function buildStaffClientReviewsPageUrl(userTelegramId, opts = {}) {
  const parts = buildStaffClientReviewsAccessParts(userTelegramId, opts);
  if (!parts) return "";
  const base = String(
    process.env.WEBAPP_URL || process.env.APP_URL || ""
  )
    .trim()
    .replace(/\/+$/, "");
  if (!base) return "";
  const q = new URLSearchParams(parts);
  return `${base}/staff-client-reviews?${q.toString()}`;
}

/**
 * startapp payload → opens Mini App on /staff-client-reviews.
 * Telegram дозволяє лише A–Z a–z 0–9 _ - (без крапок).
 * Optional orderId: scr_tid_exp_sig_oid
 */
export function buildStaffClientReviewsStartParam(userTelegramId, opts = {}) {
  const parts = buildStaffClientReviewsAccessParts(userTelegramId, opts);
  if (!parts) return "";
  if (parts.oid) {
    return `scr_${parts.tid}_${parts.exp}_${parts.sig}_${parts.oid}`;
  }
  return `scr_${parts.tid}_${parts.exp}_${parts.sig}`;
}

/**
 * t.me deep link that launches the shop Mini App (works from groups).
 * Prefer this over raw WEBAPP_URL — that opens the browser + shop OG banner.
 */
export function buildStaffClientReviewsMiniAppOpenUrl(userTelegramId, opts = {}) {
  const startParam = buildStaffClientReviewsStartParam(userTelegramId, opts);
  if (!startParam) return "";
  const username = String(getPrimaryShopBotUsername() || "")
    .replace(/^@/, "")
    .trim();
  if (!username) return "";
  return `https://t.me/${username}?startapp=${encodeURIComponent(startParam)}`;
}

/** Inline button: open reviews history inside Mini App. */
export function buildStaffClientReviewsOpenButton(userTelegramId, total) {
  const count = Number(total || 0);
  const url = buildStaffClientReviewsMiniAppOpenUrl(userTelegramId);
  if (!url || count <= 0) return null;
  return {
    text: `Отзывы (${count})`,
    url,
  };
}

/**
 * One order-card button: leave review + history in Mini App.
 */
export function buildStaffClientLeaveReviewButton(order, summary = null) {
  const tid = String(order?.userTelegramId || "").trim();
  const oid = String(order?._id || "").trim();
  if (!tid || !oid) return null;
  const url = buildStaffClientReviewsMiniAppOpenUrl(tid, { orderId: oid });
  if (!url) return null;
  const needs = orderNeedsStaffRating(order);
  const total = Number(summary?.total || 0);
  if (needs) {
    return { text: "Оставить отзыв", url };
  }
  if (total > 0) {
    return { text: `Отзывы (${total})`, url };
  }
  return { text: "Отзывы", url };
}

export function verifyStaffClientReviewsAccess({ tid, exp, sig, oid } = {}) {
  const safeTid = String(tid || "").trim();
  const safeExp = String(exp || "").trim();
  const safeSig = String(sig || "").trim().toLowerCase();
  const safeOid = String(oid || "").trim();
  if (!safeTid || !safeExp || !safeSig) {
    return { ok: false, error: "MISSING_PARAMS" };
  }
  const expMs = Number(safeExp);
  if (!Number.isFinite(expMs) || expMs < Date.now()) {
    return { ok: false, error: "EXPIRED" };
  }
  const expected = signStaffReviewsPayload(
    safeTid,
    safeExp,
    safeOid
  ).toLowerCase();
  const a = Buffer.from(expected);
  const b = Buffer.from(safeSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "BAD_SIGNATURE" };
  }
  return { ok: true, tid: safeTid, oid: safeOid || null };
}

function formatRuDate(date) {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      timeZone: "Europe/Warsaw",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date instanceof Date ? date : new Date(date));
  } catch {
    return String(date || "");
  }
}

/**
 * Рейтинг = 5 × good / total. Без оценок — null.
 */
export function computeClientStaffScore(goodCount, totalCount) {
  const total = Math.max(0, Number(totalCount) || 0);
  const good = Math.max(0, Number(goodCount) || 0);
  if (total <= 0) return null;
  return Number(((5 * good) / total).toFixed(1));
}

export async function getClientStaffRatingSummary(userTelegramId) {
  const tid = String(userTelegramId || "").trim();
  if (!tid) {
    return { total: 0, good: 0, bad: 0, score: null };
  }

  const rows = await ClientStaffRating.aggregate([
    { $match: { userTelegramId: tid } },
    {
      $group: {
        _id: "$rating",
        count: { $sum: 1 },
      },
    },
  ]);

  let good = 0;
  let bad = 0;
  for (const row of rows) {
    if (row._id === "good") good = Number(row.count || 0);
    if (row._id === "bad") bad = Number(row.count || 0);
  }
  const total = good + bad;
  return {
    total,
    good,
    bad,
    score: computeClientStaffScore(good, total),
  };
}

export async function listClientStaffRatings(userTelegramId, limit = 40) {
  const tid = String(userTelegramId || "").trim();
  if (!tid) return [];
  return ClientStaffRating.find({ userTelegramId: tid })
    .sort({ createdAt: -1 })
    .limit(Math.max(1, Math.min(100, Number(limit) || 40)))
    .lean();
}

/**
 * Компактный суффикс рейтинга рядом с клиентом (#15.5).
 * Пример: ` ⭐ 4.0/5`
 */
export function formatClientStaffRatingBesideClient(summary) {
  const total = Number(summary?.total || 0);
  if (total <= 0 || summary?.score == null) return "";
  const score = Number(summary.score).toFixed(1);
  return ` ⭐ ${score}/5`;
}

/**
 * @deprecated rating is shown beside client; kept for older call sites.
 */
export function formatClientStaffRatingQuoteHtml(summary, escapeHtmlFn = esc) {
  const e = escapeHtmlFn || esc;
  const total = Number(summary?.total || 0);
  if (total <= 0 || summary?.score == null) {
    return `⭐ <b>Рейтинг пока отсутствует</b>`;
  }
  const score = Number(summary.score).toFixed(1);
  return `⭐ <b>Рейтинг клиента:</b> ${e(score)}/5 · отзывов: ${total}`;
}

export function formatClientStaffRatingHistoryHtml(
  ratings,
  summary,
  escapeHtmlFn = esc
) {
  const e = escapeHtmlFn || esc;
  const lines = [];
  const total = Number(summary?.total || 0);
  const good = Number(summary?.good || 0);
  const bad = Number(summary?.bad || 0);
  const score =
    summary?.score == null ? null : Number(summary.score).toFixed(1);

  lines.push(`⭐ <b>История отзывов</b>`);
  if (score == null || total <= 0) {
    lines.push(`Рейтинг пока отсутствует`);
    return lines.join("\n");
  }

  lines.push(`Итого: ${score}/5 · всего ${total} · 👍 ${good} · 👎 ${bad}`);
  lines.push(``);

  for (const row of ratings || []) {
    const isGood = String(row.rating || "") === "good";
    const mark = isGood ? "👍 Хороший" : "👎 Плохой";
    const when = formatRuDate(row.createdAt);
    const point = String(row.pickupPointTitle || row.pickupPointKey || "").trim();
    const manager =
      String(row.managerUsername || "").trim() ||
      String(row.managerDisplayName || "").trim() ||
      String(row.managerTelegramId || "").trim();
    const orderNo = String(row.orderNo || "").trim();

    lines.push(`• ${mark} · ${e(when)}`);
    if (orderNo) lines.push(`  Заказ: #${e(orderNo)}`);
    if (point) lines.push(`  Точка: ${e(point)}`);
    if (manager) lines.push(`  Менеджер: ${e(manager)}`);
    if (!isGood && String(row.comment || "").trim()) {
      lines.push(`  Комментарий: ${e(String(row.comment).trim())}`);
    }
    lines.push(``);
  }

  return lines.filter(Boolean).join("\n");
}

export function orderNeedsStaffRating(order) {
  const status = String(order?.status || "").trim().toLowerCase();
  if (status !== "completed") return false;
  const ratingStatus = String(order?.staffRatingStatus || "")
    .trim()
    .toLowerCase();
  return ratingStatus !== "done";
}

export function isStaffRatingAdmin(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return false;
  const pools = [
    process.env.SUPER_ADMIN_IDS,
    process.env.ADMIN_IDS,
    process.env.ADMIN_TELEGRAM_ID,
  ];
  for (const pool of pools) {
    for (const part of String(pool || "").split(",")) {
      if (String(part).trim() === id) return true;
    }
  }
  return false;
}

export async function saveClientStaffRating({
  order,
  rating,
  comment = "",
  manager,
  corrected = false,
}) {
  const orderId = order?._id;
  const userTelegramId = String(order?.userTelegramId || "").trim();
  if (!orderId || !userTelegramId) {
    throw new Error("STAFF_RATING_MISSING_ORDER_OR_USER");
  }

  const kind = String(rating || "").trim().toLowerCase();
  if (kind !== "good" && kind !== "bad") {
    throw new Error("STAFF_RATING_INVALID");
  }

  const safeComment = String(comment || "").trim().slice(0, 1000);
  if (kind === "bad" && !safeComment) {
    throw new Error("STAFF_RATING_COMMENT_REQUIRED");
  }

  const existing = await ClientStaffRating.findOne({ orderId });
  if (existing && !corrected) {
    throw new Error("STAFF_RATING_ALREADY_EXISTS");
  }

  const managerTelegramId = String(manager?.telegramId || "").trim();
  const managerUsername = String(manager?.username || "")
    .trim()
    .replace(/^@/, "");
  const managerDisplayName = [
    String(manager?.firstName || "").trim(),
    String(manager?.lastName || "").trim(),
  ]
    .filter(Boolean)
    .join(" ")
    .trim();

  const payload = {
    userTelegramId,
    orderId,
    orderNo: String(order?.orderNo || ""),
    rating: kind,
    comment: safeComment,
    managerTelegramId,
    managerUsername,
    managerDisplayName,
    pickupPointId: order?.pickupPointId || null,
    pickupPointKey: String(order?.pickupPointKey || "").trim(),
    pickupPointTitle: String(
      order?.pickupPointTitle || order?.pickupPoint?.title || ""
    ).trim(),
    deliveryType: String(order?.deliveryType || "").trim(),
    deliveryMethod: String(order?.deliveryMethod || "").trim(),
  };

  let doc;
  if (existing && corrected) {
    existing.rating = kind;
    existing.comment = safeComment;
    existing.managerTelegramId = managerTelegramId;
    existing.managerUsername = managerUsername;
    existing.managerDisplayName = managerDisplayName;
    existing.correctedAt = new Date();
    existing.correctedByTelegramId = managerTelegramId;
    doc = await existing.save();
  } else {
    doc = await ClientStaffRating.create(payload);
  }

  await Order.updateOne(
    { _id: orderId },
    {
      $set: {
        staffRatingStatus: "done",
        staffRatedAt: new Date(),
        staffRating: kind,
      },
    }
  );

  return doc;
}

export async function resetClientStaffRatingForCorrection({
  order,
  adminTelegramId,
}) {
  const orderId = order?._id;
  if (!orderId) throw new Error("STAFF_RATING_MISSING_ORDER_OR_USER");
  if (!isStaffRatingAdmin(adminTelegramId)) {
    throw new Error("STAFF_RATING_ADMIN_ONLY");
  }

  const existing = await ClientStaffRating.findOne({ orderId });
  if (existing) {
    existing.correctedAt = new Date();
    existing.correctedByTelegramId = String(adminTelegramId || "").trim();
    await existing.save();
    await ClientStaffRating.deleteOne({ _id: existing._id });
  }

  await Order.updateOne(
    { _id: orderId },
    {
      $set: {
        staffRatingStatus: "pending",
        staffRatedAt: null,
        staffRating: "",
      },
    }
  );
}

export async function markOrderAwaitingStaffRating(orderId) {
  if (!orderId) return;
  await Order.updateOne(
    {
      _id: orderId,
      $or: [
        { staffRatingStatus: { $exists: false } },
        { staffRatingStatus: null },
        { staffRatingStatus: "" },
        { staffRatingStatus: "pending" },
      ],
    },
    { $set: { staffRatingStatus: "pending" } }
  );
}

/**
 * Inline button to open review history in Mini App (t.me?startapp=…).
 */
export function buildClientStaffRatingViewButton(userTelegramId, total) {
  return buildStaffClientReviewsOpenButton(userTelegramId, total);
}

export async function resolveStaffReviewOrderTarget(userTelegramId, orderId) {
  const tid = String(userTelegramId || "").trim();
  const oid = String(orderId || "").trim();
  if (!tid || !oid) return null;

  const order = await Order.findById(oid)
    .select({
      _id: 1,
      orderNo: 1,
      userTelegramId: 1,
      status: 1,
      staffRatingStatus: 1,
      staffRating: 1,
      staffRatedAt: 1,
      pickupPointId: 1,
      pickupPointKey: 1,
      pickupPointTitle: 1,
      deliveryType: 1,
      deliveryMethod: 1,
    })
    .lean();

  if (!order) return null;
  if (String(order.userTelegramId || "").trim() !== tid) return null;

  const canRate = orderNeedsStaffRating(order);
  return {
    orderId: String(order._id),
    orderNo: String(order.orderNo || ""),
    status: String(order.status || ""),
    staffRatingStatus: String(order.staffRatingStatus || ""),
    staffRating: String(order.staffRating || ""),
    canRate,
    alreadyRated: !canRate && String(order.staffRatingStatus || "") === "done",
  };
}
