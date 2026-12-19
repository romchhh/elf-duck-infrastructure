import express from "express";
import {
  buildPushCampaignAnalytics,
  BROADCAST_TEMPLATES_COLLECTION,
  requireCrmPushAdmin,
  normalizePushString,
  mongoose,
  BroadcastCampaign,
} from "./deps.js";
import { ensureDefaultPushTemplates } from "../../lib/crm/pushDefaultTemplates.js";

const router = express.Router();

/*
 * Реальные шаблоны.
 */
router.get(
  "/push/templates",

  async (
    req,
    res
  ) => {
    try {
      await ensureDefaultPushTemplates();

      const templates =
        await mongoose
          .connection
          .collection(
            BROADCAST_TEMPLATES_COLLECTION
          )
          .find({ dismissed: { $ne: true } })
          .sort({
            isDefault: -1,
            createdAt: -1,
          })
          .toArray();

    const templateIds =
  templates
    .map(
      (template) =>
        template?._id
    )
    .filter(Boolean);

const templateCampaigns =
  templateIds.length > 0
    ? await BroadcastCampaign.find({
        templateId: {
          $in: templateIds,
        },
      })
        .select({
          _id: 1,
          templateId: 1,
          sent: 1,
          startedAt: 1,
          createdAt: 1,
        })
        .lean()
    : [];

const campaignAnalytics =
  await buildPushCampaignAnalytics(
    templateCampaigns
  );

const templateStats =
  new Map();

for (
  const campaign of
  templateCampaigns
) {
  const templateId =
    String(
      campaign?.templateId || ""
    );

  if (!templateId) {
    continue;
  }

  if (
    !templateStats.has(
      templateId
    )
  ) {
    templateStats.set(
      templateId,
      {
        sent: 0,
        buyers: 0,
      }
    );
  }

  const stats =
    templateStats.get(
      templateId
    );

  const analytics =
    campaignAnalytics.get(
      String(
        campaign?._id || ""
      )
    );

  stats.sent +=
    Number(
      campaign?.sent || 0
    );

  stats.buyers +=
    Number(
      analytics?.buyers || 0
    );
}

      return res.json({
        ok: true,

        templates:
          templates.map(
            (
              template
            ) => ({
              id: String(
                template?._id ||
                  ""
              ),

              name: String(
                template?.title ||
                  "Без названия"
              ),

              preview:
                String(
                  template?.text ||
                    ""
                ),

              title: String(
                template?.title ||
                  ""
              ),

              text: String(
                template?.text ||
                  ""
              ),

              photoUrl:
                String(
                  template
                    ?.photoUrl ||
                    ""
                ),

                photoFileId:
  String(
    template?.photoFileId ||
      ""
  ),

  photoPreviewUrl:

  String(

    template?.photoPreviewUrl ||

      ""

  ),

              buttonText:
                String(
                  template
                    ?.buttonText ||
                    ""
                ),

              buttonUrl:
                String(
                  template
                    ?.buttonUrl ||
                    ""
                ),

              buttons: Array.isArray(template?.buttons)
                ? template.buttons
                : [],

              textRu: String(template?.textRu || ""),
              textPl: String(template?.textPl || ""),
              photoUrlRu: String(template?.photoUrlRu || ""),
              photoUrlPl: String(template?.photoUrlPl || ""),
              photoFileIdRu: String(template?.photoFileIdRu || ""),
              photoFileIdPl: String(template?.photoFileIdPl || ""),
              buttonsRu: Array.isArray(template?.buttonsRu)
                ? template.buttonsRu
                : [],
              buttonsPl: Array.isArray(template?.buttonsPl)
                ? template.buttonsPl
                : [],
              offerPath: String(template?.offerPath || ""),
              startapp: String(template?.startapp || ""),
              launchChannels: Array.isArray(template?.launchChannels)
                ? template.launchChannels
                : [],

              isDefault:
                template
                  ?.isDefault ===
                true,

              slug: String(template?.slug || ""),
              language: String(template?.language || ""),
              suggestedAudience: String(
                template?.suggestedAudience || ""
              ),

              used: Number(
                template?.used ||
                  0
              ),

            conversion: (() => {
            const stats =
                templateStats.get(
                String(
                    template?._id || ""
                )
                ) || {
                sent: 0,
                buyers: 0,
                };

            return stats.sent > 0
                ? Number(
                    (
                    (
                        stats.buyers /
                        stats.sent
                    ) *
                    100
                    ).toFixed(1)
                )
                : 0;
            })(),

              lastUsed:
                template
                  ?.lastUsed ||
                null,

              createdAt:
                template
                  ?.createdAt ||
                null,
            })
          ),
      });
    } catch (error) {
      console.error(
        "GET /crm/push/templates error:",
        error
      );

      return res
        .status(500)
        .json({
          ok: false,
          error:
            "PUSH_TEMPLATES_LOAD_FAILED",
        });
    }
  }
);

