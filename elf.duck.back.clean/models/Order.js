import mongoose from "mongoose";

const orderItemFlavorSchema = new mongoose.Schema(
  {
    flavorKey: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    /** 1+1=3: подарункові штуки всередині qty, ціна 0. */
    giftQty: { type: Number, default: 0, min: 0 },

    // snapshot из корзины
    unitPrice: { type: Number, default: 0, min: 0 },
    baseUnitPrice: { type: Number, default: 0, min: 0 },
    smartDiscountPerItem: { type: Number, default: 0, min: 0 },
    smartDiscountTotalZl: { type: Number, default: 0, min: 0 },
    referralFirstOrderDiscountPercent: { type: Number, default: 0, min: 0 },
    referralFirstOrderDiscountPerItem: { type: Number, default: 0, min: 0 },
    referralFirstOrderDiscountTotalZl: { type: Number, default: 0, min: 0 },
    flavorLabel: { type: String, default: "" },
    gradient: { type: [String], default: [] },
    /** ny-pod-liquid | ny-111 */
    offerKey: { type: String, default: "" },
    /** Група комплекта офера (POD+liquid або трійка 1+1=3). */
    bundleGroupId: { type: String, default: "" },
    /** Обраний подарунок у ny-111. */
    nyGift: { type: Boolean, default: false },
  },
  { _id: false }
);

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productKey: { type: String, default: "" },

    // snapshot товара на момент покупки
    productTitle1: { type: String, default: "" },
    productTitle2: { type: String, default: "" },
    orderImgUrl: { type: String, default: "" },
    cardBgUrl: { type: String, default: "" },

    flavors: { type: [orderItemFlavorSchema], default: [] },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    // кто оформил
    userTelegramId: { type: String, required: true, index: true },

    /** Shop bot index used when the order was placed (for client notifications) */
    shopBotIndex: { type: Number, default: 0 },

    // доставка/самовывоз
    deliveryType: {
      type: String,
      enum: ["delivery", "pickup"],
      default: null,
    },

    // точка самовывоза (если pickup)
    pickupPointId: { type: mongoose.Schema.Types.ObjectId, ref: "PickupPoint", default: null },

    /** Sandbox order (elfduck test): no stock / no global stats / no giveaway */
    isTestOrder: { type: Boolean, default: false, index: true },

    /** Новорічний офер у складі — кэшбек і промокод недоступні */
    nyOffer: { type: Boolean, default: false },

    // позиции заказа
    items: { 
      type: [orderItemSchema], 
      default: [], 
      required: true 
    },

    // статусы
    status: {
      type: String,
      enum: ["created", "processing", "assembled", "completed", "done", "shipped", "canceled", "annulled"],
      default: "created",
      index: true,
    },

    stockReservedAt: { type: Date, default: null },
    stockCommittedAt: { type: Date, default: null },
    stockReleasedAt: { type: Date, default: null },

    // кто обработал (менеджер)
    handledByTelegramId: { type: String, default: "" },

    // последнее ручное изменение статуса менеджером

    managerEditedAt: { type: Date, default: null },

    managerEditedByTelegramId: { type: String, default: "" },

    orderNo: { type: String, required: true, unique: true, index: true },

    totalZl: { type: Number, default: 0 },
    currency: { type: String, default: "PLN" },

    bgUrl: { type: String, default: "" },
    methodLabel: { type: String, default: "" },

    deliveryMethod: {
      type: String,
      enum: ["courier", "inpost", "dpd"],
      default: null,
    },

    /** PL | ISO країни DPD */
    deliveryCountry: { type: String, default: "" },

    /** locker | courier — для InPost */
    inpostService: {
      type: String,
      enum: ["locker", "courier", null],
      default: null,
    },

    courierAddress: { type: String, default: null },
    courierContactPhone: { type: String, default: null },
    courierDistrict: { type: String, default: null },
    deliveryFeeZl: { type: Number, default: 0 },
    courierUsername: { type: String, default: "" },
    courierTelegramId: { type: String, default: "" },
    inpostData: {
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
    },

    inpostDeliveryFeeZl: { type: Number, default: 0 },
    /** Тариф InPost, який магазин оплатив при безкоштовній доставці клієнту (від 200 zł). */
    inpostDeliverySubsidyZl: { type: Number, default: 0 },
    inpostPackageUnits: { type: Number, default: 0 },
    dpdDeliveryFeeZl: { type: Number, default: 0 },
    dpdPackagePieces: { type: Number, default: 0 },

    inpostTrackingNumber: {
      type: String,
      default: "",
    },

    inpostTrackingAddedAt: {
      type: Date,
      default: null,
    },

    inpostTrackingAddedByTelegramId: {
      type: String,
      default: "",
    },

    inpostShippedNotifiedAt: {
      type: Date,
      default: null,
    },

    inpostPaymentConfirmedNotifiedAt: {
      type: Date,
      default: null,
    },

    arrivalTime: { type: String, default: null },
    deliveryTimeWindow: { type: String, default: null },
    comment: { type: String, default: null, maxlength: 500 },

    payment: {
      status: { type: String, enum: ["unpaid", "checking", "awaiting", "paid", "refunded"], default: "unpaid" },
      method: { type: String, default: null },
      paidAt: { type: Date, default: null },
      amountZl: { type: Number, default: 0 },
      provider: { type: String, default: null },
      txId: { type: String, default: null },

      cashChangeType: { type: String, default: null },
      cashAmount: { type: String, default: null },

      checkedAt: { type: Date, default: null },
      checkedByTelegramId: { type: String, default: "" },

      cashbackAppliedZl: { type: Number, default: 0 },
      cashbackRemainingToPayZl: { type: Number, default: 0 },
      cashbackFullyPaid: { type: Boolean, default: false },
      managerDisplayAmount: { type: Number, default: 0 },
      managerDisplayCurrency: { type: String, default: "PLN" },
      managerDisplayRate: { type: Number, default: null },
      cashbackAppliedAt: { type: Date, default: null },
      cashbackRefundedAt: { type: Date, default: null },
      cashbackOriginalAppliedZl: {
        type: Number,
        default: 0,
      },

      cashbackRefundedAmountZl: {
        type: Number,
        default: 0,
      },

      /** Annul/cancel refund failed — CRM history shows «Не вернули» */
      cashbackRefundFailedAt: { type: Date, default: null },
      cashbackRefundFailReason: { type: String, default: "" },

      promoCode: { type: String, default: "" },
      promoCodeId: { type: String, default: "" },
      promoDiscountZl: { type: Number, default: 0 },
      promoAppliedAt: { type: Date, default: null },
      /** Код списан только после завершённой покупки. До этого это скидка на заказе, не активация. */
      promoUseCommittedAt: { type: Date, default: null },

      managerMessageChatId: { type: String, default: "" },
      managerMessageId: { type: String, default: "" },

      /**
       * Самовивіз: оплату вже обрано, чекаємо час прибуття
       * перед відправкою картки менеджеру.
       */
      awaitingArrivalConfirm: { type: Boolean, default: false },

      /** Telegram message «выберите оплату» — щоб прибрати кнопку після payment-check */
      clientPaymentPromptMessageId: { type: String, default: "" },
      clientPaymentPromptChatId: { type: String, default: "" },

      paymentReminder5SentAt: {
        type: Date,
        default: null,
      },

      paymentReminder9SentAt: {
        type: Date,
        default: null,
      },

      referralUsedCode: { type: String, default: "" },
      referralFirstOrderDiscountApplied: { type: Boolean, default: false },
      referralFirstOrderDiscountPercent: { type: Number, default: 0, min: 0 },
      referralFirstOrderDiscountTotalZl: { type: Number, default: 0, min: 0 },
      subtotalBeforeReferralDiscountZl: { type: Number, default: 0, min: 0 },
      totalBeforeReferralDiscountZl: { type: Number, default: 0, min: 0 },
    },

    arrivedNotifiedAt: { type: Date, default: null }, // клиент нажал "Я на месте"
    managerArrivalMessageIds: { type: [String], default: [] },
    
    completedAt: { type: Date, default: null },

    /**
     * Внутренняя оценка клиента сотрудником (#15).
     * pending — показать «Хороший/Плохой»; done — оценка сохранена.
     */
    staffRatingStatus: {
      type: String,
      enum: ["", "pending", "done"],
      default: "",
    },
    staffRatedAt: { type: Date, default: null },
    staffRating: {
      type: String,
      enum: ["", "good", "bad"],
      default: "",
    },

    /** Кур’єр: момент «🚚 Заказ доставлен» (день у статистиці). */
    deliveredAt: { type: Date, default: null },

    shippedAt: { type: Date, default: null },

    canceledAt: { type: Date, default: null },

    canceledByTelegramId: { type: String, default: "" },

    annulledAt: { type: Date, default: null },

    annulledReason: { type: String, default: "" },

    cashbackPercent: { type: Number, default: 0 },
    cashbackZl: { type: Number, default: 0 },

    googleSheetSync: {
      appliedAt: { type: Date, default: null },
      reversedAt: { type: Date, default: null },
      syncInProgress: { type: Boolean, default: false },
      lastError: { type: String, default: "" },
      /** Успішні рядки АССОРТИМЕНТ (частковий sync + retry без подвійного списання). */
      assortmentAppliedSteps: {
        type: [
          {
            productKey: { type: String, default: "" },
            flavorKey: { type: String, default: "" },
            matchedFlavorLabel: { type: String, default: "" },
            deltaQty: { type: Number, default: 0 },
          },
        ],
        default: undefined,
      },
      reportAppliedAt: { type: Date, default: null },
      reportReversedAt: { type: Date, default: null },
      reportSyncInProgress: { type: Boolean, default: false },
      reportLastError: { type: String, default: "" },
    },

  },
  { timestamps: true }
);

orderSchema.index({ userTelegramId: 1, status: 1 });
orderSchema.index({ "payment.status": 1 });
orderSchema.index({ userTelegramId: 1, createdAt: -1 });
orderSchema.index({ userTelegramId: 1, status: 1, createdAt: -1 });
orderSchema.index({ status: 1, "payment.status": 1, createdAt: 1 });
orderSchema.index({ pickupPointId: 1, createdAt: -1 });
orderSchema.index({ "items.productId": 1 });
orderSchema.index({ status: 1, completedAt: -1 });
orderSchema.index({ status: 1, shippedAt: -1 });
orderSchema.index({ userTelegramId: 1, status: 1, completedAt: -1 });
orderSchema.index({ canceledAt: -1 });
orderSchema.index({ annulledAt: -1 });

export default mongoose.models.Order || mongoose.model("Order", orderSchema);