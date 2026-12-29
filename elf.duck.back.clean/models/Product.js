import mongoose from "mongoose";

/* ================= STOCK PER PICKUP POINT ================= */
const stockByPickupPointSchema = new mongoose.Schema(
  {
    pickupPointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PickupPoint",
      required: true,
    },

    // ФИЗИЧЕСКИЙ остаток на точке
    totalQty: { type: Number, default: 0, min: 0 },

    // зарезервировано заявками "в обработке"
    reservedQty: { type: Number, default: 0, min: 0 },

    updatedByTelegramId: { type: String, default: "" },
    updatedAt: { type: Date, default: Date.now },

    // АССОРТИМЕНТ: чи є рядок смаку/характеристики для цієї точки (google-sheet-sync)
    listedOnAssortment: { type: Boolean, default: true },
    // Текст з колонки смаку на листі (для відображення в міні-додатку)
    sheetLabel: { type: String, default: "" },
    // Порядок рядка на листі (для сортування в UI)
    assortmentRowIndex: { type: Number, default: -1 },
  },
  { _id: false }
);

/* ================= FLAVOR ================= */
const flavorSchema = new mongoose.Schema(
  {
    // stable id like "strawberry-dragon" (formerly flavorKey)
    flavorKey: { type: String, required: true, trim: true, lowercase: true },

    label: { type: String, required: true },
    isActive: { type: Boolean, default: true },

    gradient: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 2,
        message: "gradient must contain exactly 2 colors",
      },
    },

    /** Смак для фільтра в мініапп: sweet | sour | "" */
    tasteTag: {
      type: String,
      enum: ["", "sweet", "sour"],
      default: "",
    },
    /** Холодок для фільтра: ice | no_ice | "" */
    coolingTag: {
      type: String,
      enum: ["", "ice", "no_ice"],
      default: "",
    },

    // qty is stored per pickup point (NOT globally, NOT shared across products)
    stockByPickupPoint: { type: [stockByPickupPointSchema], default: [] },
  },
  { timestamps: false }
);

/* ================= PRODUCT ================= */
const productSchema = new mongoose.Schema(
  {
    productKey: { type: String, required: true, unique: true },

    // category is dynamic (created from admin/front). Store by key.
    categoryKey: { type: String, required: true },

    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },

    title1: { type: String, default: "" },
    title2: { type: String, default: "" },
    titleModal: { type: String, default: "" },
    price: { type: Number, default: 0 },
    /** Для SALE: ціна в таблиці (MODEL/ПРОДАЖА), якщо вища за price — йде в колонку «Скидки» */
    listPriceZl: { type: Number, default: 0, min: 0 },

    // media URLs
    cardBgUrl: { type: String, default: "" },
    cardDuckUrl: { type: String, default: "" },
    /** Готове фото картки (фон+утка в одному WebP) — для швидкого рендеру в мініапп */
    cardImageUrl: { type: String, default: "" },
    /** Повне фото картки каталогу з CRM (назва вже на макеті). */
    catalogArtUrl: { type: String, default: "" },
    /** true: картка = одне фото без шару утки. */
    catalogArtOnly: { type: Boolean },
    /** true/false: писати назву поверх картки. Порожньо: art-картки без назви. */
    cardShowTitle: { type: Boolean },
    /** top | bottom | "" (авто: art-картки знизу, звичайні зверху). */
    cardPricePlace: { type: String, default: "" },
    orderImgUrl: { type: String, default: "" },
    /** Hero на сторінці товару: фон+утка одним WebP (пріоритет над orderImgUrl) */
    orderImageUrl: { type: String, default: "" },
    /** Фото картки товару в кошику / чекауті. Порожньо: лишається качка+фон. */
    checkoutImgUrl: { type: String, default: "" },

    // UI configuration
    classCardDuck: { type: String, default: "" },
    classActions: { type: String, default: "" },
    classNewBadge: { type: String, default: "" },
    newBadge: { type: String, default: "" },

    accentColor: { type: String, default: "" },

    flavors: { type: [flavorSchema], default: [] },
  },
  { timestamps: true }
);

productSchema.index({ categoryKey: 1 });
productSchema.index({ productKey: 1, "flavors.flavorKey": 1 });
productSchema.index({ "flavors.stockByPickupPoint.pickupPointId": 1 });
productSchema.index({ isActive: 1, categoryKey: 1, sortOrder: 1, createdAt: -1 });

export default mongoose.models.Product || mongoose.model("Product", productSchema);