/*
 * Создание шаблона.
 */
router.post(

  "/push/templates",

  requireCrmPushAdmin,

  async (
    req,
    res
  ) => {
    try {
      const title =
        String(
          req.body?.title ||
            ""
        ).trim();

      const text =
        String(
          req.body?.text ||
            ""
        ).trim();

      const photoUrl =
        String(
          req.body
            ?.photoUrl ||
            ""
        ).trim();

//         const photoFileId =

//   normalizePushString(

//     req.body?.photoFileId

//   );

         const photoFileId =
        String(
          req.body
            ?.photoFileId ||
            ""
        ).trim();

        const photoPreviewUrl =
  String(
    req.body
      ?.photoPreviewUrl ||
      ""
  ).trim();

      const buttonText =
        String(
          req.body
            ?.buttonText ||
            ""
        ).trim();

      const buttonUrl =
        String(
          req.body
            ?.buttonUrl ||
            ""
        ).trim();

      const buttons = Array.isArray(req.body?.buttons)
        ? req.body.buttons
            .map((button) => ({
              text: String(button?.text || "").trim().slice(0, 64),
              kind:
                String(button?.kind || "web_app").toLowerCase() === "url"
                  ? "url"
                  : "web_app",
              path: String(button?.path || "/").trim() || "/",
              url: String(button?.url || "").trim(),
            }))
            .filter((button) => button.text)
            .slice(0, 8)
        : [];

      if (!title) {
        return res
          .status(400)
          .json({
            ok: false,

            error:
              "TEMPLATE_TITLE_REQUIRED",
          });
      }

      if (!text) {
        return res
          .status(400)
          .json({
            ok: false,

            error:
              "TEMPLATE_TEXT_REQUIRED",
          });
      }

      const language =
        String(req.body?.language || "")
          .trim()
          .toLowerCase() === "pl"
          ? "pl"
          : "ru";

      const result =
        await mongoose
          .connection
          .collection(
            BROADCAST_TEMPLATES_COLLECTION
          )
          .insertOne({
            title,
            text,
            language,
            photoUrl,
            photoFileId,
            photoPreviewUrl,
            buttonText,
            buttonUrl,
            buttons,

            isDefault:
              false,

            used: 0,

            conversion: 0,

            lastUsed:
              null,

            createdAt:
              new Date(),

            updatedAt:
              new Date(),
          });

      return res.json({
        ok: true,

        id:
          String(
            result.insertedId
          ),
      });
    } catch (error) {
      console.error(
        "POST /crm/push/templates error:",
        error
      );

      if (
        Number(
          error?.code || 0
        ) === 11000
      ) {
        return res
          .status(409)
          .json({
            ok: false,

            error:
              "TEMPLATE_ALREADY_EXISTS",
          });
      }

      return res
        .status(500)
        .json({
          ok: false,

          error:
            "PUSH_TEMPLATE_SAVE_FAILED",
        });
    }
  }
);

router.delete(
  "/push/templates/:id",
  requireCrmPushAdmin,
  async (req, res) => {
    try {
      const id = String(
        req.params?.id || ""
      ).trim();

      if (!id) {
        return res.status(400).json({
          ok: false,
          error: "TEMPLATE_ID_REQUIRED",
        });
      }

      const collection =
        mongoose.connection.collection(
          BROADCAST_TEMPLATES_COLLECTION
        );

      const objectId = mongoose.Types.ObjectId.isValid(id)
        ? new mongoose.Types.ObjectId(id)
        : null;

      const existing = objectId
        ? await collection.findOne({ _id: objectId })
        : await collection.findOne({ id });

      if (!existing || existing.dismissed === true) {
        return res.status(404).json({
          ok: false,
          error: "TEMPLATE_NOT_FOUND",
        });
      }

      // Готові шаблони мають slug: якщо видалити документ, GET знову їх створить.
      if (String(existing.slug || "").trim()) {
        await collection.updateOne(
          { _id: existing._id },
          {
            $set: {
              dismissed: true,
              updatedAt: new Date(),
            },
          }
        );
      } else {
        const result = await collection.deleteOne({ _id: existing._id });
        if (!result?.deletedCount) {
          return res.status(404).json({
            ok: false,
            error: "TEMPLATE_NOT_FOUND",
          });
        }
      }

      return res.json({
        ok: true,
        id,
      });
    } catch (error) {
      console.error(
        "DELETE /crm/push/templates/:id error:",
        error
      );

      return res.status(500).json({
        ok: false,
        error: "TEMPLATE_DELETE_FAILED",
      });
    }
  }
);

export default router;
