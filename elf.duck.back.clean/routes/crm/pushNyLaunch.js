import express from "express";
import {
  BROADCAST_TEMPLATES_COLLECTION,
  requireCrmPushAdmin,
  mongoose,
} from "./deps.js";
import {
  NY_111_TEMPLATE_SLUG,
  buildNyLaunchMessage,
  buildNyLaunchPushBody,
  ensureNyPushTemplates,
} from "../../lib/crm/nyPushMailings.js";
import { handleCrmPushSend } from "./pushSend.js";

const router = express.Router();

router.get("/push/ny-mailings", async (_req, res) => {
  try {
    const seeded = await ensureNyPushTemplates();
    const template = await mongoose.connection
      .collection(BROADCAST_TEMPLATES_COLLECTION)
      .findOne({ slug: NY_111_TEMPLATE_SLUG, dismissed: { $ne: true } });

    if (!template) {
      return res.status(404).json({
        ok: false,
        error: "NY_TEMPLATE_NOT_FOUND",
      });
    }

    const message = buildNyLaunchMessage(template, seeded.banners);
    return res.json({
      ok: true,
      mailing: {
        slug: NY_111_TEMPLATE_SLUG,
        templateId: String(template._id || ""),
        title: String(template.title || "Новогодние акции ELF DUCK · 1+1=3 и POD"),
        suggestedAudience: String(template.suggestedAudience || "all"),
        startapp: String(template.startapp || "ny111"),
        offerPath: String(template.offerPath || "/ny-offer/one-plus-one"),
        channels: ["bot", "accounts"],
        message,
      },
    });
  } catch (error) {
    console.error("GET /crm/push/ny-mailings error:", error);
    return res.status(500).json({
      ok: false,
      error: "NY_MAILING_LOAD_FAILED",
    });
  }
});

router.post("/push/ny-launch", requireCrmPushAdmin, async (req, res) => {
  try {
    const seeded = await ensureNyPushTemplates();
    const slug = String(req.body?.slug || NY_111_TEMPLATE_SLUG).trim();
    if (slug !== NY_111_TEMPLATE_SLUG) {
      return res.status(400).json({
        ok: false,
        error: "NY_TEMPLATE_UNKNOWN",
      });
    }

    const template = await mongoose.connection
      .collection(BROADCAST_TEMPLATES_COLLECTION)
      .findOne({ slug, dismissed: { $ne: true } });

    if (!template) {
      return res.status(404).json({
        ok: false,
        error: "NY_TEMPLATE_NOT_FOUND",
      });
    }

    const pushBody = buildNyLaunchPushBody({
      template,
      banners: seeded.banners,
      audienceBody: req.body || {},
    });
    if (!pushBody.photoUrlRu) {
      return res.status(422).json({
        ok: false,
        error: "NY_BANNER_RU_REQUIRED",
      });
    }
    if (
      !String(pushBody.textRu || "").includes("1+1=3") ||
      !String(pushBody.textRu || "").toLowerCase().includes("pod")
    ) {
      return res.status(422).json({
        ok: false,
        error: "NY_TEMPLATE_TEXT_INVALID",
      });
    }

    req.body = pushBody;

    return handleCrmPushSend(req, res);
  } catch (error) {
    console.error("POST /crm/push/ny-launch error:", error);
    return res.status(500).json({
      ok: false,
      error: "NY_MAILING_LAUNCH_FAILED",
    });
  }
});

export default router;
