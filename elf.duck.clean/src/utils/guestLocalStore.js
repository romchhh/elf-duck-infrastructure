const SESSION_KEY = "elfduck_guest_session_v1";
const CART_KEY = "elfduck_guest_cart_v1";
const FAVORITES_KEY = "elfduck_guest_favorites_v1";
const PROFILE_KEY = "elfduck_guest_profile_v1";
const ORDERS_KEY = "elfduck_guest_orders_v1";
const SAVED_INPOST_KEY = "elfduck_saved_inpost_v1";
const SAVED_COURIER_KEY = "elfduck_saved_courier_v1";
/** Legacy MainPage cart (items array only) — migrated into guest cart on read */
const LEGACY_CART_ITEMS_KEY = "elfduck_cart_v1";

function safeParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function newSessionId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `g_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

export function getOrCreateGuestSessionId() {
  try {
    const existing = String(window.localStorage.getItem(SESSION_KEY) || "").trim();
    if (existing) return existing;
    const id = newSessionId();
    window.localStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return newSessionId();
  }
}

const emptyCart = () => ({
  items: [],
  checkoutPickupPointId: null,
  checkoutDeliveryType: null,
  checkoutDeliveryMethod: null,
  courierAddress: null,
  courierContactPhone: null,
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
  arrivalTime: null,
  deliveryTimeWindow: null,
  comment: "",
});

function migrateLegacyCartItems() {
  try {
    const raw = window.localStorage.getItem(LEGACY_CART_ITEMS_KEY);
    if (!raw) return null;
    const parsed = safeParse(raw, null);
    if (!Array.isArray(parsed) || !parsed.length) return null;
    window.localStorage.removeItem(LEGACY_CART_ITEMS_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function loadGuestCart() {
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    const parsed = safeParse(raw, null);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return {
        ...emptyCart(),
        ...parsed,
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    }
    const legacyItems = migrateLegacyCartItems();
    if (legacyItems) {
      const cart = { ...emptyCart(), items: legacyItems };
      saveGuestCart(cart);
      return cart;
    }
    return emptyCart();
  } catch {
    return emptyCart();
  }
}

export function saveGuestCart(cart) {
  const next = {
    ...emptyCart(),
    ...(cart && typeof cart === "object" ? cart : {}),
    items: Array.isArray(cart?.items) ? cart.items : [],
  };
  try {
    window.localStorage.setItem(CART_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function mergeGuestCartPatch(patch) {
  const current = loadGuestCart();
  return saveGuestCart({ ...current, ...(patch || {}) });
}

export function getGuestFavorites() {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    const list = safeParse(raw, []);
    return Array.isArray(list)
      ? list.map((x) => String(x).trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function setGuestFavorites(keys) {
  const list = Array.isArray(keys)
    ? keys.map((x) => String(x).trim()).filter(Boolean)
    : [];
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return list;
}

export function toggleGuestFavorite(productKey) {
  const key = String(productKey || "").trim();
  if (!key) return getGuestFavorites();
  const set = new Set(getGuestFavorites());
  if (set.has(key)) set.delete(key);
  else set.add(key);
  return setGuestFavorites(Array.from(set));
}

export function getGuestProfile() {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    const p = safeParse(raw, {});
    return {
      fullName: String(p?.fullName || "").trim(),
      phone: String(p?.phone || "").trim(),
      email: String(p?.email || "").trim(),
    };
  } catch {
    return { fullName: "", phone: "", email: "" };
  }
}

export function saveGuestProfile(profile) {
  const next = {
    fullName: String(profile?.fullName || "").trim(),
    phone: String(profile?.phone || "").trim(),
    email: String(profile?.email || "").trim(),
  };
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function getGuestSavedInpostData() {
  try {
    const raw = window.localStorage.getItem(SAVED_INPOST_KEY);
    const p = safeParse(raw, null);
    if (!p || typeof p !== "object") return null;
    const fullName = String(p.fullName || "").trim() || null;
    const firstName = String(p.firstName || "").trim() || null;
    const lastName = String(p.lastName || "").trim() || null;
    const next = {
      fullName,
      firstName,
      lastName,
      phone: String(p.phone || "").trim() || null,
      email: String(p.email || "").trim() || null,
      city: String(p.city || "").trim() || null,
      postalCode: String(p.postalCode || "").trim() || null,
      street: String(p.street || "").trim() || null,
      houseNumber: String(p.houseNumber || "").trim() || null,
      apartment: String(p.apartment || "").trim() || null,
      lockerAddress: String(p.lockerAddress || "").trim() || null,
      country: String(p.country || "").trim().toUpperCase() || null,
    };
    if (!next.fullName && !next.phone && !next.firstName) return null;
    return next;
  } catch {
    return null;
  }
}

export function saveGuestSavedInpostData(data) {
  const fullNameRaw = String(data?.fullName || "").trim();
  const firstName = String(data?.firstName || "").trim() || null;
  const lastName = String(data?.lastName || "").trim() || null;
  const fullName =
    fullNameRaw ||
    [firstName, lastName].filter(Boolean).join(" ") ||
    null;
  const next = {
    fullName,
    firstName,
    lastName,
    phone: String(data?.phone || "").trim() || null,
    email: String(data?.email || "").trim() || null,
    city: String(data?.city || "").trim() || null,
    postalCode: String(data?.postalCode || "").trim() || null,
    street: String(data?.street || "").trim() || null,
    houseNumber: String(data?.houseNumber || "").trim() || null,
    apartment: String(data?.apartment || "").trim() || null,
    lockerAddress: String(data?.lockerAddress || "").trim() || null,
    country: String(data?.country || "").trim().toUpperCase() || null,
  };
  if (!next.fullName && !next.phone && !next.firstName) return null;
  try {
    window.localStorage.setItem(SAVED_INPOST_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function getGuestSavedCourierData() {
  try {
    const raw = window.localStorage.getItem(SAVED_COURIER_KEY);
    const p = safeParse(raw, null);
    if (!p || typeof p !== "object") return null;
    const address = String(p.address || "").trim() || null;
    const phone = String(p.phone || "").trim() || null;
    const comment = String(p.comment || "").trim().slice(0, 500) || null;
    const district = String(p.district || "").trim() || null;
    if (!address && !phone) return null;
    return { address, phone, comment, district };
  } catch {
    return null;
  }
}

export function saveGuestSavedCourierData(data) {
  const address = String(data?.address || "").trim() || null;
  const phone = String(data?.phone || "").trim() || null;
  const comment = String(data?.comment || "").trim().slice(0, 500) || null;
  const district = String(data?.district || "").trim() || null;
  if (!address && !phone) return null;
  const next = { address, phone, comment, district };
  try {
    window.localStorage.setItem(SAVED_COURIER_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function getGuestOrders() {
  try {
    const raw = window.localStorage.getItem(ORDERS_KEY);
    const list = safeParse(raw, []);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function addGuestOrder(order) {
  if (!order || typeof order !== "object") return getGuestOrders();
  const id = String(order._id || order.id || order.orderNo || "").trim();
  const list = getGuestOrders().filter(
    (o) => String(o?._id || o?.id || o?.orderNo || "") !== id
  );
  list.unshift(order);
  const trimmed = list.slice(0, 50);
  try {
    window.localStorage.setItem(ORDERS_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
  return trimmed;
}

export function clearGuestCart() {
  saveGuestCart(emptyCart());
}
