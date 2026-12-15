import mongoose from "mongoose";

/**
 * Внутренняя оценка клиента сотрудниками (#15).
 * Одна БД на все точки / способы получения; привязка к аккаунту клиента.
 * Один завершённый заказ — одна оценка.
 */
const clientStaffRatingSchema = new mongoose.Schema(
  {
    userTelegramId: { type: String, required: true, index: true },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      unique: true,
      index: true,
    },
    orderNo: { type: String, default: "", index: true },

    /** good | bad */
    rating: {
      type: String,
      enum: ["good", "bad"],
      required: true,
      index: true,
    },

    /** Обязателен для bad */
    comment: { type: String, default: "" },

    managerTelegramId: { type: String, default: "", index: true },
    managerUsername: { type: String, default: "" },
    managerDisplayName: { type: String, default: "" },

    pickupPointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PickupPoint",
      default: null,
    },
    pickupPointKey: { type: String, default: "" },
    pickupPointTitle: { type: String, default: "" },

    deliveryType: { type: String, default: "" },
    deliveryMethod: { type: String, default: "" },

    /** Soft-correct: admin can flip rating / comment */
    correctedAt: { type: Date, default: null },
    correctedByTelegramId: { type: String, default: "" },
  },
  { timestamps: true }
);

clientStaffRatingSchema.index({ userTelegramId: 1, createdAt: -1 });

export default mongoose.models.ClientStaffRating ||
  mongoose.model("ClientStaffRating", clientStaffRatingSchema);
