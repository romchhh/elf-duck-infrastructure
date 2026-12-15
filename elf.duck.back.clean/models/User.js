import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    telegramId: { type: String, required: true, unique: true },
    username: String,
    firstName: String,
    lastName: String,
    photoUrl: String,

    /** Мова мініапу: pl | ru (для CRM-статистики та push) */
    language: { type: String, default: "" },

    /** Index in TELEGRAM_BOT_TOKEN / TELEGRAM_BOT_TOKEN_2 — which shop bot the user opened */
    shopBotIndex: { type: Number, default: 0 },
    /** Set when shopBotIndex was saved from verified mini-app initData */
    shopBotKnown: { type: Boolean, default: false },

    cashbackBalance: { type: Number, default: 0 },

    /** Пасхалка з качкою: один раз на акаунт. */
    duckEgg: {
      claimedAt: { type: Date, default: null },
      amountZl: { type: Number, default: 0 },
    },

    promoCodeActivations: {
      type: [
        new mongoose.Schema(
          {
            code: { type: String, default: "" },
            amountZl: { type: Number, default: 0 },
            promoCodeId: { type: mongoose.Schema.Types.Mixed, default: null },
            activatedAt: { type: Date, default: Date.now },
            asOrderDiscount: { type: Boolean, default: false },
            orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
          },
          { _id: false }
        ),
      ],
      default: [],
    },

    cashbackLedger: {
      type: [
        new mongoose.Schema(
          {
            sourceOrderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
            orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
            source: { type: String, default: "" },
            type: { type: String, default: "" },
            amountZl: { type: Number, default: 0 },
            remainingZl: { type: Number, default: 0 },
            earnedAt: { type: Date, default: Date.now },
            expiresAt: { type: Date, default: null },
            warnedAt: { type: Date, default: null },
            expiredAt: { type: Date, default: null },
            expiredAmountZl: { type: Number, default: 0 },
            giveawayMonthKey: { type: String, default: "" },
            giveawayPlace: { type: Number, default: null },
          },
          { _id: true }
        ),
      ],
      default: [],
    },

    favoriteProductKeys: { type: [String], default: [] },

    /** Останні дані InPost/DPD — для автопідстановки при наступному замовленні. */
    savedInpostData: {
      fullName: { type: String, default: null },
      firstName: { type: String, default: null },
      lastName: { type: String, default: null },
      phone: { type: String, default: null },
      email: { type: String, default: null },
      city: { type: String, default: null },
      postalCode: { type: String, default: null },
      street: { type: String, default: null },
      houseNumber: { type: String, default: null },
      apartment: { type: String, default: null },
      lockerAddress: { type: String, default: null },
      country: { type: String, default: null },
      updatedAt: { type: Date, default: null },
    },

    /** Останні дані кур’єра (Варшава) — для автопідстановки. */
    savedCourierData: {
      address: { type: String, default: null },
      phone: { type: String, default: null },
      comment: { type: String, default: null },
      district: { type: String, default: null },
      updatedAt: { type: Date, default: null },
    },

    referral: {
      code: { type: String, default: "" },
      usedCode: { type: String, default: "" },
      invitedByTelegramId: { type: String, default: "" },
      firstOrderDoneAt: { type: Date, default: null },

      rewardGroups: {
        type: [
          new mongoose.Schema(
            {
              pairIndex: { type: Number, required: true },
              memberTelegramIds: { type: [String], default: [] },
              rewardClaimed: { type: Boolean, default: false },
              rewardClaimedAt: { type: Date, default: null },
              rewardAmountZl: { type: Number, default: 25 },
            },
            { _id: true }
          ),
        ],
        default: [],
      },
    },

  },
  { timestamps: true }
);

userSchema.index({ "referral.usedCode": 1 });
userSchema.index({ "referral.code": 1 }, { sparse: true });
userSchema.index({ username: 1 }, { sparse: true });

export default mongoose.model("User", userSchema);