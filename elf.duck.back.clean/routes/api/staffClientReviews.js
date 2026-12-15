import User from "../../models/User.js";
import Order from "../../models/Order.js";
import {
  getClientStaffRatingSummary,
  listClientStaffRatings,
  verifyStaffClientReviewsAccess,
  resolveStaffReviewOrderTarget,
  saveClientStaffRating,
} from "../../lib/crm/clientStaffRating.js";

async function loadClientReviewsPayload(tid, oid = null) {
  const [summary, ratings, user, orderTarget] = await Promise.all([
    getClientStaffRatingSummary(tid),
    listClientStaffRatings(tid, 80),
    User.findOne(
      { telegramId: tid },
      { telegramId: 1, username: 1, firstName: 1, lastName: 1 }
    ).lean(),
    oid ? resolveStaffReviewOrderTarget(tid, oid) : Promise.resolve(null),
  ]);

  const clientLabel =
    (user?.username ? `@${String(user.username).trim()}` : "") ||
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    `ID ${tid}`;

  return {
    ok: true,
    client: {
      telegramId: tid,
      label: clientLabel,
      username: user?.username || "",
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
    },
    summary,
    orderTarget: orderTarget || null,
    ratings: (ratings || []).map((row) => ({
      id: String(row._id || ""),
      rating: String(row.rating || ""),
      comment: String(row.comment || ""),
      orderNo: String(row.orderNo || ""),
      pickupPointTitle: String(row.pickupPointTitle || ""),
      pickupPointKey: String(row.pickupPointKey || ""),
      managerUsername: String(row.managerUsername || ""),
      managerDisplayName: String(row.managerDisplayName || ""),
      managerTelegramId: String(row.managerTelegramId || ""),
      createdAt: row.createdAt || null,
    })),
  };
}

export function registerRoutes(app) {
  /**
   * Public (signed) staff review history for managers.
   * GET /staff/client-reviews?tid=&exp=&sig=&oid=
   */
  app.get("/staff/client-reviews", async (req, res) => {
    try {
      const access = verifyStaffClientReviewsAccess({
        tid: req.query?.tid,
        exp: req.query?.exp,
        sig: req.query?.sig,
        oid: req.query?.oid,
      });
      if (!access.ok) {
        return res.status(403).json({
          ok: false,
          error: access.error || "FORBIDDEN",
        });
      }

      const payload = await loadClientReviewsPayload(
        access.tid,
        access.oid || null
      );
      return res.json(payload);
    } catch (e) {
      console.error("GET /staff/client-reviews error:", e);
      res.status(500).json({ ok: false, error: "Server error" });
    }
  });

  /**
   * Leave staff rating from Mini App (good/bad + comment).
   * POST /staff/client-reviews
   * body: { tid, exp, sig, oid, rating, comment }
   * manager identity from Telegram initData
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

      const initUser =
        req.telegramInitData?.user ||
        req.telegramUser ||
        null;

      try {
        await saveClientStaffRating({
          order,
          rating: body.rating,
          comment: body.comment,
          manager: {
            telegramId: managerTelegramId,
            username:
              initUser?.username ||
              body.managerUsername ||
              "",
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
