import mongoose from "mongoose";

/* ================= CART ITEM ================= */
const cartItemSchema = new mongoose.Schema(
  {
    // unique position key: (product + flavor)
    productKey: { type: String, required: true },
    flavorKey: { type: String, required: true },

    // quantity
    qty: { type: Number, required: true, min: 1, default: 1 },
    /** 1+1=3: скільки штук з qty йдуть у подарунок (0 zł). Склад списує весь qty. */
    giftQty: { type: Number, default: 0, min: 0 },

    // IMPORTANT: price is stored per item (snapshot)
    unitPrice: { type: Number, default: 0, min: 0 },
    baseUnitPrice: { type: Number, default: 0, min: 0 },
    referralFirstOrderDiscountPercent: { type: Number, default: 0, min: 0 },
    referralFirstOrderDiscountPerItem: { type: Number, default: 0, min: 0 },
    referralFirstOrderDiscountTotalZl: { type: Number, default: 0, min: 0 },

    // UI helpers (optional)
    flavorLabel: { type: String, default: "" },
    gradient: { type: [String], default: [] }, // ["#..", "#.."]
    /** ny-pod-liquid | ny-111. Порожнє — звичайна позиція. */
    offerKey: { type: String, default: "" },
    /** Спільний id комплекта POD+рідина або трійки 1+1=3. */
    bundleGroupId: { type: String, default: "" },
    /** 1+1=3: користувач обрав цю позицію як подарунок у трійці. */
    nyGift: { type: Boolean, default: false },
  },
  { _id: false }
);

/* ================= CART ================= */
const cartSchema = new mongoose.Schema(
  {
    telegramId: { type: String, required: true, unique: true },

    // current cart items
    items: { type: [cartItemSchema], default: [] },

    checkout: {

      type: Object,

      default: {},

    },

    stockContextId: {

      type: String,

      default: "",

    },

    reservedContextId: {

      type: String,

      default: "",

    },

    cartAutoClearAt: {

      type: Date,

      default: null,

    },

    staleClearedAt: {

      type: Date,

      default: null,

    },

    /** Блокує паралельні POST /orders/confirm з одного акаунта. */
    orderConfirmLockAt: { type: Date, default: null },

    // fixed (by first add) method of receiving goods
    checkoutDeliveryType: {
      type: String,
      enum: ["pickup", "delivery", null],
      default: null,
    },

    checkoutDeliveryMethod: {
      type: String,
      enum: ["courier", "inpost", "dpd", null],
      default: null,
    },

    deliveryCountry: { type: String, default: "" },
    inpostService: {
      type: String,
      enum: ["locker", "courier", null],
      default: null,
    },

    courierAddress: { type: String, default: null },
    /** Контактний телефон клієнта для курʼєрської доставки (обовʼязковий). */
    courierContactPhone: { type: String, default: null },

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

    arrivalTime: { type: String, default: null },
    deliveryTimeWindow: { type: String, default: null },

    courierDistrict: { type: String, default: null },
    deliveryFeeZl: { type: Number, default: 0 },

    inpostDeliveryFeeZl: { type: Number, default: 0 },
    inpostPackageUnits: { type: Number, default: 0 },
    dpdDeliveryFeeZl: { type: Number, default: 0 },
    dpdPackagePieces: { type: Number, default: 0 },

    comment: { type: String, default: null, maxlength: 500 },

    // one order = one pickup point (can be changed later in cart/checkout)
    checkoutPickupPointId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PickupPoint",
      default: null,
    },
  },
  { timestamps: true }
);

cartSchema.index(
  { cartAutoClearAt: 1, updatedAt: 1 },
  {
    partialFilterExpression: {
      "items.0": { $exists: true },
    },
  }
);

export default mongoose.models.Cart || mongoose.model("Cart", cartSchema);