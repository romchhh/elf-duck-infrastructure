import { bindApiGlobals } from "./bindApiGlobals.js";
import {
  countUserPromoActivations,
  getPromoMaxActivations,
  getPromoMaxActivationsPerUser,
  getPromoMinOrderTotalZl,
  isOrderTotalEligibleForPromo,
  isPromoGlobalLimitReached,
  isPromoPerUserLimitReached,
} from "../../lib/crm/promoLimits.js";
import {
  countOpenPromoHolds,
  reconcileUnsoldPromoUses,
  releaseOrderPromoUse,
} from "../../lib/crm/promoOrderUse.js";
import { sendClientBlikPaymentInstructions } from "../../lib/payments/blikClientTelegram.js";
import { persistSavedInpostData } from "../../lib/inpostSavedProfile.js";
import { persistSavedCourierData } from "../../lib/courierSavedProfile.js";
import {
  assertUserMayUsePickupPoint,
  isElfduckTestPoint,
} from "../../lib/pickup/testPoint.js";
import {
  getNy111CompletenessError,
  orderHasNyOffer,
} from "../../lib/promos/newYearOffers.js";
import {
  acquireCartOrderConfirmLock,
  releaseCartOrderConfirmLock,
  sleep,
} from "../../lib/orders/confirmLock.js";
import { holidayMinOrderViolation } from "../../lib/orders/holidayMinOrder.js";
import { normalizeInpostContact } from "../../lib/delivery/inpostContact.js";

async function refundAndRejectClosedOrder(order, res) {
  const status = String(order?.status || "").trim().toLowerCase();
  if (status !== "canceled" && status !== "annulled") return false;

  let cashbackBalance = null;
  try {
    const refund = await refundOrderCashback(order);
    cashbackBalance = refund?.cashbackBalance ?? null;
  } catch (error) {
    console.error("closed order cashback refund error:", error);
  }

  res.status(400).json({
    ok: false,
    error: status === "annulled" ? "ORDER_ANNULLED" : "ORDER_CANCELED",
    cashbackBalance,
  });
  return true;
}

