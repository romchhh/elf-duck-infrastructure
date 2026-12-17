import Order from "../../models/Order.js";
import {
  getClientStaffRatingSummary,
  verifyStaffClientReviewsAccess,
  resolveStaffReviewOrderTarget,
  saveClientStaffRating,
} from "../../lib/crm/clientStaffRating.js";
import {
  loadClientStaffCard,
  listClientsWithStaffReviews,
  lookupClientsForStaffCheck,
  mintStaffClientCardAccess,
} from "../../lib/crm/clientStaffCard.js";

function filterStaffRatings(ratings, { point = "", reviewQ = "" } = {}) {
  const pointKey = String(point || "").trim().toLowerCase();
  const q = String(reviewQ || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "");

  return (ratings || []).filter((row) => {
    if (pointKey) {
      const hay = `${row.point || ""} ${row.pickupPointTitle || ""} ${
        row.pickupPointKey || ""
      }`
        .trim()
        .toLowerCase();
      if (!hay.includes(pointKey)) return false;
    }
    if (!q) return true;
    const blob = [
      row.comment,
      row.orderNo,
      row.manager,
      row.managerUsername,
      row.managerDisplayName,
      row.point,
      row.rating === "good" ? "хороший good" : "плохой bad",
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return blob.includes(q);
  });
}

async function loadClientReviewsPayload(
  tid,
  oid = null,
  { point = "", reviewQ = "" } = {}
) {
  const [card, orderTarget] = await Promise.all([
    loadClientStaffCard(tid),
    oid ? resolveStaffReviewOrderTarget(tid, oid) : Promise.resolve(null),
  ]);

  if (!card?.ok) {
    return {
      ok: false,
      error: card?.error || "CUSTOMER_NOT_FOUND",
      status: card?.status || "not_found",
      message: card?.message || "",
    };
  }

  const allRatings = card.staffRatings || [];
  const ratings = filterStaffRatings(allRatings, { point, reviewQ });

  const summary =
    card.stats?.staffRatingTotal != null
      ? {
          total: Number(card.stats.staffRatingTotal || 0),
          good: Number(card.stats.staffRatingGood || 0),
          bad: Number(card.stats.staffRatingBad || 0),
          score: card.stats.staffRatingScore,
        }
      : await getClientStaffRatingSummary(tid);

  return {
    ok: true,
    client: card.client,
    summary,
    profile: {
      status: card.status,
      message: card.message,
      stats: card.stats,
      points: card.points,
      pointOptions: card.pointOptions,
      orders: card.orders,
    },
    filters: {
      point: String(point || ""),
      reviewQ: String(reviewQ || ""),
      matched: ratings.length,
      total: allRatings.length,
    },
    orderTarget: orderTarget || null,
    ratings,
  };
}

function requireSignedStaffAccess(req, res) {
  const access = verifyStaffClientReviewsAccess({
    tid: req.query?.tid || req.body?.tid,
    exp: req.query?.exp || req.body?.exp,
    sig: req.query?.sig || req.body?.sig,
    oid: req.query?.oid || req.body?.oid,
  });
  if (!access.ok) {
    res.status(403).json({
      ok: false,
      error: access.error || "FORBIDDEN",
    });
    return null;
  }
  return access;
}

export function registerRoutes(app) {
  /**
   * Public (signed) staff review history + client card for managers.
   * GET /staff/client-reviews?tid=&exp=&sig=&oid=&point=&reviewQ=
   */
  app.get("/staff/client-reviews", async (req, res) => {
    try {
      const access = requireSignedStaffAccess(req, res);
      if (!access) return;

      const payload = await loadClientReviewsPayload(
        access.tid,
        access.oid || null,
        {
          point: req.query?.point,
          reviewQ: req.query?.reviewQ || req.query?.q,
        }
      );
      if (!payload.ok) {
        return res.status(404).json(payload);
      }
      return res.json(payload);
    } catch (e) {
      console.error("GET /staff/client-reviews error:", e);
      res.status(500).json({ ok: false, error: "Server error" });
    }
  });

  /**
   * Directory of clients that already have staff reviews.
   * GET /staff/client-reviews/directory?tid=&exp=&sig=&q=&point=&rating=&sort=
   */
  app.get("/staff/client-reviews/directory", async (req, res) => {
    try {
      const access = requireSignedStaffAccess(req, res);
      if (!access) return;

      const result = await listClientsWithStaffReviews({
        q: req.query?.q || req.query?.search,
        point: req.query?.point,
        rating: req.query?.rating,
        sort: req.query?.sort,
        limit: req.query?.limit,
      });
      return res.json(result);
    } catch (e) {
      console.error("GET /staff/client-reviews/directory error:", e);
      res.status(500).json({ ok: false, error: "Server error" });
    }
  });

  /**
   * Search clients (referral check) within a valid signed staff session.
   * GET /staff/client-reviews/lookup?q=&tid=&exp=&sig=
   */
  app.get("/staff/client-reviews/lookup", async (req, res) => {
    try {
      const access = requireSignedStaffAccess(req, res);
      if (!access) return;

      const result = await lookupClientsForStaffCheck(
        req.query?.q || req.query?.search
      );
      return res.json(result);
    } catch (e) {
      console.error("GET /staff/client-reviews/lookup error:", e);
      res.status(500).json({ ok: false, error: "Server error" });
    }
  });

  /**
   * Mint signed access to open another client's card from search results.
   * GET /staff/client-reviews/open?targetTid=&tid=&exp=&sig=
   */
  app.get("/staff/client-reviews/open", async (req, res) => {
    try {
      const access = requireSignedStaffAccess(req, res);
      if (!access) return;

      const targetTid = String(req.query?.targetTid || "").trim();
      if (!/^\d{5,15}$/.test(targetTid)) {
        return res.status(400).json({
          ok: false,
          error: "INVALID_TARGET",
          message: "Укажите корректный Telegram ID клиента.",
        });
      }

      const parts = mintStaffClientCardAccess(targetTid);
      if (!parts) {
        return res.status(400).json({ ok: false, error: "MINT_FAILED" });
      }

      const q = new URLSearchParams(parts);
      return res.json({
        ok: true,
        access: parts,
        path: `/staff-client-reviews?${q.toString()}`,
      });
    } catch (e) {
      console.error("GET /staff/client-reviews/open error:", e);
      res.status(500).json({ ok: false, error: "Server error" });
    }
  });

  /**
   * Leave staff rating from Mini App (good/bad + comment).
   * POST /staff/client-reviews
   */
  app.post("/staff/client-reviews", async (req, res) => {
    try {
      const managerTelegramId = requireTrustedTelegramId(req, res);
      if (!managerTelegramId) return;

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const access = verifyStaffClientReviewsAccess({
        tid: body.tid,
        exp: body.exp,
        sig: body.sig,
        oid: body.oid,
      });
      if (!access.ok) {
        return res.status(403).json({
          ok: false,
          error: access.error || "FORBIDDEN",
        });
      }
      if (!access.oid) {
        return res.status(400).json({
          ok: false,
          error: "ORDER_REQUIRED",
        });
      }

      const order = await Order.findById(access.oid);
      if (!order) {
        return res.status(404).json({ ok: false, error: "ORDER_NOT_FOUND" });
      }
      if (String(order.userTelegramId || "").trim() !== access.tid) {
        return res.status(403).json({ ok: false, error: "ORDER_MISMATCH" });
      }

      const initUser = req.telegramInitData?.user || req.telegramUser || null;

      try {
        await saveClientStaffRating({
          order,
          rating: body.rating,
          comment: body.comment,
          manager: {
            telegramId: managerTelegramId,
            username: initUser?.username || body.managerUsername || "",
            firstName:
              initUser?.first_name ||
              initUser?.firstName ||
              body.managerFirstName ||
              "",
            lastName:
              initUser?.last_name ||
              initUser?.lastName ||
              body.managerLastName ||
              "",
          },
        });
      } catch (err) {
        const code = String(err?.message || "");
        if (code === "STAFF_RATING_ALREADY_EXISTS") {
          return res.status(409).json({ ok: false, error: code });
        }
        if (code === "STAFF_RATING_COMMENT_REQUIRED") {
          return res.status(400).json({ ok: false, error: code });
        }
        if (code === "STAFF_RATING_INVALID") {
          return res.status(400).json({ ok: false, error: code });
        }
        throw err;
      }

      try {
        const { refreshManagerOrderMessage } = await import(
          "../../lib/server/helpers/chunk11.js"
        );
        const fresh = await Order.findById(order._id);
        if (fresh) await refreshManagerOrderMessage(fresh);
      } catch (refreshErr) {
        console.warn(
          "[staff rating] refresh after web submit failed:",
          refreshErr?.message || refreshErr
        );
      }

      const payload = await loadClientReviewsPayload(access.tid, access.oid);
      return res.json({
        ...payload,
        saved: true,
      });
    } catch (e) {
      console.error("POST /staff/client-reviews error:", e);
      res.status(500).json({ ok: false, error: "Server error" });
    }
  });
}
