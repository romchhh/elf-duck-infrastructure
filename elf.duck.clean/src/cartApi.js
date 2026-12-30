import { isGuestShopping } from "./utils/shoppingSession";
import {
  loadGuestCart,
  mergeGuestCartPatch,
  clearGuestCart,
  getGuestSavedInpostData,
} from "./utils/guestLocalStore";
import { buildApiHeaders } from "./utils/shoppingSession";
import { applyMerryOnePlusOne } from "./utils/merryOnePlusOne";
import { applyClientNyOffers } from "./utils/nyOffers.js";
import { API_URL } from "./api.js";

function notifyCartUpdated() {
  try {
    window.dispatchEvent(new Event("elf-cart-updated"));
  } catch {
    /* ignore */
  }
}

function normalizeInpostData(raw) {
  const d = raw && typeof raw === "object" ? raw : {};
  const firstName = String(d.firstName || "").trim() || null;
  const lastName = String(d.lastName || "").trim() || null;
  const fullName =
    String(d.fullName || "").trim() ||
    [firstName, lastName].filter(Boolean).join(" ") ||
    null;
  return {
    fullName,
    firstName,
    lastName,
    phone: d.phone ?? null,
    email: d.email ?? null,
    city: d.city ?? null,
    postalCode: d.postalCode ?? null,
    street: d.street ?? null,
    houseNumber: d.houseNumber ?? null,
    apartment: d.apartment ?? null,
    lockerAddress: d.lockerAddress ?? null,
    country: d.country ?? null,
  };
}

function buildLocalCartFromSave(
  items,
  checkoutPickupPointId,
  checkoutDeliveryType,
  checkoutDeliveryMethod,
  extra = {}
) {
  const current = loadGuestCart();
  return mergeGuestCartPatch({
    items: applyClientNyOffers(
      applyMerryOnePlusOne(Array.isArray(items) ? items : [])
    ),
    checkoutPickupPointId:
      checkoutPickupPointId !== undefined
        ? checkoutPickupPointId
        : current.checkoutPickupPointId,
    checkoutDeliveryType:
      checkoutDeliveryType !== undefined && checkoutDeliveryType !== null
        ? checkoutDeliveryType
        : current.checkoutDeliveryType,
    checkoutDeliveryMethod:
      checkoutDeliveryMethod !== undefined && checkoutDeliveryMethod !== null
        ? checkoutDeliveryMethod
        : current.checkoutDeliveryMethod,
    courierAddress:
      extra.courierAddress !== undefined
        ? extra.courierAddress
        : current.courierAddress,
    courierContactPhone:
      extra.courierContactPhone !== undefined
        ? extra.courierContactPhone
        : current.courierContactPhone,
    courierDistrict:
      extra.courierDistrict !== undefined
        ? extra.courierDistrict
        : current.courierDistrict,
    deliveryFeeZl:
      extra.deliveryFeeZl !== undefined
        ? Number(extra.deliveryFeeZl || 0)
        : current.deliveryFeeZl,
    inpostData:
      extra.inpostData !== undefined
        ? normalizeInpostData(extra.inpostData)
        : current.inpostData,
    arrivalTime:
      extra.arrivalTime !== undefined ? extra.arrivalTime : current.arrivalTime,
    deliveryTimeWindow:
      extra.deliveryTimeWindow !== undefined
        ? extra.deliveryTimeWindow
        : current.deliveryTimeWindow,
    comment:
      extra.comment !== undefined ? String(extra.comment || "") : current.comment,
  });
}

export async function getCart() {
  if (isGuestShopping()) {
    const cart = loadGuestCart();
    const items = applyClientNyOffers(
      applyMerryOnePlusOne(Array.isArray(cart?.items) ? cart.items : [])
    );
    if (
      JSON.stringify(items.map((it) => it.giftQty || 0)) !==
      JSON.stringify((cart?.items || []).map((it) => it.giftQty || 0))
    ) {
      mergeGuestCartPatch({ items });
    }
    return {
      ...cart,
      items,
      savedInpostData: getGuestSavedInpostData(),
    };
  }

  const r = await fetch(`${API_URL}/cart`, {
    headers: buildApiHeaders(),
  });
  const data = await r.json().catch(() => ({}));

  const cart = data?.cart ? data.cart : data;
  const base = cart || { items: [], checkoutPickupPointId: null };

  return {
    ...base,
    savedInpostData: data?.savedInpostData || null,
  };
}

export async function saveCart(
  _telegramId,
  items,
  checkoutPickupPointId,
  checkoutDeliveryType = null,
  checkoutDeliveryMethod = null,
  forceCheckoutSelection = false,
  extra = {}
) {
  if (isGuestShopping()) {
    const current = loadGuestCart();
    const cart = buildLocalCartFromSave(
      items,
      forceCheckoutSelection || checkoutPickupPointId !== undefined
        ? checkoutPickupPointId
        : current.checkoutPickupPointId,
      forceCheckoutSelection ? checkoutDeliveryType : checkoutDeliveryType,
      forceCheckoutSelection ? checkoutDeliveryMethod : checkoutDeliveryMethod,
      extra
    );
    if (forceCheckoutSelection) {
      cart.checkoutDeliveryType = checkoutDeliveryType;
      cart.checkoutDeliveryMethod = checkoutDeliveryMethod;
      cart.checkoutPickupPointId = checkoutPickupPointId;
    }
    mergeGuestCartPatch(cart);
    notifyCartUpdated();
    return { ok: true, cart };
  }

  const body = {
    items,
    checkoutPickupPointId,
    checkoutDeliveryType,
    checkoutDeliveryMethod,
    forceCheckoutSelection: !!forceCheckoutSelection,
    ...(extra && typeof extra === "object" ? extra : {}),
  };

  const r = await fetch(`${API_URL}/cart`, {
    method: "PUT",
    headers: buildApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });

  const data = await r.json().catch(() => ({}));

  if (!r.ok || data?.ok === false) {
    const err = new Error(
      data?.message ||
        data?.error ||
        `Не удалось сохранить корзину (HTTP ${r.status})`
    );
    err.meta = data?.meta || null;
    err.status = r.status;
    err.field = data?.field;
    throw err;
  }

  notifyCartUpdated();
  return data;
}

export function buildGuestConfirmPayload(cart, guestContact) {
  return {
    cart,
    guestContact: {
      fullName: String(guestContact?.fullName || "").trim(),
      phone: String(guestContact?.phone || "").trim(),
      email: String(guestContact?.email || "").trim(),
    },
  };
}

export async function clearShoppingCartAfterOrder() {
  if (isGuestShopping()) {
    clearGuestCart();
    notifyCartUpdated();
    return;
  }
}