export function registerRoutes(app) {
  bindApiGlobals();

app.post("/orders/confirm", async (req, res) => {
  console.time("orders/confirm total");
  let confirmLockTelegramId = "";
  try {
    const actor = resolveOrderShoppingActor(req, res);
    if (!actor) return;

    const telegramId = actor.telegramId;
    const isGuestOrder = Boolean(actor.isGuest);

    if (!isGuestOrder) {
      await persistShopBotIndexFromInitData(req, telegramId);
    }

    const orderShopBotIndex = !isGuestOrder
      ? resolveShopBotIndexFromRequest(req) ??
        (await resolveShopBotIndexForTelegramId(telegramId))
      : 0;

  console.time("orders/confirm load cart+user");

  let cart;
  let user;

  if (isGuestOrder) {
    cart = normalizeGuestCartPayload(req.body?.cart);
    const nameParts = String(actor.guestContact?.fullName || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const firstName = nameParts[0] || actor.guestContact.fullName;
    const lastName = nameParts.slice(1).join(" ");

    await User.updateOne(
      { telegramId },
      {
        $set: {
          telegramId,
          firstName,
          lastName,
          username: "",
        },
      },
      { upsert: true }
    );

    if (!cart.inpostData?.fullName) {
      cart.inpostData = {
        ...(cart.inpostData || {}),
        fullName: actor.guestContact.fullName,
        phone: actor.guestContact.phone,
        email: actor.guestContact.email || cart.inpostData?.email || null,
      };
    }

    user = await User.findOne(
      { telegramId },
      { telegramId: 1, referral: 1 }
    ).lean();
  } else {
    [cart, user] = await Promise.all([
      Cart.findOne({ telegramId }).lean(),
      User.findOne(
        { telegramId },
        { telegramId: 1, referral: 1 }
      ).lean(),
    ]);
  }

  console.timeEnd("orders/confirm load cart+user");

    const confirmProductKeys = Array.from(
      new Set(
        (Array.isArray(cart?.items) ? cart.items : [])
          .map((it) => String(it?.productKey || "").trim())
          .filter(Boolean)
      )
    );
    const confirmProducts = confirmProductKeys.length
      ? await Product.find(
          { productKey: { $in: confirmProductKeys } },
          {
            _id: 1,
            productKey: 1,
            title1: 1,
            title2: 1,
            orderImgUrl: 1,
            cardBgUrl: 1,
            price: 1,
            listPriceZl: 1,
            newBadge: 1,
            categoryKey: 1,
            flavors: 1,
          }
        ).lean()
      : [];

    if (cart && Array.isArray(cart.items) && cart.items.length) {
      const { priceCartItemsForCheckout } = await import(
        "../../lib/promos/priceCartForCheckout.js"
      );
      cart.items = await priceCartItemsForCheckout(
        cart.items,
        telegramId,
        confirmProducts
      );
      const ny111Error = getNy111CompletenessError(cart.items);
      if (ny111Error) {
        return res.status(400).json({
          ok: false,
          error: ny111Error.error,
          message: ny111Error.message,
        });
      }
    }

    const referralDiscountMeta = {
      applied: Array.isArray(cart?.items)
        ? cart.items.some((it) => Number(it?.referralFirstOrderDiscountTotalZl || 0) > 0)
        : false,

      usedCode: String(user?.referral?.usedCode || "").trim(),

      percent: Array.isArray(cart?.items)
        ? Number(
            cart.items.find((it) => Number(it?.referralFirstOrderDiscountPercent || 0) > 0)
              ?.referralFirstOrderDiscountPercent || 0
          )
        : 0,

      totalDiscountZl: Number(
        (Array.isArray(cart?.items) ? cart.items : []).reduce((sum, it) => {
          return sum + Number(it?.referralFirstOrderDiscountTotalZl || 0);
        }, 0).toFixed(2)
      ),

      totalBeforeDiscount: Number(
        (Array.isArray(cart?.items) ? cart.items : []).reduce((sum, it) => {
          const qty = Math.max(1, Number(it?.qty || 1));
          const baseUnitPrice = Number(it?.baseUnitPrice || it?.unitPrice || 0);
          return sum + qty * baseUnitPrice;
        }, 0).toFixed(2)
      ),
    };

    if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
      return res.status(400).json({ ok: false, error: "Cart is empty" });
    }

    if (!isGuestOrder) {
      let lock = await acquireCartOrderConfirmLock(telegramId);
      if (!lock.ok) {
        for (let attempt = 0; attempt < 15; attempt += 1) {
          await sleep(200);
          lock = await acquireCartOrderConfirmLock(telegramId);
          if (lock.ok) break;
        }
      }
      if (!lock.ok) {
        return res.status(409).json({
          ok: false,
          error: "ORDER_CONFIRM_IN_PROGRESS",
          field: "confirm",
        });
      }
      confirmLockTelegramId = telegramId;
    }

    const { lineChargeZl } = await import("../../lib/promos/merryOnePlusOne.js");
    const itemsTotalZl = cart.items.reduce((sum, it) => {
      return sum + lineChargeZl(it);
    }, 0);

    const holidayMinViolation = holidayMinOrderViolation(itemsTotalZl);
    if (holidayMinViolation) {
      return res.status(400).json({
        ok: false,
        ...holidayMinViolation,
      });
    }

    if (cart.checkoutDeliveryType === "delivery" && cart.checkoutDeliveryMethod === "courier") {
      if (!String(cart?.courierAddress || "").trim()) {
        return res.status(400).json({
          ok: false,
          field: "courierAddress",
          error: "Для доставки курьером нужно заполнить адрес доставки.",
        });
      }

      const courierPhoneDigits = String(
        req.body?.courierContactPhone ?? cart?.courierContactPhone ?? ""
      ).replace(/\D/g, "");
      if (courierPhoneDigits.length < 9) {
        return res.status(400).json({
          ok: false,
          field: "courierContactPhone",
          error: "Для доставки курьером нужно указать контактный номер телефона.",
        });
      }

      if (!String(cart?.deliveryTimeWindow || "").trim()) {
        return res.status(400).json({
          ok: false,
          field: "deliveryTimeWindow",
          error: "Для доставки курьером нужно выбрать временной промежуток",
        });
      }
    }

    // 1) delivery mapping (из Cart -> Order)
    const deliveryType = cart.checkoutDeliveryType === "pickup" ? "pickup" : "delivery";
    const deliveryMethod =
      deliveryType === "delivery"
        ? cart.checkoutDeliveryMethod === "inpost"
          ? "inpost"
          : cart.checkoutDeliveryMethod === "dpd"
            ? "dpd"
            : cart.checkoutDeliveryMethod === "courier"
              ? "courier"
              : null
        : null;

    if (
      deliveryType === "delivery" &&
      (deliveryMethod === "inpost" || deliveryMethod === "dpd")
    ) {
      const inpost = normalizeInpostContact(
        cart?.inpostData && typeof cart.inpostData === "object" ? cart.inpostData : {}
      );
      cart.inpostData = inpost;
      const inpostService = String(cart?.inpostService || "locker")
        .trim()
        .toLowerCase();
      const requireField = (field, error) => {
        if (!String(inpost?.[field] || "").trim()) {
          return { ok: false, field, error };
        }
        return null;
      };

      const missingContact =
        requireField(
          "fullName",
          "Для доставки InPost/DPD нужно указать имя и фамилию."
        ) ||
        requireField(
          "phone",
          "Для доставки InPost/DPD нужно указать номер телефона."
        ) ||
        requireField(
          "email",
          "Для доставки InPost/DPD нужно указать e-mail."
        );
      if (missingContact) {
        return res.status(400).json(missingContact);
      }

      if (deliveryMethod === "inpost" && inpostService !== "courier") {
        const missingLocker = requireField(
          "lockerAddress",
          "Для доставки в пачкомат InPost нужно указать номер/адрес пачкомата."
        );
        if (missingLocker) {
          return res.status(400).json(missingLocker);
        }
      } else {
        const missingAddress =
          requireField(
            "city",
            "Для адресной доставки нужно указать город."
          ) ||
          requireField(
            "street",
            "Для адресной доставки нужно указать улицу."
          ) ||
          requireField(
            "houseNumber",
            "Для адресной доставки нужно указать дом / квартиру."
          ) ||
          requireField(
            "postalCode",
            "Для адресной доставки нужно указать почтовый индекс."
          );
        if (missingAddress) {
          return res.status(400).json(missingAddress);
        }
      }
    }

    if (
      deliveryType === "delivery" &&
      deliveryMethod === "courier" &&
      Number(itemsTotalZl || 0) < COURIER_MIN_ORDER_TOTAL_ZL
    ) {
      return res.status(400).json({
        ok: false,
        error: "COURIER_MIN_ORDER_NOT_REACHED",
        field: "courierMinOrder",
        message: `Courier delivery requires a minimum order of ${COURIER_MIN_ORDER_TOTAL_ZL} PLN`,
        minOrderZl: COURIER_MIN_ORDER_TOTAL_ZL,
      });
    }

    const isFreeCourierDelivery =
      itemsTotalZl >= FREE_COURIER_DELIVERY_THRESHOLD_ZL;

    const confirmedDeliveryPricing =
      deliveryType === "delivery" && deliveryMethod === "courier"
        ? (
            String(cart?.courierDistrict || "").trim() &&
            (Number(cart?.deliveryFeeZl || 0) > 0 || isFreeCourierDelivery)
              ? {
                  districtLabel: String(cart.courierDistrict || "").trim(),
                  deliveryFeeZl: isFreeCourierDelivery
                    ? 0
                    : Number(cart.deliveryFeeZl || 0),
                }
              : await resolveWarsawDeliveryPricing(
                  cart.courierAddress || "",
                  itemsTotalZl
                )
          )
        : { districtLabel: null, deliveryFeeZl: 0 };

    if (deliveryType === "delivery" && deliveryMethod === "courier") {
      const savedCourierDistrict = String(cart?.courierDistrict || "").trim();
      const savedDeliveryFeeZl = Number(cart?.deliveryFeeZl || 0);

      if (!savedCourierDistrict || (!isFreeCourierDelivery && savedDeliveryFeeZl <= 0)) {
        const deliveryPricing = await resolveWarsawDeliveryPricing(
          cart?.courierAddress || "",
          itemsTotalZl
        );

        if (!deliveryPricing.matched) {
          return res.status(400).json({
            ok: false,
            field: "courierAddress",
            error: "Не удалось определить район Варшавы по адресу. Укажите адрес точнее, например: Puławska 12, Warszawa.",
          });
        }
      }
    }

    const courierDeliveryFeeZl =
      deliveryType === "delivery" && deliveryMethod === "courier"
        ? (isFreeCourierDelivery
            ? 0
            : Number(confirmedDeliveryPricing?.deliveryFeeZl || cart.deliveryFeeZl || 0))
        : 0;

    const inpostDeliveryFeeZl =

      deliveryType === "delivery" && deliveryMethod === "inpost"

        ? Number(itemsTotalZl || 0) >= 200

          ? 0

          : Number(cart.inpostDeliveryFeeZl || 0)

        : 0;

    const { countCartPieces, resolveDpdDeliveryFeeZl } = await import(
      "../../lib/delivery/dpdCountries.js"
    );
    const dpdPackagePieces =
      deliveryType === "delivery" && deliveryMethod === "dpd"
        ? countCartPieces(cart.items || [])
        : 0;
    const dpdDeliveryFeeZl =
      deliveryType === "delivery" && deliveryMethod === "dpd"
        ? resolveDpdDeliveryFeeZl(dpdPackagePieces)
        : 0;

    const totalZl = Number(
      (itemsTotalZl + courierDeliveryFeeZl + inpostDeliveryFeeZl + dpdDeliveryFeeZl).toFixed(2)
    );

    const orderDeliveryFeeZl =
      deliveryType === "delivery" && deliveryMethod === "courier"
        ? Number(courierDeliveryFeeZl || 0)
        : 0;

    const pickupPointId = deliveryType === "pickup" ? (cart.checkoutPickupPointId || null) : null;

    let isTestPickupOrder = false;
    if (deliveryType === "pickup" && pickupPointId) {
      const access = await assertUserMayUsePickupPoint(pickupPointId, telegramId);
      if (!access.ok) {
        return res.status(access.error === "TEST_PICKUP_FORBIDDEN" ? 403 : 400).json({
          ok: false,
          error: access.error || "PICKUP_POINT_FORBIDDEN",
        });
      }
      isTestPickupOrder = Boolean(access.isTestPoint);
    }

    let schedulePoint = null;

    if (deliveryType === "pickup" && pickupPointId) {
      schedulePoint = await PickupPoint.findById(
        pickupPointId,
        {
          title: 1,
          address: 1,
          key: 1,
          scheduleByDate: 1,
          isTestPoint: 1,
          skipStockDeduction: 1,
        }
      ).lean();
    } else if (deliveryType === "delivery" && deliveryMethod === "courier") {
      schedulePoint = await PickupPoint.findOne(
        { key: { $in: ["delivery", "delivery,"] } },
        { title: 1, address: 1, key: 1, scheduleByDate: 1 }
      ).lean();
    } else if (
      deliveryType === "delivery" &&
      (deliveryMethod === "inpost" || deliveryMethod === "dpd")
    ) {
      schedulePoint = await PickupPoint.findOne(
        { key: { $in: ["delivery-2", "delivery-2,"] } },
        { title: 1, address: 1, key: 1, scheduleByDate: 1 }
      ).lean();
    }

    if (schedulePoint && !isTestPickupOrder && !isElfduckTestPoint(schedulePoint)) {
      const isCourierDelivery =
        deliveryType === "delivery" && deliveryMethod === "courier";

      const openState = getPointOpenStateNow(schedulePoint);

      const courierWindowFitsSchedule = isCourierDelivery
        ? isTimeWindowInsidePointSchedule(schedulePoint, cart?.deliveryTimeWindow)
        : false;

      const isPickupOrder = deliveryType === "pickup";

        // Самовивіз: час прибуття клієнт обирає ПІСЛЯ оплати (confirm-pickup-arrival).

      const acceptToday = isPickupOrder
        ? canPickupPointAcceptOrdersToday(schedulePoint)
        : { ok: true, openState };

      const openStateForCourier = acceptToday.openState || openState;
      const periods = Array.isArray(openStateForCourier?.periods)
        ? openStateForCourier.periods
        : [];
      const dayOpenFrom = periods[0]?.openFrom || openStateForCourier?.openFrom || "";
      const dayOpenTo =
        periods[periods.length - 1]?.openTo || openStateForCourier?.openTo || "";

      const pointCannotAcceptToday = isPickupOrder && !acceptToday.ok;

      if (
        pointCannotAcceptToday ||
        (isCourierDelivery && !courierWindowFitsSchedule)
      ) {
        const pointLabel =
          String(schedulePoint?.title || "").trim() ||
          String(schedulePoint?.address || "").trim() ||
          (deliveryType === "delivery" && deliveryMethod === "courier"
            ? "Курьер"
            : deliveryType === "delivery" && deliveryMethod === "inpost"
            ? "InPost"
            : "Точка самовывоза");

        const scheduleText =
          periods.length
            ? `График сегодня: ${periods
                .map((p) => `${p.openFrom}–${p.openTo}`)
                .join(", ")}.`
            : dayOpenFrom && dayOpenTo
            ? `График сегодня: ${dayOpenFrom}–${dayOpenTo}.`
            : `График на сегодня не настроен.`;

        const selectedWindowText =
          isCourierDelivery && String(cart?.deliveryTimeWindow || "").trim()
            ? ` Выбранный промежуток: ${String(cart.deliveryTimeWindow).trim()}.`
            : "";

        const pickupClosedDay =
          acceptToday.openState?.reason === "CLOSED_TODAY";

        return res.status(400).json({
          ok: false,
          field: "schedule",
          error: pointCannotAcceptToday
            ? acceptToday.reason === "AFTER_CLOSE"
              ? `${pointLabel}: рабочий день уже закончился. ${scheduleText}`
              : pickupClosedDay
              ? `${pointLabel}: сегодня выходной. Заказ на эту точку недоступен.`
              : `${pointLabel}: сегодня заказ недоступен. ${scheduleText}`
            : `${pointLabel}: выберите время в рамках рабочего графика. ${scheduleText}${selectedWindowText}`,
        });
      }
    }

    // 3) methodLabel (готовая строка для UI)
    let methodLabel = "";
    if (deliveryType === "pickup") {
      if (pickupPointId) {
        const pp = await PickupPoint.findById(pickupPointId).lean();
        methodLabel = `Самовывоз — ${pp?.title || pp?.address || "Точка"}`;
      } else {
        methodLabel = "Самовывоз";
      }
    } else {
      if (deliveryMethod === "inpost") methodLabel = "Доставка — InPost";
      else if (deliveryMethod === "dpd") methodLabel = "Доставка — DPD";
      else if (deliveryMethod === "courier") methodLabel = "Доставка — Курьер";
      else methodLabel = "Доставка";
    }

    // 4) bgUrl from FIRST cart item product
    const first = cart.items[0];
    let bgUrl = "";
    if (first?.productKey) {
      const prod = await Product.findOne(
        { productKey: String(first.productKey) },
        { cardBgUrl: 1 }
      ).lean();

      bgUrl = String(prod?.cardBgUrl || "");
    }

    // 5) Собрать items snapshot в твою структуру (product -> flavors[])
    const productKeys = Array.from(
      new Set(cart.items.map((it) => String(it.productKey || "").trim()).filter(Boolean))
    );

    const products = confirmProducts.length
      ? confirmProducts
      : await Product.find(
          { productKey: { $in: productKeys } },
          {
            _id: 1,
            productKey: 1,
            title1: 1,
            title2: 1,
            orderImgUrl: 1,
            cardBgUrl: 1,
            price: 1,
            listPriceZl: 1,
            newBadge: 1,
            categoryKey: 1,
          }
        ).lean();

    const prodByKey = new Map(products.map((p) => [String(p.productKey), p]));
    const byProduct = new Map(); // productKey -> row

    console.time("orders/confirm build order items");
    for (const it of cart.items) {
      const pk = String(it.productKey || "").trim();
      const fk = String(it.flavorKey || "").trim();
      if (!pk || !fk) continue;

      const qty = Math.max(1, Number(it.qty || 1));
      const giftQty = Math.min(qty, Math.max(0, Number(it.giftQty || 0)));
      const unitPrice = Number(it.unitPrice || 0);
      const flavorLabel = String(it.flavorLabel || "");
      const gradient = Array.isArray(it.gradient) ? it.gradient.slice(0, 2) : [];
      const offerKeyRaw = String(it?.offerKey || "").trim();
      const offerKey =
        offerKeyRaw === "ny-pod-liquid" || offerKeyRaw === "ny-111"
          ? offerKeyRaw
          : "";
      const bundleGroupId = offerKey
        ? String(it?.bundleGroupId || "").trim().slice(0, 80)
        : "";
      const nyGift = offerKey === "ny-111" && Boolean(it?.nyGift);

      const prod = prodByKey.get(pk);
      if (!prod?._id) continue; // если товар не найден — пропускаем

      let originalBaseUnitPrice = Number(it?.baseUnitPrice || 0);
      if (!offerKey && isSalePromoProduct(prod)) {
        const salePrice = Number(prod?.price || unitPrice || 0);
        const listPrice = Number(prod?.listPriceZl || 0);
        if (listPrice > salePrice) {
          originalBaseUnitPrice = listPrice;
        } else if (!originalBaseUnitPrice) {
          originalBaseUnitPrice = salePrice;
        }
      }

      const skipReferralDiscount = Boolean(offerKey) || isSalePromoProduct(prod);
      const referralFirstOrderDiscountPerItem = skipReferralDiscount
        ? 0
        : Number(it?.referralFirstOrderDiscountPerItem || 0);
      const referralFirstOrderDiscountTotalZl = skipReferralDiscount
        ? 0
        : Number(it?.referralFirstOrderDiscountTotalZl || 0);

      const smartDiscountPerItem = offerKey
        ? 0
        : Number(
            Math.max(0, originalBaseUnitPrice - unitPrice - referralFirstOrderDiscountPerItem).toFixed(2)
          );

      const paidQty = Math.max(0, qty - giftQty);
      const smartDiscountTotalZl = offerKey
        ? 0
        : Number(
            Math.max(0, smartDiscountPerItem * paidQty).toFixed(2)
          );

      const baseUnitPrice = Number(prod?.price || unitPrice || 0);

      let row = byProduct.get(pk);
      if (!row) {
        row = {
          productId: prod._id,
          productKey: pk,
          categoryKey: String(prod.categoryKey || "").trim(),
          productTitle1: String(prod.title1 || ""),
          productTitle2: String(prod.title2 || ""),
          orderImgUrl: String(prod.orderImgUrl || ""),
          cardBgUrl: String(prod.cardBgUrl || ""),
          flavorsMap: new Map(), // fk -> flavor snapshot
        };
        byProduct.set(pk, row);
      }

      const flavorMapKey = `${fk}@@${offerKey}@@${bundleGroupId}@@${
        nyGift ? "g" : "p"
      }`;
      const prev = row.flavorsMap.get(flavorMapKey);
      if (!prev) {
        row.flavorsMap.set(flavorMapKey, {
          flavorKey: fk,
          qty,
          giftQty,
          unitPrice,
          baseUnitPrice: Number(originalBaseUnitPrice || baseUnitPrice || unitPrice || 0),
          salePromo: offerKey ? false : isSalePromoProduct(prod),
          offerKey,
          bundleGroupId,
          nyGift,
          smartDiscountPerItem,
          smartDiscountTotalZl,
          referralFirstOrderDiscountPercent: skipReferralDiscount
            ? 0
            : Number(it?.referralFirstOrderDiscountPercent || 0),
          referralFirstOrderDiscountPerItem,
          referralFirstOrderDiscountTotalZl,
          flavorLabel,
          gradient,
        });
      } else {
        prev.qty += qty;
        prev.giftQty = Number(prev.giftQty || 0) + giftQty;
        if (offerKey || unitPrice) prev.unitPrice = unitPrice;
        if (offerKey) prev.offerKey = offerKey;
        if (bundleGroupId) prev.bundleGroupId = bundleGroupId;
        if (nyGift) prev.nyGift = true;
        if (baseUnitPrice) prev.baseUnitPrice = Number(originalBaseUnitPrice || baseUnitPrice || unitPrice || 0);

        prev.smartDiscountPerItem = Number(smartDiscountPerItem || prev.smartDiscountPerItem || 0);
        prev.smartDiscountTotalZl = Number(
          (Number(prev.smartDiscountTotalZl || 0) + Number(smartDiscountTotalZl || 0)).toFixed(2)
        );

        prev.referralFirstOrderDiscountPercent = skipReferralDiscount
          ? 0
          : Number(it?.referralFirstOrderDiscountPercent || prev.referralFirstOrderDiscountPercent || 0);
        prev.referralFirstOrderDiscountPerItem = Number(referralFirstOrderDiscountPerItem || prev.referralFirstOrderDiscountPerItem || 0);
        prev.referralFirstOrderDiscountTotalZl = Number(
          (Number(prev.referralFirstOrderDiscountTotalZl || 0) + Number(referralFirstOrderDiscountTotalZl || 0)).toFixed(2)
        );

        if (flavorLabel) prev.flavorLabel = flavorLabel;
        if (gradient.length) prev.gradient = gradient;
      }
    }

    const orderItems = Array.from(byProduct.values()).map((row) => ({
      productId: row.productId,
      productKey: row.productKey,
      categoryKey: row.categoryKey,
      productTitle1: row.productTitle1,
      productTitle2: row.productTitle2,
      orderImgUrl: row.orderImgUrl,
      cardBgUrl: row.cardBgUrl,
      flavors: Array.from(row.flavorsMap.values()),
    }));
    console.timeEnd("orders/confirm build order items");

    // ================= STOCK CHECK (avoid context mismatch) =================
    // IMPORTANT: use THE SAME stock context logic as /cart reservations.
    // Product.flavors.stockByPickupPoint.pickupPointId is ObjectId -> always use ObjectId.

    const normId = (v) => String(v || "").trim().replace(/,+$/, "");
    const toObjId = (v) => {
      const s = normId(v);
      return mongoose.isValidObjectId(s) ? new mongoose.Types.ObjectId(s) : null;
    };

    // Delivery warehouses are stored as PickupPoints with key "delivery" and "delivery-2"
    const [courierPP, inpostPP] = await Promise.all([
      PickupPoint.findOne({ key: { $in: ["delivery", "delivery,"] } }, { _id: 1, key: 1 }).lean(),
      PickupPoint.findOne({ key: { $in: ["delivery-2", "delivery-2,"] } }, { _id: 1, key: 1 }).lean(),
    ]);

    const courierWarehouseId = courierPP?._id || null;
    const inpostWarehouseId = inpostPP?._id || null;

    const stockContextIdFor = ({ type, method, pickupPointId }) => {
      if (type === "pickup") return toObjId(pickupPointId);
      if (type === "delivery") {
        if (method === "inpost") return inpostWarehouseId;
        return courierWarehouseId;
      }
      return null;
    };

    const contextId = stockContextIdFor({
      type: cart.checkoutDeliveryType,
      method: cart.checkoutDeliveryMethod,
      pickupPointId: cart.checkoutPickupPointId,
    });

    console.log(
      "[ORDER][CONFIRM][CTX]",
      JSON.stringify({
        telegramId,
        checkoutDeliveryType: cart.checkoutDeliveryType ?? null,
        checkoutDeliveryMethod: cart.checkoutDeliveryMethod ?? null,
        checkoutPickupPointId: cart.checkoutPickupPointId ?? null,
        contextId: contextId ? String(contextId) : null,
        deliveryWarehouses: {
          courierWarehouseId: courierWarehouseId ? String(courierWarehouseId) : null,
          inpostWarehouseId: inpostWarehouseId ? String(inpostWarehouseId) : null,
        },
      })
    );

    if (!contextId && !isTestPickupOrder) {
      return res.status(400).json({ ok: false, error: "Stock context is not set (pickup point / delivery warehouse)" });
    }

    // Availability: min(total) − max(reserved) по звʼязаних складах (без броні кошика).
    // elfduck test — skip stock gate entirely.
    if (!isTestPickupOrder) {
      const cartSum = new Map(); // key -> qty
      for (const it of cart.items) {
        const pk = String(it.productKey || "").trim();
        const fk = String(it.flavorKey || "").trim();
        if (!pk || !fk) continue;
        const key = `${pk}__${fk}`;
        const q = Math.max(1, Number(it.qty || 1));
        cartSum.set(key, (cartSum.get(key) || 0) + q);
      }

      const normFlavorKey = (v) => String(v || "").trim().replace(/,+$/, "");

      const productKeysForCheck = Array.from(
        new Set(cart.items.map((it) => String(it.productKey || "").trim()).filter(Boolean))
      );

      const productsForCheck = confirmProducts.length
        ? confirmProducts
        : await Product.find(
            { productKey: { $in: productKeysForCheck } },
            { productKey: 1, title1: 1, title2: 1, flavors: 1 }
          ).lean();

      const prodByKey2 = new Map(productsForCheck.map((p) => [String(p.productKey), p]));

      const missing = [];
      const syncedContextIds = await getSyncedPickupPointIdsByAnyPoint(contextId);
      const pointIdsToCheck = syncedContextIds.length
        ? syncedContextIds
        : [String(contextId)];

      for (const [k, myQty] of cartSum.entries()) {
        const [productKey, flavorKey] = k.split("__");
        const p = prodByKey2.get(productKey);

        if (!p) {
          missing.push({ productKey, flavorKey, need: myQty, have: 0, reason: "product_not_found" });
          continue;
        }

        const fkNorm = normFlavorKey(flavorKey);
        const fkCandidates = Array.from(new Set([String(flavorKey).trim(), fkNorm, `${fkNorm},`].filter(Boolean)));
        const flavor = (p.flavors || []).find((f) => fkCandidates.includes(String(f.flavorKey || "").trim()));

        if (!flavor) {
          missing.push({ productKey, flavorKey, need: myQty, have: 0, reason: "flavor_not_found" });
          continue;
        }

        const stockRows = (flavor.stockByPickupPoint || []).filter((s) =>
          pointIdsToCheck.includes(String(s?.pickupPointId || ""))
        );

        const total = stockRows.length
          ? Math.min(...stockRows.map((row) => Number(row?.totalQty || 0)))
          : 0;

        const reserved = stockRows.length
          ? Math.max(...stockRows.map((row) => Number(row?.reservedQty || 0)))
          : 0;

        const effectiveHave = Math.max(0, total - reserved);

        if (effectiveHave < myQty) {
          missing.push({
            productKey,
            flavorKey,
            need: myQty,
            have: effectiveHave,
            total,
            reserved,
            syncedContextIds: pointIdsToCheck,
            reason: "not_enough_stock",
          });
        }
      }

      if (missing.length) {
        console.warn("[ORDER][CONFIRM][STOCK][MISSING]", JSON.stringify({ telegramId, contextId: String(contextId), missing }));
        return res.status(409).json({
          ok: false,
          error: "Not enough stock",
          code: "STOCK_TAKEN",
          missing,
        });
      }
    }

    // ================= /STOCK CHECK =================

    // 6) COMMIT stock: totalQty -= qty AND reservedQty -= qty (ВАЖНО!)
    // const [courierPP, inpostPP] = await Promise.all([
    //   PickupPoint.findOne({ key: { $in: ["delivery", "delivery,"] } }, { _id: 1 }).lean(),
    //   PickupPoint.findOne({ key: { $in: ["delivery-2", "delivery-2,"] } }, { _id: 1 }).lean(),
    // ]);

    // const courierWarehouseId = courierPP?._id || null;
    // const inpostWarehouseId = inpostPP?._id || null;

    // const stockContextIdFor = ({ type, method, pickupPointId }) => {
    //   if (type === "pickup") return pickupPointId || null;
    //   if (type === "delivery") {
    //     if (method === "inpost") return inpostWarehouseId;
    //     return courierWarehouseId;
    //   }
    //   return null;
    // };

    // const contextId = stockContextIdFor({
    //   type: cart.checkoutDeliveryType,
    //   method: cart.checkoutDeliveryMethod,
    //   pickupPointId: cart.checkoutPickupPointId,
    // });

    // const normFlavorKey = (v) => String(v || "").trim().replace(/,+$/, "");

    // const applyPurchaseDelta = async ({ productKey, flavorKey, pickupPointId, qty }) => {
    //   const q = Math.max(1, Number(qty || 1));
    //   if (!pickupPointId || !productKey || !flavorKey || !Number.isFinite(q) || q <= 0) return;

    //   const ppIdObj = pickupPointId;
    //   const ppIdStr = String(pickupPointId);

    //   const fkNorm = normFlavorKey(flavorKey);
    //   const fkCandidates = Array.from(new Set([String(flavorKey || "").trim(), fkNorm, `${fkNorm},`].filter(Boolean)));
    //   const ppCandidates = [ppIdObj, ppIdStr].filter(Boolean);

    //   await Product.updateOne(
    //     {
    //       productKey,
    //       "flavors.flavorKey": { $in: fkCandidates },
    //       "flavors.stockByPickupPoint.pickupPointId": { $in: ppCandidates },
    //     },
    //     {
    //       $inc: {
    //         "flavors.$[f].stockByPickupPoint.$[s].totalQty": -q,
    //         "flavors.$[f].stockByPickupPoint.$[s].reservedQty": -q,
    //       },
    //     },
    //     {
    //       arrayFilters: [
    //         { "f.flavorKey": { $in: fkCandidates } },
    //         { "s.pickupPointId": { $in: ppCandidates } },
    //       ],
    //     }
    //   );

    //   // clamp
    //   await Product.updateOne(
    //     {
    //       productKey,
    //       "flavors.flavorKey": { $in: fkCandidates },
    //       "flavors.stockByPickupPoint.pickupPointId": { $in: ppCandidates },
    //     },
    //     {
    //       $max: {
    //         "flavors.$[f].stockByPickupPoint.$[s].totalQty": 0,
    //         "flavors.$[f].stockByPickupPoint.$[s].reservedQty": 0,
    //       },
    //     },
    //     {
    //       arrayFilters: [
    //         { "f.flavorKey": { $in: fkCandidates } },
    //         { "s.pickupPointId": { $in: ppCandidates } },
    //       ],
    //     }
    //   );
    // };

    // if (contextId) {
    //   for (const it of cart.items) {
    //     const productKey = String(it.productKey || "").trim();
    //     const flavorKey = String(it.flavorKey || "").trim();
    //     const qty = Math.max(1, Number(it.qty || 1));
    //     if (!productKey || !flavorKey) continue;
    //     await applyPurchaseDelta({ productKey, flavorKey, pickupPointId: contextId, qty });
    //   }
    // }

    

    // 7) unique orderNo
    let orderNo = genOrderNo();
    for (let i = 0; i < 5; i++) {
      const exists = await Order.findOne({ orderNo }, { _id: 1 }).lean();
      if (!exists) break;
      orderNo = genOrderNo();
    }

    // 8) create order

    // const isFreeCourierDelivery =
    //   itemsTotalZl >= FREE_COURIER_DELIVERY_THRESHOLD_ZL;

    // const confirmedDeliveryPricing =
    //   deliveryType === "delivery" && deliveryMethod === "courier"
    //     ? (
    //         String(cart?.courierDistrict || "").trim() &&
    //         (Number(cart?.deliveryFeeZl || 0) > 0 || isFreeCourierDelivery)
    //           ? {
    //               districtLabel: String(cart.courierDistrict || "").trim(),
    //               deliveryFeeZl: isFreeCourierDelivery
    //                 ? 0
    //                 : Number(cart.deliveryFeeZl || 0),
    //             }
    //           : await resolveWarsawDeliveryPricing(
    //               cart.courierAddress || "",
    //               itemsTotalZl
    //             )
    //       )
    //     : { districtLabel: null, deliveryFeeZl: 0 };

    const inpostNominalFeeZl = Number(cart?.inpostDeliveryFeeZl || 0);
    const inpostFreeForCustomer =
      deliveryType === "delivery" &&
      deliveryMethod === "inpost" &&
      Number(itemsTotalZl || 0) >= 200;

    const confirmedInpostPricing =
      deliveryType === "delivery" && deliveryMethod === "inpost"
        ? {
            packageUnits: Number(cart?.inpostPackageUnits || 0),
            deliveryFeeZl: inpostFreeForCustomer ? 0 : inpostNominalFeeZl,
            subsidyZl: inpostFreeForCustomer ? inpostNominalFeeZl : 0,
          }
        : { packageUnits: 0, deliveryFeeZl: 0, subsidyZl: 0 };

    // Вікно як payment timeout (~10 хв): клієнт після чат-кнопки «оплата»
    // часто оформлює той самий кошик знову → другий orderNo.
    const duplicateCreatedAfter = new Date(Date.now() - 10 * 60 * 1000);

    const buildOrderFingerprint = (src) =>
      JSON.stringify({
        telegramId: String(src?.telegramId || src?.userTelegramId || "").trim(),
        totalZl: Number(Number(src?.totalZl || 0).toFixed(2)),
        deliveryType: src?.deliveryType || null,
        deliveryMethod: src?.deliveryMethod || null,
        pickupPointId: src?.pickupPointId ? String(src.pickupPointId) : null,
        arrivalTime: src?.arrivalTime ?? null,
        deliveryTimeWindow: src?.deliveryTimeWindow ?? null,
        courierAddress: src?.courierAddress ?? null,
        inpostData: src?.inpostData ?? {},
        items: (Array.isArray(src?.items) ? src.items : []).map((row) => ({
          productKey: String(row?.productKey || ""),
          flavors: (Array.isArray(row?.flavors) ? row.flavors : []).map((f) => ({
            flavorKey: String(f?.flavorKey || ""),
            qty: Number(f?.qty || 0),
            unitPrice: Number(f?.unitPrice || 0),
          })),
        })),
      });

    const orderArrivalTime =
      deliveryType === "pickup" ? null : cart.arrivalTime ?? null;

    const currentOrderFingerprint = buildOrderFingerprint({
      telegramId,
      totalZl: Number(totalZl.toFixed(2)),
      deliveryType,
      deliveryMethod,
      pickupPointId,
      arrivalTime: orderArrivalTime,
      deliveryTimeWindow: cart.deliveryTimeWindow ?? null,
      courierAddress: cart.courierAddress ?? null,
      inpostData: cart.inpostData ?? {},
      items: orderItems,
    });

    console.time("orders/confirm duplicate check");
    const recentDuplicateCandidates = await Order.find(
      {
        userTelegramId: telegramId,
        createdAt: { $gte: duplicateCreatedAfter },
      },
      {
        _id: 1,
        orderNo: 1,
        userTelegramId: 1,
        totalZl: 1,
        deliveryType: 1,
        deliveryMethod: 1,
        pickupPointId: 1,
        arrivalTime: 1,
        deliveryTimeWindow: 1,
        courierAddress: 1,
        inpostData: 1,
        items: 1,
        payment: 1,
        status: 1,
        createdAt: 1,
        currency: 1,
        bgUrl: 1,
        methodLabel: 1,
      }
    )
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();

    const duplicateMatches = recentDuplicateCandidates.filter(
      (existing) => buildOrderFingerprint(existing) === currentOrderFingerprint
    );
    const duplicateOrder =
      duplicateMatches.find((existing) => {
        const st = String(existing?.status || "")
          .trim()
          .toLowerCase();
        return st && !["canceled", "annulled"].includes(st);
      }) || duplicateMatches[0] || null;

    console.timeEnd("orders/confirm duplicate check");
    if (duplicateOrder) {
      return res.json({
        ok: true,
        order: duplicateOrder,
        duplicate: true,
        paymentAlreadySubmitted: ["checking", "awaiting", "paid"].includes(
          String(duplicateOrder?.payment?.status || "")
            .trim()
            .toLowerCase()
        ),
      });
    }
    
    console.time("orders/confirm create order")
    const created = await Order.create({
      userTelegramId: telegramId,
      shopBotIndex: Number(orderShopBotIndex) || 0,

      orderNo,
      totalZl: Number(totalZl.toFixed(2)),
      currency: "PLN",

      bgUrl,
      methodLabel,

      deliveryType,
      deliveryMethod,
      deliveryCountry:
        deliveryType === "delivery"
          ? String(cart.deliveryCountry || cart?.inpostData?.country || "").trim().toUpperCase()
          : "",
      inpostService:
        deliveryType === "delivery" && deliveryMethod === "inpost"
          ? String(cart.inpostService || "locker").trim().toLowerCase()
          : null,
      pickupPointId,
      isTestOrder: Boolean(isTestPickupOrder),

      arrivalTime: orderArrivalTime,
      deliveryTimeWindow: cart.deliveryTimeWindow ?? null,
      comment: String(

        req.body?.comment ?? cart?.comment ?? ""

      )

        .trim()

        .slice(0, 500) || null,
      courierAddress: cart.courierAddress ?? null,
      courierContactPhone:
        deliveryType === "delivery" && deliveryMethod === "courier"
          ? String(
              req.body?.courierContactPhone ?? cart?.courierContactPhone ?? ""
            )
              .trim()
              .slice(0, 40) || null
          : null,
      inpostData: cart.inpostData ?? {},

      courierDistrict:
        deliveryType === "delivery" && deliveryMethod === "courier"
          ? (confirmedDeliveryPricing.districtLabel || cart.courierDistrict || null)
          : null,

      deliveryFeeZl: orderDeliveryFeeZl,

      inpostDeliveryFeeZl:
        deliveryType === "delivery" && deliveryMethod === "inpost"
          ? Number(confirmedInpostPricing.deliveryFeeZl || 0)
          : 0,

      inpostDeliverySubsidyZl:
        deliveryType === "delivery" && deliveryMethod === "inpost"
          ? Number(confirmedInpostPricing.subsidyZl || 0)
          : 0,

      inpostPackageUnits:
        deliveryType === "delivery" && deliveryMethod === "inpost"
          ? Number(confirmedInpostPricing.packageUnits || 0)
          : 0,

      dpdDeliveryFeeZl:
        deliveryType === "delivery" && deliveryMethod === "dpd"
          ? Number(dpdDeliveryFeeZl || 0)
          : 0,

      dpdPackagePieces:
        deliveryType === "delivery" && deliveryMethod === "dpd"
          ? Number(dpdPackagePieces || 0)
          : 0,

      items: orderItems,
      nyOffer: orderHasNyOffer(orderItems),

      payment: {
        status: "unpaid",
        amountZl: Number(totalZl.toFixed(2)),
        referralUsedCode: referralDiscountMeta.usedCode,
        referralFirstOrderDiscountApplied: Boolean(referralDiscountMeta.applied),
        referralFirstOrderDiscountPercent: Number(referralDiscountMeta.percent || 0),
        referralFirstOrderDiscountTotalZl: Number(referralDiscountMeta.totalDiscountZl || 0),
        subtotalBeforeReferralDiscountZl: Number(referralDiscountMeta.totalBeforeDiscount || 0),
        totalBeforeReferralDiscountZl: Number(referralDiscountMeta.totalBeforeDiscount || 0),
      },

      status: "created",
      stockReservedAt: null,
      stockCommittedAt: null,
      stockReleasedAt: null,
    });

    const reserveResult = await reserveOrderReservedStock(created);
    if (!reserveResult?.ok) {
      await Order.deleteOne({ _id: created._id });
      return res.status(409).json({
        ok: false,
        error: "Not enough stock",
        code: "STOCK_TAKEN",
        missing: reserveResult?.missing || [],
      });
    }

    created.stockReservedAt = new Date();
    await created.save();

    const persistDeliverySnapshot = { isGuestOrder, deliveryType, deliveryMethod, telegramId, created, cart };

    // після кожного замовлення: Mongo ← Google Таблиця складу (debounce, у фоні)
    import("../../lib/googleSheets/orderSync.js")
      .then((m) => m.queueStockPullForOrder(created))
      .catch((e) => console.error("[stockPull] queue after order create failed:", e?.message || e));

    // 9) clear cart
    console.time("orders/confirm clear cart");
    if (!isGuestOrder) {
      await Cart.updateOne(
        { telegramId },
        {
          $set: {
            items: [],
            checkout: {},
            stockContextId: "",
            reservedContextId: "",
            cartAutoClearAt: null,
            staleClearedAt: null,
            checkoutDeliveryType: null,
            checkoutDeliveryMethod: null,
            checkoutPickupPointId: null,
            orderConfirmLockAt: null,
            arrivalTime: null,
            deliveryTimeWindow: null,
            comment: "",
            courierAddress: null,
            courierDistrict: null,
            deliveryFeeZl: 0,
            inpostDeliveryFeeZl: 0,
            inpostPackageUnits: 0,
            inpostData: {
              fullName: null,
              phone: null,
              email: null,
              city: null,
              lockerAddress: null,
            },
          },
        }
      );
    }
    console.timeEnd("orders/confirm clear cart");

    console.timeEnd("orders/confirm total");
    res.json({ ok: true, order: created });

    // Невелика затримка: клієнт часто обирає оплату в мініапі одразу після confirm —
    // тоді sendClientOrderCreatedInfo побачить payment.status ≠ unpaid і не надішле зайве.
    Promise.resolve()
      .then(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, 2500);
          })
      )
      .then(() => sendClientOrderCreatedInfo(created))
      .catch((e) => console.error("sendClientOrderCreatedInfo post-response error:", e));

    Promise.resolve()
      .then(() => startPaymentReminder(created))
      .catch((e) => console.error("startPaymentReminder post-response error:", e));

    Promise.resolve()
      .then(async () => {
        const snap = persistDeliverySnapshot;
        if (snap.isGuestOrder || snap.deliveryType !== "delivery") return;
        if (snap.deliveryMethod === "inpost" || snap.deliveryMethod === "dpd") {
          await persistSavedInpostData({
            User,
            telegramId: snap.telegramId,
            inpostData: snap.created.inpostData || snap.cart.inpostData,
          });
        }
        if (snap.deliveryMethod === "courier") {
          await persistSavedCourierData({
            User,
            telegramId: snap.telegramId,
            data: {
              address: snap.created.courierAddress || snap.cart.courierAddress,
              phone:
                snap.created.courierContactPhone || snap.cart.courierContactPhone,
              comment: snap.created.comment || snap.cart.comment,
              district: snap.created.courierDistrict || snap.cart.courierDistrict,
            },
          });
        }
      })
      .catch((e) =>
        console.error("[deliverySaved] persist after confirm failed:", e?.message || e)
      );

    // Promise.resolve()
    //   .then(() => sendOrderCreatedNotification(created))
    //   .catch((e) => console.error("sendOrderCreatedNotification post-response error:", e));

    return;
  } catch (e) {
    console.error("POST /orders/confirm error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  } finally {
    if (confirmLockTelegramId) {
      await releaseCartOrderConfirmLock(confirmLockTelegramId).catch(() => {});
    }
  }
});

