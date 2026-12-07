import mongoose from "mongoose";

const flavorRestockAlertSchema = new mongoose.Schema(
  {
    telegramId: { type: String, required: true, index: true },
    productKey: { type: String, required: true, index: true },
    flavorKey: { type: String, required: true, index: true },
    pickupPointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PickupPoint",
      required: true,
      index: true,
    },
    productTitle: { type: String, default: "" },
    flavorLabel: { type: String, default: "" },
    language: { type: String, default: "ru" },
    notifiedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true }
);

flavorRestockAlertSchema.index(
  { telegramId: 1, productKey: 1, flavorKey: 1, pickupPointId: 1 },
  {
    unique: true,
    partialFilterExpression: { notifiedAt: null },
  }
);

export default mongoose.model("FlavorRestockAlert", flavorRestockAlertSchema);