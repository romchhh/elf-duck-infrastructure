import User from "../../models/User.js";
import {
  getClientStaffRatingSummary,
  listClientStaffRatings,
  verifyStaffClientReviewsAccess,
} from "../../lib/crm/clientStaffRating.js";

export function registerRoutes(app) {
  /**
   * Public (signed) staff review history for managers.
   * GET /staff/client-reviews?tid=&exp=&sig=
   */
  app.get("/staff/client-reviews", async (req, res) => {
    try {
      const access = verifyStaffClientReviewsAccess({
        tid: req.query?.tid,
        exp: req.query?.exp,
        sig: req.query?.sig,
      });
      if (!access.ok) {
        return res.status(403).json({
          ok: false,
          error: access.error || "FORBIDDEN",
        });
      }

      const tid = access.tid;
      const [summary, ratings, user] = await Promise.all([
        getClientStaffRatingSummary(tid),
        listClientStaffRatings(tid, 80),
        User.findOne(
          { telegramId: tid },
          { telegramId: 1, username: 1, firstName: 1, lastName: 1 }
        ).lean(),
      ]);

      const clientLabel =
        (user?.username ? `@${String(user.username).trim()}` : "") ||
        [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
        `ID ${tid}`;

      res.json({
        ok: true,
        client: {
          telegramId: tid,
          label: clientLabel,
          username: user?.username || "",
          firstName: user?.firstName || "",
          lastName: user?.lastName || "",
        },
        summary,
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
      });
    } catch (e) {
      console.error("GET /staff/client-reviews error:", e);
      res.status(500).json({ ok: false, error: "Server error" });
    }
  });
}