// ===== Public: cancel order by user =====
app.post("/orders/:id/cancel", async (req, res) => {
  try {
    const orderId = String(req.params.id || "").trim();
    const telegramId = requireTrustedTelegramId(req, res);

    if (!telegramId) return;

    if (!orderId) {
      return res.status(400).json({ ok: false, error: "orderId is required" });
    }

    if (!telegramId) {
      return res.status(400).json({ ok: false, error: "telegramId is required" });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ ok: false, error: "Order not found" });
    }

    if (String(order.userTelegramId || "") !== telegramId) {
      return res.status(403).json({ ok: false, error: "FORBIDDEN" });
    }

    const status = String(order.status || "").toLowerCase();

    if (status === "completed") {
      return res.status(400).json({
        ok: false,
        error: "COMPLETED_ORDER_CANNOT_BE_CANCELED",
      });
    }

    // Already canceled / annulled: still try to refund leftover applied cashback.
    if (status === "canceled" || status === "annulled") {
      const repairRefund = await refundOrderCashback(order);
      const fresh = await Order.findById(order._id);
      return res.json({
        ok: true,
        order: fresh || order,
        cashbackBalance: repairRefund?.cashbackBalance,
        cashbackRefundedZl: repairRefund?.refunded
          ? repairRefund.amount
          : 0,
      });
    }

    if (!order.stockReleasedAt) {
      await releaseOrderReservedStock(order);
      order.stockReleasedAt = new Date();
    }

    const refundResult = await refundOrderCashback(order);

    const freshOrderAfterRefund = await Order.findById(order._id);
    if (!freshOrderAfterRefund) {
      throw new Error("ORDER_NOT_FOUND_AFTER_REFUND");
    }

    freshOrderAfterRefund.payment = {
      ...(freshOrderAfterRefund.payment?.toObject
        ? freshOrderAfterRefund.payment.toObject()
        : freshOrderAfterRefund.payment || {}),
      status: "unpaid",
      paidAt: null,
      checkedAt: new Date(),
      checkedByTelegramId: telegramId,
    };

    freshOrderAfterRefund.status = "canceled";
    freshOrderAfterRefund.canceledAt = new Date();
    freshOrderAfterRefund.canceledByTelegramId = telegramId;
    if (order.stockReleasedAt && !freshOrderAfterRefund.stockReleasedAt) {
      freshOrderAfterRefund.stockReleasedAt = order.stockReleasedAt;
    }

    freshOrderAfterRefund.markModified?.("payment");
    await freshOrderAfterRefund.save();

    try {
      await releaseOrderPromoUse(freshOrderAfterRefund);
    } catch (promoErr) {
      console.error("cancel releaseOrderPromoUse error:", promoErr);
    }

    try {
      const { revokeGiveawayEntryForOrder } = await import(
        "../../lib/giveaway/service.js"
      );
      await revokeGiveawayEntryForOrder(freshOrderAfterRefund);
    } catch (giveawayErr) {
      console.error("cancel revokeGiveawayEntryForOrder error:", giveawayErr);
    }

    await refreshManagerOrderMessage(freshOrderAfterRefund);

    try {
      stopPaymentReminder(freshOrderAfterRefund._id);
    } catch {}

    return res.json({
      ok: true,
      order: freshOrderAfterRefund,
      cashbackBalance: refundResult?.cashbackBalance,
      cashbackRefundedZl: refundResult?.refunded ? refundResult.amount : 0,
    });
  } catch (e) {
    console.error("POST /orders/:id/cancel error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

// ===== Repeat order (create new order from existing snapshot) =====
app.post("/orders/repeat", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);

    if (!telegramId) return;
    const orderNo = req.body?.orderNo ? String(req.body.orderNo).trim() : null;
    const orderId = req.body?.orderId ? String(req.body.orderId).trim() : null;

    if (!telegramId) {
      return res.status(400).json({ ok: false, error: "telegramId is required" });
    }

    if (!orderNo && !orderId) {
      return res.status(400).json({ ok: false, error: "orderNo or orderId is required" });
    }

    const orig = await Order.findOne(
      { userTelegramId: telegramId, ...(orderId ? { _id: orderId } : { orderNo }) },
      {
        deliveryType: 1,
        deliveryMethod: 1,
        pickupPointId: 1,
        arrivalTime: 1,
        courierAddress: 1,
        inpostData: 1,
        items: 1,
      }
    ).lean();

    if (!orig) {
      return res.status(404).json({ ok: false, error: "Order not found" });
    }

    const repeatedItems = [];

    for (const p of Array.isArray(orig.items) ? orig.items : []) {
      const productKey = String(p?.productKey || "").trim();
      if (!productKey) continue;

      for (const f of Array.isArray(p?.flavors) ? p.flavors : []) {
        const flavorKey = String(f?.flavorKey || "").trim();
        if (!flavorKey) continue;

        repeatedItems.push({
          productKey,
          flavorKey,
          qty: Math.max(1, Number(f?.qty || 1)),
          unitPrice: Number(f?.unitPrice || 0),
          flavorLabel: String(f?.flavorLabel || ""),
          gradient: Array.isArray(f?.gradient) ? f.gradient.slice(0, 2) : [],
        });
      }
    }

    if (!repeatedItems.length) {
      return res.status(400).json({ ok: false, error: "Order has no items" });
    }

    const allPoints = await PickupPoint.find({}, { _id: 1, key: 1, title: 1, address: 1 }).lean();
    const pointById = new Map(allPoints.map((p) => [String(p._id), p]));
    const pointByKey = new Map(
      allPoints.map((p) => [String(p.key || "").trim().replace(/,+$/, ""), p])
    );

    const normFlavorKey = (v) => String(v || "").trim().replace(/,+$/, "");

    const makePointLabel = (point) => {
      const k = String(point?.key || "").trim().replace(/,+$/, "");
      if (k === "delivery") return "Доставка — Курьер";
      if (k === "delivery-2") return "Доставка — InPost";
      return point?.address || point?.title || "Точка";
    };

    const targetPoint =
      orig.deliveryType === "pickup"
        ? pointById.get(String(orig.pickupPointId || "")) || null
        : pointByKey.get(orig.deliveryMethod === "inpost" ? "delivery-2" : "delivery") || null;

    const targetContextId = targetPoint?._id ? String(targetPoint._id) : "";
    const targetLabel = makePointLabel(targetPoint);

    const missing = [];

    for (const it of repeatedItems) {
      const productKey = String(it.productKey || "").trim();
      const flavorKey = String(it.flavorKey || "").trim();
      if (!productKey || !flavorKey) continue;

      const fkNorm = normFlavorKey(flavorKey);
      const fkCandidates = Array.from(
        new Set([String(flavorKey || "").trim(), fkNorm, `${fkNorm},`].filter(Boolean))
      );

      const prod = await Product.findOne(
        { productKey, "flavors.flavorKey": { $in: fkCandidates } },
        { productKey: 1, title1: 1, title2: 1, flavors: 1 }
      ).lean();

      const fl = (prod?.flavors || []).find((f) =>
        fkCandidates.includes(String(f?.flavorKey || "").trim())
      );

      const row = (fl?.stockByPickupPoint || []).find(
        (s) => String(s?.pickupPointId) === String(targetContextId)
      );

      const total = Number(row?.totalQty || 0);
      const reserved = Number(row?.reservedQty || 0);
      const available = Math.max(0, total - reserved);
      const requested = Math.max(1, Number(it.qty || 1));

      if (available >= requested) continue;

      const productTitle =
        [prod?.title1, prod?.title2].filter(Boolean).join(" ").trim() || productKey;

      const flavorLabel = String(
        it.flavorLabel || fl?.label || fl?.flavorKey || flavorKey
      ).trim();

      const alternatives = (fl?.stockByPickupPoint || [])
        .map((s) => {
          const point = pointById.get(String(s?.pickupPointId || ""));
          const altAvailable = Math.max(
            0,
            Number(s?.totalQty || 0) - Number(s?.reservedQty || 0)
          );

          return {
            pointId: String(s?.pickupPointId || ""),
            label: makePointLabel(point),
            available: altAvailable,
          };
        })
        .filter((x) => x.pointId && x.pointId !== String(targetContextId) && x.available > 0)
        .sort((a, b) => b.available - a.available)
        .slice(0, 6);

      missing.push({
        productTitle,
        flavorLabel,
        requested,
        available,
        alternatives,
      });
    }

    if (missing.length) {
      const message = [
        `На «${targetLabel}» сейчас недостаточно наличия для повторного заказа.`,
        ``,
        ...missing.flatMap((m) => {
          const head = `• ${m.productTitle} — ${m.flavorLabel}: нужно ${m.requested} шт., доступно ${m.available} шт.`;

          if (!m.alternatives.length) {
            return [head, `  Альтернатива: выберите другой вкус, позицию или другой склад.`];
          }

          return [
            head,
            `  Где ещё есть:`,
            ...m.alternatives.map((a) => `  – ${a.label}: ${a.available} шт.`),
          ];
        }),
        ``,
        `Попробуйте выбрать другой склад, другой вкус или другую позицию.`,
      ].join("\n");

      return res.status(409).json({
        ok: false,
        error: "OUT_OF_STOCK",
        message,
        targetLabel,
        missing,
      });
    }

    return res.json({
      ok: true,
      cartDraft: {
        items: repeatedItems,
        checkoutDeliveryType: orig.deliveryType || null,
        checkoutDeliveryMethod: orig.deliveryMethod || null,
        checkoutPickupPointId: orig.pickupPointId || null,
        arrivalTime: orig.deliveryType === "pickup" ? null : (orig.arrivalTime ?? null),
        courierAddress: orig.courierAddress ?? null,
        courierContactPhone: orig.courierContactPhone ?? null,
        comment: orig.comment ?? null,
        inpostData: orig.inpostData ?? {
          fullName: null,
          phone: null,
          email: null,
          city: null,
          lockerAddress: null,
        },
      },
    });
  } catch (e) {
    console.error("POST /orders/repeat error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.get("/orders", async (req, res) => {
  try {
  const telegramId = requireTrustedTelegramId(req, res);

  if (!telegramId) return;

    const orders = await Order.find({ userTelegramId: telegramId }).sort({ createdAt: -1 }).lean();
    return res.json({ ok: true, orders });
  } catch (e) {
    console.error("GET /orders error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.post("/orders/:id/apply-cashback", async (req, res) => {
  try {
    const { id } = req.params;

    const telegramId = requireTrustedTelegramId(req, res);

    if (!telegramId) return;

    const { mode } = req.body || {};

    const safeMode = String(mode || "partial").trim().toLowerCase();
    const requestedCashbackAmountZl = Number(req.body?.amountZl || 0);

    if (!["partial", "full", "custom"].includes(safeMode)) {
      return res.status(400).json({ ok: false, error: "INVALID_CASHBACK_MODE" });
    }

    const order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({ ok: false, error: "ORDER_NOT_FOUND" });
    }

    if (String(order.userTelegramId || "") !== String(telegramId || "")) {
      return res.status(403).json({ ok: false, error: "FORBIDDEN" });
    }

    if (await refundAndRejectClosedOrder(order, res)) return;

    if (orderHasNyOffer(order)) {
      return res.status(400).json({
        ok: false,
        error: "NY_OFFER_NO_CASHBACK",
        message: "Для новогодней акции списание кэшбэка недоступно.",
      });
    }

    if (
      String(order.payment?.promoCode || "").trim() &&
      Number(order.payment?.promoDiscountZl || 0) > 0
    ) {
      return res.status(400).json({
        ok: false,
        error: "CASHBACK_PROMO_MUTEX",
        message: "Кэшбэк и промокод нельзя использовать одновременно",
      });
    }

    if (
      String(order.payment?.status || "") === "checking" ||
      String(order.payment?.status || "") === "paid"
    ) {
      return res.status(400).json({ ok: false, error: "PAYMENT_ALREADY_SUBMITTED" });
    }

    // const user = await User.findOne({ telegramId: String(telegramId || "") });
    // user.cashbackLedger = Array.isArray(user.cashbackLedger) ? user.cashbackLedger : [];
    // if (!user) {
    //   return res.status(404).json({ ok: false, error: "USER_NOT_FOUND" });
    // }

    const user = await User.findOne({ telegramId: String(telegramId || "") });

    if (!user) {

      return res.status(404).json({ ok: false, error: "USER_NOT_FOUND" });

    }

    user.cashbackLedger = Array.isArray(user.cashbackLedger) ? user.cashbackLedger : [];

    const CASHBACK_ORDER_SHARE_LIMIT = 0.4;
    const CASHBACK_MIN_ORDER_TOTAL_ZL = 40;
    const orderTotalZl = Number(order.totalZl || 0);
    const promoDiscountZl = Math.max(0, Number(order.payment?.promoDiscountZl || 0));
    const payableAfterPromoZl = Number(Math.max(0, orderTotalZl - promoDiscountZl).toFixed(2));
    const cashbackBalance = Number(user.cashbackBalance || 0);
    const alreadyAppliedZl = Number(order?.payment?.cashbackAppliedZl || 0);
    const maxAvailableCashbackZl = Number((cashbackBalance + alreadyAppliedZl).toFixed(2));
    const maxByOrderShareZl = Number((orderTotalZl * CASHBACK_ORDER_SHARE_LIMIT).toFixed(2));
    const maxApplicableCashbackZl = Number(
      Math.min(maxAvailableCashbackZl, maxByOrderShareZl, payableAfterPromoZl).toFixed(2)
    );

    if (orderTotalZl < CASHBACK_MIN_ORDER_TOTAL_ZL) {
      return res.status(400).json({
        ok: false,
        error: "CASHBACK_ORDER_BELOW_MIN",
        minOrderTotalZl: CASHBACK_MIN_ORDER_TOTAL_ZL,
      });
    }

    if (maxAvailableCashbackZl <= 0) {
      return res.status(400).json({ ok: false, error: "NO_CASHBACK_BALANCE" });
    }

    if (maxApplicableCashbackZl <= 0) {
      return res.status(400).json({ ok: false, error: "CASHBACK_EXCEEDS_ORDER_SHARE_LIMIT" });
    }

    const targetAppliedCashbackZl = (() => {
      if (safeMode === "custom") {
        return Number(Math.min(requestedCashbackAmountZl, maxApplicableCashbackZl).toFixed(2));
      }

      // full / partial — максимум в пределах баланса и 40% заказа
      return maxApplicableCashbackZl;
    })();

    if (!Number.isFinite(targetAppliedCashbackZl) || targetAppliedCashbackZl < 0) {
      return res.status(400).json({ ok: false, error: "INVALID_CASHBACK_AMOUNT" });
    }

    if (safeMode === "custom" && requestedCashbackAmountZl > maxAvailableCashbackZl) {
      return res.status(400).json({ ok: false, error: "INSUFFICIENT_CASHBACK_BALANCE" });
    }

    if (safeMode === "custom" && requestedCashbackAmountZl > payableAfterPromoZl) {
      return res.status(400).json({ ok: false, error: "CASHBACK_AMOUNT_EXCEEDS_ORDER_TOTAL" });
    }

    if (safeMode === "custom" && requestedCashbackAmountZl > maxByOrderShareZl) {
      return res.status(400).json({ ok: false, error: "CASHBACK_EXCEEDS_ORDER_SHARE_LIMIT" });
    }

    const cashbackDeltaZl = Number((targetAppliedCashbackZl - alreadyAppliedZl).toFixed(2));
    const cashbackAppliedZl = targetAppliedCashbackZl;
    const remainingToPayZl = Number(
      Math.max(0, payableAfterPromoZl - cashbackAppliedZl).toFixed(2)
    );
    const cashbackFullyPaid = remainingToPayZl <= 0;

    let cashbackLeftToDeduct = Math.max(0, Number(cashbackDeltaZl || 0));

    // Правка №1: списувати призові лоти першими, щоб CRM «воспользовались призом»
    // відображало реальне використання виграшу (не лише FIFO за expiresAt).
    const { sortActiveCashbackRowsForSpend } = await import(
      "../../lib/cashback/ledgerSpendOrder.js"
    );
    const activeRows = sortActiveCashbackRowsForSpend(
      user.cashbackLedger.filter(
        (row) => !row?.expiredAt && Number(row?.remainingZl || 0) > 0
      )
    );

    for (const row of activeRows) {
      if (cashbackLeftToDeduct <= 0) break;

      const available = Math.max(0, Number(row.remainingZl || 0));
      if (available <= 0) continue;

      const used = Math.min(available, cashbackLeftToDeduct);

      row.remainingZl = Number((available - used).toFixed(2));
      cashbackLeftToDeduct = Number((cashbackLeftToDeduct - used).toFixed(2));
    }

    if (cashbackDeltaZl < 0) {
      user.cashbackLedger.push({
        type: "refund",
        amountZl: Math.abs(cashbackDeltaZl),
        remainingZl: Math.abs(cashbackDeltaZl),
        source: "cashback_replace",
        orderId: order._id,
        createdAt: new Date(),
        expiresAt: null,
      });
    }

    // Nested remainingZl mutations on subdocs — force dirty so prize/FIFO spends persist.
    user.markModified("cashbackLedger");
    recalcUserCashbackBalanceFromLedger(user);

    await user.save();

    const prevPayment = order.payment?.toObject ? order.payment.toObject() : (order.payment || {});
    order.payment = {
      ...prevPayment,
      method: cashbackFullyPaid
        ? "cashback"
        : String(prevPayment?.method || "") === "cashback"
          ? ""
          : String(prevPayment?.method || ""),
      cashbackAppliedZl,
      cashbackRemainingToPayZl: remainingToPayZl,
      cashbackFullyPaid,
      cashbackAppliedAt: new Date(),
      cashbackRefundedAt: null,
      checkedAt: null,
      checkedByTelegramId: "",
      status: "unpaid",
    };

    await order.save();

    const freshOrder = await Order.findById(order._id).lean();

    return res.json({
      ok: true,
      order: freshOrder,
      cashbackBalance: Number(user.cashbackBalance || 0),
      cashbackAppliedZl,
      cashbackRemainingToPayZl: remainingToPayZl,
      cashbackFullyPaid,
    });
  } catch (e) {
    console.error("apply cashback error:", e);
    return res.status(500).json({ ok: false, error: "SERVER_ERROR" });
  }
});

app.post("/orders/:id/apply-promo-code", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);
    if (!telegramId) return;

    const { id } = req.params;
    const code = normalizePromoCode(req.body?.code);

    if (!code) {
      return res.status(400).json({ ok: false, error: "PROMO_NOT_FOUND" });
    }

    const order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({ ok: false, error: "ORDER_NOT_FOUND" });
    }

    if (String(order.userTelegramId || "") !== String(telegramId || "")) {
      return res.status(403).json({ ok: false, error: "FORBIDDEN" });
    }

    if (await refundAndRejectClosedOrder(order, res)) return;

    if (orderHasNyOffer(order)) {
      return res.status(400).json({
        ok: false,
        error: "NY_OFFER_NO_PROMO",
        message: "Для новогодней акции промокод недоступен.",
      });
    }

    if (Number(order.payment?.cashbackAppliedZl || 0) > 0) {
      return res.status(400).json({
        ok: false,
        error: "CASHBACK_PROMO_MUTEX",
        message: "Кэшбэк и промокод нельзя использовать одновременно",
      });
    }

    if (
      String(order.payment?.status || "") === "checking" ||
      String(order.payment?.status || "") === "paid"
    ) {
      return res.status(400).json({ ok: false, error: "PAYMENT_ALREADY_SUBMITTED" });
    }

    const existingPromoCode = normalizePromoCode(order.payment?.promoCode || "");
    const existingPromoDiscountZl = Math.max(0, Number(order.payment?.promoDiscountZl || 0));

    if (existingPromoCode && existingPromoDiscountZl > 0) {
      if (existingPromoCode === code) {
        const freshOrder = await Order.findById(order._id).lean();
        return res.json({
          ok: true,
          alreadyApplied: true,
          order: freshOrder,
          code: existingPromoCode,
          promoDiscountZl: existingPromoDiscountZl,
          cashbackRemainingToPayZl: Number(order.payment?.cashbackRemainingToPayZl || 0),
        });
      }

      return res.status(409).json({ ok: false, error: "PROMO_ALREADY_ON_ORDER" });
    }

    const orderTotalForPromo = Number(order.totalZl || 0);
    if (!isOrderTotalEligibleForPromo(orderTotalForPromo)) {
      return res.status(400).json({
        ok: false,
        error: "PROMO_MIN_ORDER_TOTAL",
        minOrderTotalZl: getPromoMinOrderTotalZl(),
        orderTotalZl: orderTotalForPromo,
      });
    }

    const promoCode = await getPromoCodeByCode(code);

    if (!promoCode || promoCode?.isActive !== true) {
      return res.status(404).json({ ok: false, error: "PROMO_NOT_FOUND" });
    }

    if (
      promoCode?.expiresAt &&
      new Date(promoCode.expiresAt).getTime() <= Date.now()
    ) {
      return res.status(400).json({ ok: false, error: "PROMO_EXPIRED" });
    }

    await reconcileUnsoldPromoUses(promoCode);
    const promoAfterReconcile = await getPromoCodeByCode(code);
    if (promoAfterReconcile) {
      Object.assign(promoCode, promoAfterReconcile);
    }

    const maxPerUser = getPromoMaxActivationsPerUser(promoCode);
    const maxGlobal = getPromoMaxActivations(promoCode);
    const openHolds = await countOpenPromoHolds(code, { excludeOrderId: order._id });

    if (
      isPromoGlobalLimitReached(promoCode) ||
      (maxGlobal > 0 &&
        Number(promoCode?.activationsCount || 0) + openHolds >= maxGlobal)
    ) {
      return res.status(409).json({ ok: false, error: "PROMO_LIMIT_REACHED" });
    }

    const amountZl = Number(promoCode?.amountZl || 0);
    if (!Number.isFinite(amountZl) || amountZl <= 0) {
      return res.status(400).json({ ok: false, error: "PROMO_NOT_FOUND" });
    }

    const orderTotalZl = Number(order.totalZl || 0);
    const cashbackAppliedZl = Math.max(0, Number(order.payment?.cashbackAppliedZl || 0));
    const payableBeforePromoZl = Number(Math.max(0, orderTotalZl - cashbackAppliedZl).toFixed(2));

    if (payableBeforePromoZl <= 0) {
      return res.status(400).json({ ok: false, error: "ORDER_ALREADY_FULLY_COVERED" });
    }

    const promoDiscountZl = Number(
      Math.min(Number(amountZl.toFixed(2)), payableBeforePromoZl).toFixed(2)
    );

    if (promoDiscountZl <= 0) {
      return res.status(400).json({ ok: false, error: "PROMO_NOT_FOUND" });
    }

    const now = new Date();
    const safeTelegramId = String(telegramId || "");

    const existingUser = await User.collection.findOne(
      { telegramId: safeTelegramId },
      { projection: { _id: 1, promoCodeActivations: 1 } }
    );
    if (!existingUser) {
      return res.status(404).json({ ok: false, error: "USER_NOT_FOUND" });
    }

    const userHolds = await countOpenPromoHolds(code, {
      excludeOrderId: order._id,
      telegramId: safeTelegramId,
    });
    const userUses = countUserPromoActivations(
      existingUser,
      promoCode,
      safeTelegramId,
      code
    );

    if (
      isPromoPerUserLimitReached(existingUser, promoCode, safeTelegramId, code) ||
      (maxPerUser > 0 && userUses + userHolds >= maxPerUser)
    ) {
      return res.status(409).json({ ok: false, error: "PROMO_ALREADY_USED", usedCode: code });
    }

    const remainingToPayZl = Number(
      Math.max(0, orderTotalZl - promoDiscountZl - cashbackAppliedZl).toFixed(2)
    );
    const cashbackFullyPaid = remainingToPayZl <= 0;
    const prevPayment = order.payment?.toObject ? order.payment.toObject() : (order.payment || {});

    order.payment = {
      ...prevPayment,
      method: cashbackFullyPaid
        ? String(prevPayment?.method || "promo")
        : String(prevPayment?.method || ""),
      promoCode: code,
      promoCodeId: String(promoCode._id || ""),
      promoDiscountZl,
      promoAppliedAt: now,
      promoUseCommittedAt: null,
      cashbackAppliedZl,
      cashbackRemainingToPayZl: remainingToPayZl,
      cashbackFullyPaid,
      status: "unpaid",
    };

    await order.save();

    const freshOrder = await Order.findById(order._id).lean();

    return res.json({
      ok: true,
      order: freshOrder,
      code,
      promoDiscountZl,
      cashbackRemainingToPayZl: remainingToPayZl,
      cashbackFullyPaid,
    });
  } catch (e) {
    console.error("apply promo code error:", e);
    return res.status(500).json({ ok: false, error: "SERVER_ERROR" });
  }
});

