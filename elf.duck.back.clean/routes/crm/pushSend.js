import express from "express";
import {
  BROADCAST_TEMPLATES_COLLECTION,
  requireCrmPushAdmin,
  getPeriodRange,
  normalizePushString,
  mongoose,
  BroadcastCampaign,
  buildPushAudiencePreview,
} from "./deps.js";
import {
  normalizePushButtons,
  getWebAppBaseUrl,
} from "../../lib/crm/pushMessageFormat.js";
import {
  NY_111_TEMPLATE_SLUG,
  resolveNy111MailingTexts,
} from "../../lib/crm/nyPushMailings.js";
const router = express.Router();

/** Куди йде кнопка «Тест розсилка» у CRM Push (перевизначити в .env). */
const CRM_PUSH_TEST_TELEGRAM_ID = String(
  process.env.CRM_PUSH_TEST_TELEGRAM_ID || "7119952932"
).trim();

/*
 * Реальный подсчёт
 * аудитории.
 */
router.post(
  "/push/audience-preview",

  async (
    req,
    res
  ) => {
    try {
      const range =
        getPeriodRange(
          req.body?.period ||
            "month",

          req.body?.from ||
            "",

          req.body?.to ||
            ""
        );

      const preview =
        await buildPushAudiencePreview({
          range,
        //   includeTelegramIds: true,

          audience:
            req.body
              ?.audience ||
            "all",

          statuses:
            req.body
              ?.statuses ||
            [],

          categoryKeys:
            req.body
              ?.categoryKeys ||
            [],

          locationKeys:
            req.body
              ?.locationKeys ||
            [],

          minCheck:
            req.body
              ?.minCheck ||
            0,

          minCashback:
            req.body
              ?.minCashback ||
            0,

          favProduct:
            req.body
              ?.favProduct ||
            "",

          telegram:
            req.body
              ?.telegram ||
            "",

          cashbackExpiringSoon: Boolean(
            req.body?.cashbackExpiringSoon
          ),

          languages: req.body?.languages || [],
        });

      return res.json({
        ok: true,

        period: {
          key:
            range.key,

          from:
            range.from,

          to:
            range.to,
        },

        ...preview,
      });
    } catch (error) {
      console.error(
        "POST /crm/push/audience-preview error:",
        error
      );

      if (
        String(
          error?.message ||
            ""
        ) ===
        "INVALID_CUSTOM_PERIOD"
      ) {
        return res
          .status(400)
          .json({
            ok: false,

            error:
              "INVALID_CUSTOM_PERIOD",
          });
      }

      return res
        .status(500)
        .json({
          ok: false,

          error:
            "PUSH_AUDIENCE_PREVIEW_FAILED",
        });
    }
  }
);

