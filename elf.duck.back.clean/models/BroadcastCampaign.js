import mongoose from "mongoose";

const broadcastCampaignSchema =
  new mongoose.Schema(
    {
      name: {
        type: String,
        default: "",
      },

      audience: {
        type: String,
        default: "all",
      },

      automation: {
        type: Boolean,
        default: false,
      },

      automationTrigger: {
        type: String,
        default: "",
      },

      /** День Варшави YYYY-MM-DD: одна авторозсилка = один рядок історії за день. */
      automationDayKey: {
        type: String,
        default: "",
      },

      /** manual | automation | giveaway | tegger */
      source: {
        type: String,
        default: "manual",
      },

      /** Id завдання в Tegger. Один запуск = один рядок історії. */
      teggerJobId: {
        type: String,
        default: "",
      },

      /** Цю бот-розсилку також відправити з Telegram-акаунтів Tegger. */
      relayViaAccounts: {
        type: Boolean,
        default: false,
      },

      relayMailingId: {
        type: String,
        default: "",
      },

      accountSent: {
        type: Number,
        default: 0,
      },

      accountFailed: {
        type: Number,
        default: 0,
      },

      accountRecipients: {
        type: Number,
        default: 0,
      },

      accountStatus: {
        type: String,
        default: "",
      },

      accountError: {
        type: String,
        default: "",
      },

      /** Telegram id, яких уже віддали в дубль з акаунтів. */
      accountTargetIds: {
        type: [String],
        default: [],
      },

      /** Прогрес кожного завдання Tegger для цієї кампанії. */
      accountJobs: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },

      filters: {
        statuses: {
          type: [String],
          default: [],
        },

        categoryKeys: {
          type: [String],
          default: [],
        },

        locationKeys: {
          type: [String],
          default: [],
        },

        minCheck: {
          type: Number,
          default: 0,
        },

        minCashback: {
          type: Number,
          default: 0,
        },

        favProduct: {
          type: String,
          default: "",
        },

        telegram: {
          type: String,
          default: "",
        },
      },

      message: {
        title: {
          type: String,
          default: "",
        },

        text: {
          type: String,
          default: "",
        },

        textPl: {
          type: String,
          default: "",
        },

        textRu: {
          type: String,
          default: "",
        },

        /** Для User без language: pl | ru */
        defaultLanguage: {
          type: String,
          default: "ru",
        },

        promo: {
          type: String,
          default: "",
        },

        photoUrl: {
          type: String,
          default: "",
        },

        photoFileId: {
          type: String,
          default: "",
        },

        photoUrlRu: {
          type: String,
          default: "",
        },

        photoUrlPl: {
          type: String,
          default: "",
        },

        photoFileIdRu: {
          type: String,
          default: "",
        },

        photoFileIdPl: {
          type: String,
          default: "",
        },

        buttonText: {
          type: String,
          default: "",
        },

        buttonUrl: {
          type: String,
          default: "",
        },

        buttons: {
          type: [
            {
              text: { type: String, default: "" },
              kind: { type: String, default: "web_app" },
              path: { type: String, default: "/" },
              url: { type: String, default: "" },
            },
          ],
          default: [],
        },

        buttonsRu: {
          type: Array,
          default: [],
        },

        buttonsPl: {
          type: Array,
          default: [],
        },
      },

      templateId: {
        type:
          mongoose.Schema.Types.ObjectId,
        default: null,
      },

      jobId: {
        type: String,
        default: "",
        index: true,
      },

      status: {
        type: String,
        enum: [
          "queued",
          "running",
          "completed",
          "failed",
        ],
        default: "queued",
      },

      recipientTelegramIds: {
        type: [String],
        default: [],
      },

      sentTelegramIds: {
        type: [String],
        default: [],
        },

      /** Користувачі, які відкрили мініап з кнопки цієї розсилки (?pc=) */
      openedTelegramIds: {
        type: [String],
        default: [],
      },

      processedTelegramIds: {
        type: [String],
        default: [],
      },

      recipients: {
        type: Number,
        default: 0,
      },

      processed: {
        type: Number,
        default: 0,
      },

      sent: {
        type: Number,
        default: 0,
      },

      /** Унікальні відкриття мініапу з цієї розсилки */
      opened: {
        type: Number,
        default: 0,
      },

      failed: {
        type: Number,
        default: 0,
      },

      blocked: {
        type: Number,
        default: 0,
      },

      purchases: {
        type: Number,
        default: 0,
      },

      buyers: { type: Number, default: 0 },

      revenue: {
        type: Number,
        default: 0,
      },

      conversion: {
        type: Number,
        default: 0,
      },

      startedAt: {
        type: Date,
        default: null,
      },

      finishedAt: {
        type: Date,
        default: null,
      },

      lastErrors: {
        type: [String],
        default: [],
      },

      /** @elfduck_store_bot — бот, через який іде розсилка */
      deliveryBotUsername: {
        type: String,
        default: "",
      },

      deliveryLog: {
        type: [
          {
            telegramId: { type: String, default: "" },
            username: { type: String, default: "" },
            botUsername: { type: String, default: "" },
            ok: { type: Boolean, default: false },
            error: { type: String, default: "" },
            at: { type: Date, default: null },
          },
        ],
        default: [],
      },
    },
    {
      timestamps: true,
    }
  );

broadcastCampaignSchema.index({
  createdAt: -1,
});

broadcastCampaignSchema.index(
  { teggerJobId: 1 },
  {
    unique: true,
    partialFilterExpression: { teggerJobId: { $gt: "" } },
  }
);

broadcastCampaignSchema.index(
  { automationTrigger: 1, automationDayKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      automation: true,
      automationDayKey: { $gt: "" },
    },
  }
);

broadcastCampaignSchema.index({
  status: 1,
  createdAt: -1,
});

export default mongoose.model(
  "BroadcastCampaign",
  broadcastCampaignSchema
);