app.post("/orders/:id/arrived-at-pickup", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);

    if (!telegramId) return;
    const { id } = req.params;

    if (!telegramId) {
      return res.status(400).json({ ok: false, error: "telegramId is required" });
    }

    const order = await Order.findOne({ _id: id, userTelegramId: telegramId });
    if (!order) {
      return res.status(404).json({ ok: false, error: "Order not found" });
    }

    if (String(order.deliveryType || "") !== "pickup") {
      return res.status(400).json({ ok: false, error: "Only pickup orders are supported" });
    }

    if (String(order.status || "") === "completed") {
      return res.json({ ok: true, order, alreadyCompleted: true });
    }

    // Кнопка «Я на месте» доступна только после подтверждения менеджером
    // (mgr_pay_paid выставляет status = assembled).
    if (String(order.status || "").trim().toLowerCase() !== "assembled") {
      return res.status(409).json({
        ok: false,
        error: "ORDER_NOT_CONFIRMED_BY_MANAGER",
      });
    }

    const { isPickupArrivalNotifyStale } = await import(
      "../../lib/server/helpers/orderStatsDay.js"
    );
    if (isPickupArrivalNotifyStale(order)) {
      return res.status(409).json({
        ok: false,
        error: "ARRIVAL_NOTIFY_ORDER_TOO_OLD",
      });
    }

    const notifyResult = await notifyManagerClientArrived(order);

    if (!notifyResult?.ok) {
      if (notifyResult?.reason === "NO_MANAGER_MESSAGE") {
        return res.status(409).json({
          ok: false,
          error: "MANAGER_ORDER_MESSAGE_MISSING",
        });
      }
      return res.status(502).json({
        ok: false,
        error: String(notifyResult?.reason || "ARRIVAL_NOTIFY_FAILED"),
      });
    }

    order.arrivedNotifiedAt = new Date();
    await order.save();

    return res.json({ ok: true, order });
  } catch (e) {
    console.error("POST /orders/:id/arrived-at-pickup error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.post("/orders/:id/payment-check", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);

    if (!telegramId) return;
    const { id } = req.params;

    if (!telegramId) {
      return res.status(400).json({ ok: false, error: "telegramId is required" });
    }

    const order = await Order.findOne({ _id: id, userTelegramId: telegramId });
    if (!order) {
      return res.status(404).json({ ok: false, error: "Order not found" });
    }

    if (await refundAndRejectClosedOrder(order, res)) return;

    const priorPaymentStatus = String(order?.payment?.status || "")
      .trim()
      .toLowerCase();
    const priorManagerMessageId = Number(
      String(order?.payment?.managerMessageId || "").trim()
    );

    // Вже обрали оплату — не створюємо другий «прохід» і не дублюємо картку менеджеру.
    if (["checking", "awaiting", "paid"].includes(priorPaymentStatus)) {
      stopPaymentReminder(order._id);
      const awaitingArrival = Boolean(order?.payment?.awaitingArrivalConfirm);
      if (
        ["checking", "awaiting"].includes(priorPaymentStatus) &&
        !awaitingArrival &&
        !(Number.isFinite(priorManagerMessageId) && priorManagerMessageId > 0)
      ) {
        try {
          await sendOrderCreatedNotification(order, {
            skipClientNotification: true,
          });
        } catch (notifyErr) {
          console.error(
            "payment-check idempotent manager notify error:",
            notifyErr
          );
        }
      }
      try {
        await clearClientPaymentPromptButtons(order);
      } catch (clearErr) {
        console.error(
          "payment-check clearClientPaymentPromptButtons error:",
          clearErr
        );
      }
      return res.json({
        ok: true,
        order: order.toObject ? order.toObject() : order,
        alreadySubmitted: true,
        needsArrivalConfirm:
          awaitingArrival && !String(order?.arrivalTime || "").trim(),
      });
    }

    const point = await resolveOrderPaymentPoint(order);

    if (String(order?.deliveryType || "").trim().toLowerCase() === "pickup") {
      const closeBlock = getPickupPaymentCloseBlock(point);
      if (closeBlock?.blocked) {
        return res.status(400).json({
          ok: false,
          error: "POINT_CLOSING_SOON",
          closeLabel: closeBlock.closeLabel || "",
          secondsUntilClose: closeBlock.secondsUntilClose,
        });
      }
    }

    const allowedMethods = Array.isArray(point?.paymentConfig?.methods)
      ? point.paymentConfig.methods
          .filter((m) => m && m.isActive !== false)
          .map((m) => String(m.key || "").trim())
          .filter(Boolean)
      : [];

    const requestedMethod = req.body?.paymentMethod
      ? String(req.body.paymentMethod).trim()
      : "";

    const cashbackFullyPaid = Boolean(order?.payment?.cashbackFullyPaid);

    if (!requestedMethod && !cashbackFullyPaid) {
      return res.status(400).json({ ok: false, error: "paymentMethod is required" });
    }

    if (requestedMethod && requestedMethod !== "cashback" && allowedMethods.length && !allowedMethods.includes(requestedMethod)) {
      return res.status(400).json({
        ok: false,
        error: "Payment method is not available for this order",
      });
    }

    if (String(order?.payment?.status || "") === "paid") {
      return res.json({ ok: true, order });
    }

    const reserveResult = await reserveOrderReservedStock(order);
    const didReserveNow = Boolean(reserveResult?.ok && !reserveResult?.skipped);

    if (!reserveResult?.ok) {
      if (reserveResult?.reason === "OUT_OF_STOCK") {
        return res.status(409).json({
          ok: false,
          error: "OUT_OF_STOCK",
          missing: reserveResult.missing || [],
        });
      }
      return res.status(409).json({
        ok: false,
        error: String(reserveResult?.reason || "RESERVE_FAILED"),
      });
    }

    if (!order.stockReservedAt) {
      order.stockReservedAt = new Date();
    }

    const prevPayment = order.payment?.toObject
      ? order.payment.toObject()
      : (order.payment || {});

    let managerDisplayAmount = Number(req.body?.managerDisplayAmount || 0);

    // const cashbackUsedZl = Number(
    //   req.body?.cashbackUsedZl ||
    //   req.body?.cashbackAppliedZl ||
    //   prevPayment?.cashbackAppliedZl ||
    //   0
    // );

    const cashbackUsedZl = Number(prevPayment?.cashbackAppliedZl || 0);
    const promoDiscountUsedZl = Math.max(0, Number(prevPayment?.promoDiscountZl || 0));

    const fallbackCashbackRemainingToPayZl = Math.max(
      0,
      Number(order?.totalZl || 0) - Number(cashbackUsedZl || 0) - promoDiscountUsedZl
    );

    // const cashbackRemainingToPayZl = Number(
    //   req.body?.cashbackRemainingToPayZl ||
    //   prevPayment?.cashbackRemainingToPayZl ||
    //   fallbackCashbackRemainingToPayZl ||
    //   0
    // );

    const cashbackRemainingToPayZl = Number(
      fallbackCashbackRemainingToPayZl || 0
    );

    // const cashbackFullyPaidFromBody = Boolean(
    //   req.body?.paymentMethod === "cashback" || req.body?.cashbackFullyPaid === true
    // );

    const cashbackFullyPaidFromBody = Boolean(prevPayment?.cashbackFullyPaid === true);

    const finalCashbackFullyPaid = Boolean(
      cashbackFullyPaidFromBody ||
      prevPayment?.cashbackFullyPaid === true ||
      cashbackRemainingToPayZl <= 0
    );
    const managerDisplayCurrency = String(req.body?.managerDisplayCurrency || "PLN").trim() || "PLN";
    const managerDisplayRate =
      req.body?.managerDisplayRate === null ||
      req.body?.managerDisplayRate === undefined ||
      req.body?.managerDisplayRate === ""
        ? null
        : Number(req.body.managerDisplayRate || 0);

    const payablePlnForDisplay = Number(
      Number(cashbackRemainingToPayZl || 0) > 0
        ? cashbackRemainingToPayZl
        : order?.totalZl || 0
    );

    if (
      requestedMethod === "crypto" &&
      managerDisplayCurrency === "USDT" &&
      Number(managerDisplayRate || 0) > 0 &&
      payablePlnForDisplay > 0 &&
      managerDisplayAmount >= payablePlnForDisplay * 0.95
    ) {
      managerDisplayAmount = Number(
        (payablePlnForDisplay / Number(managerDisplayRate)).toFixed(2)
      );
    }

    if (
      requestedMethod === "ua_card" &&
      managerDisplayCurrency === "UAH" &&
      Number(managerDisplayRate || 0) > 0 &&
      payablePlnForDisplay > 0 &&
      managerDisplayAmount >= payablePlnForDisplay * 0.95
    ) {
      managerDisplayAmount = Number(
        (payablePlnForDisplay * Number(managerDisplayRate)).toFixed(2)
      );
    }

    const resolvedPaymentMethod = finalCashbackFullyPaid
      ? "cashback"
      : (req.body?.paymentMethod
          ? String(req.body.paymentMethod).trim()
          : (prevPayment?.method || null));

    const isCashPaymentSubmit =
      String(resolvedPaymentMethod || "").trim().toLowerCase() === "cash";

    const isPickupForArrival =
      String(order?.deliveryType || "").trim().toLowerCase() === "pickup";
    const needsArrivalConfirm =
      isPickupForArrival && !String(order?.arrivalTime || "").trim();

    order.payment = {
      ...prevPayment,
      status: isCashPaymentSubmit ? "awaiting" : "checking",
      method: resolvedPaymentMethod,
      cashChangeType: finalCashbackFullyPaid
        ? null
        : (req.body?.cashChangeType
            ? String(req.body.cashChangeType)
            : null),
      cashAmount: finalCashbackFullyPaid
        ? null
        : (req.body?.cashAmount
            ? String(req.body.cashAmount)
            : null),
      cashbackAppliedZl: Number(Number(cashbackUsedZl || 0).toFixed(2)),
      cashbackRemainingToPayZl: Number(Number(cashbackRemainingToPayZl || 0).toFixed(2)),
      cashbackFullyPaid: finalCashbackFullyPaid,
      managerDisplayAmount,
      managerDisplayCurrency,
      managerDisplayRate,
      checkedAt: new Date(),
      checkedByTelegramId: "",
      awaitingArrivalConfirm: Boolean(needsArrivalConfirm),
    };

    try {
      await order.save();
    } catch (saveErr) {
      if (didReserveNow) {
        try {
          await releaseOrderReservedStock(order, { force: true });
          order.stockReservedAt = null;
        } catch (rollbackErr) {
          console.error("payment-check reserve rollback error:", rollbackErr);
        }
      }
      throw saveErr;
    }

    stopPaymentReminder(order._id);

    if (!needsArrivalConfirm) {
      await sendOrderCreatedNotification(order, {
        skipClientNotification: true,
      });
    }

    try {
      await clearClientPaymentPromptButtons(order);
    } catch (clearErr) {
      console.error(
        "payment-check clearClientPaymentPromptButtons error:",
        clearErr
      );
    }

    if (
      !needsArrivalConfirm &&
      String(resolvedPaymentMethod || "").trim().toLowerCase() === "blik"
    ) {
      try {
        await sendClientBlikPaymentInstructions(order);
      } catch (blikNotifyErr) {
        console.error("payment-check sendClientBlikPaymentInstructions error:", blikNotifyErr);
      }
    }

    return res.json({
      ok: true,
      order,
      needsArrivalConfirm,
    });
  } catch (e) {
    console.error("POST /orders/:id/payment-check error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

/**
 * Самовивіз: після вибору оплати клієнт підтверджує час прибуття.
 * Тут же перевіряємо буфер 10 хв і надсилаємо картку менеджеру.
 */
app.post("/orders/:id/confirm-pickup-arrival", async (req, res) => {
  try {
    const telegramId = requireTrustedTelegramId(req, res);
    if (!telegramId) return;

    const { id } = req.params;
    const order = await Order.findOne({ _id: id, userTelegramId: telegramId });
    if (!order) {
      return res.status(404).json({ ok: false, error: "Order not found" });
    }
    if (await refundAndRejectClosedOrder(order, res)) return;

    if (String(order.deliveryType || "").trim().toLowerCase() !== "pickup") {
      return res.status(400).json({ ok: false, error: "NOT_PICKUP_ORDER" });
    }

    const paymentStatus = String(order?.payment?.status || "").trim().toLowerCase();
    if (!["checking", "awaiting"].includes(paymentStatus)) {
      return res.status(400).json({
        ok: false,
        error: "PAYMENT_NOT_SUBMITTED",
      });
    }

    const selectedArrivalTime = String(req.body?.arrivalTime || "").trim();
    if (!/^\d{2}:\d{2}$/.test(selectedArrivalTime)) {
      return res.status(400).json({
        ok: false,
        field: "arrivalTime",
        error: "Укажите время прибытия.",
      });
    }

    const point = await resolveOrderPaymentPoint(order);
    const openState = getPointOpenStateNow(point);
    const periods = Array.isArray(openState?.periods) ? openState.periods : [];
    const scheduleOpenFromMinutes = periods.length
      ? timeToMinutes(periods[0].openFrom)
      : openState?.openFrom
        ? timeToMinutes(openState.openFrom)
        : 0;
    const scheduleOpenToMinutes = periods.length
      ? timeToMinutes(periods[periods.length - 1].openTo)
      : openState?.openTo
        ? timeToMinutes(openState.openTo)
        : 24 * 60;

    const selectedArrivalMinutes = timeToMinutes(selectedArrivalTime);
    const minArrivalMinutes = Math.max(
      getWarsawNowMinutes() + 10,
      scheduleOpenFromMinutes
    );
    const suggestedArrivalTime = minutesToTime(minArrivalMinutes);

    if (selectedArrivalMinutes < minArrivalMinutes) {
      return res.status(400).json({
        ok: false,
        field: "arrivalTime",
        error: `До выбранного времени меньше 10 минут. Ближайшее доступное: ${suggestedArrivalTime}.`,
        minArrivalTime: suggestedArrivalTime,
        suggestedArrivalTime,
      });
    }

    if (selectedArrivalMinutes > scheduleOpenToMinutes) {
      return res.status(400).json({
        ok: false,
        field: "arrivalTime",
        error: `Выберите время прибытия не позже ${minutesToTime(scheduleOpenToMinutes)}.`,
        maxArrivalTime: minutesToTime(scheduleOpenToMinutes),
      });
    }

    const priorManagerMessageId = Number(
      String(order?.payment?.managerMessageId || "").trim()
    );
    order.arrivalTime = selectedArrivalTime;
    order.payment = {
      ...(order.payment?.toObject ? order.payment.toObject() : order.payment || {}),
      awaitingArrivalConfirm: false,
    };
    await order.save();

    if (!(Number.isFinite(priorManagerMessageId) && priorManagerMessageId > 0)) {
      await sendOrderCreatedNotification(order, {
        skipClientNotification: true,
      });
    }

    if (String(order?.payment?.method || "").trim().toLowerCase() === "blik") {
      try {
        await sendClientBlikPaymentInstructions(order);
      } catch (blikNotifyErr) {
        console.error(
          "confirm-pickup-arrival sendClientBlikPaymentInstructions error:",
          blikNotifyErr
        );
      }
    }

    return res.json({
      ok: true,
      order: order.toObject ? order.toObject() : order,
    });
  } catch (e) {
    console.error("POST /orders/:id/confirm-pickup-arrival error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.patch("/admin/orders/:id/payment-status", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const status = String(req.body?.status || "").trim();
    const checkedByTelegramId = String(req.body?.checkedByTelegramId || "").trim();

    if (!["paid", "unpaid"].includes(status)) {
      return res.status(400).json({ ok: false, error: "status must be paid or unpaid" });
    }

    const order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({ ok: false, error: "Order not found" });
    }

    if (
      status === "unpaid" &&
      order.stockReservedAt &&
      !order.stockReleasedAt &&
      !order.stockCommittedAt
    ) {
      await releaseOrderReservedStock(order);
      order.stockReleasedAt = new Date();
    }

    order.payment = {
      ...(order.payment?.toObject ? order.payment.toObject() : order.payment || {}),
      status,
      paidAt: status === "paid" ? new Date() : null,
      checkedAt: new Date(),
      checkedByTelegramId,
    };

    await order.save();
    if (
      status === "paid" &&
      String(order?.deliveryType || "") === "delivery" &&
      String(order?.deliveryMethod || "") === "courier"
    ) {
      const deliveryPromptChatId = String(
        order?.payment?.managerMessageChatId || ""
      ).trim();

      const deliveryPromptMessageIds = Array.isArray(order?.managerArrivalMessageIds)
        ? order.managerArrivalMessageIds
            .map((id) => String(id || "").trim())
            .filter(Boolean)
        : [];

      if (bot && deliveryPromptChatId && deliveryPromptMessageIds.length) {
        for (const msgId of deliveryPromptMessageIds) {
          try {
            await bot.telegram.deleteMessage(deliveryPromptChatId, Number(msgId));
          } catch (e) {
            console.error("delete courier delivery prompt on paid error:", {
              orderNo: order?.orderNo,
              chatId: deliveryPromptChatId,
              msgId,
              error: e?.message || e,
            });
          }
        }
      }

      if (deliveryPromptMessageIds.length) {
        order.managerArrivalMessageIds = [];
        await order.save();
      }
    }
    return res.json({ ok: true, order });
  } catch (e) {
    console.error("PATCH /admin/orders/:id/payment-status error:", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

}
