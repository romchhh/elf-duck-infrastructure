import { bindApiGlobals } from "./bindApiGlobals.js";
import { subscribeFlavorRestockAlert } from "../../lib/flavorRestockAlerts.js";

export function registerRoutes(app) {
  bindApiGlobals();

  app.post("/restock-alerts/subscribe", async (req, res) => {
    try {
      const telegramId = requireTrustedTelegramId(req, res);
      if (!telegramId) return;

      const result = await subscribeFlavorRestockAlert({
        telegramId,
        productKey: req.body?.productKey,
        flavorKey: req.body?.flavorKey,
        pickupPointId: req.body?.pickupPointId,
        productTitle: req.body?.productTitle,
        flavorLabel: req.body?.flavorLabel,
        language: req.body?.language,
      });

      if (!result.ok) {
        return res.status(400).json({ ok: false, error: result.reason || "BAD_REQUEST" });
      }

      return res.json({ ok: true, subscribed: true });
    } catch (error) {
      console.error("POST /restock-alerts/subscribe error:", error);
      return res.status(500).json({ ok: false, error: "Server error" });
    }
  });
}