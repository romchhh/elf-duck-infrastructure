import mongoose from "mongoose";

const CrmMiniAppTicketSchema = new mongoose.Schema(
  {
    nonce: { type: String, required: true, trim: true },
    telegramId: { type: String, required: true, trim: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

CrmMiniAppTicketSchema.index({ nonce: 1 }, { unique: true });
CrmMiniAppTicketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.CrmMiniAppTicket ||
  mongoose.model("CrmMiniAppTicket", CrmMiniAppTicketSchema);