export async function handleCrmPushSend(req, res) {
    try {
      const body = req.body || {};
      const sendOptions = req.crmPushSendOptions || {};

        const range = getPeriodRange(
            body?.period || "month",
            body?.from || "",
            body?.to || ""
        );

      const title =
        normalizePushString(
          body?.title
        );

      let textPl =
        normalizePushString(
          body?.textPl
        );

      let textRu =
        normalizePushString(
          body?.textRu
        );

      if (String(body?.launchKind || "").trim() === NY_111_TEMPLATE_SLUG) {
        const fixed = resolveNy111MailingTexts({
          textRu,
          text: normalizePushString(body?.text),
          textPl,
        });
        textRu = fixed.textRu;
        textPl = fixed.textPl;
      }

      const text =
        String(body?.launchKind || "").trim() === NY_111_TEMPLATE_SLUG
          ? textRu || textPl
          : normalizePushString(body?.text) || textPl || textRu;

      const defaultLanguage =
        String(body?.defaultLanguage || "ru")
          .trim()
          .toLowerCase() === "pl"
          ? "pl"
          : "ru";

      const promo =
        normalizePushString(
          body?.promo
        );

      const photoUrlRu = normalizePushString(body?.photoUrlRu);
      const photoUrlPl = normalizePushString(body?.photoUrlPl);
      const photoFileIdRu = normalizePushString(body?.photoFileIdRu);
      const photoFileIdPl = normalizePushString(body?.photoFileIdPl);
      const photoUrl =
        normalizePushString(body?.photoUrl) || photoUrlRu || photoUrlPl;
      const photoFileId =
        normalizePushString(body?.photoFileId) ||
        photoFileIdRu ||
        photoFileIdPl;
        

      const buttonText =
        normalizePushString(
          body?.buttonText
        );

      const buttonUrl =
        normalizePushString(
          body?.buttonUrl
        );

      const buttonsRu = normalizePushButtons(body?.buttonsRu);
      const buttonsPl = normalizePushButtons(body?.buttonsPl);
      const buttons = normalizePushButtons(body?.buttons);

      if (!title && !text && !textPl && !textRu && !promo) {
        return res.status(400).json({
          ok: false,
          error: "MESSAGE_REQUIRED",
        });
      }

      if (
        (buttonText && !buttonUrl) ||
        (!buttonText && buttonUrl)
      ) {
        return res.status(400).json({
          ok: false,
          error:
            "BUTTON_TEXT_AND_URL_REQUIRED_TOGETHER",
        });
      }

      const hasWebAppButton =
        buttons.some((btn) => btn.kind === "web_app") ||
        String(body?.buttonKind || "").toLowerCase() === "web_app";

      if (hasWebAppButton && !getWebAppBaseUrl()) {
        return res.status(503).json({
          ok: false,
          error: "WEBAPP_URL_NOT_CONFIGURED",
        });
      }

      for (const button of buttons) {
        if (button.kind !== "url") continue;
        try {
          const parsed = new URL(button.url);
          if (!["http:", "https:", "tg:"].includes(parsed.protocol)) {
            return res.status(400).json({
              ok: false,
              error: "INVALID_BUTTON_URL_PROTOCOL",
            });
          }
        } catch {
          return res.status(400).json({
            ok: false,
            error: "INVALID_BUTTON_URL",
          });
        }
      }

      if (buttonUrl) {
        let parsedButtonUrl;

        try {
          parsedButtonUrl =
            new URL(buttonUrl);
        } catch {
          return res
            .status(400)
            .json({
              ok: false,
              error:
                "INVALID_BUTTON_URL",
            });
        }

        if (
          ![
            "http:",
            "https:",
            "tg:",
          ].includes(
            parsedButtonUrl.protocol
          )
        ) {
          return res
            .status(400)
            .json({
              ok: false,
              error:
                "INVALID_BUTTON_URL_PROTOCOL",
            });
        }
      }

      const forcedIds = Array.isArray(sendOptions.forcedTelegramIds)
        ? sendOptions.forcedTelegramIds
        : [];

      let telegramIds = [];
      let audienceResult = null;

      if (forcedIds.length) {
        telegramIds = Array.from(
          new Set(
            forcedIds
              .map((value) => String(value || "").trim())
              .filter(Boolean)
          )
        );
      } else {
        audienceResult = await buildPushAudiencePreview({
          range,

          includeTelegramIds: true,

          audience: body?.audience || "all",

          statuses: body?.statuses || [],

          categoryKeys: body?.categoryKeys || [],

          locationKeys: body?.locationKeys || [],

          minCheck: body?.minCheck || 0,

          minCashback: body?.minCashback || 0,

          favProduct: body?.favProduct || "",

          telegram: body?.telegram || "",

          cashbackExpiringSoon: Boolean(body?.cashbackExpiringSoon),

          languages: body?.languages || [],
        });

        telegramIds = Array.from(
          new Set(
            (
              Array.isArray(audienceResult?.telegramIds)
                ? audienceResult.telegramIds
                : []
            )
              .map((value) => String(value || "").trim())
              .filter(Boolean)
          )
        );
      }

      if (!telegramIds.length) {
        return res.status(400).json({
          ok: false,
          error: sendOptions.isTest ? "TEST_RECIPIENT_EMPTY" : "AUDIENCE_EMPTY",
        });
      }

      if (
        !forcedIds.length &&
        audienceResult?.audienceIdsTruncated === true
      ) {
        return res.status(400).json({
          ok: false,
          error: "AUDIENCE_TOO_LARGE",
          total: Number(audienceResult?.total || 0),
          cap: Number(
            audienceResult?.audienceIdCap || telegramIds.length
          ),
          message:
            "Аудитория больше лимита рассылки. Сузьте фильтры или увеличьте CRM_PUSH_AUDIENCE_ID_CAP.",
        });
      }

      const runCampaign =
        req.app?.locals
          ?.runCrmBroadcastCampaign;

      if (
        typeof runCampaign !==
        "function"
      ) {
        return res.status(503).json({
          ok: false,
          error:
            "CRM_BROADCAST_ENGINE_UNAVAILABLE",
        });
      }

      const campaign =
        await BroadcastCampaign
          .create({
            name:
              normalizePushString(sendOptions.campaignName) ||
              normalizePushString(body?.name) ||
              title ||
              "Рассылка",

            audience:
              String(
                body?.audience ||
                  "all"
              )
                .trim()
                .toLowerCase(),

            filters: {
              statuses:
                Array.isArray(
                  body?.statuses
                )
                  ? body.statuses
                  : [],

              categoryKeys:
                Array.isArray(
                  body?.categoryKeys
                )
                  ? body
                      .categoryKeys
                  : [],

              locationKeys:
                Array.isArray(
                  body?.locationKeys
                )
                  ? body
                      .locationKeys
                  : [],

              minCheck:
                Math.max(
                  0,
                  Number(
                    body
                      ?.minCheck || 0
                  )
                ),

              minCashback:
                Math.max(
                  0,
                  Number(
                    body
                      ?.minCashback ||
                      0
                  )
                ),

              favProduct:
                normalizePushString(
                  body?.favProduct
                ),

              telegram:
                normalizePushString(
                  body?.telegram
                ),

              cashbackExpiringSoon: Boolean(
                body?.cashbackExpiringSoon
              ),
            },

            message: {
              title,
              text,
              textPl,
              textRu,
              defaultLanguage,
              promo,
              photoUrl,
              photoFileId,
              photoUrlRu,
              photoUrlPl,
              photoFileIdRu,
              photoFileIdPl,
              buttonText,
              buttonUrl,
              buttons,
              buttonsRu,
              buttonsPl,
            },

            templateId:
              mongoose
                .isValidObjectId(
                  body?.templateId
                )
                ? body.templateId
                : null,

            status: "queued",

            relayViaAccounts: true,

            recipients:
              telegramIds.length,

            recipientTelegramIds:
              telegramIds,

            processed: 0,
            sent: 0,
            failed: 0,
            blocked: 0,

            purchases: 0,
            revenue: 0,
            conversion: 0,
          });

      let broadcastResult = null;
      try {
        broadcastResult = await runCampaign({
          campaignId:
            String(
              campaign._id
            ),

          telegramIds,

          message: {
            title,
            text,
            textPl,
            textRu,
            defaultLanguage,
            promo,
            photoUrl,
            photoFileId,
            photoUrlRu,
            photoUrlPl,
            photoFileIdRu,
            photoFileIdPl,
            buttonText,
            buttonUrl,
            buttons,
            buttonsRu,
            buttonsPl,
          },
        });

        if (
            campaign.templateId &&
            mongoose.isValidObjectId(
                campaign.templateId
            )
            ) {
            await mongoose.connection
                .collection(
                BROADCAST_TEMPLATES_COLLECTION
                )
                .updateOne(
                {
                    _id:
                    new mongoose
                        .Types
                        .ObjectId(
                        campaign
                            .templateId
                        ),
                },

                {
                    $inc: {
                    used: 1,
                    },

                    $set: {
                    lastUsed:
                        new Date(),

                    updatedAt:
                        new Date(),
                    },
                }
                );
            }
      } catch (error) {
        await BroadcastCampaign
          .updateOne(
            {
              _id:
                campaign._id,
            },
            {
              $set: {
                status:
                  "failed",

                finishedAt:
                  new Date(),

                lastErrors: [
                  String(
                    error?.message ||
                      error ||
                      "BROADCAST_START_FAILED"
                  ),
                ],
              },
            }
          );

        throw error;
      }

      const relay = broadcastResult?.relay || null;

      return res
        .status(202)
        .json({
          ok: true,
          relay,
          testRecipient: sendOptions.isTest
            ? telegramIds[0] || CRM_PUSH_TEST_TELEGRAM_ID
            : undefined,

          campaign: {
            id: String(
              campaign._id
            ),

            name:
              campaign.name,

            status:
              "running",

            recipients:
              telegramIds.length,

            createdAt:
              campaign.createdAt,
          },
        });
    } catch (error) {
      console.error(
        "CRM push send error:",
        error
      );

      return res
        .status(500)
        .json({
          ok: false,

          error:
            error?.message ||
            "CRM_PUSH_SEND_FAILED",
        });
    }
}

router.post("/push/send", requireCrmPushAdmin, handleCrmPushSend);

router.post("/push/send-test", requireCrmPushAdmin, (req, res) => {
  const label =
    normalizePushString(req.body?.name) ||
    normalizePushString(req.body?.textRu) ||
    normalizePushString(req.body?.textPl) ||
    normalizePushString(req.body?.text);
  req.crmPushSendOptions = {
    isTest: true,
    forcedTelegramIds: [CRM_PUSH_TEST_TELEGRAM_ID],
    campaignName: label
      ? `Тест · ${label}`.slice(0, 120)
      : `Тест · ${CRM_PUSH_TEST_TELEGRAM_ID}`,
  };
  return handleCrmPushSend(req, res);
});

export default router;
export { CRM_PUSH_TEST_TELEGRAM_ID };
