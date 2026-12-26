import { bindApiGlobals } from "./bindApiGlobals.js";
import {
  ensureGiveawayIndexes,
  getGiveawayPublicState,
  getActiveGiveawayMonthKey,
  joinGiveaway,
} from "../../lib/giveaway/service.js";
import {
  getGiveawayReviewContext,
  submitGiveawayPromoReview,
} from "../../lib/support/giveawayReview.js";
import { streamGiveawayWinnerPhoto } from "../../lib/giveaway/winnerPhoto.js";

export function registerRoutes(app) {
  bindApiGlobals();

  app.get("/giveaway/winner-photo/:monthKey/:place", async (req, res) => {
    try {
      await ensureGiveawayIndexes();
      await streamGiveawayWinnerPhoto({
        monthKey: req.params?.monthKey,
        place: req.params?.place,
        res,
      });
    } catch (error) {
      console.error("GET /giveaway/winner-photo error:", error);
      if (!res.headersSent) {
        return res.status(500).end();
      }
    }
  });

  app.get("/giveaway/current", async (req, res) => {
    try {
      await ensureGiveawayIndexes();
      const telegramId = getTrustedTelegramIdFromRequest(req) || "";
      const monthKey =
        String(req.query?.monthKey || "").trim() ||
        getActiveGiveawayMonthKey();

      const state = await getGiveawayPublicState({ telegramId, monthKey });
      return res.json({ ok: true, ...state });
    } catch (error) {
      console.error("GET /giveaway/current error:", error);
      return res.status(500).json({ ok: false, error: "GIVEAWAY_LOAD_FAILED" });
    }
  });

  app.post("/giveaway/participate", async (req, res) => {
    try {
      await ensureGiveawayIndexes();
      const telegramId = requireTrustedTelegramId(req, res);
      if (!telegramId) return;

      const monthKey =
        String(req.body?.monthKey || "").trim() ||
        getActiveGiveawayMonthKey();

      const state = await joinGiveaway(monthKey, telegramId);
      return res.json({ ok: true, ...state });
    } catch (error) {
      const code = String(error?.message || "");
      if (
        code === "GIVEAWAY_CLOSED" ||
        code === "GIVEAWAY_NOT_OPEN" ||
        code === "GIVEAWAY_STAFF_EXCLUDED"
      ) {
        return res.status(400).json({ ok: false, error: code });
      }
      console.error("POST /giveaway/participate error:", error);
      return res.status(500).json({ ok: false, error: "GIVEAWAY_JOIN_FAILED" });
    }
  });

  app.get("/giveaway/review/context", async (req, res) => {
    try {
      const telegramId = requireTrustedTelegramId(req, res);
      if (!telegramId) return;

      const result = await getGiveawayReviewContext(
        telegramId,
        String(req.query?.monthKey || "").trim() || getActiveGiveawayMonthKey()
      );
      if (!result.ok) {
        const status = result.reason === "NO_TELEGRAM" ? 401 : 400;
        return res.status(status).json({ ok: false, error: result.reason });
      }
      return res.json(result);
    } catch (error) {
      console.error("GET /giveaway/review/context error:", error);
      return res
        .status(500)
        .json({ ok: false, error: "GIVEAWAY_REVIEW_CONTEXT_FAILED" });
    }
  });

  /** Відгук після участі в розіграші → CRM + група відгуків. */
  app.post("/giveaway/review", async (req, res) => {
    try {
      const telegramId = requireTrustedTelegramId(req, res);
      if (!telegramId) return;

      const result = await submitGiveawayPromoReview({
        telegramId,
        rating: req.body?.rating,
        details: req.body?.details,
        monthKey:
          String(req.body?.monthKey || "").trim() ||
          getActiveGiveawayMonthKey(),
      });

      if (!result.ok) {
        const status =
          result.reason === "ALREADY_SUBMITTED"
            ? 409
            : result.reason === "DETAILS_TOO_SHORT" ||
                result.reason === "INVALID_RATING" ||
                result.reason === "MONTH_KEY_REQUIRED"
              ? 400
              : 400;
        return res.status(status).json({ ok: false, error: result.reason });
      }

      return res.json(result);
    } catch (error) {
      console.error("POST /giveaway/review error:", error);
      return res.status(500).json({ ok: false, error: "GIVEAWAY_REVIEW_FAILED" });
    }
  });
}
