import React, { useState, useEffect, useRef, useMemo } from "react";
import "../styles/sideMenuLanguage.css";
import "../styles/MainPage.css";
import "../styles/CartPage.css";
import { useUser } from "../UserContext";
import { useNavigate, useLocation } from "react-router-dom";
import { haptic } from "../utils/haptics";
import { fetchProductsCached } from "../utils/productsApiCache";
import { getAggregatedStockForFlavor } from "../utils/stockByContext";
import {
  getSmartCenaCartScale,
  isSalePromoProduct,
  isLiquidSmartPriceProduct,
  isDisposableSmartPriceProduct,
  repriceCartItemsWithSmartPricing,
  getSmartDiscountPerItem as getLiquidSmartDiscountTier,
  getDisposableSmartDiscountPerItem,
  getCartridgeSmartUnitPrice as getCartridgeTierUnitPrice,
  smartCenaPieceWordRu,
  smartCenaPieceWordPl,
  smartCenaPieceWordRuUpper,
  smartCenaPieceWordPlUpper,
} from "../utils/smartPricing";
import {
  applyMerryOnePlusOne,
  lineChargeZl,
  merryGiftQtyOf,
} from "../utils/merryOnePlusOne";
import {
  applyClientNyOffers,
  getNy111CompletenessError,
  isNyOfferKey,
  NY_OFFER_111,
  NY_OFFER_POD,
  NY_POD_BUNDLES,
} from "../utils/nyOffers.js";
import {
  HOLIDAY_MIN_ORDER_TOTAL_ZL,
  holidayMinOrderShortfallZl,
  isHolidayMinOrderActive,
} from "../utils/holidayMinOrder.js";
const NY_POD_PRODUCT_KEYS = new Set(
  NY_POD_BUNDLES.map((row) => String(row.productKey || "").trim())
);

function applyCartPromos(items) {
  return applyClientNyOffers(applyMerryOnePlusOne(items));
}
import { resolveCartCardVisuals } from "../lib/productImages";
import nyBundleCartPod from "../assets/ny/cart-pod-liquid.webp";
import nyBundleCart111 from "../assets/ny/cart-111.webp";
import {
  canAcceptOrdersToday,
  formatNextOpenLabel,
  getNextDayOpenInfo,
  getPointScheduleUiState,
  getScheduleForDateKey,
  getWarsawDateKey,
  isPickupPointKey,
  isPickupScheduleDayOff,
  labelWithScheduleClosed,
} from "../utils/pickupSchedule";
import {
  DPD_COUNTRIES,
  countCartPieces,
  getDpdCountryLabel,
  isDpdCountry,
  resolveDpdDeliveryFeeZl,
} from "../utils/dpdDelivery";
import { appPath } from "../utils/appMode";
import {
  clearCheckoutReturnPath,
  setCheckoutReturnPath,
} from "../utils/appBackNavigation";
import { orderNeedsArrivalConfirm } from "../utils/orderArrivalConfirm.js";
import { guardPickupPaymentNavigation } from "../utils/pickupPaymentCloseWindow.js";
import {
  checkoutPaymentPath,
  checkoutArrivalPath,
  checkoutThanksPath,
} from "./checkout/checkoutPaths.js";

import menuIcon from "../assets/menuIcon.webp";
import BrandLogo from "../components/BrandLogo.jsx";
import NewYearFooterDecor from "../components/NewYearFooterDecor.jsx";
import NewYearGarland from "../components/NewYearGarland.jsx";
import coinIcon from "../assets/coinIcon.webp";
import swapIcon from "../assets/swapIcon.webp";
import bucketDuckIMG from "../assets/bucketDuckIMG.webp";
import historyDuckIMG from "../assets/historyDuckIMG.webp";
import managerDuckIMG from "../assets/managerDuckIMG.webp";
import refferalDucksIMG from "../assets/refferalDucksIMG.webp";
import sideMenuBackIcon from "../assets/sideMenuBackIcon.webp";
import hideSideMenuIcon from "../assets/hideSideMenuIcon.webp"
import supportDuckIMG from "../assets/supportDuckIMG.webp";
import zlotyIcon from "../assets/zlotyIcon.webp";
import cashbackCoinsIcon from "../assets/cashbackCoinsIcon.svg";
import trashIcon from "../assets/trashIcon.webp";
import uahIcon from "../assets/uahIcon.webp";
import tetherIcon from "../assets/tetherIcon.webp";
import CartInfoIcon from "../assets/CartInfoIcon.webp";

import CartSaleIcon from "../assets/CartSaleIcon.webp";

import supportIcon from "../assets/supportIcon.webp";
import telegramIcon from "../assets/telegramIcon.webp";
import duckUrlOrImport from "../assets/checkoutDuck.webp"; // можно юзать как URL, так и импортт

import courierManagerDuck from "../assets/courierManagerDuck.webp";
import inpostManagerDuck from "../assets/inpostManagerDuck.webp";
import emptyCartIMG  from "../assets/emptyCartIMG.webp"

import saveIcon from "../assets/saveIcon.webp";
import DeliveryTimeWindowPicker from "../components/checkout/DeliveryTimeWindowPicker.jsx";
import LateDeliveryAlert from "../components/checkout/LateDeliveryAlert.jsx";
import { isLateCourierDeliveryAlertDue } from "../utils/lateCourierDelivery";
import DeliveryPromoBanners from "../components/DeliveryPromoBanners.jsx";
import pickupIcon from "../assets/pickupIcon.webp";
import deliveryIcon from "../assets/deliveryIcon.webp";

import arrowIcon from "../assets/arrowIcon.webp";
import arrowBack from "../assets/arrowBack.webp";

import mokotowManagerDuckIMG from "../assets/mokotowManagerDuck.webp";
import wolaManagerDuckIMG from "../assets/wolaManagerDuck.webp";
import srodmiescieManagerDuckIMG from "../assets/srodmiescieManagerDuck.webp";
import pragaManagerDuckIMG from "../assets/pragaManagerDuck.webp";

import { getCart, saveCart, buildGuestConfirmPayload } from "../cartApi";
import { showAppAlert, showAppNotice } from "../utils/appNotice";
import { buildApiHeaders } from "../utils/shoppingSession";
import { sumCartItemQty } from "../utils/cartItemCount";
import {
  getGuestProfile,
  saveGuestProfile,
  addGuestOrder,
  getGuestSavedInpostData,
  saveGuestSavedInpostData,
  getGuestSavedCourierData,
  saveGuestSavedCourierData,
} from "../utils/guestLocalStore";
import { peekPendingCart, clearPendingCart } from "../pendingCart";
import { readProductVisualCache, writeProductVisualCache } from "../utils/visualCache";

import { flushSync } from "react-dom";

import {

  getCurrentLanguage,

  switchAppLanguage,

  t,

} from "../utils/i18n";

function buildInpostFormState(raw = {}, countryFallback = "PL") {
  const d = raw && typeof raw === "object" ? raw : {};
  const fullName = String(d.fullName || "").trim();
  const explicitFirst = String(d.firstName || "").trim();
  const explicitLast = String(d.lastName || "").trim();
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const firstName = explicitFirst || nameParts[0] || "";
  const lastName = explicitLast || nameParts.slice(1).join(" ") || "";
  const composedFull =
    fullName || [firstName, lastName].filter(Boolean).join(" ");
  return {
    fullName: composedFull,
    firstName,
    lastName,
    phone: String(d.phone || "").trim(),
    email: String(d.email || "").trim(),
    city: String(d.city || "").trim(),
    postalCode: String(d.postalCode || "").trim(),
    street: String(d.street || "").trim(),
    houseNumber: String(d.houseNumber || "").trim(),
    apartment: String(d.apartment || "").trim(),
    lockerAddress: String(d.lockerAddress || "").trim(),
    country:
      String(d.country || countryFallback || "PL")
        .trim()
        .toUpperCase() || "PL",
  };
}

function inpostDataHasUsableFields(raw) {
  const f = buildInpostFormState(raw);
  return Boolean(f.fullName || f.phone || f.firstName || f.lockerAddress);
}

function resolveInpostFullName(form = {}) {
  const fullName = String(form?.fullName || "").trim();
  if (fullName) return fullName;
  return [form?.firstName, form?.lastName]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(" ");
}

function withResolvedInpostName(form = {}, countryFallback = "PL") {
  const next = buildInpostFormState(form, countryFallback);
  const fullName = resolveInpostFullName({ ...form, ...next });
  const parts = fullName.split(/\s+/).filter(Boolean);
  return {
    ...next,
    ...form,
    fullName,
    firstName: String(form?.firstName || next.firstName || parts[0] || "").trim(),
    lastName:
      String(form?.lastName || next.lastName || parts.slice(1).join(" ") || "").trim(),
    country:
      String(form?.country || next.country || countryFallback || "PL")
        .trim()
        .toUpperCase() || "PL",
  };
}

function readLiveInpostForm(form = {}, countryFallback = "PL") {
  const next = { ...(form || {}) };
  if (typeof document === "undefined") {
    return withResolvedInpostName(next, countryFallback);
  }
  for (const key of [
    "fullName",
    "phone",
    "email",
    "city",
    "postalCode",
    "street",
    "houseNumber",
    "apartment",
    "lockerAddress",
  ]) {
    const el = document.getElementById(`inpost-field-${key}`);
    const live = String(el?.value || "").trim();
    if (live) next[key] = live;
  }
  return withResolvedInpostName(next, countryFallback);
}

/** Contact + street from profile — never auto-fill paczkomat number. */
function buildInpostSoftFillFromSaved(raw = {}, countryFallback = "PL") {
  const f = buildInpostFormState(raw, countryFallback);
  return {
    fullName: f.fullName,
    firstName: f.firstName,
    lastName: f.lastName,
    phone: f.phone,
    email: f.email,
    city: f.city,
    postalCode: f.postalCode,
    street: f.street,
    houseNumber: f.houseNumber,
    apartment: f.apartment,
    country: f.country,
    lockerAddress: "",
  };
}

function mergeInpostSoftFill(prev, soft) {
  const next = { ...(prev || {}) };
  for (const [key, value] of Object.entries(soft || {})) {
    if (key === "lockerAddress") continue;
    if (!String(next[key] || "").trim() && String(value || "").trim()) {
      next[key] = value;
    }
  }
  return next;
}

const CartPage = () => {
  const navigate = useNavigate();

  const location = useLocation();

  const orderFromState = location.state?.mode === "orderDetails"
    ? location.state?.order
    : null;

  const isOrderDetailsMode = !!orderFromState;
  /** Окрема сторінка «Данные доставки» (/cart/delivery). */
  const isDeliveryStep =
    !isOrderDetailsMode &&
    /\/cart\/delivery\/?$/.test(String(location.pathname || ""));


  const orderDetailsCashbackAppliedZl = Number(orderFromState?.payment?.cashbackAppliedZl || 0);
  const orderDetailsRemainingPln = Number(
    orderFromState?.payment?.cashbackRemainingToPayZl || orderFromState?.totalZl || 0
  );
  const orderDetailsManagerDisplayAmount = Number(orderFromState?.payment?.managerDisplayAmount || 0);
  const orderDetailsManagerDisplayCurrency = String(
    orderFromState?.payment?.managerDisplayCurrency || ""
  ).trim();

  const orderDetailsPillAmount =
    orderDetailsCashbackAppliedZl > 0
      ? orderDetailsRemainingPln
      : Number(orderFromState?.totalZl || 0);

  const orderDetailsPillCurrency = "PLN";

  const orderDetailsForeignPaymentLabel = (() => {
    const method = String(orderFromState?.payment?.method || "").trim().toLowerCase();
    const rate = Number(orderFromState?.payment?.managerDisplayRate || 0);
    const displayAmount = Number(orderDetailsManagerDisplayAmount || 0);
    const displayCurrency = orderDetailsManagerDisplayCurrency.toUpperCase();
    const payablePln = orderDetailsPillAmount;

    if (method === "crypto") {
      if (
        displayCurrency === "USDT" &&
        displayAmount > 0 &&
        displayAmount < payablePln * 0.95
      ) {
        return `${displayAmount.toFixed(2)} USDT`;
      }
      if (rate > 0 && payablePln > 0) {
        return `${(payablePln / rate).toFixed(2)} USDT`;
      }
    }

    if (method === "ua_card") {
      if (
        displayCurrency === "UAH" &&
        displayAmount > 0 &&
        displayAmount < payablePln * 0.95
      ) {
        return `${displayAmount.toFixed(2)} UAH`;
      }
      if (rate > 0 && payablePln > 0) {
        return `${(payablePln * rate).toFixed(2)} UAH`;
      }
    }

    return "";
  })();

  // --- Order details: items -> cart-like items (readonly render) ---
  const flattenOrderItemsToCartItems = (order) => {
    const out = [];
    const products = Array.isArray(order?.items) ? order.items : [];

    for (const p of products) {
      const pk = String(p?.productKey || "").trim();
      if (!pk) continue;

      const snap = {
        title1: String(p?.productTitle1 || ""),
        title2: String(p?.productTitle2 || ""),
        cardBgUrl: String(p?.cardBgUrl || ""),
        orderImgUrl: String(p?.orderImgUrl || ""),
        checkoutImgUrl: String(p?.checkoutImgUrl || ""),
      };

      const flavors = Array.isArray(p?.flavors) ? p.flavors : [];
      for (const f of flavors) {
        const fk = String(f?.flavorKey || "").trim();
        if (!fk) continue;

        out.push({
          productKey: pk,
          flavorKey: fk,
          qty: Math.max(1, Number(f?.qty || 1)),
          giftQty: Math.max(0, Number(f?.giftQty || 0)),
          unitPrice: Number(f?.unitPrice || 0),
          flavorLabel: String(f?.flavorLabel || ""),
          gradient: Array.isArray(f?.gradient) ? f.gradient.slice(0, 2) : [],
          __snapshot: snap, // fallback если товар не найден в productsByKey
        });
      }
    }

    return out;
  };

  const { user, userLoading, isGuestBrowser, telegramId: sessionTelegramId, initials, displayName, displayUsername } = useUser();

  const [avatarLoaded, setAvatarLoaded] = useState(false);
  const [mounted, setMounted] = useState(false);

  const API_URL =
    import.meta.env.VITE_API_URL ||
    "https://elfduck-api.telebots.site";

  // ================= STOCK / AVAILABILITY HELPERS =================
  const normKey = (v) =>
  String(v || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");

  const getFlavorByKey = (product, flavorKey) => {
    const fk = String(flavorKey || "").trim();
    if (!product || !fk) return null;
    return (product.flavors || []).find((f) => String(f.flavorKey || "").trim() === fk) || null;
  };

  const getStockRow = (flavor, pickupPointId) => {
    if (!flavor || !pickupPointId) return null;
    const agg = getAggregatedStockForFlavor(flavor, pickupPointId, pickupPoints);
    return { totalQty: agg.total, reservedQty: agg.reserved };
  };

  const calcAvailableQty = (row) => {
    const total = Number(row?.totalQty || 0);
    const reserved = Number(row?.reservedQty || 0);
    return Math.max(0, total - reserved);
  };

  const [scheduleClock, setScheduleClock] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setScheduleClock(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const scheduleNow = useMemo(() => new Date(scheduleClock), [scheduleClock]);

  const getTodayScheduleForPoint = (point) => {
    const dateKey = getWarsawDateKey(scheduleNow);
    return getScheduleForDateKey(point, dateKey);
  };

  const isPointAcceptingOrders = (point) =>
    Boolean(canAcceptOrdersToday(point, scheduleNow).ok);

  const getSchedulePeriods = (schedule) => {
    if (!schedule || schedule.isOpen === false) return [];

    const rawPeriods =
      (Array.isArray(schedule?.periods) && schedule.periods) ||
      (Array.isArray(schedule?.timePeriods) && schedule.timePeriods) ||
      (Array.isArray(schedule?.ranges) && schedule.ranges) ||
      (Array.isArray(schedule?.slots) && schedule.slots) ||
      [];

    const normalized = rawPeriods
      .map((p) => {
        const from = String(
          p?.openFrom ?? p?.from ?? p?.start ?? p?.startTime ?? p?.timeFrom ?? ""
        ).trim();

        const to = String(
          p?.openTo ?? p?.to ?? p?.end ?? p?.endTime ?? p?.timeTo ?? ""
        ).trim();

        if (!from || !to) return null;

        return { from, to };
      })
      .filter(Boolean)
      .sort((a, b) => timeToMinutes(a.from) - timeToMinutes(b.from));

    if (normalized.length) return normalized;

    const fallbackFrom = String(schedule?.openFrom || schedule?.from || "").trim();
    const fallbackTo = String(schedule?.openTo || schedule?.to || "").trim();

    if (fallbackFrom && fallbackTo) {
      return [{ from: fallbackFrom, to: fallbackTo }];
    }

    return [];
  };

  const applyMinArrivalOffset = (periods, offsetMinutes = 10) => {
    if (!Array.isArray(periods) || !periods.length) return periods;

    const now = getWarsawNowMinutes() + offsetMinutes;

    return periods
      .map((p) => {
        const fromMin = timeToMinutes(p.from);
        const toMin = timeToMinutes(p.to);

        // если слот уже полностью в прошлом → убираем
        if (toMin <= now) return null;

        // если начало раньше чем now → двигаем
        if (fromMin < now) {
          const hh = Math.floor(now / 60)
            .toString()
            .padStart(2, "0");
          const mm = (now % 60)
            .toString()
            .padStart(2, "0");

          return {
            ...p,
            from: `${hh}:${mm}`,
          };
        }

        return p;
      })
      .filter(Boolean);
  };

  const minutesToTime = (totalMinutes) => {
    const safeMinutes = Math.max(0, Number(totalMinutes || 0));
    const hh = String(Math.floor(safeMinutes / 60)).padStart(2, "0");
    const mm = String(safeMinutes % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  };

  const buildAvailableTimesFromPeriods = (periods, stepMinutes = 1) => {
    const list = [];

    for (const period of Array.isArray(periods) ? periods : []) {
      const fromMin = timeToMinutes(period?.from);
      const toMin = timeToMinutes(period?.to);

      if (!Number.isFinite(fromMin) || !Number.isFinite(toMin) || toMin <= fromMin) {
        continue;
      }

      const first = Math.ceil(fromMin / stepMinutes) * stepMinutes;

      const minAllowed = getWarsawNowMinutes() + 10;

      for (let minute = first; minute <= toMin; minute += stepMinutes) {

        if (minute < minAllowed) continue; // 🚫 режем все что раньше +10

        list.push(minutesToTime(minute));

      }
    }

    return Array.from(new Set(list));
  };

  const timeToMinutes = (hhmm) => {
    const [h, m] = String(hhmm || "0:0").split(":").map(Number);
    return h * 60 + m;
  };

  const getWarsawNowMinutes = () => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Warsaw",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());

    const hh = Number(parts.find((p) => p.type === "hour")?.value || 0);
    const mm = Number(parts.find((p) => p.type === "minute")?.value || 0);

    return hh * 60 + mm;
  };

  // stable key for cart item (used in availability + synced reservation accounting)
  const cartItemKey = (it) =>
    `${it?.productKey}__${it?.flavorKey}__${it?.offerKey || ""}__${it?.bundleGroupId || ""}__${
      it?.nyGift ? "g" : "p"
    }`;

  const cartLineGroupKey = (it) => {
    const offer = String(it?.offerKey || "").trim();
    const bundle = String(it?.bundleGroupId || "").trim();
    // NY offers = one cart card per bundle (not per SKU)
    if (isNyOfferKey(offer) && bundle) {
      return `ny@@${offer}@@${bundle}`;
    }
    const pk = String(it?.productKey || "").trim() || "_";
    if (!offer) return pk;
    return `${pk}@@${offer}@@${bundle || "x"}`;
  };

  // qty, которые УЖЕ сохранены на бэке (и уже сидят в reservedQty)
  const syncedCartQtyRef = useRef(new Map());

  const recentlyDeletedKeysRef = useRef(new Map());
  const stripRecentlyDeleted = (items) => {
    const map = recentlyDeletedKeysRef.current;
    if (!map.size) return items;
    const now = Date.now();
    for (const [k, exp] of map) if (exp < now) map.delete(k);
    if (!map.size) return items;
    return (Array.isArray(items) ? items : []).filter(
      (it) => !map.has(cartItemKey(it))
    );
  };

  const sumCartQty = (itemsArr) => {
    const map = new Map();
    for (const it of Array.isArray(itemsArr) ? itemsArr : []) {
      const pk = String(it?.productKey || "").trim();
      const fk = String(it?.flavorKey || "").trim();
      if (!pk || !fk) continue;
      const k = `${pk}__${fk}`;
      const q = Math.max(1, Number(it?.qty || 1));
      map.set(k, (map.get(k) || 0) + q);
    }
    return map;
  };

  const normalizeCartItemsForCompare = (itemsArr) =>
    (Array.isArray(itemsArr) ? itemsArr : [])
      .map((it) => ({
        productKey: String(it?.productKey || "").trim(),
        flavorKey: String(it?.flavorKey || "").trim(),
        qty: Math.max(1, Number(it?.qty || 1)),
        giftQty: Math.max(0, Number(it?.giftQty || 0)),
        unitPrice: Number(it?.unitPrice || 0),
        flavorLabel: String(it?.flavorLabel || ""),
        offerKey: String(it?.offerKey || ""),
        bundleGroupId: String(it?.bundleGroupId || ""),
        nyGift: Boolean(it?.nyGift),
      }))
      .sort((a, b) => {
        const ak = `${a.productKey}__${a.flavorKey}`;
        const bk = `${b.productKey}__${b.flavorKey}`;
        return ak.localeCompare(bk);
      });

  const areCartItemsEqual = (a, b) =>
    JSON.stringify(normalizeCartItemsForCompare(a)) ===
    JSON.stringify(normalizeCartItemsForCompare(b));

  const extractSavedCartPayload = (saved) => {
    if (!saved || typeof saved !== "object") {
      return { cart: null, referralFirstOrderDiscount: null };
    }

    const cart =
      saved?.cart && typeof saved.cart === "object"
        ? saved.cart
        : saved;

    const referralDiscount =
      saved?.referralFirstOrderDiscount && typeof saved.referralFirstOrderDiscount === "object"
        ? saved.referralFirstOrderDiscount
        : null;

    return {
      cart,
      referralFirstOrderDiscount: referralDiscount,
    };
  };

  // сколько максимум ЭТОМУ пользователю можно иметь в корзине по выбранному складу
  // reservedQty уже включает мой резерв, поэтому добавляем myQty обратно
  const getMaxQtyForMe = (it, contextId) => {
    if (!contextId) return 0;

    const p = productsByKey[String(it.productKey || "")] || null;
    const fl = getFlavorByKey(p, it.flavorKey);
    if (!p || !fl) return 0;

    const row = getStockRow(fl, contextId);
    const maxForMe = calcAvailableQty(row);

    const currentQty = Math.max(1, Number(it.qty || 1));
    return Math.max(currentQty, maxForMe);
  };

  const canPickupPointFulfillCart = (pickupPointId, items = cartItems) => {
    const pointId = String(pickupPointId || "").trim();
    if (!pointId) return false;

    const list = Array.isArray(items) ? items : [];
    if (!list.length) return true;

    for (const it of list) {
      const p = productsByKey[String(it?.productKey || "")] || null;
      const fl = getFlavorByKey(p, it?.flavorKey);
      if (!p || !fl) return false;

      const row = getStockRow(fl, pointId);
      const availableQty = calcAvailableQty(row);
      const neededQty = Math.max(1, Number(it?.qty || 1));

      if (availableQty < neededQty) {
        return false;
      }
    }

    return true;
  };

  const getPickupCandidatesForCart = (items = cartItems) => {
    const points = Array.isArray(visiblePickupPoints) ? visiblePickupPoints : [];

    return points.filter((point) => {
      const pointId = String(point?._id || "").trim();
      if (!pointId) return false;
      if (point?.isActive === false) return false;
      return canPickupPointFulfillCart(pointId, items);
    });
  };

  const getCartShortagesAtContext = (contextId, items = cartItems) => {
    const pointId = String(contextId || "").trim();
    if (!pointId) return [];

    const currentSum = new Map();
    for (const it of Array.isArray(items) ? items : []) {
      const pk = String(it?.productKey || "").trim();
      const fk = String(it?.flavorKey || "").trim();
      if (!pk || !fk) continue;
      const key = `${pk}__${fk}`;
      const qty = Math.max(1, Number(it?.qty || 1));
      const prev = currentSum.get(key) || {
        need: 0,
        flavorLabel: String(it?.flavorLabel || "").trim(),
      };
      currentSum.set(key, {
        need: prev.need + qty,
        flavorLabel: prev.flavorLabel || String(it?.flavorLabel || "").trim(),
      });
    }

    const missing = [];
    for (const [key, row] of currentSum.entries()) {
      const [productKey, flavorKey] = key.split("__");
      const p = productsByKey[String(productKey || "")] || null;
      const fl = getFlavorByKey(p, flavorKey);
      const have = fl ? calcAvailableQty(getStockRow(fl, pointId)) : 0;
      if (!p || !fl || have < row.need) {
        missing.push({
          productKey,
          title1: p?.title1 || "",
          title2: p?.title2 || "",
          flavorKey,
          flavorLabel: String(fl?.label || row.flavorLabel || flavorKey || "").trim(),
          need: row.need,
          have,
        });
      }
    }
    return missing;
  };

  const showTelegramWarning = (title, message) => {
    showAppNotice({
      title: String(title || ""),
      message: String(message || ""),
    });
  };

  const formatShortageLines = (missing) => {
    const list = Array.isArray(missing) ? missing : [];
    const lines = list.slice(0, 8).map((m) => {
      const title =
        [m.title1, m.title2].filter(Boolean).join(" ").trim() || m.productKey;
      const flavor = m.flavorLabel || m.flavorKey;
      if (Number(m.have || 0) <= 0) {
        return t(`• ${title} — ${flavor}`, `• ${title} — ${flavor}`);
      }
      return t(
        `• ${title} — ${flavor} (нужно: ${m.need} шт., доступно: ${m.have} шт.)`,
        `• ${title} — ${flavor} (potrzeba: ${m.need} szt., dostępne: ${m.have} szt.)`
      );
    });
    const more =
      list.length > 8
        ? t(`\n…и ещё ${list.length - 8}`, `\n…i jeszcze ${list.length - 8}`)
        : "";
    return `${lines.join("\n")}${more}`;
  };

  const showClosedFulfillmentAlert = (point, kind = "pickup") => {
    const nextLabel = formatNextOpenLabel(
      getNextDayOpenInfo(point, scheduleNow),
      t
    );
    if (kind === "delivery") {
      showTelegramWarning(
        t("⚠️ Доставка недоступна", "⚠️ Dostawa niedostępna"),
        t(
          `Сегодня этот способ доставки уже недоступен.${
            nextLabel ? ` ${nextLabel}.` : ""
          } Выберите другой способ или дождитесь 00:00.`,
          `Dziś ten sposób dostawy jest już niedostępny.${
            nextLabel ? ` ${nextLabel}.` : ""
          } Wybierz inny sposób lub poczekaj do 00:00.`
        )
      );
      return;
    }
    const place =
      point?.address || point?.title || t("точка самовывоза", "punkt odbioru");
    showTelegramWarning(
      t("⚠️ Точка недоступна", "⚠️ Punkt niedostępny"),
      t(
        `Сегодня точка «${place}» уже недоступна.${
          nextLabel ? ` ${nextLabel}.` : ""
        } Выберите другую точку или дождитесь 00:00.`,
        `Dziś punkt „${place}” jest już niedostępny.${
          nextLabel ? ` ${nextLabel}.` : ""
        } Wybierz inny punkt lub poczekaj do 00:00.`
      )
    );
  };

  const showMissingStockFulfillmentAlert = ({
    kind = "pickup",
    placeLabel,
    contextId,
  }) => {
    const missing = getCartShortagesAtContext(contextId);
    const lines = formatShortageLines(missing);
    const place = String(placeLabel || "").trim();
    showTelegramWarning(
      t("Нет в наличии", "Brak w magazynie"),
      kind === "delivery"
        ? t(
            `Для способа получения «${place}» нет выбранного вкуса или цвета:\n\n${
              lines || "—"
            }\n\nВыберите другой способ получения или измените корзину.`,
            `Dla sposobu odbioru „${place}” nie ma wybranego smaku lub koloru:\n\n${
              lines || "—"
            }\n\nWybierz inny sposób odbioru lub zmień koszyk.`
          )
        : t(
            `На точке самовывоза «${place}» нет выбранного вкуса или цвета:\n\n${
              lines || "—"
            }\n\nВыберите другую точку или измените корзину.`,
            `W punkcie odbioru „${place}” nie ma wybranego smaku lub koloru:\n\n${
              lines || "—"
            }\n\nWybierz inny punkt lub zmień koszyk.`
          )
    );
  };

  const CARTRIDGES_CATEGORY_KEYS = new Set(["cartridges"]);

  const getSmartDiscountPerItem = (unitsQty) =>
    getLiquidSmartDiscountTier(unitsQty);

  const getCartridgeSmartUnitPrice = (unitsQty, basePrice = 30) => {
    const tier = getCartridgeTierUnitPrice(unitsQty);
    return Number.isFinite(tier) && tier > 0 ? tier : Number(basePrice || 30);
  };

  const formatZlValue = (value) => {
    const num = Number(value || 0);
    return Number.isInteger(num) ? String(num) : num.toFixed(1);
  };

  const getProductCategoryKey = (product) =>
    String(product?.categoryKey || "").trim().toLowerCase();

  const getInpostEquivalentUnitsFromCartItems = (items = [], productsMap = {}) => {
    const totals = (Array.isArray(items) ? items : []).reduce(
      (acc, item) => {
        const qty = Math.max(0, Number(item?.qty || 0));
        const product = productsMap[String(item?.productKey || "").trim()] || null;
        const categoryKey = getProductCategoryKey(product);

        if (categoryKey === "liquids") {
          acc.liquids += qty;
        } else if (categoryKey === "disposables" || categoryKey === "pods") {
          acc.devices += qty;
        } else if (categoryKey === "cartridges") {
          acc.cartridges += qty;
        }

        return acc;
      },
      { liquids: 0, devices: 0, cartridges: 0 }
    );

    const liquidsUnits = totals.liquids * (7 / 20);
    const devicesUnits = totals.devices;
    const cartridgesUnits = totals.cartridges / 4;

    return Number((liquidsUnits + devicesUnits + cartridgesUnits).toFixed(4));
  };

  const resolveInpostDeliveryPricing = (

    items = [],

    productsMap = {},

    itemsSubtotalZl = 0

  ) => {

    const packageUnits = getInpostEquivalentUnitsFromCartItems(

      items,

      productsMap

    );

    const isFreeDelivery = Number(itemsSubtotalZl || 0) >= 200;

    const deliveryFeeZl = isFreeDelivery

      ? 0

      : packageUnits > 7

      ? 17

      : 12;

    return {

      packageUnits,

      deliveryFeeZl,

      isFreeDelivery,

    };

  };

  // courier
  const [courierAddress, setCourierAddress] = useState("");
  const [isEditingAddress, setIsEditingAddress] = useState(false);
  const [courierPricingStatus, setCourierPricingStatus] = useState("idle");

  const sanitizeLatinText = (value) =>

    String(value || "").replace(

      /[^A-Za-zÀ-ÖØ-öø-ÿĀ-ž'’\-\s]/g,

      ""

    );

  const sanitizeLatinAddress = (value) =>

    String(value || "").replace(

      /[^A-Za-zÀ-ÖØ-öø-ÿĀ-ž0-9'’.,\/\-\s]/g,

      ""

    );

  const sanitizePhone = (value) =>

    String(value || "").replace(

      /[^0-9+()\-\s]/g,

      ""

    );

  const sanitizeEmail = (value) =>

    String(value || "").replace(

      /[^A-Za-z0-9.!#$%&'*+/=?^_`{|}~@-]/g,

      ""

    );

  // InPost / DPD
  const [deliveryCountry, setDeliveryCountry] = useState("PL");
  const [inpostService, setInpostService] = useState("locker"); // locker | courier
  const [isInpostCountryOpen, setIsInpostCountryOpen] = useState(false);
  const [inpostForm, setInpostForm] = useState({
    fullName: "",
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    city: "",
    postalCode: "",
    street: "",
    houseNumber: "",
    apartment: "",
    lockerAddress: "",
    country: "PL",
  });

  /** Останні збережені дані InPost (з профілю / минулого замовлення). */
  const [savedInpostData, setSavedInpostData] = useState(() =>
    isGuestBrowser ? getGuestSavedInpostData() : null
  );

  /** Останні збережені дані кур’єра (Варшава). */
  const [savedCourierData, setSavedCourierData] = useState(() =>
    isGuestBrowser ? getGuestSavedCourierData() : null
  );

  const [guestProfileForm, setGuestProfileForm] = useState(() => getGuestProfile());

  const [arrivalTime, setArrivalTime] = useState(""); // "HH:MM"
  const [deliveryTimeWindow, setDeliveryTimeWindow] = useState("");
  const [lateDeliveryAlertOpen, setLateDeliveryAlertOpen] = useState(false);
  const lateDeliveryAckRef = useRef(false);
  const lateDeliveryPendingCheckoutRef = useRef(false);
  const cartCheckoutBtnRef = useRef(null);
  const [orderComment, setOrderComment] = useState("");
  const normalizedOrderComment = String(orderComment || "").slice(0, 500);
  const [courierContactPhone, setCourierContactPhone] = useState("");
  const normalizedCourierContactPhone = sanitizePhone(
    String(courierContactPhone || "").trim()
  ).slice(0, 40);

  const [deliveryType, setDeliveryType] = useState("");

  const [deliveryMethod, setDeliveryMethod] = useState("");

  // Phone + comment live inside the courier delivery card (TZ #13).
  const shouldShowOrderCommentBlock = false;

  const orderDetailsComment = String(orderFromState?.comment || "").trim();
  const orderDetailsCourierPhone = String(
    orderFromState?.courierContactPhone || ""
  ).trim();

  const shouldShowOrderDetailsCommentBlock =
    isOrderDetailsMode && (orderDetailsComment || orderDetailsCourierPhone);

  const [savedCourierDistrict, setSavedCourierDistrict] = useState("");
  const [savedDeliveryFeeZl, setSavedDeliveryFeeZl] = useState(0);
  const [isCalculatingDelivery, setIsCalculatingDelivery] = useState(false);
  const [savedCartData, setSavedCartData] = useState(null);

  const WARSAW_DELIVERY_DISTRICT_PRICES = useMemo(
    () => new Map([
      ["srodmiescie", { label: "Śródmieście", price: 20 }],
      ["wola", { label: "Wola", price: 20 }],
      ["ochota", { label: "Ochota", price: 20 }],
      ["zoliborz", { label: "Żoliborz", price: 20 }],
      ["praga-polnoc", { label: "Praga Północ", price: 20 }],
      ["mokotow", { label: "Mokotów", price: 20 }],
      ["praga-poludnie", { label: "Praga Południe", price: 20 }],
      ["bialoleka", { label: "Białołęka", price: 20 }],
      ["targowek", { label: "Targówek", price: 20 }],
      ["bielany", { label: "Bielany", price: 20 }],
      ["bemowo", { label: "Bemowo", price: 20 }],
      ["ursus", { label: "Ursus", price: 20 }],
      ["wlochy", { label: "Włochy", price: 20 }],
      ["ursynow", { label: "Ursynów", price: 20 }],
      ["wilanow", { label: "Wilanów", price: 20 }],
      ["wawer", { label: "Wawer", price: 25 }],
      ["rembertow", { label: "Rembertów", price: 25 }],
      ["wesola", { label: "Wesoła", price: 25 }],
      // --- Warsaw suburb localities (25 PLN) ---
      ["zabki", { label: "Ząbki", price: 25 }],
      ["marki", { label: "Marki", price: 25 }],
      ["zielonka", { label: "Zielonka", price: 25 }],
      ["sulejowek", { label: "Sulejówek", price: 25 }],
      ["lomianki", { label: "Łomianki", price: 25 }],
      ["stare-babice", { label: "Stare Babice", price: 25 }],
      ["babice", { label: "Babice", price: 25 }],
      ["izabelin", { label: "Izabelin", price: 25 }],
      ["raszyn", { label: "Raszyn", price: 25 }],
      ["janki", { label: "Janki", price: 25 }],
      ["falenty", { label: "Falenty", price: 25 }],
      ["lazy", { label: "Łazy", price: 25 }],
      ["magdalenka", { label: "Magdalenka", price: 25 }],
      ["michalowice", { label: "Michałowice", price: 25 }],
      ["reguly", { label: "Reguły", price: 25 }],
      ["opacz-kolonia", { label: "Opacz-Kolonia", price: 25 }],
      ["piastow", { label: "Piastów", price: 25 }],
      ["pruszkow", { label: "Pruszków", price: 25 }],
      ["ozarow-mazowiecki", { label: "Ożarów Mazowiecki", price: 25 }],
      ["piaseczno", { label: "Piaseczno", price: 25 }],
      ["jozefoslaw", { label: "Józefosław", price: 25 }],
      ["mysiadlo", { label: "Mysiadło", price: 25 }],
      ["konstancin-jeziorna", { label: "Konstancin-Jeziorna", price: 25 }],
      ["bielawa", { label: "Bielawa", price: 25 }],
      ["klaudyn", { label: "Klaudyn", price: 25 }],
      ["latchorzew", { label: "Latchorzew", price: 25 }],
    ]),
    []
  );

  const COURIER_MIN_ORDER_TOTAL_ZL = 80;
  const COURIER_FREE_DELIVERY_ZL = 200;

  // Strip common Polish street prefixes for normalization
  const stripPolishStreetPrefix = (input) =>
    String(input || "")
      .trim()
      .replace(/^\s*(?:ulica|ul\.?)\s+/i, "")
      .trim();

  const normalizeDistrictChunk = (input) =>
    stripPolishStreetPrefix(input)
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l")
      .replace(/ś/g, "s")
      .replace(/ż/g, "z")
      .replace(/ź/g, "z")
      .replace(/ć/g, "c")
      .replace(/ń/g, "n")
      .replace(/ó/g, "o")
      .replace(/ą/g, "a")
      .replace(/ę/g, "e")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");

  const resolveWarsawDeliveryPricing = async (address, itemsSubtotalZl = 0) => {
    const rawAddress = stripPolishStreetPrefix(address);

    if (!rawAddress) {
      return {
        matched: false,
        districtKey: "",
        districtLabel: null,
        deliveryFeeZl: 0,
      };
    }

    const normalizeLooseText = (input) =>
      stripPolishStreetPrefix(input)
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/ł/g, "l")
        .replace(/ś/g, "s")
        .replace(/ż/g, "z")
        .replace(/ź/g, "z")
        .replace(/ć/g, "c")
        .replace(/ń/g, "n")
        .replace(/ó/g, "o")
        .replace(/ą/g, "a")
        .replace(/ę/g, "e")
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const matchDistrictFromText = (input) => {
      const normalizedAddress = normalizeDistrictChunk(input);

      for (const [key, meta] of WARSAW_DELIVERY_DISTRICT_PRICES.entries()) {
        if (normalizedAddress.includes(key)) {
          const subtotal = Number(itemsSubtotalZl || 0);
          const isFreeDelivery = subtotal >= COURIER_FREE_DELIVERY_ZL;

          return {
            matched: true,
            districtKey: key,
            districtLabel: meta.label,
            deliveryFeeZl: isFreeDelivery ? 0 : Number(meta.price || 0),
          };
        }
      }

      return {
        matched: false,
        districtKey: "",
        districtLabel: null,
        deliveryFeeZl: 0,
      };
    };

    const normalizedRaw = normalizeLooseText(rawAddress);
    const inputTokens = normalizedRaw
      .split(" ")
      .filter(
        (token) =>
          token.length >= 3 &&
          token !== "warszawa" &&
          token !== "warsaw" &&
          token !== "poland" &&
          token !== "polska"
      );

    const inputNumberTokens = normalizedRaw.match(/\b\d+[a-z]?\b/g) || [];

    // Разрешаем прямой матч района ТОЛЬКО если пользователь реально ввёл район,
    // а не полный адрес / мусорную строку.
    // const looksLikeDistrictOnly =
    //   inputTokens.length <= 2 && inputNumberTokens.length === 0;

    // if (looksLikeDistrictOnly) {
    //   const directMatch = matchDistrictFromText(rawAddress);
    //   if (directMatch.matched) {
    //     return directMatch;
    //   }
    // }

    const directMatch = matchDistrictFromText(rawAddress);
    if (directMatch.matched) {
      return directMatch;
    }

    try {
      const query = encodeURIComponent(`${rawAddress}, Warszawa, Poland`);
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${query}`;

      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "ELF-DUCK/1.0 (delivery district lookup)",
        },
      });

      const data = await response.json().catch(() => []);
      const rows = Array.isArray(data) ? data : [];

      for (const row of rows) {
        const addr = row?.address || {};

        const cityBlob = normalizeLooseText(

          [
            addr.city,

            addr.town,

            addr.village,

            addr.municipality,

            addr.state,

            addr.suburb,

            addr.city_district,

            addr.neighbourhood,

            addr.district,

            addr.borough,

            row?.display_name,
          ]

            .filter(Boolean)

            .join(" ")

        );

        if (!cityBlob.includes("warszawa") && !cityBlob.includes("warsaw")) {
          continue;
        }

        const locationBlob = normalizeLooseText(
          [
            addr.suburb,
            addr.city_district,
            addr.neighbourhood,
            addr.district,
            addr.borough,
            addr.road,
            addr.pedestrian,
            addr.footway,
            addr.path,
            addr.cycleway,
            addr.house_number,
            addr.house,
            addr.building,
            row?.display_name,
          ]
            .filter(Boolean)
            .join(" ")
        );

        const houseNumber = normalizeLooseText(addr.house_number || "");

        // Обязательное условие: должен быть и street-like адрес, и номер/здание
        const hasMeaningfulAddress = Boolean(
          (addr.road || addr.pedestrian || addr.footway || addr.path || addr.cycleway) &&
            (addr.house_number || addr.house || addr.building)
        );

        // if (!hasMeaningfulAddress) {
        //   continue;
        // }

        // Нужно минимум 2 совпавших токена, либо все — если токенов меньше
        const matchedWordTokens = inputTokens.filter((token) =>
          locationBlob.includes(token)
        );

        const requiredMatches =
          inputTokens.length <= 1 ? 1 : Math.min(2, inputTokens.length);

        if (matchedWordTokens.length < requiredMatches) {
          continue;
        }

        // Если пользователь вводил номер дома — он тоже должен совпасть
        if (inputNumberTokens.length > 0 && houseNumber) {
          const numberMatched = inputNumberTokens.some(
            (token) =>
              houseNumber === token ||
              locationBlob.includes(` ${token} `) ||
              locationBlob.endsWith(` ${token}`)
          );

          if (!numberMatched) {
            continue;
          }
        }

        const districtCandidates = [

          addr.city_district,

          addr.suburb,

          addr.borough,

          addr.quarter,

          addr.neighbourhood,

          addr.district,

          row?.display_name,

        ].filter(Boolean);

        for (const candidate of districtCandidates) {
          const matched = matchDistrictFromText(candidate);
          if (matched.matched) {
            return matched;
          }
        }

        if (!hasMeaningfulAddress) {
          continue;
        }
      }
    } catch (e) {
      console.error("resolveWarsawDeliveryPricing geocode error:", e);
    }

    return {
      matched: false,
      districtKey: "",
      districtLabel: null,
      deliveryFeeZl: 0,
    };
  };

  const timeRef = useRef(null);

  // ================= CART STATE =================
  const [pickupPoints, setPickupPoints] = useState([]);
  const [pickupPointsLoading, setPickupPointsLoading] = useState(true);
  const pickupPointsRef = useRef([]);
  pickupPointsRef.current = pickupPoints;
  const [cartItems, setCartItems] = useState([]);
  /** productKeys with open «Выбранные вкусы» list (closed by default) */
  const [expandedCartProductKeys, setExpandedCartProductKeys] = useState(() => new Set());
  const [referralFirstOrderDiscount, setReferralFirstOrderDiscount] = useState(null);
  const [checkoutPickupPointId, setCheckoutPickupPointId] = useState(null);
  const [isPickupOpen, setIsPickupOpen] = useState(false);
  const [isFulfillmentEditorOpen, setIsFulfillmentEditorOpen] = useState(false);
  const [fulfillmentEditorType, setFulfillmentEditorType] = useState("");
  const fulfillmentEditorRef = useRef(null);
  const [productsByKey, setProductsByKey] = useState(() => readProductVisualCache());

  /** Ціни з Smart Cena одразу в UI (не чекаємо PUT /cart). */
  const pricedCartItems = useMemo(() => {
    const products = Object.values(productsByKey || {});
    const { repricedItems } = repriceCartItemsWithSmartPricing(
      cartItems,
      products
    );
    return applyCartPromos(repricedItems);
  }, [cartItems, productsByKey]);

  const headerCartCount = useMemo(
    () => sumCartItemQty(cartItems),
    [cartItems]
  );

  const orderDetailsPickupPoint = orderFromState?.pickupPointId
    ? (pickupPoints || []).find(
        (p) => String(p?._id || "") === String(orderFromState?.pickupPointId || "")
      ) || null
    : null;


  // ================= PRODUCTS REFRESH (for reservedQty updates) =================
  const productsRefreshInFlightRef = useRef(null);

  const refreshProducts = async ({ force = false } = {}) => {
    if (productsRefreshInFlightRef.current && !force) {
      return productsRefreshInFlightRef.current;
    }

    const run = (async () => {
      try {
        const list = await fetchProductsCached(API_URL, {
          active: "0",
          force: Boolean(force),
        });

        const map = {};
        for (const p of list) {
          if (!p) continue;
          const k = String(p.productKey || "").trim();
          if (!k) continue;
          map[k] = p;
        }

        setProductsByKey(map);
        writeProductVisualCache(list);
        return map;
      } catch (e) {
        console.error("products refresh failed", e);
        // ВАЖНО: не затираем productsByKey, иначе ломаем лимиты
        return null;
      } finally {
        if (productsRefreshInFlightRef.current === run) {
          productsRefreshInFlightRef.current = null;
        }
      }
    })();

    productsRefreshInFlightRef.current = run;
    return run;
  };

  // Prevent initial empty autosave before we hydrate cart from backend
  const cartHydratedRef = useRef(false);
  const [cartHydrated, setCartHydrated] = useState(false);

  const isSavingCartRef = useRef(false);
  const cartSavePendingRef = useRef(false);
  const cartSaveQueuedRef = useRef(false);
  const checkoutCartLockRef = useRef(false);
  const [cartSaveNonce, setCartSaveNonce] = useState(0);

  const waitForCartSaveIdle = async (maxMs = 4000) => {
    const started = Date.now();
    while (
      (isSavingCartRef.current || cartSavePendingRef.current) &&
      Date.now() - started < maxMs
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

  // ===== Checkout selection state (persisted in cart) =====
  // IMPORTANT: these must be declared BEFORE any useEffect that references them in dependency arrays
  // const [deliveryType, setDeliveryType] = useState("pickup"); // "pickup" | "delivery"
  // const [deliveryMethod, setDeliveryMethod] = useState("courier"); // "courier" | "inpost"
  // «Оформление заказа» step removed (#7) — cart confirms straight to payment.
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const orderSubmittingRef = useRef(false);

const selectedPickupPoint = checkoutPickupPointId
  ? pickupPoints.find((p) => String(p?._id) === String(checkoutPickupPointId)) || null
  : null;

  const courierDeliveryPoint =
    (pickupPoints || []).find(
      (p) => String(p?.key || "").trim().toLowerCase().replace(/,+$/, "") === "delivery"
    ) || null;

  const referralFirstOrderDiscountPercent = Number(referralFirstOrderDiscount?.percent || 0);

  const isReferralFirstOrderDiscountApplied =
    Boolean(referralFirstOrderDiscount?.applied) && referralFirstOrderDiscountPercent > 0;

  const isReferralFirstOrderDiscountPending =
    referralFirstOrderDiscount?.reason === "TOTAL_BELOW_65";

  const showReferralFirstOrderDiscountHeader =
    !isOrderDetailsMode &&
    (isReferralFirstOrderDiscountApplied || isReferralFirstOrderDiscountPending);

  const smartInfo = useMemo(() => {
    const items = Array.isArray(pricedCartItems) ? pricedCartItems : [];

    const bucket = {
      liquids: { key: "liquids", qty: 0, kind: "classic" },
      disposables: { key: "disposables", qty: 0, kind: "classic" },
      cartridges: { key: "cartridges", qty: 0, kind: "cartridges" },
    };

    for (const item of items) {
      // NY offer bundles are excluded from Smart Cena qty / savings
      if (isNyOfferKey(item?.offerKey)) continue;
      const pk = String(item?.productKey || "").trim();
      const cached = productsByKey[pk] || null;
      const product = {
        productKey: pk,
        categoryKey: String(
          cached?.categoryKey || item?.categoryKey || ""
        )
          .trim()
          .toLowerCase(),
        price: Number(
          cached?.price || item?.baseUnitPrice || item?.unitPrice || 0
        ),
        newBadge: String(cached?.newBadge || item?.newBadge || ""),
      };
      if (!product.categoryKey && !cached) continue;

      const categoryKey = product.categoryKey;
      const qty = Math.max(1, Number(item?.qty || 1));
      const saleFixedPrice = isSalePromoProduct(product);

      if (isLiquidSmartPriceProduct(product) && !saleFixedPrice) {
        bucket.liquids.qty += qty;
      } else if (isDisposableSmartPriceProduct(product) && !saleFixedPrice) {
        bucket.disposables.qty += qty;
      } else if (CARTRIDGES_CATEGORY_KEYS.has(categoryKey) && !saleFixedPrice) {
        bucket.cartridges.qty += qty;
      }
    }

    const pools = Object.values(bucket)
      .filter((row) => row.qty > 0)
      .map((row) => {
        const scale = getSmartCenaCartScale(row.qty);
        let projectedCurrent = 0;
        let projectedNext = 0;
        let extraToNext = 0;

        if (row.kind === "classic") {
          const discountFn =
            row.key === "disposables"
              ? getDisposableSmartDiscountPerItem
              : getSmartDiscountPerItem;
          const currentDiscount = discountFn(row.qty);
          projectedCurrent = row.qty * currentDiscount;
          if (scale.nextTier) {
            const nextDiscount = discountFn(scale.nextTier);
            projectedNext = scale.nextTier * nextDiscount;
            extraToNext = Math.max(0, projectedNext - projectedCurrent);
          }
        } else {
          const base = 30;
          projectedCurrent = Math.max(
            0,
            row.qty * (base - getCartridgeSmartUnitPrice(row.qty, base))
          );
          if (scale.nextTier) {
            projectedNext = Math.max(
              0,
              scale.nextTier *
                (base - getCartridgeSmartUnitPrice(scale.nextTier, base))
            );
            extraToNext = Math.max(0, projectedNext - projectedCurrent);
          }
        }

        return {
          ...row,
          ...scale,
          currentSavings: Number(projectedCurrent.toFixed(2)),
          projectedCurrent: Number(projectedCurrent.toFixed(2)),
          projectedNext: Number(projectedNext.toFixed(2)),
          extraToNext: Number(extraToNext.toFixed(2)),
        };
      });

    const currentSavings = Number(
      pools
        .reduce((sum, row) => sum + Number(row.currentSavings || 0), 0)
        .toFixed(2)
    );

    const climbing = pools.filter((row) => !row.isMax);
    const focusPool = (
      (climbing.length ? climbing : pools).slice().sort((a, b) => {
        if (a.nextMissing !== b.nextMissing) {
          return a.nextMissing - b.nextMissing;
        }
        return b.extraToNext - a.extraToNext;
      })[0] || null
    );

    const scale = focusPool
      ? getSmartCenaCartScale(focusPool.qty)
      : getSmartCenaCartScale(0);

    return {
      hasSmartItems: pools.length > 0,
      qty: Number(focusPool?.qty || 0),
      currentSavings,
      extraToNext: Number(focusPool?.extraToNext || 0),
      nextMissing: Number(focusPool?.nextMissing || 0),
      nextTier: focusPool?.nextTier || null,
      focusKey: focusPool?.key || "",
      isMax: Boolean(focusPool?.isMax),
      progress: scale.progress,
      stepIndex: scale.stepIndex,
      steps: scale.steps,
    };
  }, [pricedCartItems, productsByKey]);

  const goAddMoreSmart = (categoryKey = "") => {
    haptic.light();
    const key = String(categoryKey || "").trim().toLowerCase();
    navigate(appPath("/"), {
      state: {
        openCatalogView: "all",
        categoryFilter: key
          ? {
              key,
              title:
                key === "liquids"
                  ? t("Жидкости", "Płyny")
                  : key === "disposables"
                    ? t("Одноразки", "Jednorazówki")
                    : key === "cartridges"
                      ? t("Картриджи", "Kartridże")
                      : key,
            }
          : undefined,
        scrollToCatalog: true,
      },
    });
  };

  /** #13.4 / #14 Preserve cart + delivery draft; open catalog to reach free delivery. */
  const goCatalogForFreeCourierDelivery = () => {
    haptic.light();
    try {
      const draft = {
        deliveryType,
        deliveryMethod,
        deliveryCountry,
        inpostService,
        courierAddress,
        courierContactPhone,
        deliveryTimeWindow,
        orderComment,
        inpostForm,
        savedCourierDistrict,
        savedDeliveryFeeZl,
        savedAt: Date.now(),
      };
      sessionStorage.setItem(
        "elfduck_checkout_delivery_draft_v1",
        JSON.stringify(draft)
      );
    } catch {
      /* ignore quota / private mode */
    }
    setCheckoutReturnPath("/cart/delivery");
    navigate(appPath("/"), {
      state: {
        openCatalogView: "all",
        scrollToCatalog: true,
        keepCourierCheckoutDraft: true,
        returnTo: "/cart/delivery",
      },
    });
  };

  const showReferralFirstOrderDiscountAlert = () => {
    const percent = referralFirstOrderDiscountPercent || 10;
    showTelegramWarning(
      t("Реферальная скидка", "Zniżka referralowa"),
      t(
        `Скидка на первый заказ ${percent}% применена к обычным товарам. На акционные товары она не действует.`,
        `Zniżka na pierwsze zamówienie ${percent}% dotyczy zwykłych produktów. Nie obejmuje produktów promocyjnych.`
      )
    );
  };

  const todayPickupSchedule =
    deliveryType === "pickup"
      ? getTodayScheduleForPoint(selectedPickupPoint)
      : null;

  const todayCourierSchedule =
    deliveryType === "delivery" && deliveryMethod === "courier"
      ? getTodayScheduleForPoint(courierDeliveryPoint)
      : null;

  const courierTimeWindowOptions = useMemo(() => {
    if (deliveryType !== "delivery" || deliveryMethod !== "courier") return [];

    const periods = getSchedulePeriods(todayCourierSchedule);
    const nowMinutes = getWarsawNowMinutes() + 10; // +10 минут

    return periods
      .map((period) => {
        const [fromH, fromM] = period.from.split(":").map(Number);
        const [toH, toM] = period.to.split(":").map(Number);

        const fromMinutes = fromH * 60 + fromM;
        const toMinutes = toH * 60 + toM;

        // если окно уже полностью прошло — пропускаем
        if (toMinutes <= nowMinutes) return null;

        // сдвигаем начало окна
        const effectiveFrom = Math.max(fromMinutes, nowMinutes);

        const hh = String(Math.floor(effectiveFrom / 60)).padStart(2, "0");
        const mm = String(effectiveFrom % 60).padStart(2, "0");

        return {
          value: `${hh}:${mm} - ${period.to}`,
          label: `${hh}:${mm} – ${period.to}`,
          from: `${hh}:${mm}`,
          to: period.to,
        };
      })
      .filter(Boolean);
  }, [deliveryType, deliveryMethod, todayCourierSchedule]);

  const pickupArrivalTimeOptions = useMemo(() => {
    if (deliveryType !== "pickup") return [];

    const periods = applyMinArrivalOffset(getSchedulePeriods(todayPickupSchedule), 10);

    return buildAvailableTimesFromPeriods(periods, 1).map((time) => ({
      value: time,
      label: time,
    }));
  }, [deliveryType, todayPickupSchedule]);

  useEffect(() => {
    if (deliveryType !== "pickup") return;

    if (!pickupArrivalTimeOptions.length) {
      if (arrivalTime) setArrivalTime("");
      return;
    }

    const values = pickupArrivalTimeOptions.map((x) => x.value);

    if (!values.includes(arrivalTime)) {
      setArrivalTime(values[0]);
    }
  }, [deliveryType, pickupArrivalTimeOptions, arrivalTime]);

  const pickupTimeMin = (() => {
    if (!todayPickupSchedule?.isOpen || !todayPickupSchedule?.from) return "";
    if (!canAcceptOrdersToday(selectedPickupPoint, scheduleNow).ok) return "";

    const nowMinutes = getWarsawNowMinutes() + 10;

    const [fh, fm] = String(todayPickupSchedule.from).split(":").map(Number);
    const fromMinutes = fh * 60 + fm;

    // До відкриття зміни — найраніше openFrom; під час зміни — не раніше now+10
    const effectiveMin = Math.max(nowMinutes, fromMinutes);

    const hh = String(Math.floor(effectiveMin / 60)).padStart(2, "0");
    const mm = String(effectiveMin % 60).padStart(2, "0");

    return `${hh}:${mm}`;
  })();

const pickupTimeMax =
  todayPickupSchedule?.isOpen && todayPickupSchedule?.to
    ? todayPickupSchedule.to
    : "";

const cartItemsSubtotalZl = useMemo(
  () =>
    Number(
      (Array.isArray(pricedCartItems) ? pricedCartItems : []).reduce(
        (sum, item) => sum + lineChargeZl(item),
        0
      ).toFixed(2)
    ),
  [pricedCartItems]
);

const editableDeliveryPricing = useMemo(() => {
  if (deliveryType !== "delivery" || deliveryMethod !== "courier") {
    return { matched: false, districtLabel: null, deliveryFeeZl: 0 };
  }

  const itemsSubtotalZl = (Array.isArray(pricedCartItems) ? pricedCartItems : []).reduce(
    (sum, item) => sum + lineChargeZl(item),
    0
  );

  const isFreeDelivery = itemsSubtotalZl >= COURIER_FREE_DELIVERY_ZL;

  return {
    matched: Boolean(String(savedCourierDistrict || "").trim()),
    districtLabel: String(savedCourierDistrict || "").trim() || null,
    deliveryFeeZl: isFreeDelivery ? 0 : Number(savedDeliveryFeeZl || 0),
  };
}, [deliveryType, deliveryMethod, savedCourierDistrict, savedDeliveryFeeZl, pricedCartItems]);

const effectiveCourierDeliveryFeeZl = useMemo(() => {
  if (deliveryType !== "delivery" || deliveryMethod !== "courier") return 0;

  const itemsSubtotalZl = (Array.isArray(pricedCartItems) ? pricedCartItems : []).reduce(
    (sum, item) => sum + lineChargeZl(item),
    0
  );

  return itemsSubtotalZl >= COURIER_FREE_DELIVERY_ZL ? 0 : Number(savedDeliveryFeeZl || 0);
}, [deliveryType, deliveryMethod, pricedCartItems, savedDeliveryFeeZl]);

const editableDeliveryFeeZl = Number(editableDeliveryPricing?.deliveryFeeZl || 0);
const editableTotalWithDeliveryZl = Number((cartItemsSubtotalZl + editableDeliveryFeeZl).toFixed(2));

const isCourierAddressUnsupported =
  deliveryType === "delivery" &&
  deliveryMethod === "courier" &&
  !!courierAddress &&
  !isCalculatingDelivery &&
  courierPricingStatus === "unsupported";

const readonlyDeliveryFeeZl = Number(orderFromState?.deliveryFeeZl || 0);

const readonlyInpostDeliveryFeeZl = Number(orderFromState?.inpostDeliveryFeeZl || 0);

const editableInpostDeliveryFeeZl = useMemo(() => {
  if (deliveryType !== "delivery") return 0;
  if (deliveryMethod === "dpd" || isDpdCountry(deliveryCountry)) {
    return resolveDpdDeliveryFeeZl(countCartPieces(cartItems));
  }
  if (deliveryMethod !== "inpost") return 0;

  const pricing = resolveInpostDeliveryPricing(
    pricedCartItems,
    productsByKey,
    Number(
      (Array.isArray(pricedCartItems) ? pricedCartItems : []).reduce(
        (sum, item) => sum + lineChargeZl(item),
        0
      ).toFixed(2)
    )
  );

  return Number(pricing?.deliveryFeeZl || 0);
}, [deliveryType, deliveryMethod, deliveryCountry, pricedCartItems, productsByKey]);

const editableTotalWithInpostDeliveryZl = Number(
  (cartItemsSubtotalZl + editableInpostDeliveryFeeZl).toFixed(2)
);

const effectiveParcelDeliveryMethod =
  deliveryType === "delivery" &&
  (deliveryMethod === "inpost" || deliveryMethod === "dpd")
    ? isDpdCountry(deliveryCountry)
      ? "dpd"
      : "inpost"
    : deliveryMethod;

useEffect(() => {
  if (!arrivalTime) return;

  if (pickupTimeMin && arrivalTime < pickupTimeMin) {
    setArrivalTime(pickupTimeMin);
  }

  if (pickupTimeMax && arrivalTime > pickupTimeMax) {
    setArrivalTime(pickupTimeMax);
  }
}, [pickupTimeMin, pickupTimeMax]);

useEffect(() => {
  if (deliveryType !== "delivery" || deliveryMethod !== "courier") return;

  if (
    deliveryTimeWindow &&
    !courierTimeWindowOptions.some((opt) => opt.value === deliveryTimeWindow)
  ) {
    setDeliveryTimeWindow("");
  }
}, [deliveryType, deliveryMethod, deliveryTimeWindow, courierTimeWindowOptions]);

  useEffect(() => {
    if (deliveryType !== "delivery" || deliveryMethod !== "courier") return;
    if (!courierTimeWindowOptions.length) {
      if (deliveryTimeWindow) setDeliveryTimeWindow("");
      return;
    }
    if (!courierTimeWindowOptions.some((opt) => opt.value === deliveryTimeWindow)) {
      setDeliveryTimeWindow(courierTimeWindowOptions[0].value);
    }
  }, [deliveryType, deliveryMethod, courierTimeWindowOptions, deliveryTimeWindow]);

useEffect(() => {
  if (deliveryType !== "delivery" || deliveryMethod !== "courier") {
    setIsCalculatingDelivery(false);
    setCourierPricingStatus("idle");
    return;
  }

  const safeAddress = String(courierAddress || "").trim();
  if (!safeAddress) {
    setIsCalculatingDelivery(false);
    setCourierPricingStatus("idle");
    return;
  }

  if (!isCalculatingDelivery) return;

  const safeDistrict = String(savedCourierDistrict || "").trim();
  const safeFee = Number(savedDeliveryFeeZl || 0);

  if (safeDistrict) {
    setCourierPricingStatus("resolved");
    setIsCalculatingDelivery(false);
  }
}, [
  deliveryType,
  deliveryMethod,
  courierAddress,
  isCalculatingDelivery,
  savedCourierDistrict,
  savedDeliveryFeeZl,
]);

  const loadPickupPoints = async () => {
    const r = await fetch(`${API_URL}/pickup-points`, {
      headers: buildApiHeaders(),
    });
    const data = await r.json().catch(() => ({}));
    const list = Array.isArray(data) ? data : (data.pickupPoints || []);
    pickupPointsRef.current = list;
    setPickupPoints(list);
    return list;
  };

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const list = await loadPickupPoints();
        if (!alive) return;
        pickupPointsRef.current = list;
      } catch (e) {
        console.error("pickup points error", e);
      } finally {
        if (alive) setPickupPointsLoading(false);
      }
    })();

    return () => { alive = false; };
    // loadPickupPoints uses API_URL / session headers from the current render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [API_URL, sessionTelegramId]);

  useEffect(() => {
    refreshProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOrderDetailsMode) return;

    if (isGuestBrowser) {
      (async () => {
        const pending = peekPendingCart();
        const seededItems = Array.isArray(pending?.items)
          ? applyCartPromos(pending.items)
          : null;
        if (seededItems) {
          setCartItems(seededItems);
          syncedCartQtyRef.current = sumCartQty(seededItems);
        }
        if (pending?.savePromise) {
          try {
            await pending.savePromise;
          } catch {
            /* ignore */
          }
        }

        try {
          const cartResponse = await getCart();
          const cart =
            cartResponse?.cart && typeof cartResponse.cart === "object"
              ? cartResponse.cart
              : cartResponse;

          const loadedItems = applyCartPromos(
            Array.isArray(cart?.items) ? cart.items : []
          );
          setCartItems(loadedItems);
          const guestCourierSaved = getGuestSavedCourierData();
          if (guestCourierSaved) {
            setSavedCourierData(guestCourierSaved);
          }
          const guestLoadedAddress = String(
            cart?.courierAddress || guestCourierSaved?.address || ""
          );
          setCourierAddress(guestLoadedAddress);
          setDeliveryTimeWindow(String(cart?.deliveryTimeWindow || ""));
          setOrderComment(
            String(
              cart?.comment || guestCourierSaved?.comment || ""
            ).slice(0, 500)
          );
          if (guestCourierSaved?.district && !cart?.courierDistrict) {
            setSavedCourierDistrict(String(guestCourierSaved.district));
          }
          if (guestLoadedAddress) {
            setCourierPricingStatus(
              cart?.courierDistrict || guestCourierSaved?.district
                ? "resolved"
                : "idle"
            );
          }
          setCourierContactPhone(
            sanitizePhone(
              String(
                cart?.courierContactPhone ||
                  guestCourierSaved?.phone ||
                  (isGuestBrowser ? guestProfileForm?.phone : "") ||
                  ""
              )
            ).slice(0, 40)
          );
          setArrivalTime(cart?.arrivalTime || "");
          const guestSaved =
            cart?.savedInpostData ||
            cartResponse?.savedInpostData ||
            getGuestSavedInpostData();
          if (guestSaved) {
            setSavedInpostData(guestSaved);
          }
          {
            if (inpostDataHasUsableFields(cart?.inpostData)) {
              // Active cart session — keep everything, including locker.
              const filled = buildInpostFormState(cart.inpostData, "PL");
              setInpostForm((prev) => ({ ...prev, ...filled }));
              if (filled.country) setDeliveryCountry(filled.country);
              if (
                !String(
                  cart?.courierContactPhone ||
                    guestCourierSaved?.phone ||
                    guestProfileForm?.phone ||
                    ""
                ).trim() &&
                filled.phone
              ) {
                setCourierContactPhone(sanitizePhone(filled.phone).slice(0, 40));
              }
            } else if (guestSaved) {
              // Profile soft-fill: name/phone/email/street — not paczkomat.
              const soft = buildInpostSoftFillFromSaved(guestSaved, "PL");
              setInpostForm((prev) => mergeInpostSoftFill(prev, soft));
              if (soft.country) setDeliveryCountry(soft.country);
              if (
                !String(
                  cart?.courierContactPhone ||
                    guestCourierSaved?.phone ||
                    guestProfileForm?.phone ||
                    ""
                ).trim() &&
                soft.phone
              ) {
                setCourierContactPhone(sanitizePhone(soft.phone).slice(0, 40));
              }
            }
          }
          const lockedPickupId = cart?.checkoutPickupPointId || null;
          let lockedType =
            cart?.checkoutDeliveryType ||
            (lockedPickupId ? "pickup" : "delivery");
          // If a real pickup id is locked, never treat cart as delivery
          // (stale checkoutDeliveryType / missing test-point in list).
          if (lockedPickupId && lockedType !== "pickup") {
            lockedType = "pickup";
          }
          const lockedMethod = cart?.checkoutDeliveryMethod || "courier";
          setDeliveryType(lockedType);
          setDeliveryMethod(lockedMethod);
          setCheckoutPickupPointId(lockedPickupId);
          syncedCartQtyRef.current = sumCartQty(loadedItems);
        } catch (e) {
          console.error("guest cart load failed", e);
        } finally {
          clearPendingCart();
          cartHydratedRef.current = true;
          setCartHydrated(true);
        }
      })();
      return;
    }

    if (userLoading && !sessionTelegramId) return;

    (async () => {
      const telegramId = String(sessionTelegramId || "");
      if (!telegramId) {
        cartHydratedRef.current = true;
        setCartHydrated(true);
        return;
      }

      // If we arrived here right after "add to cart" on MainPage, a merged
      // items snapshot + in-flight saveCart promise are waiting in the shared
      // module buffer. Seed the UI instantly so there's no empty-cart flash.
      const pending = peekPendingCart();
      const seededItems = Array.isArray(pending?.items)
        ? applyCartPromos(pending.items)
        : null;
      if (seededItems) {
        setCartItems(seededItems);
        syncedCartQtyRef.current = sumCartQty(seededItems);
        if (pending.checkoutPickupPointId !== null && pending.checkoutPickupPointId !== undefined) {
          setCheckoutPickupPointId(pending.checkoutPickupPointId || null);
        }
        if (pending.checkoutPickupPointId) {
          setDeliveryType("pickup");
        } else if (pending.checkoutDeliveryType) {
          setDeliveryType(pending.checkoutDeliveryType);
        }
        if (pending.checkoutDeliveryMethod) setDeliveryMethod(pending.checkoutDeliveryMethod);
        if (typeof pending.courierAddress === "string") setCourierAddress(pending.courierAddress);
        if (typeof pending.courierContactPhone === "string") {
          setCourierContactPhone(
            sanitizePhone(pending.courierContactPhone).slice(0, 40)
          );
        }
        if (typeof pending.arrivalTime === "string") setArrivalTime(pending.arrivalTime);
        if (typeof pending.deliveryTimeWindow === "string") setDeliveryTimeWindow(pending.deliveryTimeWindow);
        if (pending.inpostData) {
          const filled = buildInpostFormState(pending.inpostData, "PL");
          setInpostForm((prev) => ({ ...prev, ...filled }));
          if (filled.country) setDeliveryCountry(filled.country);
        }
      }

      // Wait for the in-flight saveCart (if any) to settle before reading the
      // canonical server state so getCart sees the freshly merged items.
      if (pending?.savePromise) {
        try { await pending.savePromise; } catch {}
      }

      try {
        const cartResponse = await getCart();

        const cart =
          cartResponse?.cart && typeof cartResponse.cart === "object"
            ? cartResponse.cart
            : cartResponse;

        const referralDiscount =
          cartResponse?.referralFirstOrderDiscount &&
          typeof cartResponse.referralFirstOrderDiscount === "object"
            ? cartResponse.referralFirstOrderDiscount
            : cart?.referralFirstOrderDiscount || null;

          const nextSavedCourier =
            cartResponse?.savedCourierData || cart?.savedCourierData || null;
          if (nextSavedCourier) {
            setSavedCourierData(nextSavedCourier);
          }

          const loadedCourierAddress = String(
            cart?.courierAddress || nextSavedCourier?.address || ""
          );
          const loadedCourierDistrict = String(
            cart?.courierDistrict || nextSavedCourier?.district || ""
          );
          const loadedDeliveryFeeZl = Number(cart?.deliveryFeeZl || 0);

          setCourierAddress(loadedCourierAddress);
          setIsEditingAddress(false);
          setIsCalculatingDelivery(false);
          setDeliveryTimeWindow(String(cart?.deliveryTimeWindow || ""));
          setOrderComment(
            String(
              cart?.comment || nextSavedCourier?.comment || ""
            ).slice(0, 500)
          );
          setCourierContactPhone(
            sanitizePhone(
              String(
                cart?.courierContactPhone || nextSavedCourier?.phone || ""
              )
            ).slice(0, 40)
          );
          setSavedCourierDistrict(loadedCourierDistrict);
          setSavedDeliveryFeeZl(loadedDeliveryFeeZl);
          setSavedCartData(cart || null);

          if (!loadedCourierAddress) {
            setCourierPricingStatus("idle");
          } else {
            setCourierPricingStatus(
              loadedCourierDistrict ? "resolved" : "unsupported"
            );
          }

        const nextSavedInpost =
          cart?.savedInpostData || cartResponse?.savedInpostData || null;
        if (nextSavedInpost) {
          setSavedInpostData(nextSavedInpost);
        }

        {
          if (inpostDataHasUsableFields(cart?.inpostData)) {
            const filled = buildInpostFormState(cart.inpostData, "PL");
            setInpostForm((prev) => ({ ...prev, ...filled }));
            if (filled.country) setDeliveryCountry(filled.country);
          } else if (nextSavedInpost) {
            const soft = buildInpostSoftFillFromSaved(nextSavedInpost, "PL");
            setInpostForm((prev) => mergeInpostSoftFill(prev, soft));
            if (soft.country) setDeliveryCountry(soft.country);
          }
        }

        const loadedItems = applyCartPromos(
          Array.isArray(cart?.items) ? cart.items : []
        );
        setCartItems(loadedItems);
        setReferralFirstOrderDiscount(referralDiscount);
        setArrivalTime(cart?.arrivalTime || "");
        {
          const phoneFromCart = sanitizePhone(
            String(
              cart?.courierContactPhone || nextSavedCourier?.phone || ""
            )
          ).slice(0, 40);
          if (phoneFromCart) {
            setCourierContactPhone(phoneFromCart);
          } else {
            const fallbackPhone = sanitizePhone(
              String(
                cart?.inpostData?.phone ||
                  nextSavedInpost?.phone ||
                  ""
              )
            ).slice(0, 40);
            if (fallbackPhone) setCourierContactPhone(fallbackPhone);
          }
        }
        syncedCartQtyRef.current = sumCartQty(loadedItems);

        const lockedPickupId = cart?.checkoutPickupPointId || null;
        let lockedType =
          cart?.checkoutDeliveryType ||
          (lockedPickupId ? "pickup" : "delivery");
        if (lockedPickupId && lockedType !== "pickup") {
          lockedType = "pickup";
        }

        const lockedMethod = cart?.checkoutDeliveryMethod || "courier";

        setDeliveryType(lockedType);
        setDeliveryMethod(lockedMethod);
        setCheckoutPickupPointId(lockedPickupId);
      } catch (e) {
        console.error("cart load failed", e);
      } finally {
        clearPendingCart();
        cartHydratedRef.current = true;
        setCartHydrated(true);
      }
    })();
  }, [sessionTelegramId, userLoading, isGuestBrowser, isOrderDetailsMode]);

  // Empty cart on delivery step → back to cart
  useEffect(() => {
    if (!isDeliveryStep || !cartHydrated) return;
    if (cartItems.length > 0) return;
    clearCheckoutReturnPath();
    navigate(appPath("/cart"), { replace: true });
  }, [isDeliveryStep, cartHydrated, cartItems.length, navigate]);

  // Pickup never uses «Данные доставки» — confirm stays on /cart
  useEffect(() => {
    if (!isDeliveryStep || !cartHydrated) return;
    if (deliveryType !== "pickup") return;
    clearCheckoutReturnPath();
    navigate(appPath("/cart"), { replace: true });
  }, [isDeliveryStep, cartHydrated, deliveryType, navigate]);

  // Remember delivery step so «корзина» / add-to-cart can resume checkout
  useEffect(() => {
    if (isDeliveryStep) setCheckoutReturnPath("/cart/delivery");
  }, [isDeliveryStep]);

  // #2: change method only on cart — never keep the editor open on delivery data
  useEffect(() => {
    if (isDeliveryStep) setIsFulfillmentEditorOpen(false);
  }, [isDeliveryStep]);

  // Cart: once, open fulfillment picker if method not chosen yet
  const deliveryFulfillmentBootRef = useRef(false);
  useEffect(() => {
    if (isOrderDetailsMode || isDeliveryStep) return;
    if (!cartHydrated || deliveryFulfillmentBootRef.current) return;
    if (deliveryType) {
      deliveryFulfillmentBootRef.current = true;
      return;
    }
    deliveryFulfillmentBootRef.current = true;
    setFulfillmentEditorType("pickup");
    setIsFulfillmentEditorOpen(true);
  }, [isDeliveryStep, cartHydrated, deliveryType, isOrderDetailsMode]);

  // #13/#14: restore delivery draft after «В КАТАЛОГ» (session backup)
  useEffect(() => {
    if (isOrderDetailsMode || !cartHydrated) return;
    let raw = "";
    try {
      raw = sessionStorage.getItem("elfduck_checkout_delivery_draft_v1") || "";
    } catch {
      return;
    }
    if (!raw) return;
    try {
      const draft = JSON.parse(raw);
      if (!draft || typeof draft !== "object") return;
      const ageMs = Date.now() - Number(draft.savedAt || 0);
      if (ageMs > 6 * 60 * 60 * 1000) {
        sessionStorage.removeItem("elfduck_checkout_delivery_draft_v1");
        return;
      }
      if (draft.deliveryType) setDeliveryType(String(draft.deliveryType));
      if (draft.deliveryMethod) setDeliveryMethod(String(draft.deliveryMethod));
      if (draft.deliveryCountry) setDeliveryCountry(String(draft.deliveryCountry));
      if (draft.inpostService) setInpostService(String(draft.inpostService));
      if (typeof draft.courierAddress === "string") {
        setCourierAddress(draft.courierAddress);
      }
      if (typeof draft.courierContactPhone === "string") {
        setCourierContactPhone(
          sanitizePhone(draft.courierContactPhone).slice(0, 40)
        );
      }
      if (typeof draft.deliveryTimeWindow === "string") {
        setDeliveryTimeWindow(draft.deliveryTimeWindow);
      }
      if (typeof draft.orderComment === "string") {
        setOrderComment(String(draft.orderComment).slice(0, 500));
      }
      if (draft.inpostForm && typeof draft.inpostForm === "object") {
        setInpostForm((prev) => ({ ...prev, ...draft.inpostForm }));
      }
      if (typeof draft.savedCourierDistrict === "string") {
        setSavedCourierDistrict(draft.savedCourierDistrict);
      }
      if (Number.isFinite(Number(draft.savedDeliveryFeeZl))) {
        setSavedDeliveryFeeZl(Number(draft.savedDeliveryFeeZl) || 0);
      }
      sessionStorage.removeItem("elfduck_checkout_delivery_draft_v1");
    } catch {
      try {
        sessionStorage.removeItem("elfduck_checkout_delivery_draft_v1");
      } catch {
        /* ignore */
      }
    }
  }, [cartHydrated, isOrderDetailsMode]);

  useEffect(() => {
    const telegramId = String(user?.telegramId || "");
    if (!telegramId && !isGuestBrowser) return;
    if (!cartHydratedRef.current) return;

    cartSavePendingRef.current = true;
    const t = setTimeout(() => {
      cartSavePendingRef.current = false;
      if (isOrderDetailsMode) return;
      if (checkoutCartLockRef.current) return;

      // не запускаем параллельные сохранения
      if (isSavingCartRef.current) {
        cartSaveQueuedRef.current = true;
        return;
      }

      const canLockCheckout =
        deliveryType === "delivery" || (deliveryType === "pickup" && !!checkoutPickupPointId);

      const checkoutTypeToSend = canLockCheckout ? deliveryType : null;
      const checkoutMethodToSend =
        canLockCheckout && checkoutTypeToSend === "delivery" ? deliveryMethod : null;

      // снимок того, что реально отправили
      const itemsSnapshot = cartItems;

      isSavingCartRef.current = true;

      (async () => {
        try {
          const saved = await saveCart(
            telegramId,
            itemsSnapshot,
            checkoutPickupPointId,
            checkoutTypeToSend,
            checkoutMethodToSend,
            canLockCheckout,
            {
              courierAddress,
              courierDistrict: editableDeliveryPricing?.districtLabel || null,
              deliveryFeeZl: editableDeliveryFeeZl,
              inpostData: withResolvedInpostName(inpostForm, deliveryCountry),
              deliveryCountry,
              inpostService:
                effectiveParcelDeliveryMethod === "inpost"
                  ? inpostService
                  : null,
              inpostDeliveryFeeZl:
                effectiveParcelDeliveryMethod === "inpost"
                  ? editableInpostDeliveryFeeZl
                  : 0,
              dpdDeliveryFeeZl:
                effectiveParcelDeliveryMethod === "dpd"
                  ? editableInpostDeliveryFeeZl
                  : 0,
              dpdPackagePieces:
                effectiveParcelDeliveryMethod === "dpd"
                  ? countCartPieces(cartItems)
                  : 0,
              arrivalTime: deliveryType === "pickup" ? "" : arrivalTime,
              deliveryTimeWindow,
              comment: normalizedOrderComment,
              courierContactPhone: normalizedCourierContactPhone || null,
            }
          );


          const {
            cart: savedCart,
            referralFirstOrderDiscount: savedReferralFirstOrderDiscount,
          } = extractSavedCartPayload(saved);

          const nextSavedCourierDistrict = String(savedCart?.courierDistrict || "");
          const nextSavedDeliveryFeeZl = Number(savedCart?.deliveryFeeZl || 0);

          setSavedCourierDistrict(nextSavedCourierDistrict);
          setSavedDeliveryFeeZl(nextSavedDeliveryFeeZl);
          setSavedCartData(savedCart || null);

          if (String(savedCart?.courierAddress || courierAddress || "").trim()) {
            setCourierPricingStatus(
              nextSavedCourierDistrict ? "resolved" : "unsupported"
            );
          } else {
            setCourierPricingStatus("idle");
          }

          const savedItems = applyCartPromos(
            Array.isArray(savedCart?.items) ? savedCart.items : itemsSnapshot
          );

          if (savedReferralFirstOrderDiscount) {
            setReferralFirstOrderDiscount(savedReferralFirstOrderDiscount);
          }

          // ✅ теперь эти qty/цены точно уже такие, как их пересчитал бэк
          syncedCartQtyRef.current = sumCartQty(savedItems);

          // если бэк пересчитал smart-price / giftQty / qty — сразу отражаем это в UI
          // сравниваем со snapshot отправки, а не со stale cartItems из замыкания
          if (!areCartItemsEqual(savedItems, itemsSnapshot)) {
            setCartItems(savedItems);
          }

          // если бэк вернул актуальные checkout-поля — синхронизируем их тоже
          if (savedCart) {
            const savedPickupPointId = savedCart?.checkoutPickupPointId || null;
            const savedDeliveryType = savedCart?.checkoutDeliveryType || null;
            const savedDeliveryMethod = savedCart?.checkoutDeliveryMethod || null;

            if (savedPickupPointId !== checkoutPickupPointId) {
              setCheckoutPickupPointId(savedPickupPointId);
            }
            if (savedDeliveryType && savedDeliveryType !== deliveryType) {
              setDeliveryType(savedDeliveryType);
            }
            if (savedDeliveryMethod && savedDeliveryMethod !== deliveryMethod) {
              setDeliveryMethod(savedDeliveryMethod);
            }
          }

          // ✅ подтягиваем свежий reserved/total чтобы + сразу работал правильно
          await refreshProducts();
        } catch (e) {
          console.error("cart save failed", e);
        } finally {
          isSavingCartRef.current = false;
          if (cartSaveQueuedRef.current && !checkoutCartLockRef.current) {
            cartSaveQueuedRef.current = false;
            setCartSaveNonce((n) => n + 1);
          }
        }
      })();
    }, 200);

    return () => {
      cartSavePendingRef.current = false;
      clearTimeout(t);
    };
  }, [cartItems, checkoutPickupPointId, deliveryType, deliveryMethod, courierAddress, courierContactPhone, inpostForm, arrivalTime, deliveryTimeWindow, orderComment, user?.telegramId, isGuestBrowser, isOrderDetailsMode, cartHydrated, cartSaveNonce]);


  /* ================= SIDE MENU STATE ================= */

  const [menuVisible, setMenuVisible] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMenuClosing, setIsMenuClosing] = useState(false);

      const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  
      const [language, setLanguage] = useState(() => getCurrentLanguage());

  const openMenu = () => {
    if (menuVisible) return;
    setMenuVisible(true);
    requestAnimationFrame(() => setIsMenuOpen(true));
  };

  const closeMenu = () => {
    if (isMenuClosing) return;
    setIsMenuClosing(true);
    setIsMenuOpen(false);
    setTimeout(() => {
      setMenuVisible(false);
      setIsMenuClosing(false);
    }, 280);
  };

      const selectLanguage = async (nextLanguage) => {
        haptic.light();
        setLanguageMenuOpen(false);
        await switchAppLanguage(nextLanguage);
    };

  useEffect(() => {
    setArrivalTime("");
  }, [deliveryType, checkoutPickupPointId]);

  useEffect(() => {
    document.body.style.overflow = menuVisible ? "hidden" : "";
  }, [menuVisible]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && closeMenu();
    if (isMenuOpen) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMenuOpen]);

  // красивое имя текущего склада/точки (для текста warning)
  const getCheckoutContextLabel = () => {
    if (deliveryType === "pickup") {
      const pp = checkoutPickupPointId
        ? pickupPoints.find((p) => String(p._id) === String(checkoutPickupPointId))
        : null;
      return pp?.address || "Самовывоз";
    }
    return deliveryMethod === "inpost" ? t("Доставка — InPost", "Dostawa — InPost") : t("Доставка — Курьер", "Dostawa — Kurier");
  };

  // сколько реально доступно на выбранном складе (total - reserved)
  const getAvailableQtyForItem = (it, contextId) => {
    if (!contextId) return 0;

    const p = productsByKey[String(it.productKey || "")] || null;
    const fl = getFlavorByKey(p, it.flavorKey);
    if (!p || !fl) return 0;

    const row = getStockRow(fl, contextId);
    return calcAvailableQty(row);
  };

  // список складов/точек, где этот вкус доступен (для варнинга)
const getAvailabilityByLocations = (it) => {
  const p = productsByKey[String(it.productKey || "")] || null;
  const fl = getFlavorByKey(p, it.flavorKey);
  if (!p || !fl) return [];

  const out = [];

  for (const pp of Array.isArray(pickupPoints) ? pickupPoints : []) {
    const ppId = pp?._id ? String(pp._id) : "";
    if (!ppId) continue;

    const row = getStockRow(fl, ppId);
    const available = calcAvailableQty(row);

    if (available <= 0) continue;

    const k = normKey(pp?.key);
    const label =
      k === "delivery"
        ? t("Доставка — Курьер", "Dostawa — Kurier")
        : k === "delivery-2"
          ? t("Доставка — InPost", "Dostawa — InPost")
          : (pp?.address || pp?.title || "Точка");

    out.push({ pickupPointId: ppId, label, available });
  }

  out.sort((a, b) => (b.available || 0) - (a.available || 0));
  return out;
};

const incQty = (key) => {
  setCartItems((prev) => {
    const it = prev.find((x) => cartItemKey(x) === key);
    if (!it) return prev;

    const contextId = getStockContextIdFor({
      type: deliveryType,
      method: deliveryMethod,
      pickupPointId: checkoutPickupPointId,
    });

    const currentQty = Math.max(1, Number(it.qty || 1));
    const nextQty = currentQty + 1;

    if (!contextId) {
      showTelegramWarning(
        t("⚠️ Выберите точку", "⚠️ Wybierz punkt"),
        deliveryType === "pickup"
          ? t("Сначала выберите точку самовывоза, чтобы проверить наличие и добавить товар.", "Najpierw wybierz punkt odbioru, aby sprawdzić dostępność i dodać produkt.")
          : t("Склад доставки ещё не загрузился. Подождите секунду и попробуйте снова.", "Magazyn dostawy jeszcze się nie załadował. Poczekaj chwilę i spróbuj ponownie.")
      );
      return prev;
    }

    const bundleId =
      String(it.offerKey || "").trim() === "ny-pod-liquid"
        ? String(it.bundleGroupId || "").trim()
        : "";
    const bundleSiblings = bundleId
      ? prev.filter((row) => String(row.bundleGroupId || "").trim() === bundleId)
      : [it];
    const maxForMe = Math.min(
      ...bundleSiblings.map((row) => Number(getMaxQtyForMe(row, contextId)))
    );

    if (!Number.isFinite(maxForMe) || nextQty > maxForMe) {
      const r = resolveProduct(it);
      const title =
        [r.title1, r.title2].filter(Boolean).join(" ").trim() || it.productKey;
      const flavorLabel = it.flavorLabel || it.flavorKey;
      const currentLabel = getCheckoutContextLabel();

      const locations = getAvailabilityByLocations(it);
      const other = locations
        .filter((x) => String(x.pickupPointId) !== String(contextId))
        .slice(0, 6);

      const otherText = other.length
        ? t("\\n\\nГде ещё есть в наличии:\\n", "\\n\\nGdzie jeszcze jest dostępność:\\n") +
          other.map((x) => `• ${x.label}: ${x.available} шт.`).join("\n")
        : t("\\n\\nВ других точках сейчас тоже нет доступного наличия.", "\\n\\nW innych punktach również nie ma teraz dostępnej ilości.");

      showTelegramWarning(
        t("⚠️ Достигнут максимум", "⚠️ Osiągnięto maksimum"),
        t(
          `Вы достигли максимального доступного наличия на «${currentLabel}».\n` +
            `Максимум в корзине по этой позиции: ${Math.max(0, Number(maxForMe || 0))} шт.\n\n` +
            `${title} — ${flavorLabel}` +
            otherText +
            `\n\nПопробуйте сменить точку/способ получения, чтобы заказать больше.`,
          `Osiągnięto maksymalną dostępną ilość dla „${currentLabel}”.\n` +
            `Maksimum w koszyku dla tej pozycji: ${Math.max(0, Number(maxForMe || 0))} szt.\n\n` +
            `${title} — ${flavorLabel}` +
            otherText +
            `\n\nSpróbuj zmienić punkt lub sposób odbioru, aby zamówić więcej.`
        )
      );

      return prev;
    }

    return applyCartPromos(
      prev.map((x) => {
        if (
          bundleId &&
          String(x.bundleGroupId || "").trim() === bundleId
        ) {
          return { ...x, qty: nextQty };
        }
        return cartItemKey(x) === key ? { ...x, qty: nextQty } : x;
      })
    );
  });
};

  const decQty = (key) => {
    setCartItems((prev) => {
      const it = prev.find((x) => cartItemKey(x) === key);
      if (!it) return prev;

      const currentQty = Math.max(1, Number(it.qty || 1));
      if (currentQty <= 1) return prev;
      const nextQty = currentQty - 1;
      const bundleId =
        String(it.offerKey || "").trim() === "ny-pod-liquid"
          ? String(it.bundleGroupId || "").trim()
          : "";

      return applyCartPromos(
        prev.map((x) => {
          if (bundleId && String(x.bundleGroupId || "").trim() === bundleId) {
            return { ...x, qty: nextQty };
          }
          return cartItemKey(x) === key ? { ...x, qty: nextQty } : x;
        })
      );
    });
  };

  const toggleCartFlavorsExpanded = (productKey) => {
    const pk = String(productKey || "").trim();
    if (!pk) return;
    haptic.light();
    setExpandedCartProductKeys((prev) => {
      const next = new Set(prev);
      if (next.has(pk)) next.delete(pk);
      else next.add(pk);
      return next;
    });
  };

  const removeItem = async (key) => {
    haptic.heavy();

    const safeKey = String(key || "").trim();
    if (!safeKey) return;

    const telegramId = String(user?.telegramId || "").trim();
    if (!telegramId) {
      setCartItems((prev) => {
        const removed = prev.find((it) => cartItemKey(it) === safeKey);
        const removedOffer = String(removed?.offerKey || "").trim();
        const removedBundle = String(removed?.bundleGroupId || "").trim();
        const dropWholeNy111 =
          removedOffer === NY_OFFER_111 && Boolean(removedBundle);
        return applyCartPromos(
          prev.filter((it) => {
            if (dropWholeNy111) {
              return !(
                String(it?.offerKey || "").trim() === NY_OFFER_111 &&
                String(it?.bundleGroupId || "").trim() === removedBundle
              );
            }
            return cartItemKey(it) !== safeKey;
          })
        );
      });
      return;
    }

    const removed = cartItems.find((it) => cartItemKey(it) === safeKey);
    const removedOffer = String(removed?.offerKey || "").trim();
    const removedBundle = String(removed?.bundleGroupId || "").trim();
    const dropWholeNy111 =
      removedOffer === NY_OFFER_111 && Boolean(removedBundle);
    const nextItems = applyCartPromos(
      cartItems.filter((it) => {
        if (dropWholeNy111) {
          return !(
            String(it?.offerKey || "").trim() === NY_OFFER_111 &&
            String(it?.bundleGroupId || "").trim() === removedBundle
          );
        }
        return cartItemKey(it) !== safeKey;
      })
    );

    // optimistic UI
    setCartItems(nextItems);

    try {
      const canLockCheckout =
        deliveryType === "delivery" || (deliveryType === "pickup" && !!checkoutPickupPointId);

      const checkoutTypeToSend = canLockCheckout ? deliveryType : null;
      const checkoutMethodToSend =
        canLockCheckout && checkoutTypeToSend === "delivery" ? deliveryMethod : null;

      isSavingCartRef.current = true;

      const saved = await saveCart(
        telegramId,
        nextItems,
        checkoutPickupPointId,
        checkoutTypeToSend,
        checkoutMethodToSend,
        canLockCheckout,
        {
          courierAddress,
          courierDistrict: editableDeliveryPricing?.districtLabel || null,
          deliveryFeeZl: editableDeliveryFeeZl,
          inpostData: withResolvedInpostName(inpostForm, deliveryCountry),
          arrivalTime,
          deliveryTimeWindow,
          comment: normalizedOrderComment,
          courierContactPhone: normalizedCourierContactPhone || null,
        }
      );


      const {
        cart: savedCart,
        referralFirstOrderDiscount: savedReferralFirstOrderDiscount,
      } = extractSavedCartPayload(saved);

      const nextSavedCourierDistrict = String(savedCart?.courierDistrict || "");
      const nextSavedDeliveryFeeZl = Number(savedCart?.deliveryFeeZl || 0);

      setSavedCourierDistrict(nextSavedCourierDistrict);
      setSavedDeliveryFeeZl(nextSavedDeliveryFeeZl);
      setSavedCartData(savedCart || null);

      if (String(savedCart?.courierAddress || courierAddress || "").trim()) {
        setCourierPricingStatus(
          nextSavedCourierDistrict || nextSavedDeliveryFeeZl > 0 ? "resolved" : "unsupported"
        );
      } else {
        setCourierPricingStatus("idle");
      }

      const savedItems = Array.isArray(savedCart?.items) ? savedCart.items : nextItems;

      if (savedReferralFirstOrderDiscount) {
        setReferralFirstOrderDiscount(savedReferralFirstOrderDiscount);
      }

      syncedCartQtyRef.current = sumCartQty(savedItems);
      setCartItems(savedItems);

      if (savedCart) {
        const savedPickupPointId = savedCart?.checkoutPickupPointId || null;
        const savedDeliveryType = savedCart?.checkoutDeliveryType || null;
        const savedDeliveryMethod = savedCart?.checkoutDeliveryMethod || null;

        if (savedPickupPointId !== checkoutPickupPointId) {
          setCheckoutPickupPointId(savedPickupPointId);
        }
        if (savedDeliveryType && savedDeliveryType !== deliveryType) {
          setDeliveryType(savedDeliveryType);
        }
        if (savedDeliveryMethod && savedDeliveryMethod !== deliveryMethod) {
          setDeliveryMethod(savedDeliveryMethod);
        }
      }

      await refreshProducts();
    } catch (e) {
      console.error("removeItem save failed", e);

      try {
      const cartResponse = await getCart();

      const cart =
        cartResponse?.cart && typeof cartResponse.cart === "object"
          ? cartResponse.cart
          : cartResponse;

      const syncedItems = Array.isArray(cart?.items) ? cart.items : [];
      const syncedCourierDistrict = String(cart?.courierDistrict || "");
      const syncedDeliveryFeeZl = Number(cart?.deliveryFeeZl || 0);

      syncedCartQtyRef.current = sumCartQty(syncedItems);
      setCartItems(syncedItems);
      setSavedCourierDistrict(syncedCourierDistrict);
      setSavedDeliveryFeeZl(syncedDeliveryFeeZl);
      setSavedCartData(cart || null);
      setReferralFirstOrderDiscount(
        cartResponse?.referralFirstOrderDiscount || cart?.referralFirstOrderDiscount || null
      );

      if (String(cart?.courierAddress || courierAddress || "").trim()) {
        setCourierPricingStatus(
          syncedCourierDistrict || syncedDeliveryFeeZl > 0 ? "resolved" : "unsupported"
        );
      } else {
        setCourierPricingStatus("idle");
      }
      } catch (syncErr) {
        console.error("removeItem resync failed", syncErr);
      }
    } finally {
      isSavingCartRef.current = false;
    }
  };

  /** Remove every flavor line of one product model from the cart. */
  const removeProductGroup = async (productKey) => {
    haptic.heavy();
    const pk = String(productKey || "").trim();
    if (!pk) return;

    const telegramId = String(user?.telegramId || "").trim();
    const filterGroup = (arr) => {
      const sample = (arr || []).find((it) => cartLineGroupKey(it) === pk);
      const bundle = String(sample?.bundleGroupId || "").trim();
      return applyCartPromos(
        (arr || []).filter((it) => {
          if (bundle && String(it?.bundleGroupId || "").trim() === bundle) return false;
          return cartLineGroupKey(it) !== pk;
        })
      );
    };

    setExpandedCartProductKeys((prev) => {
      const next = new Set(prev);
      next.delete(pk);
      return next;
    });

    if (!telegramId) {
      setCartItems((prev) => filterGroup(prev));
      return;
    }

    const nextItems = filterGroup(cartItems);
    setCartItems(nextItems);

    try {
      const canLockCheckout =
        deliveryType === "delivery" || (deliveryType === "pickup" && !!checkoutPickupPointId);
      const checkoutTypeToSend = canLockCheckout ? deliveryType : null;
      const checkoutMethodToSend =
        canLockCheckout && checkoutTypeToSend === "delivery" ? deliveryMethod : null;

      isSavingCartRef.current = true;

      const saved = await saveCart(
        telegramId,
        nextItems,
        checkoutPickupPointId,
        checkoutTypeToSend,
        checkoutMethodToSend,
        canLockCheckout,
        {
          courierAddress,
          courierDistrict: editableDeliveryPricing?.districtLabel || null,
          deliveryFeeZl: editableDeliveryFeeZl,
          inpostData: withResolvedInpostName(inpostForm, deliveryCountry),
          arrivalTime,
          deliveryTimeWindow,
          comment: normalizedOrderComment,
          courierContactPhone: normalizedCourierContactPhone || null,
        }
      );

      const {
        cart: savedCart,
        referralFirstOrderDiscount: savedReferralFirstOrderDiscount,
      } = extractSavedCartPayload(saved);

      const savedItems = Array.isArray(savedCart?.items) ? savedCart.items : nextItems;
      if (savedReferralFirstOrderDiscount) {
        setReferralFirstOrderDiscount(savedReferralFirstOrderDiscount);
      }
      syncedCartQtyRef.current = sumCartQty(savedItems);
      setCartItems(savedItems);
      setSavedCartData(savedCart || null);
      await refreshProducts();
    } catch (e) {
      console.error("removeProductGroup save failed", e);
      try {
        const cartResponse = await getCart();
        const cart =
          cartResponse?.cart && typeof cartResponse.cart === "object"
            ? cartResponse.cart
            : cartResponse;
        const syncedItems = Array.isArray(cart?.items) ? cart.items : [];
        syncedCartQtyRef.current = sumCartQty(syncedItems);
        setCartItems(syncedItems);
      } catch (syncErr) {
        console.error("removeProductGroup resync failed", syncErr);
      }
    } finally {
      isSavingCartRef.current = false;
    }
  };

  const resolveProduct = (item) => {
    const pk = String(item?.productKey || "").trim();
    const p = productsByKey[pk] || null;
    const snap = item?.__snapshot || null;

    const unitPrice = Number(item?.unitPrice ?? p?.price ?? 0);

    const title1 = (p?.title1 ?? snap?.title1 ?? "") || "";
    const title2 = (p?.title2 ?? snap?.title2 ?? "") || "";
    const cardImageUrl = (p?.cardImageUrl ?? snap?.cardImageUrl ?? "") || "";

    const visualBase = resolveCartCardVisuals({
      productKey: pk,
      ...(p || {}),
      cardBgUrl: (p?.cardBgUrl ?? snap?.cardBgUrl ?? "") || "",
      cardDuckUrl: (p?.cardDuckUrl ?? snap?.cardDuckUrl ?? "") || "",
      orderImgUrl: (p?.orderImgUrl ?? snap?.orderImgUrl ?? "") || "",
      checkoutImgUrl: (p?.checkoutImgUrl ?? snap?.checkoutImgUrl ?? "") || "",
      cardImageUrl,
      classCardDuck: p?.classCardDuck || snap?.classCardDuck || "",
    });

    const useCheckoutPhoto = Boolean(visualBase.useCheckoutPhoto);
    const cardDuckUrl = "";
    const orderImgUrl = String(visualBase.orderImgUrl || "").trim();
    const useOrderHero =
      Boolean(visualBase.useOrderHero) && Boolean(orderImgUrl);

    return {
      product: p,
      title1,
      title2,
      cardBgUrl: String(visualBase.cardBgUrl || "").trim(),
      cardDuckUrl,
      cardImageUrl,
      orderImgUrl,
      checkoutImgUrl: String(visualBase.checkoutImgUrl || "").trim(),
      useCheckoutPhoto,
      useOrderHero,
      classCardDuck: visualBase.classCardDuck || p?.classCardDuck || "",
      newBadge: p?.newBadge || "",
      unitPrice,
      isSale: String(p?.newBadge || "").toUpperCase() === "SALE",
    };
  };

  // const [arrivalTime, setArrivalTime] = useState("");
  // const [isTimeOpen, setIsTimeOpen] = useState(false);

  // const TIME_OPTIONS = [
  //   "как можно быстрее",
  //   "через 15 минут",
  //   "через 30 минут",
  //   "через 45 минут",
  //   "через 60 минут",
  // ];


  const checkoutScrollRef = useRef(null);
  const addressInputRef = useRef(null);


  const isSavingAddressRef = useRef(false);

  const getPlaceholderForField = (fieldKey) => {
    // Placeholders aligned with TZ #13–14 mocks
    if (fieldKey === "courierAddress") return "Marszałkowska 100";
    if (fieldKey === "fullName" || fieldKey === "firstName")
      return t("Имя и фамилия получателя", "Imię i nazwisko odbiorcy");
    if (fieldKey === "lastName") return t("Фамилия", "Nazwisko");
    if (fieldKey === "phone") return "+48 ___ ___ ___";
    if (fieldKey === "email") return "example@email.com";
    if (fieldKey === "city") return t("Название города", "Nazwa miasta");
    if (fieldKey === "street") return t("Название улицы", "Nazwa ulicy");
    if (fieldKey === "houseNumber" || fieldKey === "apartment")
      return t("11 / 5", "11 / 5");
    if (fieldKey === "postalCode") return "00-000";
    if (fieldKey === "lockerAddress") return "WAW01M";
    return t("Введите значение", "Wpisz wartość");
  };

  const getInputModeForField = (fieldKey) => {
    if (fieldKey === "phone") return "tel";
    if (fieldKey === "email") return "email";
    return "text";
  };

  // ================= DELIVERY (courier / inpost) =================

  const INPOST_STEPS = [
    { key: "fullName", label: t("Имя и Фамилия", "Imię i nazwisko"), inputMode: "text" },
    { key: "phone", label: t("Номер телефона", "Numer telefonu"), inputMode: "tel" },
    { key: "email", label: t("Электронная почта", "Adres e-mail"), inputMode: "email" },
    { key: "city", label: t("Город", "Miasto"), inputMode: "text" },
    { key: "locker", label: t("Адрес пачкомата InPost", "Adres paczkomatu InPost"), inputMode: "text" },
  ];
  
  const [inpostStep, setInpostStep] = useState(1); // legacy (wizard removed; kept for safe deps)

  const [inpostData, setInpostData] = useState({
    fullName: "",
    phone: "",
    email: "",
    city: "",
    locker: "",
  });

  useEffect(() => {
    setIsAddressEditing(false);
    setEditingFieldKey(null);
  }, [deliveryMethod, inpostStep]);

  // редактор текущего поля
  const [isInpostEditorOpen, setIsInpostEditorOpen] = useState(false);
  const [inpostEditKey, setInpostEditKey] = useState("fullName");
  const [inpostDraft, setInpostDraft] = useState("");

  const inpostInputRef = useRef(null);
  const inpostEditorRef = useRef(null);

  const currentInpost = INPOST_STEPS[Math.max(0, inpostStep - 1)] || INPOST_STEPS[0];
  const currentInpostValue = inpostData[currentInpost.key] || "";

  const openInpostEditor = () => {
    const key = INPOST_STEP_FIELD[inpostStep] || "fullName";
    setEditingFieldKey(key);
    setAddressDraft(inpostForm[key] || "");
    setIsAddressEditing(true);
    requestAnimationFrame(() => addressInputRef.current?.focus?.());
  };

  const closeInpostEditor = (save = true) => {
    if (save) {
      setInpostData((prev) => ({ ...prev, [inpostEditKey]: inpostDraft }));

      // если редактировали поле текущего шага — автопереход “к следующему”
      const curKey = INPOST_STEPS[Math.max(0, inpostStep - 1)]?.key;
      if (curKey === inpostEditKey) {
        setInpostStep((s) => Math.min(5, s + 1));
      }
    }
    setIsInpostEditorOpen(false);
  };

  const goInpostNext = () =>
    setInpostStep((s) => Math.min(parcelFormSteps.length, s + 1));
  const goInpostBack = () => setInpostStep((s) => Math.max(1, s - 1));

  useEffect(() => {
    const composed = [inpostForm.firstName, inpostForm.lastName]
      .map((part) => String(part || "").trim())
      .filter(Boolean)
      .join(" ");
    // Don't wipe locker fullName when first/last are empty
    if (!composed) {
      if (String(inpostForm.country || "") !== String(deliveryCountry || "")) {
        setInpostForm((prev) => ({ ...prev, country: deliveryCountry }));
      }
      return;
    }
    if (composed !== String(inpostForm.fullName || "").trim()) {
      setInpostForm((prev) => ({ ...prev, fullName: composed, country: deliveryCountry }));
    }
  }, [inpostForm.firstName, inpostForm.lastName, inpostForm.fullName, inpostForm.country, deliveryCountry]);

  // iOS keyboard: подскролл редактора, чтобы не перекрывало
  useEffect(() => {
    if (!isInpostEditorOpen) return;
    const vv = window.visualViewport;
    if (!vv) return;

    const PAD_TOP = 20;
    const PAD_BOTTOM = 90; // ⬅️ хочешь поднять выше — увеличь (например 120-160)

    const adjust = () => {
      const el = inpostEditorRef.current;
      if (!el) return;

      const r = el.getBoundingClientRect();
      const viewportH = vv.height;

      const overBottom = r.bottom - (viewportH - PAD_BOTTOM);
      if (overBottom > 0) {
        window.scrollBy({ top: overBottom, behavior: "smooth" });
        return;
      }

      const overTop = PAD_TOP - r.top;
      if (overTop > 0) window.scrollBy({ top: -overTop, behavior: "smooth" });
    };

    vv.addEventListener("resize", adjust);
    vv.addEventListener("scroll", adjust);
    setTimeout(adjust, 80);

    return () => {
      vv.removeEventListener("resize", adjust);
      vv.removeEventListener("scroll", adjust);
    };
  }, [isInpostEditorOpen]);

  const [isAddressEditing, setIsAddressEditing] = useState(false);
  const [addressDraft, setAddressDraft] = useState("");
  const [editingFieldKey, setEditingFieldKey] = useState(null);

  const parcelFormSteps = useMemo(() => {
    const isAddress =
      effectiveParcelDeliveryMethod === "dpd" || inpostService === "courier";
    if (isAddress) {
      // TZ #14 mock: Курьер InPost / international
      return [
        { key: "fullName", label: t("Имя и фамилия", "Imię i nazwisko") },
        { key: "city", label: t("Город", "Miasto") },
        { key: "street", label: t("Улица", "Ulica") },
        {
          key: "houseNumber",
          label: t("Дом / квартира", "Dom / mieszkanie"),
        },
        { key: "postalCode", label: t("Почтовый индекс", "Kod pocztowy") },
        { key: "phone", label: t("Номер телефона", "Numer telefonu") },
        { key: "email", label: "E-mail" },
      ];
    }
    // TZ #14 mock: Пачкомат
    return [
      { key: "fullName", label: t("Имя и фамилия", "Imię i nazwisko") },
      { key: "lockerAddress", label: t("Номер пачкомата", "Numer paczkomatu") },
      { key: "phone", label: t("Номер телефона", "Numer telefonu") },
      { key: "email", label: "E-mail" },
    ];
  }, [effectiveParcelDeliveryMethod, inpostService]);

  const INPOST_STEP_FIELD = useMemo(() => {
    const map = {};
    parcelFormSteps.forEach((step, index) => {
      map[index + 1] = step.key;
    });
    return map;
  }, [parcelFormSteps]);

  const parcelStepsCount = parcelFormSteps.length;

  useEffect(() => {
    if (
      deliveryType === "delivery" &&
      (deliveryMethod === "inpost" || deliveryMethod === "dpd")
    ) {
      if (inpostStep < 1 || inpostStep > parcelStepsCount) setInpostStep(1);
    } else if (isInpostCountryOpen) {
      setIsInpostCountryOpen(false);
    }
  }, [deliveryType, deliveryMethod, parcelStepsCount, inpostService, deliveryCountry, inpostStep, isInpostCountryOpen]);

  const openCourierEditor = () => {
    setEditingFieldKey("courierAddress");
    setAddressDraft(courierAddress || "");
    setIsAddressEditing(true);
    requestAnimationFrame(() => addressInputRef.current?.focus?.());
  };

  const openTimePicker = () => {
    const el = timeRef.current;
    if (!el) return;

    // Chrome/Android иногда поддерживает showPicker()
    if (typeof el.showPicker === "function") {
      el.showPicker();
      return;
    }

    // iOS Safari/Telegram обычно срабатывает через focus/click
    el.focus();
    el.click();
  };

  const openAddressEditor = (fieldKey, initialValue = "") => {
    haptic.light();

    // iOS: клавиатура откроется только если focus в том же тапе
    flushSync(() => {
      setEditingFieldKey(fieldKey);
      setAddressDraft(String(initialValue || ""));
      setIsAddressEditing(true);
    });

    const input = addressInputRef.current;
    if (input) {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }

      // курсор сразу в конец
      try {
        const v = input.value || "";
        input.setSelectionRange(v.length, v.length);
      } catch {}

      requestAnimationFrame(() => keepAddressInputInView());
      setTimeout(() => keepAddressInputInView(), 80);
      setTimeout(() => keepAddressInputInView(), 180);
      setTimeout(() => keepAddressInputInView(), 320);
    }

    setTimeout(() => keepAddressInputInView(), 90);
  };

  const closeAddressEditor = () => {
    if (isSavingAddressRef.current) return;
    setIsAddressEditing(false);
    setEditingFieldKey(null);
  };

const commitCourierAddress = (rawValue) => {
  if (isSavingAddressRef.current) return;
  isSavingAddressRef.current = true;

  const nextValue = String(rawValue || "").trim();

  flushSync(() => {
    setCourierAddress(nextValue);
    setIsEditingAddress(false);
    setIsCalculatingDelivery(Boolean(nextValue));
    setCourierPricingStatus(
      nextValue
        ? savedCourierDistrict || savedDeliveryFeeZl > 0
          ? "resolved"
          : "calculating"
        : "idle"
    );
    setIsAddressEditing(false);
    setEditingFieldKey(null);
    setAddressDraft("");
  });

  requestAnimationFrame(() => {
    setTimeout(async () => {
      try {
        if (!nextValue) {
          setIsCalculatingDelivery(false);
          setCourierPricingStatus("idle");
          return;
        }

        const result = await resolveWarsawDeliveryPricing(
          nextValue,
          cartItems.reduce((sum, item) => sum + lineChargeZl(item), 0)
        );

        if (result?.matched) {
          setSavedCourierDistrict(String(result?.districtLabel || ""));
          setSavedDeliveryFeeZl(Number(result?.deliveryFeeZl || 0));
          setCourierPricingStatus("resolved");
        } else if (!(savedCourierDistrict || savedDeliveryFeeZl > 0)) {
          setSavedCourierDistrict("");
          setSavedDeliveryFeeZl(0);
          setCourierPricingStatus("idle");
        }

        if (isGuestBrowser && nextValue) {
          const justSavedCourier = {
            address: nextValue,
            phone:
              normalizedCourierContactPhone ||
              guestProfileForm?.phone ||
              "",
            comment: normalizedOrderComment || "",
            district: result?.matched
              ? String(result?.districtLabel || "")
              : null,
          };
          setSavedCourierData(justSavedCourier);
          saveGuestSavedCourierData(justSavedCourier);
        }

        const telegramId = String(user?.telegramId || "").trim();
        if (telegramId) {
          const canLockCheckout =
            deliveryType === "delivery" ||
            (deliveryType === "pickup" && !!checkoutPickupPointId);

          const checkoutTypeToSend = canLockCheckout ? deliveryType : null;
          const checkoutMethodToSend =
            canLockCheckout && checkoutTypeToSend === "delivery"
              ? deliveryMethod
              : null;

          const saved = await saveCart(
            telegramId,
            cartItems,
            checkoutPickupPointId,
            checkoutTypeToSend,
            checkoutMethodToSend,
            canLockCheckout,
            {
              courierAddress: nextValue,
              courierDistrict: result?.matched
                ? String(result?.districtLabel || "")
                : null,
              deliveryFeeZl: result?.matched
                ? Number(result?.deliveryFeeZl || 0)
                : 0,
              inpostData: withResolvedInpostName(inpostForm, deliveryCountry),
              arrivalTime,
              deliveryTimeWindow,
              comment: normalizedOrderComment,
              courierContactPhone: normalizedCourierContactPhone || null,
            }
          );

          const {
            cart: savedCart,
            referralFirstOrderDiscount: savedReferralFirstOrderDiscount,
          } = extractSavedCartPayload(saved);

          const nextSavedCourierDistrict = String(
            savedCart?.courierDistrict || ""
          );
          const nextSavedDeliveryFeeZl = Number(savedCart?.deliveryFeeZl || 0);

          setSavedCourierDistrict(nextSavedCourierDistrict);
          setSavedDeliveryFeeZl(nextSavedDeliveryFeeZl);
          setSavedCartData(savedCart || null);

          if (savedReferralFirstOrderDiscount) {
            setReferralFirstOrderDiscount(savedReferralFirstOrderDiscount);
          }

          if (
            String(
              savedCart?.courierAddress || nextValue || courierAddress || ""
            ).trim()
          ) {
            setCourierPricingStatus(
              nextSavedCourierDistrict || nextSavedDeliveryFeeZl > 0
                ? "resolved"
                : "unsupported"
            );
          } else {
            setCourierPricingStatus("idle");
          }

          if (savedCart) {
            const savedPickupPointId = savedCart?.checkoutPickupPointId || null;
            const savedDeliveryType = savedCart?.checkoutDeliveryType || null;
            const savedDeliveryMethod =
              savedCart?.checkoutDeliveryMethod || null;
            const savedItems = applyCartPromos(
              Array.isArray(savedCart?.items) ? savedCart.items : cartItems
            );

            syncedCartQtyRef.current = sumCartQty(savedItems);

            if (!areCartItemsEqual(savedItems, cartItems)) {
              setCartItems(savedItems);
            }

            if (savedPickupPointId !== checkoutPickupPointId) {
              setCheckoutPickupPointId(savedPickupPointId);
            }
            if (savedDeliveryType && savedDeliveryType !== deliveryType) {
              setDeliveryType(savedDeliveryType);
            }
            if (
              savedDeliveryMethod &&
              savedDeliveryMethod !== deliveryMethod
            ) {
              setDeliveryMethod(savedDeliveryMethod);
            }
          }
        }
      } catch (e) {
        console.error("commitCourierAddress failed", e);
      } finally {
        setIsCalculatingDelivery(false);
        isSavingAddressRef.current = false;
      }
    }, 250);
  });
};

const saveAddress = async () => {
  // iOS/TG WebView: защита от «дабл-тапа» и клика сквозь
  if (isSavingAddressRef.current) return;
  isSavingAddressRef.current = true;

  const v = String(addressDraft || "").trim();

  if (editingFieldKey === "courierAddress") {
    isSavingAddressRef.current = false;
    commitCourierAddress(String(addressDraft || courierAddress || "").trim());
    return;
  }

const inpostFieldNames = new Set([
  "fullName",
  "firstName",
  "lastName",
  "phone",
  "email",
  "city",
  "postalCode",
  "street",
  "houseNumber",
  "apartment",
  "lockerAddress",
]);
const rawEditingFieldKey = String(editingFieldKey || "").trim();
const normalizedInpostFieldName = rawEditingFieldKey.startsWith("inpost.")
  ? rawEditingFieldKey.replace(/^inpost\./, "").trim()
  : rawEditingFieldKey;

  if (inpostFieldNames.has(normalizedInpostFieldName)) {
    const rawValue = String(addressDraft || "");

    const nextValue = (() => {
      if (normalizedInpostFieldName === "phone") {
        return rawValue
          .replace(/[^0-9+()\-\s]/g, "")
          .trim();
      }

      if (normalizedInpostFieldName === "email") {
        return rawValue
          .replace(/[^A-Za-z0-9.!#$%&'*+/=?^_`{|}~@-]/g, "")
          .trim();
      }

      if (normalizedInpostFieldName === "lockerAddress") {
        return rawValue
          .replace(/[^A-Za-zÀ-ÖØ-öø-ÿĀ-ž0-9'’.,/\-\s]/g, "")
          .trim();
      }

      if (
        normalizedInpostFieldName === "postalCode" ||
        normalizedInpostFieldName === "houseNumber" ||
        normalizedInpostFieldName === "apartment"
      ) {
        return rawValue
          .replace(/[^A-Za-zÀ-ÖØ-öø-ÿĀ-ž0-9'’.,/\-\s]/g, "")
          .trim();
      }

      return rawValue
        .replace(/[^A-Za-zÀ-ÖØ-öø-ÿĀ-ž'’\-\s]/g, "")
        .trim();
    })();

    flushSync(() => {
      setInpostForm((prev) => {
        const next = {
          ...prev,
          [normalizedInpostFieldName]: nextValue,
        };
        if (
          normalizedInpostFieldName === "firstName" ||
          normalizedInpostFieldName === "lastName" ||
          normalizedInpostFieldName === "fullName"
        ) {
          const composed = [next.firstName, next.lastName]
            .map((part) => String(part || "").trim())
            .filter(Boolean)
            .join(" ");
          if (normalizedInpostFieldName === "fullName") {
            next.fullName = nextValue;
            const parts = String(nextValue || "")
              .trim()
              .split(/\s+/)
              .filter(Boolean);
            next.firstName = parts[0] || "";
            next.lastName = parts.slice(1).join(" ") || "";
          } else if (composed) {
            next.fullName = composed;
          }
        }
        return next;
      });

      setIsAddressEditing(false);
      setEditingFieldKey(null);
      setAddressDraft("");
    });

    setTimeout(() => {
      isSavingAddressRef.current = false;
    }, 0);

    return;
  }

  setIsAddressEditing(false);
  setEditingFieldKey(null);
  setAddressDraft("");

  // отпускаем блокировку после обновления DOM
  setTimeout(() => {
    isSavingAddressRef.current = false;
  }, 0);
};

  const courierLabel = courierAddress || t("Укажите адрес доставки", "Podaj adres dostawy");

  const inpostFieldKey = INPOST_STEP_FIELD[inpostStep];
  const inpostValue = inpostForm[inpostFieldKey] || "";
  const currentParcelStep =
    parcelFormSteps[Math.max(0, inpostStep - 1)] || parcelFormSteps[0];

  const normalizedSavedInpost = useMemo(() => {
    const d = savedInpostData && typeof savedInpostData === "object"
      ? savedInpostData
      : null;
    if (!d) return null;
    const next = buildInpostFormState(d);
    if (!next.fullName || !next.phone) return null;
    return next;
  }, [savedInpostData]);

  const inpostFormMatchesSaved = useMemo(() => {
    if (!normalizedSavedInpost) return false;
    return (
      String(inpostForm.fullName || "").trim() ===
        normalizedSavedInpost.fullName &&
      String(inpostForm.firstName || "").trim() ===
        normalizedSavedInpost.firstName &&
      String(inpostForm.lastName || "").trim() ===
        normalizedSavedInpost.lastName &&
      String(inpostForm.phone || "").trim() === normalizedSavedInpost.phone &&
      String(inpostForm.email || "").trim() === normalizedSavedInpost.email &&
      String(inpostForm.city || "").trim() === normalizedSavedInpost.city &&
      String(inpostForm.lockerAddress || "").trim() ===
        normalizedSavedInpost.lockerAddress
    );
  }, [inpostForm, normalizedSavedInpost]);

  const showSavedInpostOffer =
    !isOrderDetailsMode &&
    deliveryType === "delivery" &&
    (deliveryMethod === "inpost" || deliveryMethod === "dpd") &&
    Boolean(normalizedSavedInpost) &&
    !inpostFormMatchesSaved;

  /** Explicit reuse (button) — includes paczkomat / full address. */
  const applySavedInpostData = (opts = {}) => {
    if (!normalizedSavedInpost) return;
    if (!opts.silent) haptic.light();
    const filled = buildInpostFormState(
      { ...normalizedSavedInpost, ...(savedInpostData || {}) },
      deliveryCountry || "PL"
    );
    setInpostForm((prev) => ({ ...prev, ...filled }));
    if (filled.country && filled.country !== "PL") {
      setDeliveryCountry(filled.country);
      setDeliveryMethod("dpd");
      setInpostService("courier");
      if (!opts.keepStep) setInpostStep(1);
    } else {
      setDeliveryCountry("PL");
      setInpostService("locker");
      setDeliveryMethod("inpost");
      if (!opts.keepStep) setInpostStep(1);
    }
    if (filled.phone && !normalizedCourierContactPhone) {
      setCourierContactPhone(sanitizePhone(filled.phone).slice(0, 40));
    }
    setIsAddressEditing(false);
    setEditingFieldKey(null);
    setIsInpostCountryOpen(false);
  };

  const courierAutofillDoneRef = useRef(false);
  useEffect(() => {
    if (!cartHydrated) return;
    if (isOrderDetailsMode) return;
    if (deliveryType !== "delivery") return;
    if (deliveryMethod !== "courier") return;
    if (courierAutofillDoneRef.current) return;

    const saved =
      savedCourierData && typeof savedCourierData === "object"
        ? savedCourierData
        : isGuestBrowser
          ? getGuestSavedCourierData()
          : null;
    const savedAddress = String(saved?.address || "").trim();
    const currentAddress = String(courierAddress || "").trim();
    const hasAddress = Boolean(currentAddress);
    const hasPhone = Boolean(String(courierContactPhone || "").trim());
    const hasComment = Boolean(String(orderComment || "").trim());

    // Немає нічого збереженого і поля вже порожні — нічого робити.
    if (!savedAddress && !hasAddress) return;

    courierAutofillDoneRef.current = true;

    if (!hasAddress && savedAddress) {
      if (saved?.phone && !hasPhone) {
        setCourierContactPhone(
          sanitizePhone(String(saved.phone)).slice(0, 40)
        );
      }
      if (saved?.comment && !hasComment) {
        setOrderComment(String(saved.comment).slice(0, 500));
      }
      commitCourierAddress(savedAddress);
      return;
    }

    if (!hasPhone && saved?.phone) {
      setCourierContactPhone(
        sanitizePhone(String(saved.phone)).slice(0, 40)
      );
    }
    if (!hasComment && saved?.comment) {
      setOrderComment(String(saved.comment).slice(0, 500));
    }

    // Адреса з профілю вже в стейті, але тарифу ще немає — перерахувати.
    if (hasAddress && Number(savedDeliveryFeeZl || 0) <= 0) {
      commitCourierAddress(currentAddress);
    }
  }, [
    cartHydrated,
    isOrderDetailsMode,
    deliveryType,
    deliveryMethod,
    savedCourierData,
    courierAddress,
    courierContactPhone,
    orderComment,
    savedDeliveryFeeZl,
    isGuestBrowser,
  ]);

  const keepAddressInputInView = () => {
    const input = addressInputRef.current;
    if (!input) return;

    const scroller = checkoutScrollRef.current;
    const vv = window.visualViewport;

    const viewportH = vv?.height || window.innerHeight;
    const topOffset = vv?.offsetTop || 0;

    const PAD_TOP = 20;
    const PAD_BOTTOM = 80;

    const rect = input.getBoundingClientRect();
    const topLimit = topOffset + PAD_TOP;
    const bottomLimit = topOffset + viewportH - PAD_BOTTOM;

    if (rect.bottom > bottomLimit) {
      const delta = rect.bottom - bottomLimit;
      if (scroller) scroller.scrollTop += delta;
      else window.scrollBy(0, delta);
      return;
    }

    if (rect.top < topLimit) {
      const delta = rect.top - topLimit;
      if (scroller) scroller.scrollTop += delta;
      else window.scrollBy(0, delta);
    }
  };

  useEffect(() => {
    if (!isAddressEditing) return;

    const vv = window.visualViewport;
    const onVV = () => keepAddressInputInView();

    if (vv) {
      vv.addEventListener("resize", onVV);
      vv.addEventListener("scroll", onVV);
    }

    // первичная + несколько повторных проверок (iOS открывает клаву с задержкой)
    onVV();
    const t1 = setTimeout(onVV, 80);
    const t2 = setTimeout(onVV, 180);
    const t3 = setTimeout(onVV, 320);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      if (vv) {
        vv.removeEventListener("resize", onVV);
        vv.removeEventListener("scroll", onVV);
      }
    };
  }, [isAddressEditing]);

  // сумма всей корзины (с учетом qty + Smart Cena)
  const cartTotal = pricedCartItems.reduce((sum, item) => {
    const line = lineChargeZl(item);
    return sum + (Number.isFinite(line) ? line : 0);
  }, 0);

  // выбранная точка из сохраненной точки оформления (если есть)
  // const selectedPickupPoint = checkoutPickupPointId
  //   ? pickupPoints.find((p) => String(p._id) === String(checkoutPickupPointId))
  //   : null;

  // по ТЗ показываем только адрес (без title)
  const pickupLabel = selectedPickupPoint?.address
    ? selectedPickupPoint.address
    : "Выбрать точку";

  // ================= DELIVERY WAREHOUSES (as PickupPoints) =================
  const courierWarehouse = pickupPoints.find((p) => normKey(p?.key) === "delivery");
  const inpostWarehouse = pickupPoints.find((p) => normKey(p?.key) === "delivery-2");

  const visiblePickupPoints = pickupPoints.filter((p) => {
    if (p?.isActive === false) return false;
    return isPickupPointKey(p);
  });

  const hasAcceptingPickup = visiblePickupPoints.some((p) =>
    isPointAcceptingOrders(p)
  );
  const showPickupTab = visiblePickupPoints.length > 0;
  const showDeliveryTab = pickupPoints.some((point) => {
    const key = normKey(point?.key);
    return (
      (key === "delivery" || key === "delivery-2") &&
      point?.isActive !== false
    );
  });

  const hasAvailableCourier = pickupPoints.some((point) => {
    const key = normKey(point?.key);
    return (
      key === "delivery" &&
      point?.isActive !== false &&
      isPointAcceptingOrders(point)
    );
  });

  const hasAvailableInpost = pickupPoints.some((point) => {
    const key = normKey(point?.key);
    return (
      key === "delivery-2" &&
      point?.isActive !== false &&
      isPointAcceptingOrders(point)
    );
  });

  const hasAvailableDelivery = hasAvailableCourier || hasAvailableInpost;
  const hasAvailablePickup = hasAcceptingPickup;
  const showCourierDeliveryBtn = pickupPoints.some(
    (point) => normKey(point?.key) === "delivery" && point?.isActive !== false
  );
  const showInpostDeliveryBtn = pickupPoints.some(
    (point) => normKey(point?.key) === "delivery-2" && point?.isActive !== false
  );

  // #7: do not silently clear pickup — catalog is the only place to re-pick.
  // Keep id; confirm flow warns and sends user to catalog if point is closed.
  useEffect(() => {
    if (
      deliveryType === "pickup" &&
      checkoutPickupPointId &&
      selectedPickupPoint &&
      !isPointAcceptingOrders(selectedPickupPoint)
    ) {
      setArrivalTime("");
    }
  }, [scheduleClock, deliveryType, checkoutPickupPointId, selectedPickupPoint]);

  useEffect(() => {
    // Never override a locked catalog pickup (incl. sandbox «elfduck test»)
    // just because the point is missing from the public list for a moment.
    const lockedPickupId = String(checkoutPickupPointId || "").trim();
    if (lockedPickupId && deliveryType === "pickup") return;
    if (lockedPickupId && !deliveryType) {
      setDeliveryType("pickup");
      setDeliveryMethod("");
      return;
    }

    if (!hasAvailableDelivery && hasAvailablePickup) {
      setDeliveryType("pickup");
      setDeliveryMethod("");
      return;
    }

    if (!hasAvailablePickup && hasAvailableDelivery && !lockedPickupId) {
      setDeliveryType("delivery");
    }
  }, [
    hasAvailableDelivery,
    hasAvailablePickup,
    checkoutPickupPointId,
    deliveryType,
  ]);

  useEffect(() => {

    if (deliveryType !== "delivery") return;

    if (!hasAvailableCourier && hasAvailableInpost) {

      setDeliveryMethod("inpost");

      return;

    }

    if (!hasAvailableInpost && hasAvailableCourier) {

      setDeliveryMethod("courier");

    }

  }, [

    deliveryType,

    hasAvailableCourier,

    hasAvailableInpost,

  ]);

  function getStockContextIdFor({ type, method, pickupPointId }) {
    if (type === "pickup") return pickupPointId || null;
    if (method === "inpost") return inpostWarehouse?._id || null;
    return courierWarehouse?._id || null; // courier
  }

  const buildUnavailableMessage = (missing, targetLabel) => {
    const lines = missing.slice(0, 12).map((m) => {
      const title = [m.title1, m.title2].filter(Boolean).join(" ").trim() || m.productKey;
      const flavor = m.flavorLabel || m.flavorKey;

      return t(
        `• ${title} — ${flavor} (нужно: ${m.need}шт., доступно: ${m.have}шт.)`,
        `• ${title} — ${flavor} (potrzeba: ${m.need} szt., dostępne: ${m.have} szt.)`
      );
    });

    const more =
      missing.length > 12
        ? t(`\n…и ещё ${missing.length - 12}`, `\n…i jeszcze ${missing.length - 12}`)
        : "";

    return t(
      `У желаемого способа получения (${targetLabel}), некоторых позиций нет в наличии:\n\n` +
        lines.join("\n") +
        more +
        `\n\nСмените способ получения или скорректируйте корзину.`,
      `Dla wybranego sposobu odbioru (${targetLabel}) niektóre pozycje są niedostępne:\n\n` +
        lines.join("\n") +
        more +
        `\n\nZmień sposób odbioru lub popraw koszyk.`
    );
  };

  const getLocationsForMissingItem = (m) => {
    const p = productsByKey[String(m?.productKey || "")] || null;
    const fl = getFlavorByKey(p, m?.flavorKey);
    if (!p || !fl) return [];

    const need = Math.max(1, Number(m?.need || 1));
    const currentContextId = getStockContextIdFor({
      type: deliveryType,
      method: deliveryMethod,
      pickupPointId: checkoutPickupPointId,
    });

    const out = [];

    for (const pp of Array.isArray(pickupPoints) ? pickupPoints : []) {
      const ppId = pp?._id ? String(pp._id) : "";
      if (!ppId) continue;
      if (String(ppId) === String(currentContextId || "")) continue;

      const row = getStockRow(fl, ppId);
      const available = calcAvailableQty(row);
      if (available <= 0) continue;

      const k = normKey(pp?.key);
      const label =
        k === "delivery"
          ? t("Доставка — Курьер", "Dostawa — Kurier")
          : k === "delivery-2"
            ? t("Доставка — InPost", "Dostawa — InPost")
            : (pp?.address || pp?.title || t("Точка", "Punkt"));

      out.push({
        pickupPointId: ppId,
        label,
        available,
        enough: available >= need,
      });
    }

    out.sort((a, b) => {
      if (Number(b.enough) !== Number(a.enough)) return Number(b.enough) - Number(a.enough);
      return (b.available || 0) - (a.available || 0);
    });

    return out;
  };

  const buildOrderStockMismatchMessage = (missing, _targetLabel) => {
    const first = Array.isArray(missing) ? missing[0] : null;
    const title = first
      ? [first.title1, first.title2].filter(Boolean).join(" ").trim() || first.productKey
      : "";
    const flavor = first ? first.flavorLabel || first.flavorKey : "";

    let msg = t(
      "Кто-то уже успел купить этот товар. Проверьте корзину и попробуйте ещё раз.",
      "Ktoś już zdążył kupić ten towar. Sprawdź koszyk i spróbuj ponownie."
    );

    if (title) {
      msg += t(`\n\n${title}`, `\n\n${title}`);
      if (flavor) msg += ` — ${flavor}`;
    }

    if (Array.isArray(missing) && missing.length > 1) {
      msg += t(
        `\n\nТакже проверьте другие позиции в корзине.`,
        `\n\nSprawdź także pozostałe pozycje w koszyku.`
      );
    }

    return msg;
  };

  const buildBothWarehousesMessage = (courierMissing, inpostMissing) => {
    const a = buildUnavailableMessage(courierMissing, t("Доставка — Курьер", "Dostawa — Kurier"));
    const b = buildUnavailableMessage(inpostMissing, t("Доставка — InPost", "Dostawa — InPost"));

    return t(
      `Нельзя переключиться на доставку: на складах доставки не хватает товаров из корзины.\n\n` +
        `${a}\n\n———\n\n${b}`,
      `Nie można przełączyć na dostawę: w magazynach dostawy brakuje produktów z koszyka.\n\n` +
        `${a}\n\n———\n\n${b}`
    );
  };

const checkCartAvailability = (contextId, productsMap = productsByKey) => {
  if (!contextId) return { ok: true, missing: [] };

  const catalog = productsMap && typeof productsMap === "object" ? productsMap : productsByKey;

  // reservedQty — бронь інших замовлень (кошик більше не резервує).
  const currentSum = new Map(); // productKey__flavorKey -> current UI qty

  for (const it of cartItems) {
    const pk = String(it.productKey || "").trim();
    const fk = String(it.flavorKey || "").trim();
    if (!pk || !fk) continue;

    const key = `${pk}__${fk}`;
    const q = Math.max(1, Number(it.qty || 1));
    currentSum.set(key, (currentSum.get(key) || 0) + q);
  }

  const missing = [];

  for (const [k, need] of currentSum.entries()) {
    const [productKey, flavorKey] = k.split("__");

    const p = catalog[String(productKey || "")] || null;
    const fl = getFlavorByKey(p, flavorKey);

    if (!p || !fl) {
      missing.push({
        productKey,
        title1: p?.title1 || "",
        title2: p?.title2 || "",
        flavorKey,
        flavorLabel: "",
        need,
        have: 0,
      });
      continue;
    }

    const row = getStockRow(fl, contextId);
    const have = calcAvailableQty(row);

    if (have < need) {
      missing.push({
        productKey,
        title1: p?.title1 || "",
        title2: p?.title2 || "",
        flavorKey,
        flavorLabel: fl?.label || "",
        need,
        have,
      });
    }
  }

  return { ok: missing.length === 0, missing };
};

  // авто-выбор delivery склада при switch Самовывоз -> Доставка
  const pickBestDeliveryMethodForCart = () => {
    const courierId = courierWarehouse?._id || null;
    const inpostId = inpostWarehouse?._id || null;

    const courierRes = courierId ? checkCartAvailability(courierId) : { ok: false, missing: [] };
    const inpostRes = inpostId ? checkCartAvailability(inpostId) : { ok: false, missing: [] };

    if (courierRes.ok && inpostRes.ok) {
      const keep = deliveryMethod === "inpost" ? "inpost" : "courier";
      return { ok: true, method: keep, contextId: keep === "inpost" ? inpostId : courierId };
    }

    if (courierRes.ok && !inpostRes.ok) return { ok: true, method: "courier", contextId: courierId };
    if (inpostRes.ok && !courierRes.ok) return { ok: true, method: "inpost", contextId: inpostId };

    return { ok: false, courierMissing: courierRes.missing || [], inpostMissing: inpostRes.missing || [] };
  };

  // ЕДИНЫЙ “гейт” переключений
  // - nextType="delivery" + nextMethod НЕ передали => авто-выбор courier/inpost по наличию
  // - nextType="delivery" + nextMethod передали => проверка именно этого склада
const trySwitchCheckout = ({ nextType, nextMethod, nextPickupPointId, targetLabel }) => {
  // Одна корзина = один склад / один checkout context.
  // При смене склада вся корзина должна помещаться на новом складе.
  const requestedPickupPointId = String(nextPickupPointId || "").trim();
  const pickupCandidates = nextType === "pickup" ? getPickupCandidatesForCart(cartItems) : [];

  const pickupCandidateIds = new Set(
    pickupCandidates.map((point) => String(point?._id || "").trim()).filter(Boolean)
  );

  const requestedIsValidPickup =
    requestedPickupPointId && pickupCandidateIds.has(requestedPickupPointId);

  const currentPickupPointId =
    deliveryType === "pickup" && pickupCandidateIds.has(String(checkoutPickupPointId || "").trim())
      ? String(checkoutPickupPointId || "").trim()
      : "";

  const autoPickupPointId = String(pickupCandidates?.[0]?._id || "").trim();

  const safeNextPickupPointId = String(
    requestedIsValidPickup
      ? requestedPickupPointId
      : (currentPickupPointId || autoPickupPointId || "")
  ).trim();

  if (!cartItems.length) {
    if (nextType === "delivery") {
      const method = nextMethod === "inpost" ? "inpost" : "courier";
      setDeliveryType("delivery");
      setDeliveryMethod(method);
      setCheckoutPickupPointId(null);

      setIsEditingAddress(false);
      setIsCalculatingDelivery(false);
      setCourierPricingStatus("idle");
      setSavedCourierDistrict("");
      setSavedDeliveryFeeZl(0);

      return true;
    }

    if (nextType === "pickup") {
      setDeliveryType("pickup");
      setCheckoutPickupPointId(safeNextPickupPointId || null);

      setIsEditingAddress(false);
      setIsCalculatingDelivery(false);
      setCourierPricingStatus("idle");
      setSavedCourierDistrict("");
      setSavedDeliveryFeeZl(0);

      return true;
    }

    return false;
  }

  if (nextType === "pickup" && !safeNextPickupPointId) {
    showTelegramWarning(
      t("⚠️ Переключение недоступно", "⚠️ Przełączenie niedostępne"),
      t(
        "Переключение на самовывоз невозможно: на точках самовывоза нет доступного наличия для всей корзины.",
        "Przełączenie na odbiór osobisty jest niemożliwe: w punktach odbioru nie ma pełnej dostępności dla całego koszyka."
      )
    );
    return false;
  }

  if (nextType === "pickup" && requestedPickupPointId && !requestedIsValidPickup) {
    showTelegramWarning(
      t("⚠️ Переключение недоступно", "⚠️ Przełączenie niedostępne"),
      t(
        "На выбранной точке самовывоза не хватает товаров из вашей корзины. Выберите другую точку самовывоза.",
        "W wybranym punkcie odbioru brakuje produktów z Twojego koszyka. Wybierz inny punkt odbioru."
      )
    );
    return false;
  }

  const targetContextId = getStockContextIdFor({
    type: nextType,
    method: nextType === "delivery" ? nextMethod : null,
    pickupPointId: nextType === "pickup" ? safeNextPickupPointId : null,
  });

  if (!targetContextId) {
    showTelegramWarning(
      t("⚠️ Нельзя переключить склад", "⚠️ Nie można przełączyć magazynu"),
      nextType === "pickup"
        ? t("Для самовывоза нужно выбрать точку самовывоза.", "Aby skorzystać z odbioru osobistego, trzeba wybrać punkt odbioru.")
        : t("Склад доставки ещё не определён. Попробуйте снова через секунду.", "Magazyn dostawy nie został jeszcze określony. Spróbuj ponownie za chwilę.")
    );
    return false;
  }

  const currentContextId = getStockContextIdFor({
    type: deliveryType,
    method: deliveryType === "delivery" ? deliveryMethod : null,
    pickupPointId: deliveryType === "pickup" ? checkoutPickupPointId : null,
  });

  if (String(currentContextId || "") === String(targetContextId || "")) {
    if (nextType === "delivery") {
      const method = nextMethod === "inpost" ? "inpost" : "courier";
      setDeliveryType("delivery");
      setDeliveryMethod(method);
      setCheckoutPickupPointId(null);

      setIsEditingAddress(false);
      setIsCalculatingDelivery(false);
      setCourierPricingStatus("idle");
      setSavedCourierDistrict("");
      setSavedDeliveryFeeZl(0);

      return true;
    }

    setDeliveryType("pickup");
    setCheckoutPickupPointId(safeNextPickupPointId || null);

    setIsEditingAddress(false);
    setIsCalculatingDelivery(false);
    setCourierPricingStatus("idle");
    setSavedCourierDistrict("");
    setSavedDeliveryFeeZl(0);

    return true;
  }

  const availability = checkCartAvailability(targetContextId);

  if (!availability.ok) {
    const missing = Array.isArray(availability.missing) ? availability.missing : [];

    const lines = missing.slice(0, 8).map((m) => {
      const title = [m.title1, m.title2].filter(Boolean).join(" ").trim() || m.productKey;
      const flavor = m.flavorLabel || m.flavorKey;
      return t(
        `• ${title} — ${flavor} (нужно: ${m.need} шт., доступно: ${m.have} шт.)`,
        `• ${title} — ${flavor} (potrzeba: ${m.need} szt., dostępne: ${m.have} szt.)`
      );
    });

    const more = missing.length > 8
      ? t(`\n…и ещё ${missing.length - 8}`, `\n…i jeszcze ${missing.length - 8}`)
      : "";

    showTelegramWarning(
      t("❌ Переключение недоступно", "❌ Przełączenie niedostępne"),
      t(
        `На складе «${targetLabel}» не хватает товаров из вашей корзины.\n\n` +
          (lines.length ? `${lines.join("\n")}${more}\n\n` : "") +
          `Текущий склад и резерв сохранены без изменений.\n\n` +
          `Проверьте количество, выберите другой вкус или другой склад.`,
        `W magazynie „${targetLabel}” brakuje produktów z Twojego koszyka.\n\n` +
          (lines.length ? `${lines.join("\n")}${more}\n\n` : "") +
          `Bieżący magazyn i rezerwa zostały zachowane bez zmian.\n\n` +
          `Sprawdź ilość, wybierz inny smak lub inny magazyn.`
      )
    );

    return false;
  }

  if (nextType === "delivery") {
    const method = nextMethod === "inpost" ? "inpost" : "courier";
    setDeliveryType("delivery");
    setDeliveryMethod(method);
    setCheckoutPickupPointId(null);
    return true;
  }

  setDeliveryType("pickup");
  setCheckoutPickupPointId(safeNextPickupPointId || null);
  return true;
};

  const persistCheckoutSelection = async ({
    nextType,
    nextMethod = null,
    nextPickupPointId = null,
  }) => {
    const telegramId = String(user?.telegramId || "").trim();
    if (!telegramId && !isGuestBrowser) return;

    const canLock =
      nextType === "delivery" || (nextType === "pickup" && !!nextPickupPointId);

    try {
      const saved = await saveCart(
        telegramId || null,
        cartItems,
        nextType === "pickup" ? nextPickupPointId : null,
        canLock ? nextType : null,
        canLock && nextType === "delivery" ? nextMethod : null,
        true,
        {
          courierAddress,
          courierDistrict: savedCourierDistrict || null,
          deliveryFeeZl: Number(savedDeliveryFeeZl || 0),
          inpostData: withResolvedInpostName(inpostForm, deliveryCountry),
          arrivalTime: nextType === "pickup" ? arrivalTime : "",
          deliveryTimeWindow:
            nextType === "delivery" && nextMethod === "courier"
              ? deliveryTimeWindow
              : "",
          comment: normalizedOrderComment,
          courierContactPhone: normalizedCourierContactPhone || null,
        }
      );
      const { cart: savedCart } = extractSavedCartPayload(saved);
      if (savedCart) setSavedCartData(savedCart);
    } catch (e) {
      console.error("persistCheckoutSelection failed", e);
    }
  };

  const applyFulfillmentChange = async ({
    nextType,
    nextMethod = null,
    nextPickupPointId = null,
    targetLabel = "",
  }) => {
    const ok = trySwitchCheckout({
      nextType,
      nextMethod,
      nextPickupPointId,
      targetLabel:
        targetLabel ||
        (nextType === "pickup"
          ? t("Самовывоз", "Odbiór osobisty")
          : nextMethod === "inpost"
            ? "InPost"
            : t("Доставка — Курьер", "Dostawa — Kurier")),
    });
    if (!ok) return false;

    const resolvedPickupId =
      nextType === "pickup"
        ? String(nextPickupPointId || "").trim() ||
          String(
            getPickupCandidatesForCart(cartItems)?.[0]?._id || ""
          ).trim() ||
          null
        : null;

    await persistCheckoutSelection({
      nextType,
      nextMethod:
        nextType === "delivery"
          ? nextMethod === "inpost"
            ? "inpost"
            : nextMethod === "courier"
              ? "courier"
              : nextMethod || null
          : null,
      nextPickupPointId: resolvedPickupId,
    });

    return true;
  };

  const openFulfillmentEditor = () => {
    haptic.light();
    setIsFulfillmentEditorOpen((prev) => {
      const next = !prev;
      if (next) {
        setFulfillmentEditorType(deliveryType || "pickup");
        // Keep editor in view without centering (that collapses cart + shows a white gap)
        requestAnimationFrame(() => {
          const el = fulfillmentEditorRef.current;
          const scroller = checkoutScrollRef.current;
          if (!el || !scroller) return;
          const elTop = el.getBoundingClientRect().top;
          const scrollerBox = scroller.getBoundingClientRect();
          const overflowBottom = elTop + el.offsetHeight - scrollerBox.bottom + 16;
          if (overflowBottom > 0) {
            scroller.scrollBy({ top: overflowBottom, behavior: "smooth" });
          }
        });
      }
      return next;
    });
  };

  const buildCartPayloadForConfirm = () => ({
    items: cartItems,
    checkoutPickupPointId,
    checkoutDeliveryType: deliveryType,
    checkoutDeliveryMethod: deliveryMethod,
    courierAddress,
    courierDistrict:
      editableDeliveryPricing?.districtLabel || savedCourierDistrict || null,
    deliveryFeeZl: Number(editableDeliveryFeeZl || savedDeliveryFeeZl || 0),
    inpostDeliveryFeeZl: Number(savedCartData?.inpostDeliveryFeeZl || 0),
    inpostPackageUnits: Number(savedCartData?.inpostPackageUnits || 0),
    inpostData: readLiveInpostForm(inpostForm, deliveryCountry),
    arrivalTime,
    deliveryTimeWindow,
    comment: normalizedOrderComment,
    courierContactPhone: normalizedCourierContactPhone || null,
  });

  const resolveGuestContactForOrder = () => {
    if (deliveryType === "delivery" && deliveryMethod === "inpost") {
      return {
        fullName: resolveInpostFullName(inpostForm),
        phone: String(inpostForm.phone || "").trim(),
        email: String(inpostForm.email || "").trim(),
      };
    }
    return {
      fullName: String(guestProfileForm.fullName || "").trim(),
      phone: String(
        guestProfileForm.phone || normalizedCourierContactPhone || ""
      ).trim(),
      email: String(guestProfileForm.email || "").trim(),
    };
  };

  const handleConfirmOrder = async () => {
    if (!user?.telegramId && !isGuestBrowser) return;

    try {
      haptic.heavy();

      const ny111Error = getNy111CompletenessError(cartItems);
      if (ny111Error) {
        showTelegramWarning(
          t("⚠️ Акция 1+1=3", "⚠️ Promocja 1+1=3"),
          t(
            "В акции 1+1=3 нужно выбрать третье устройство в подарок. Удалите неполный набор и соберите акцию заново.",
            "W promocji 1+1=3 trzeba wybrać trzecie urządzenie w prezencie. Usuń niekompletny zestaw i złóż promocję od nowa."
          )
        );
        return;
      }

      // 1. Проверяем наличие
      const contextId = getStockContextIdFor({
        type: deliveryType,
        method: deliveryMethod,
        pickupPointId: checkoutPickupPointId,
      });

      const availability = checkCartAvailability(contextId);

      if (!availability.ok) {
        showTelegramWarning(
          t("❌ Наличие недоступно!", "❌ Brak dostępności!"),
          buildUnavailableMessage(
            availability.missing,
            getCheckoutContextLabel()
          )
        );
        return;
      }

      // 2. Дополнительный фронт-гейт: если самовывоз и корзина не пустая — точка обязана быть выбрана
      if (deliveryType === "pickup" && cartItems.length > 0 && !checkoutPickupPointId) {
        showTelegramWarning(
          t("Ошибка", "Błąd"),
          t("Для самовывоза нужно выбрать точку.", "Aby skorzystać z odbioru osobistego, trzeba wybrać punkt.")
        );
        return;
      }

      // 3. Создаём заказ на бэке из сохранённой корзины
      // Бэкенд сам берёт cart из БД, сам проверяет контекст, и делает missing/contextId.
      const res = await fetch(`${API_URL}/orders/confirm`, {
        method: "POST",
        headers: {

          "Content-Type": "application/json",

          "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",

        },
        body: JSON.stringify({}),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || data?.ok === false) {
        throw new Error(data?.error || t("Ошибка создания заказа", "Błąd tworzenia zamówienia"));
      }

      // 4. Чистим корзину
      setCartItems([]);

      if (isOrderDetailsMode) return;

      await saveCart(
        String(user.telegramId),
        [],
        null,
        null,
        null,
        true
      );

      // 5. Переход в историю заказов
      navigate("/orders");

    } catch (e) {
      console.error("confirm order error", e);
      showTelegramWarning(
        t("Ошибка", "Błąd"),
        e.message || t("Не удалось оформить заказ", "Nie udało się złożyć zamówienia")
      );
    }
  };

  const buildRepeatUnavailableMessage = (missing, targetLabel) => {
    const lines = (missing || []).slice(0, 12).map((m) => {
      const title = [m.title1, m.title2].filter(Boolean).join(" ").trim() || m.productKey;
      const flavor = m.flavorLabel || m.flavorKey;
      return t(
        `• ${title} — ${flavor} (нужно: ${m.need}шт., доступно: ${m.have}шт.)`,
        `• ${title} — ${flavor} (potrzeba: ${m.need} szt., dostępne: ${m.have} szt.)`
      );
    });

    const more = (missing || []).length > 12
      ? t(`\n…и ещё ${(missing || []).length - 12}`, `\n…i jeszcze ${(missing || []).length - 12}`)
      : "";

    return t(
      `Повторить покупку нельзя: на складе «${targetLabel}» не хватает товаров.\n\n` +
        lines.join("\n") +
        more +
        `\n\nПопробуйте позже или выберите другой способ получения.`,
      `Nie można powtórzyć zakupu: w magazynie „${targetLabel}” brakuje towarów.\n\n` +
        lines.join("\n") +
        more +
        `\n\nSpróbuj później lub wybierz inny sposób odbioru.`
    );
  };

  const getOrderContextLabel = (order) => {
    if (!order) return "—";
    if (order.deliveryType === "pickup") {
      return order.methodLabel || t("Самовывоз", "Odbiór osobisty");
    }
    if (order.deliveryType === "delivery") {
      if (order.deliveryMethod === "inpost") return t("Доставка — InPost", "Dostawa — InPost");
      if (order.deliveryMethod === "courier") return t("Доставка — Курьер", "Dostawa — Kurier");
      return order.methodLabel || t("Доставка", "Dostawa");
    }
    return order.methodLabel || "—";
  };

  const repeatPurchase = async () => {
    try {
      const telegramId = String(user?.telegramId || "").trim();
      if (!telegramId) return false;

      const orderNo = orderFromState?.orderNo;
      if (!orderNo) {
        showTelegramWarning(
          t("Ошибка", "Błąd"),
          t("Не найден номер заказа", "Nie znaleziono numeru zamówienia")
        );
        return false;
      }

      haptic.heavy();

      // 1) получаем draft корзины из старого заказа
      const repeatRes = await fetch(`${API_URL}/orders/repeat`, {

        method: "POST",

        headers: {

          "Content-Type": "application/json",

          "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",

        },

        body: JSON.stringify({ orderNo }),

      });

      const repeatData = await repeatRes.json().catch(() => ({}));

      if (!repeatRes.ok || repeatData?.ok === false) {
        if (repeatRes.status === 409) {
          showTelegramWarning(
            t("❌ Наличие недоступно!", "❌ Brak dostępności!"),
            repeatData?.message ||
              t(
                "Не удалось повторить заказ из-за недоступного наличия. Попробуйте выбрать другой склад, вкус или позицию.",
                "Nie udało się powtórzyć zamówienia z powodu braku dostępności. Spróbuj wybrać inny magazyn, smak lub pozycję."
              )
          );
          return false;
        }

        showTelegramWarning(
          t("Ошибка", "Błąd"),
          repeatData?.message || repeatData?.error || t("Не удалось повторить покупку", "Nie udało się powtórzyć zakupu")
        );
        return false;
      }

      const draft = repeatData?.cartDraft || {};

      // 2) сохраняем этот draft как обычную корзину
      const cartRes = await fetch(`${API_URL}/cart`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
        },
        body: JSON.stringify({
          items: Array.isArray(draft.items) ? draft.items : [],
          checkoutDeliveryType: draft.checkoutDeliveryType ?? null,
          checkoutDeliveryMethod: draft.checkoutDeliveryMethod ?? null,
          checkoutPickupPointId: draft.checkoutPickupPointId ?? null,
          arrivalTime: draft.arrivalTime ?? null,
          courierAddress: draft.courierAddress ?? null,
          courierContactPhone:
            String(
              draft.courierContactPhone || normalizedCourierContactPhone || ""
            )
              .trim()
              .slice(0, 40) || null,
          comment: String(draft.comment || draft.orderComment || normalizedOrderComment || "").slice(0, 500),
          inpostData: draft.inpostData ?? {
            fullName: null,
            phone: null,
            email: null,
            city: null,
            lockerAddress: null,
          },
          forceCheckoutSelection: true,
        }),
      });

      const cartData = await cartRes.json().catch(() => ({}));

      if (!cartRes.ok || cartData?.ok === false) {
        if (cartRes.status === 409) {
          showTelegramWarning(
            t("❌ Наличие недоступно!", "❌ Brak dostępności!"),
            cartData?.message || t(
              "Не удалось собрать корзину по выбранному складу. Проверь наличие и попробуй снова.",
              "Nie udało się zbudować koszyka dla wybranego magazynu. Sprawdź dostępność i spróbuj ponownie."
            )
          );
          return false;
        }

        showTelegramWarning(
          t("Ошибка", "Błąd"),
          cartData?.error || t("Не удалось собрать корзину", "Nie udało się zbudować koszyka")
        );
        return false;
      }

      // 3) открываем обычную корзину, не orderDetails
      navigate("/cart", { replace: true });
      return true;
    } catch (e) {
      console.error(e);
      showTelegramWarning(
        t("Ошибка", "Błąd"),
        e?.message || t("Не удалось повторить покупку", "Nie udało się powtórzyć zakupu")
      );
      return false;
    }
  };

  // ===== Order details: same cards as cart (read-only) =====
  const orderDetailsCartItems = React.useMemo(() => {
    if (!isOrderDetailsMode) return [];

    const out = [];
    const products = Array.isArray(orderFromState?.items) ? orderFromState.items : [];

    for (const p of products) {
      const pk = String(p?.productKey || "").trim();
      if (!pk) continue;

      const flavors = Array.isArray(p?.flavors) ? p.flavors : [];
      for (const f of flavors) {
        const fk = String(f?.flavorKey || "").trim();
        if (!fk) continue;

        out.push({
          productKey: pk,
          flavorKey: fk,
          qty: Math.max(1, Number(f?.qty || 1)),
          giftQty: Math.max(0, Number(f?.giftQty || 0)),
          unitPrice: Number(f?.unitPrice || 0),
          flavorLabel: String(f?.flavorLabel || ""),
          gradient: Array.isArray(f?.gradient) ? f.gradient.slice(0, 2) : [],
          offerKey: String(f?.offerKey || "").trim(),
          bundleGroupId: String(f?.bundleGroupId || "").trim(),
          nyGift: Boolean(f?.nyGift),
        });
      }
    }

    return out;
  }, [isOrderDetailsMode, orderFromState]);

  const renderItems = isOrderDetailsMode ? orderDetailsCartItems : pricedCartItems;

  /** One card per product model; flavors nested when > 1. */
  const cartProductGroups = useMemo(() => {
    const order = [];
    const map = new Map();
    for (const item of renderItems || []) {
      const pk = cartLineGroupKey(item);
      if (!map.has(pk)) {
        map.set(pk, []);
        order.push(pk);
      }
      map.get(pk).push(item);
    }
    return order.map((productKey) => {
      const lines = map.get(productKey) || [];
      const totalQty = lines.reduce(
        (sum, it) => sum + Math.max(0, Number(it?.qty || 0)),
        0
      );
      const totalGiftQty = lines.reduce(
        (sum, it) => sum + merryGiftQtyOf(it),
        0
      );
      const totalChargeZl = lines.reduce((sum, it) => {
        const r = resolveProduct(it);
        return sum + lineChargeZl({ ...it, unitPrice: r.unitPrice });
      }, 0);
      return {
        productKey,
        lines,
        totalQty,
        totalGiftQty,
        totalChargeZl: Number(Number(totalChargeZl || 0).toFixed(2)),
        primary: lines[0],
      };
    });
  }, [renderItems, productsByKey]);

    const showTgAlert = (text) => {
    showAppAlert(text);
  };


    const showCashbackInfoAlert = () => {
      haptic.light();

      const text = [
        t("КЭШБЕК ELF DUCK", "CASHBACK ELF DUCK"),
        "",
        t("до 100 zł — 3%", "do 100 zł — 3%"),

        t("101–300 zł — 5%", "101–300 zł — 5%"),

        t("301–500 zł — 7%", "301–500 zł — 7%"),

        t("501+ zł — 8%", "501+ zł — 8%"),
        "",
        t("ВАЖНО:", "WAŻNE:"),
        "",
        t("1. Процент зависит от суммы заказа", "1. Procent zależy od kwoty zamówienia"),
        t("2. Кэшбек начисляется на ваш баланс после покупки", "2. Cashback jest naliczany na saldo po zakupie"),
        t("3. Срок использования — 40 дней", "3. Okres wykorzystania — 40 dni"),
        t(
          "4. Списать можно до 40% суммы заказа",
          "4. Można wykorzystać do 40% wartości zamówienia"
        ),
        t(
          "5. Кэшбэк можно использовать при сумме заказа от 40 zł.",
          "5. Cashback można wykorzystać przy zamówieniu od 40 zł."
        ),
      ].join("\n");

      showTgAlert(text);
    };

const normalizePickupVisualKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\br dmie cie\b/g, "srodmiescie")
    .replace(/\bsr dmie cie\b/g, "srodmiescie")
    .replace(/\bsrod miescie\b/g, "srodmiescie");

    const getCheckoutCardClass = (order, pickupPoint) => {
      const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
      const deliveryMethod = String(order?.deliveryMethod || "").trim().toLowerCase();
      const pointBlob = normalizePickupVisualKey([
      pickupPoint?.key,
      pickupPoint?.address,
      pickupPoint?.title,
      pickupPoint?.name,
      pickupPoint?.label,
    ].filter(Boolean).join(" | "));

  const pointKey = pointBlob;
  const pointAddress = pointBlob;

      if (deliveryType === "delivery" && deliveryMethod === "courier") {
        return "managerCheckoutCourier";
      }

      if (deliveryType === "delivery" && deliveryMethod === "inpost") {
        return "managerCheckoutInPost";
      }

      if (pointKey.includes("mokotow") || pointAddress.includes("mokot")) {
        return "managerCheckoutMokotow";
      }

      if (pointKey.includes("wola") || pointAddress.includes("wola")) {
        return "managerCheckoutWola";
      }

if (pointBlob.includes("srodmiescie")) {

  return "managerCheckoutSrodmiescie";

}

      if (pointKey.includes("praga") || pointAddress.includes("praga")) {
        return "managerCheckoutPraga";
      }

      return "";
    };

    const getCheckoutDuck = (order, pickupPoint) => {
      const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
      const deliveryMethod = String(order?.deliveryMethod || "").trim().toLowerCase();
const pointBlob = normalizePickupVisualKey([
  pickupPoint?.key,
  pickupPoint?.address,
  pickupPoint?.title,
  pickupPoint?.name,
  pickupPoint?.label,
].filter(Boolean).join(" | "));

const pointKey = pointBlob;
const pointAddress = pointBlob;

      if (deliveryType === "delivery" && deliveryMethod === "courier") {
        return courierManagerDuck;
      }

      if (deliveryType === "delivery" && deliveryMethod === "inpost") {
        return inpostManagerDuck;
      }

      if (pointKey.includes("mokotow") || pointAddress.includes("mokot")) {
        return mokotowManagerDuckIMG;
      }

      if (pointKey.includes("wola") || pointAddress.includes("wola")) {
        return wolaManagerDuckIMG;
      }
      
if (pointBlob.includes("srodmiescie")) {

  return srodmiescieManagerDuckIMG;

}

      if (pointKey.includes("praga") || pointAddress.includes("praga")) {
        return pragaManagerDuckIMG;
      }

      return null;
    };

  const handleLateDeliveryContinue = () => {
    lateDeliveryAckRef.current = true;
    setLateDeliveryAlertOpen(false);
    if (lateDeliveryPendingCheckoutRef.current) {
      lateDeliveryPendingCheckoutRef.current = false;
      queueMicrotask(() => {
        cartCheckoutBtnRef.current?.click();
      });
    }
  };

  return (
    <div className={`CartApp reveal delay-5 ${mounted ? "visible" : ""}`}>
      <LateDeliveryAlert
        open={lateDeliveryAlertOpen}
        onContinue={handleLateDeliveryContinue}
      />
      {menuVisible && (
        <>
          <div
            className={`sideMenuBackdrop ${isMenuClosing ? "closing" : ""}`}
            onClick={closeMenu}
          />

          <aside
            className={`sideMenu ${isMenuOpen ? "open" : ""} ${
              isMenuClosing ? "closing" : ""
            }`}
          >
            <div className="sideMenuInner">
              <div className="sideMenuScroll">
                   <div className="sideMenuTopRow">
                        <button
                            type="button"
                            className="sideMenuProfile sideMenuProfile--compact"
                            onClick={() => {
                                haptic.light();
                                closeMenu();
                            }}
                        >
                            <span className="sideMenuProfileAccent" />

                            <div className="sideMenuProfileLeft">
                                {user?.photoUrl ? (
                                    <img
                                        src={user.photoUrl}
                                        className="sideMenuAvatar"
                                        alt=""
                                    />
                                ) : null}

                                <span className="sideMenuName">
                                    {displayName ||
                                        displayUsername ||
                                        "Профиль"}
                                </span>
                            </div>

                            <img
                                src={hideSideMenuIcon}
                                className="sideMenuExitIcon"
                                alt=""
                            />
                        </button>

                        <div className="sideLanguagePicker">
                            <button
                                type="button"
                                className={`sideLanguageButton ${
                                    languageMenuOpen
                                        ? "is-open"
                                        : ""
                                }`}
                                aria-expanded={languageMenuOpen}
                                onClick={() => {
                                    haptic.light();

                                    setLanguageMenuOpen(
                                        (current) => !current
                                    );
                                }}
                            >
                                <span
                                    className="sideLanguageFlag"
                                    aria-hidden="true"
                                >
                                    {language === "ru"
                                        ? "RU"
                                        : "PL"}
                                </span>

                                <span
                                    className="sideLanguageChevron"
                                    aria-hidden="true"
                                >
                                    ▾
                                </span>
                            </button>

                            {languageMenuOpen ? (
                                <div className="sideLanguageDropdown">
                                    <button
                                        type="button"
                                        className={`sideLanguageOption ${
                                            language === "ru"
                                                ? "is-active"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            selectLanguage("ru")
                                        }
                                    >
                                        <span>RU</span>
                                        <span>Русский</span>
                                    </button>

                                    <button
                                        type="button"
                                        className={`sideLanguageOption ${
                                            language === "pl"
                                                ? "is-active"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            selectLanguage("pl")
                                        }
                                    >
                                        <span></span>
                                        <span>Polski</span>
                                    </button>
                                </div>
                            ) : null}
                        </div>
                    </div>

                <div className="sideMenuCard">
                  <span className="sideMenuCardAccent" />
                  <img src={bucketDuckIMG} className="sideMenuCardDuck" alt="" />

                  <div className="sideMenuCardContent">
                    <div className="sideMenuCardInfo">
                      <div className="sideMenuCardTitle">{t("КОРЗИНА", "KOSZYK")}</div>

                      <button
                        className="sideMenuCardAction"
                        onClick={() => {
                          haptic.light();
                          closeMenu();
                          navigate("/cart");
                        }}
                      >
                        {t("открыть", "otwórz")}
                        {headerCartCount > 0 ? (
                          <span className="sideMenuCartBadge" aria-hidden>
                            {headerCartCount > 99 ? "99+" : headerCartCount}
                          </span>
                        ) : null}
                      </button>
                    </div>
                  </div>
                </div>

                {/* <div className="sideRefferalCard">
                <span className="sideRefferalCardAccent" />

                    
                    <img
                    src={managerDuckIMG}
                    className="sideRefferalCardDuck"
                    alt=""
                    />

                    <div className="sideRefferalCardContent">

                        
                        <div className="sideRefferalCardInfo">
                        <div className="sideRefferalCardTitle">
                            МЕНЕДЖЕРЫ
                        </div>

                        <button
                            className="sideRefferalCardAction"
                            onClick={() => {
                            haptic.light();
                            closeMenu();
                            navigate("/managers");
                            }}
                        >
                            связаться
                        </button>
                        </div>

                    </div>
                </div> */}

                <div className="sideHistoryCard">
                  <span className="sideHistoryCardAccent" />
                  <img
                    src={historyDuckIMG}
                    className="sideHistoryCardDuck"
                    alt=""
                  />

                  <div className="sideHistoryCardContent">
                    <div className="sideHistoryCardInfo">
                      <div className="sideHistoryCardTitle">
                        {t("ИСТОРИЯ", "HISTORIA")} <br /> {t("ПОКУПОК", "ZAKUPÓW")}
                      </div>
                      <button
                        className="sideHistoryCardAction"
                        onClick={() => {
                          haptic.light();
                          closeMenu();
                          navigate("/orders");
                        }}
                      >
                        {t("просмотреть", "zobacz")}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="sideRefferalCard">

                  <span className="sideRefferalCardAccent" />
                  <img
                    src={refferalDucksIMG}
                    className="sideRefferalCardDuck"
                    alt=""
                  />

                  <div className="sideRefferalCardContent">
                    <div className="sideRefferalCardInfo">

                      <div className="sideRefferalCardTitleCard">
                          {t("РЕФЕРАЛЬНАЯ", "PROGRAM")} <br />
                          {t("ПРОГРАММА", "POLECEŃ")}
                      </div>

                      <button
                        className="sideRefferalCardAction"
                        onClick={() => {
                          haptic.light();
                          closeMenu();
                          navigate("/referral");
                        }}
                      >
                        {t("перейти", "przejdź")}
                      </button>

                    </div>
                  </div>

                </div>

              </div>

              <div className="sideMenuBottom">
                <div className="sideSupportCard">
                  <span className="sideSupportCardAccent" />
                  <img
                    src={managerDuckIMG}
                    className="sideSupportCardDuck"
                    alt=""
                  />

                  <div className="sideSupportCardContent">
                    <div className="sideSupportCardInfo">
                      <div className="sideSupportCardTitle">{t("ПОДДЕРЖКА", "WSPARCIE")}</div>
                      <button
                        className="sideSupportCardAction"
                        onClick={() => {
                          haptic.light();
                          closeMenu();
                          navigate("/managers");
                        }}
                      >
                        {t("связаться", "skontaktuj się")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </>
      )}

      <div className="Cart_Window">
        <div className="mainCartPageContainer">
          <div
            className={`CartHeaderContainer reveal delay-1 ${
              mounted ? "visible" : ""
            }`}
          >
            <div className="CartHeaderLeft">
              <div className="headerMenuWrap">
                <img
                  className="CartMenuIcon"
                  src={menuIcon}
                  alt=""
                  onClick={() => {
                    haptic.heavy();
                    openMenu();
                  }}
                />
                {headerCartCount > 0 ? (
                  <span className="headerCartBadge" aria-hidden>
                    {headerCartCount > 99 ? "99+" : headerCartCount}
                  </span>
                ) : null}
              </div>
              <BrandLogo
                className="CartLogo"
                alt="ELF DUCK"
                onClick={() => {
                  haptic.heavy();
                  navigate("/");
                }}
              />
            </div>

            <div className="CartHeaderRight">
                <div className="CartBonusBlock" 
                    role="button"
                    tabIndex={0}
                    onClick={showCashbackInfoAlert}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        showCashbackInfoAlert();
                      }
                    }}
                  >
                  <span className="CartBonusText">
                    {Number.isInteger(Number(user?.cashbackBalance || 0))
                      ? String(Number(user?.cashbackBalance || 0))
                      : Number(user?.cashbackBalance || 0).toFixed(1)}
                  </span>
                  <img src={zlotyIcon} className="CartBonusIconLeft" />
                </div>
                <div className="CartAvatarHeaderContainer">
                  {user?.photoUrl && (
                    <img
                      src={user.photoUrl}
                      className={`userAvatar ${avatarLoaded ? "visible" : "hidden"}`}
                      onLoad={() => setAvatarLoaded(true)}
                    />
                  )}
                </div>
            </div>
            <NewYearGarland className="nyGarland--banners" />
          </div>

          <div className="scrollCartContent" ref={checkoutScrollRef}>

            {isDeliveryStep && !isOrderDetailsMode ? (
              <button
                type="button"
                className="sheetBackButton"
                onClick={() => {
                  haptic.light();
                  clearCheckoutReturnPath();
                  navigate(appPath("/cart"), { replace: true });
                }}
              >
                <span className="sheetBackIcon" aria-hidden="true" />
                <span>{t("Вернуться назад", "Wróć")}</span>
              </button>
            ) : null}

            <div
              className={`sectionCartTitle reveal delay-3 ${
                mounted ? "visible" : ""
              }`}
            >
              <span className="sectionCartLine" />
              <span className="sectionCartText">
                {isOrderDetailsMode
                  ? t("Детали заказа", "Szczegóły zamówienia")
                  : isDeliveryStep
                    ? t("Данные доставки", "Dane dostawy")
                    : t("Корзина", "Koszyk")}
              </span>
              <span className="sectionCartLine" />
            </div>

              {!isDeliveryStep && showReferralFirstOrderDiscountHeader ? (
                <button
                  type="button"
                  className={`cartDiscountHeader ${isReferralFirstOrderDiscountApplied ? "applied" : "pending"}`}
                  onClick={() => {
                    haptic.light();
                    if (isReferralFirstOrderDiscountApplied) {
                      showReferralFirstOrderDiscountAlert();
                    }
                  }}
                >
                  <img
                    src={CartSaleIcon}
                    alt=""
                    className="cartDiscountHeaderIcon"
                  />
                  <span className="cartDiscountHeaderText">
                    {isReferralFirstOrderDiscountApplied
                      ? t(
                          `Скидка ${referralFirstOrderDiscountPercent}% применена`,
                          `Zniżka ${referralFirstOrderDiscountPercent}% zastosowana`
                        )
                      : t(
                          "Собери корзину от 65 zł — скидка 10%",
                          "Zbierz koszyk od 65 zł — zniżka 10%"
                        )}
                  </span>
                </button>
              ) : null}

              {isDeliveryStep ? null : !isOrderDetailsMode && !cartHydrated && !isGuestBrowser && renderItems.length === 0 ? (
                <div className="loadingSpinner">
                  <div className="loadingRing" />
                </div>
              ) : renderItems.length === 0 ? (
                <div className="cartEmptyState">
                  <div className="cartEmptyText">
                    {t("На данный момент в корзине", "Obecnie w koszyku")}
                    <br />
                    {t("нет добавленных товаров!", "nie ma dodanych produktów!")}
                  </div>

                  <img
                    src={emptyCartIMG}
                    className="cartEmptyDuck"
                    alt={t("Пустая корзина", "Pusty koszyk")}
                    loading="eager"
                    fetchpriority="high"
                  />

                  <button
                    type="button"
                    className="cartEmptyActionBtn"
                    onClick={() => {
                      haptic.heavy();
                      navigate("/");
                    }}
                  >
                    {t("СОВЕРШИТЬ ПОКУПКИ", "ZROBIĆ ZAKUPY")}
                  </button>
                </div>
              ) : (
              <div className={`cartGrid reveal delay-4 ${mounted ? "visible" : ""}`}>
                {cartProductGroups.map((group, cartVisualIndex) => {
                  const item = group.primary;
                  const isNyBundle = isNyOfferKey(item?.offerKey);
                  const multi = !isNyBundle && group.lines.length > 1;
                  const expanded = expandedCartProductKeys.has(group.productKey);
                  const r = resolveProduct(item);
                  const priorityVisuals = cartVisualIndex < 4;
                  const displayQty = multi ? group.totalQty : item.qty;
                  const displayCharge = isNyBundle || multi
                    ? group.totalChargeZl
                    : lineChargeZl({ ...item, unitPrice: r.unitPrice });
                  const displayGift = multi
                    ? group.totalGiftQty
                    : merryGiftQtyOf(item);
                  const flavorCount = group.lines.length;
                  const primaryKey = cartItemKey(item);
                  const decTargetKey = multi
                    ? cartItemKey(
                        [...group.lines]
                          .reverse()
                          .find((line) => Number(line?.qty || 0) > 0) || item
                      )
                    : primaryKey;
                  const nyBundleTitle =
                    String(item?.offerKey || "") === NY_OFFER_POD
                      ? t("POD + любая жидкость", "POD + dowolny liquid")
                      : String(item?.offerKey || "") === NY_OFFER_111
                        ? t("Акция 1+1=3", "Akcja 1+1=3")
                        : "";
                  // One selected product duck for the offer card (prefer paid slot)
                  const nyHeroLine = isNyBundle
                    ? [...group.lines].find((line) => {
                        const offer = String(item?.offerKey || "");
                        if (Boolean(line?.nyGift)) return false;
                        if (merryGiftQtyOf(line) > 0) return false;
                        if (
                          offer === NY_OFFER_POD &&
                          !NY_POD_PRODUCT_KEYS.has(
                            String(line?.productKey || "").trim()
                          )
                        ) {
                          return false;
                        }
                        return true;
                      }) || group.lines[0]
                    : null;
                  const nyHeroVisual = nyHeroLine
                    ? resolveProduct(nyHeroLine)
                    : null;
                  const nyBannerSrc =
                    String(item?.offerKey || "") === NY_OFFER_POD
                      ? nyBundleCartPod
                      : nyBundleCart111;
                  const cardVisual = nyHeroVisual || r;
                  const cardIsRight =
                    !cardVisual.useOrderHero &&
                    String(cardVisual.classCardDuck || "").includes("Right");
                  const duckProductKey = String(
                    nyHeroLine?.productKey || group.productKey || ""
                  ).trim();

                  return (
                    <div
                      key={group.productKey}
                      className={`cartCard ${cardIsRight && !isNyBundle ? "is-right" : ""} ${
                        !isNyBundle && r.useOrderHero
                          ? "cartCard--orderHero"
                          : ""
                      }${
                        !isNyBundle && r.useCheckoutPhoto
                          ? " cartCard--checkoutPhoto"
                          : ""
                      }${multi || isNyBundle ? " cartCard--grouped" : ""}${
                        (multi || isNyBundle) && expanded
                          ? " cartCard--flavorsOpen"
                          : ""
                      }${isNyBundle ? " cartCard--nyBundle" : ""}`}
                      data-side={cardIsRight && !isNyBundle ? "right" : "left"}
                      aria-label={
                        !isNyBundle && r.useCheckoutPhoto
                          ? [r.title1, r.title2].filter(Boolean).join(" ")
                          : undefined
                      }
                    >
                      <div
                        className="cartCardInner"
                        data-side={cardIsRight && !isNyBundle ? "right" : "left"}
                      >
                        {isNyBundle ? (
                          <>
                            {nyHeroVisual?.cardBgUrl ? (
                              <img
                                className="cartCardBg"
                                src={nyHeroVisual.cardBgUrl}
                                alt=""
                                loading={priorityVisuals ? "eager" : "lazy"}
                                fetchpriority={priorityVisuals ? "high" : "low"}
                                decoding="async"
                              />
                            ) : null}
                            <img
                              className="cartCardDuck cartCardNyThumb"
                              src={nyBannerSrc}
                              alt=""
                              loading={priorityVisuals ? "eager" : "lazy"}
                              fetchpriority={priorityVisuals ? "high" : "low"}
                              decoding="async"
                            />
                          </>
                        ) : r.useOrderHero && r.orderImgUrl ? (
                          <img
                            className="cartCardOrderHero"
                            src={r.orderImgUrl}
                            alt=""
                            loading={priorityVisuals ? "eager" : "lazy"}
                            fetchpriority={priorityVisuals ? "high" : "low"}
                            decoding="async"
                          />
                        ) : (
                          <>
                            {cardVisual.cardBgUrl ? (
                              <img
                                className="cartCardBg"
                                src={cardVisual.cardBgUrl}
                                alt=""
                                loading={priorityVisuals ? "eager" : "lazy"}
                                fetchpriority={priorityVisuals ? "high" : "low"}
                                decoding="async"
                              />
                            ) : null}
                            {cardVisual.cardImageUrl ? (
                              <img
                                className="cartCardOrderHero"
                                src={cardVisual.cardImageUrl}
                                alt=""
                                loading={priorityVisuals ? "eager" : "lazy"}
                                fetchpriority={priorityVisuals ? "high" : "low"}
                                decoding="async"
                              />
                            ) : null}
                          </>
                        )}

                        <div className="cartCardContent">
                          <div className="cartCardTopRow">
                            <div className="cartCardTopLeft">
                              {r.isSale && !isNyBundle && (
                                <img
                                  src={CartSaleIcon}
                                  className="cartSaleIcon"
                                  alt=""
                                />
                              )}

                              {isNyBundle || !r.useCheckoutPhoto ? (
                                <div className="cartCardTitle">
                                  {isNyBundle ? (
                                    nyBundleTitle
                                  ) : (
                                    <>
                                      {r.title1}
                                      {r.title2 ? (
                                        <>
                                          <br />
                                          {r.title2}
                                        </>
                                      ) : null}
                                    </>
                                  )}
                                </div>
                              ) : null}
                            </div>

                            {!isOrderDetailsMode && (
                              <button
                                type="button"
                                className="cartTrashBtn"
                                onClick={() =>
                                  isNyBundle || item.bundleGroupId || multi
                                    ? removeProductGroup(group.productKey)
                                    : removeItem(cartItemKey(item))
                                }
                                aria-label={t("Удалить", "Usuń")}
                              >
                                <img src={trashIcon} alt="" />
                              </button>
                            )}
                          </div>

                          <div className="cartCardMidRow">
                            <div className="cartPriceBlock">
                              <div className="cartPricePill">
                                <span className="cartPriceValue">{displayCharge}</span>
                                <img
                                  className="cartPriceCoin"
                                  src={zlotyIcon}
                                  alt=""
                                />
                              </div>
                              {!isNyBundle && displayGift > 0 ? (
                                <span className="cartGiftNote">
                                  {t(
                                    `подарок ×${displayGift}`,
                                    `gratis ×${displayGift}`
                                  )}
                                </span>
                              ) : null}
                              {isNyBundle ? (
                                <span className="cartGiftNote">
                                  {t("Подарок в комплекте", "Prezent w zestawie")}
                                </span>
                              ) : null}
                            </div>

                            <div
                              className={`cartQty${
                                (multi || isNyBundle) && !isOrderDetailsMode
                                  ? " cartQty--totalOnly"
                                  : ""
                              }`}
                            >
                              {!isOrderDetailsMode ? (
                                multi || isNyBundle ? (
                                  <div className="cartQtyTotalOnly">
                                    {isNyBundle
                                      ? `1 ${t("компл.", "zest.")}`
                                      : `${displayQty}\u00a0${t("шт.", "szt.")}`}
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="cartQtyBtn"
                                      onClick={() => decQty(decTargetKey)}
                                      aria-label="Минус"
                                    >
                                      −
                                    </button>

                                    <div className="cartQtyValue">{displayQty}</div>

                                    <button
                                      type="button"
                                      className="cartQtyBtn"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        incQty(primaryKey);
                                      }}
                                    >
                                      +
                                    </button>
                                  </>
                                )
                              ) : (
                                <>
                                  <div className="cartQtyLabel">
                                    {t("Кол-во:", "Ilość:")}
                                  </div>
                                  <div className="cartQtyBtn cartQtyBtnYellow cartQtyBtnValue">
                                    {isNyBundle ? 1 : displayQty}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {isNyBundle || multi ? (
                            <div className="cartFlavorsBlock">
                              <button
                                type="button"
                                className={`cartFlavorsToggle${
                                  expanded ? " is-open" : ""
                                }`}
                                aria-expanded={expanded}
                                onClick={() =>
                                  toggleCartFlavorsExpanded(group.productKey)
                                }
                              >
                                {Array.isArray(item.gradient) &&
                                item.gradient.length >= 2 &&
                                item.gradient[0] &&
                                item.gradient[1] ? (
                                  <span
                                    className="cartFlavorsToggleBar"
                                    aria-hidden="true"
                                    style={{
                                      background: `linear-gradient(180deg, ${item.gradient[0]} 0%, ${item.gradient[1]} 100%)`,
                                    }}
                                  />
                                ) : (
                                  <span
                                    className="cartFlavorsToggleBar cartFlavorsToggleBar--neutral"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="cartFlavorsToggleLabel">
                                  {isNyBundle
                                    ? t(
                                        `Состав комплекта (${flavorCount})`,
                                        `Skład zestawu (${flavorCount})`
                                      )
                                    : t(
                                        `Выбранные вкусы (${flavorCount})`,
                                        `Wybrane smaki (${flavorCount})`
                                      )}
                                </span>
                                <img
                                  className="cartFlavorsToggleIcon"
                                  src={arrowIcon}
                                  alt=""
                                  aria-hidden="true"
                                />
                              </button>
                            </div>
                          ) : (
                            <div className="cartFlavorPill">
                              {Array.isArray(item.gradient) &&
                              item.gradient.length >= 2 &&
                              item.gradient[0] &&
                              item.gradient[1] ? (
                                <span
                                  className="cartFlavorBar"
                                  aria-hidden="true"
                                  style={{
                                    background: `linear-gradient(180deg, ${item.gradient[0]} 0%, ${item.gradient[1]} 100%)`,
                                  }}
                                />
                              ) : null}

                              <span className="cartFlavorText">
                                {item.flavorLabel || item.flavor || ""}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {isNyBundle && expanded ? (
                        <div className="cartFlavorsPanel">
                          <ul className="cartFlavorsList cartNyBundleList">
                            {(() => {
                              const offer = String(item?.offerKey || "");
                              const isGiftLine = (line) => {
                                if (Boolean(line?.nyGift)) return true;
                                if (merryGiftQtyOf(line) > 0) return true;
                                if (
                                  offer === NY_OFFER_POD &&
                                  !NY_POD_PRODUCT_KEYS.has(
                                    String(line?.productKey || "").trim()
                                  )
                                ) {
                                  return true;
                                }
                                return false;
                              };
                              const sorted = [...group.lines].sort(
                                (a, b) =>
                                  Number(isGiftLine(a)) - Number(isGiftLine(b))
                              );
                              return sorted.map((line) => {
                                const lr = resolveProduct(line);
                                const lineKey = cartItemKey(line);
                                const isGift = isGiftLine(line);
                                const linePrice = isGift
                                  ? 0
                                  : offer === NY_OFFER_POD
                                    ? group.totalChargeZl
                                    : offer === NY_OFFER_111
                                      ? Number(
                                          (
                                            Number(
                                              line.baseUnitPrice ||
                                                line.unitPrice ||
                                                110
                                            ) || 110
                                          ).toFixed(0)
                                        )
                                      : lineChargeZl({
                                          ...line,
                                          unitPrice: lr.unitPrice,
                                        });
                                const modelName =
                                  [lr.title1, lr.title2]
                                    .filter(Boolean)
                                    .join(" ") || line.productKey;
                                const flavorName =
                                  line.flavorLabel ||
                                  line.flavor ||
                                  line.colorLabel ||
                                  "";
                                const pk = String(line?.productKey || "").trim();
                                const thumb = String(
                                  lr.checkoutImgUrl ||
                                    lr.cardImageUrl ||
                                    lr.orderImgUrl ||
                                    ""
                                ).trim();
                                const thumbBg = "";
                                return (
                                  <li key={lineKey} className="cartFlavorRow">
                                    <div className="cartFlavorRowMain cartNyBundleRowMain">
                                      {thumb || thumbBg ? (
                                        <span className="cartNyBundleThumb">
                                          {thumbBg ? (
                                            <img
                                              className="cartNyBundleThumbBg"
                                              src={thumbBg}
                                              alt=""
                                              loading="lazy"
                                              decoding="async"
                                            />
                                          ) : null}
                                          {thumb ? (
                                            <img
                                              className="cartNyBundleThumbDuck"
                                              src={thumb}
                                              alt=""
                                              loading="lazy"
                                              decoding="async"
                                              onError={(e) => {
                                                e.currentTarget.style.display = "none";
                                              }}
                                            />
                                          ) : null}
                                        </span>
                                      ) : (
                                        <span
                                          className="cartNyBundleThumb cartNyBundleThumb--empty"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <div className="cartNyBundleCopy">
                                        {isGift ? (
                                          <span className="cartNyBundleGift">
                                            {t("Подарок", "Prezent")}
                                          </span>
                                        ) : null}
                                        <div className="cartNyBundleTitleRow">
                                          <div className="cartNyBundleName">
                                            {modelName}
                                          </div>
                                          {!isGift ? (
                                            <span className="cartNyBundlePrice">
                                              {linePrice}&nbsp;zł
                                            </span>
                                          ) : null}
                                        </div>
                                        {flavorName ? (
                                          <div className="cartNyBundleFlavor">
                                            <span
                                              className="cartFlavorBar"
                                              aria-hidden="true"
                                              style={
                                                Array.isArray(line.gradient) &&
                                                line.gradient.length >= 2 &&
                                                line.gradient[0] &&
                                                line.gradient[1]
                                                  ? {
                                                      background: `linear-gradient(180deg, ${line.gradient[0]} 0%, ${line.gradient[1]} 100%)`,
                                                    }
                                                  : undefined
                                              }
                                            />
                                            <span className="cartNyBundleFlavorText">
                                              {flavorName}
                                            </span>
                                          </div>
                                        ) : null}
                                      </div>
                                    </div>
                                  </li>
                                );
                              });
                            })()}
                          </ul>
                        </div>
                      ) : null}

                      {multi && expanded ? (
                        <div className="cartFlavorsPanel">
                          <ul className="cartFlavorsList">
                            {group.lines.map((line) => {
                              const lineKey = cartItemKey(line);
                              return (
                                <li key={lineKey} className="cartFlavorRow">
                                  <div className="cartFlavorRowMain">
                                    <div className="cartFlavorPill cartFlavorPill--row">
                                      {Array.isArray(line.gradient) &&
                                      line.gradient.length >= 2 &&
                                      line.gradient[0] &&
                                      line.gradient[1] ? (
                                        <span
                                          className="cartFlavorBar"
                                          aria-hidden="true"
                                          style={{
                                            background: `linear-gradient(180deg, ${line.gradient[0]} 0%, ${line.gradient[1]} 100%)`,
                                          }}
                                        />
                                      ) : null}
                                      <span className="cartFlavorText">
                                        {line.flavorLabel || line.flavor || ""}
                                      </span>
                                    </div>

                                    {!isOrderDetailsMode ? (
                                      <div className="cartQty cartQty--compact">
                                        <button
                                          type="button"
                                          className="cartQtyBtn"
                                          onClick={() => decQty(lineKey)}
                                          aria-label="Минус"
                                        >
                                          −
                                        </button>
                                        <div className="cartQtyValue">{line.qty}</div>
                                        <button
                                          type="button"
                                          className="cartQtyBtn"
                                          onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            incQty(lineKey);
                                          }}
                                        >
                                          +
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="cartQty cartQty--compact">
                                        <div className="cartQtyBtn cartQtyBtnYellow cartQtyBtnValue">
                                          {line.qty}
                                        </div>
                                      </div>
                                    )}

                                    {!isOrderDetailsMode ? (
                                      <button
                                        type="button"
                                        className="cartFlavorRowRemove"
                                        onClick={() => removeItem(lineKey)}
                                        aria-label={t("Удалить вкус", "Usuń smak")}
                                      >
                                        <img src={trashIcon} alt="" />
                                      </button>
                                    ) : null}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              )}

            {/* ===== After cart ===== */}
              {((!isOrderDetailsMode && cartItems.length > 0) ||
                (isOrderDetailsMode && (orderFromState?.items?.length > 0))) && (
                <div className="cartAfter">
                  
                {isOrderDetailsMode ? (
                  <button
                    type="button"
                    className="cartContinueLink"
                    onClick={() => {
                      haptic.light();
                      navigate("/orders");
                    }}
                  >
                    {t("ВЕРНУТЬСЯ НАЗАД", "WRÓĆ DO HISTORII ZAMÓWIEŃ")}
                  </button>
                ) : isDeliveryStep ? null : (
                  <button
                    type="button"
                    className="cartContinueLink"
                    onClick={() => {
                      haptic.light();
                      navigate("/");
                    }}
                  >
                    {t("ПРОДОЛЖИТЬ ПОКУПКИ", "KONTYNUUJ ZAKUPY")}
                  </button>
                  )}

                  {isOrderDetailsMode ? (
                    orderFromState?.deliveryType === "pickup" ? (
                      <div className={`pickupCheckoutReadonly ${getCheckoutCardClass(orderFromState, orderDetailsPickupPoint)}`}>
                        <div className="pickupCheckoutLeft">
                          <div className="pickupCheckoutHeader">
                            {t("САМОВЫВОЗ", "ODBIÓR OSOBISTY")}
                          </div>

                          <div className="pickupCheckoutRow">
                            <span className="pickupCheckoutLabel">
                              {t("Всего к оплате:", "Razem do zapłaty:")}
                            </span>

                          <span className="pickupCheckoutTotal">
                            {Number(orderDetailsPillAmount || 0).toFixed(2)}
                            {orderDetailsPillCurrency === "PLN" ? (
                              <img className="pickupCheckoutCoin" src={zlotyIcon} alt="" />
                            ) : orderDetailsPillCurrency === "UAH" ? (
                              <img className="pickupCheckoutCoin" src={uahIcon} alt="" />
                            ) : orderDetailsPillCurrency === "USDT" ? (
                              <img className="pickupCheckoutCoin" src={tetherIcon} alt="" />
                            ) : (
                              <span className="pickupCheckoutCurrencyText">{orderDetailsPillCurrency}</span>
                            )}
                          </span>
                        </div>

                        <div className="pickupCheckoutSelect pickupCheckoutSelectReadonly">
                          {
                            pickupPoints.find(
                              (p) => String(p._id) === String(orderFromState?.pickupPointId || "")
                            )?.address || orderFromState?.methodLabel || "Самовывоз"
                          }
                        </div>

                        <div className="pickupCheckoutArrival">
                          <span className="pickupCheckoutArrivalLabel">
                            {t("ВРЕМЯ ПРИБЫТИЯ:", "GODZINA PRZYBYCIA:")}
                          </span>

                          <div className="pickupTimeControl pickupTimeControlReadonly">
                            <div className="pickupTimeBtn pickupTimeBtnReadonly">
                              {orderFromState?.arrivalTime || "не указано"}
                            </div>
                          </div>
                        </div>
                      </div>

                      <img
                        className="pickupCheckoutDuck"
                        src={getCheckoutDuck(orderFromState, orderDetailsPickupPoint) || duckUrlOrImport}
                        alt=""
                        loading="eager"
                        fetchpriority="high"
                      />
                    </div>
                    ) : orderFromState?.deliveryMethod === "inpost" ? (
                      <div className={`pickupCheckoutReadonly ${getCheckoutCardClass(orderFromState, orderDetailsPickupPoint)}`}>
                        <div className="pickupCheckoutLeft">
                          <div className="pickupCheckoutHeader">
                            {t("ДОСТАВКА - INPOST", "DOSTAWA - INPOST")}
                          </div>

                          <div className="pickupCheckoutRow">
                            <span className="pickupCheckoutLabel">
                              {t("Всего к оплате:", "Razem do zapłaty:")}
                            </span>

                            <span className="pickupCheckoutTotal">
                              {Number(orderDetailsPillAmount || 0).toFixed(2)}
                              {orderDetailsPillCurrency === "PLN" ? (
                                <img className="pickupCheckoutCoin" src={zlotyIcon} alt="" />
                              ) : orderDetailsPillCurrency === "UAH" ? (
                                <img className="pickupCheckoutCoin" src={uahIcon} alt="" />
                              ) : orderDetailsPillCurrency === "USDT" ? (
                                <img className="pickupCheckoutCoin" src={tetherIcon} alt="" />
                              ) : (
                                <span className="pickupCheckoutCurrencyText">{orderDetailsPillCurrency}</span>
                              )}
                            </span>
                          </div>

                          {(() => {
                            // #14: flat readonly fields — no 1/5 stepper
                            const data = orderFromState?.inpostData || {};
                            const service = String(
                              orderFromState?.inpostService || ""
                            )
                              .trim()
                              .toLowerCase();
                            const fullName =
                              [data.firstName, data.lastName]
                                .map((p) => String(p || "").trim())
                                .filter(Boolean)
                                .join(" ") || String(data.fullName || "").trim();
                            const isLocker = service !== "courier";
                            const rows = [
                              {
                                label: t("Имя и фамилия", "Imię i nazwisko"),
                                value: fullName,
                              },
                              {
                                label: t("Телефон", "Telefon"),
                                value: String(data.phone || "").trim(),
                              },
                              {
                                label: "Email",
                                value: String(data.email || "").trim(),
                              },
                            ];
                            if (isLocker) {
                              rows.push({
                                label: t("Пачкомат", "Paczkomat"),
                                value: String(data.lockerAddress || "").trim(),
                              });
                            } else {
                              rows.push(
                                {
                                  label: t("Город", "Miasto"),
                                  value: String(data.city || "").trim(),
                                },
                                {
                                  label: t("Индекс", "Kod pocztowy"),
                                  value: String(data.postalCode || "").trim(),
                                },
                                {
                                  label: t("Улица", "Ulica"),
                                  value: [
                                    String(data.street || "").trim(),
                                    String(data.houseNumber || "").trim(),
                                    String(data.apartment || "").trim()
                                      ? `/${String(data.apartment || "").trim()}`
                                      : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")
                                    .replace(/\s+\//, "/"),
                                }
                              );
                            }

                            return (
                              <>
                                <div className="inpostFieldsStack">
                                  {rows
                                    .filter((row) => row.value)
                                    .map((row) => (
                                      <div
                                        className="pickupCheckoutSelect pickupCheckoutSelectReadonly"
                                        key={`od-inpost-${row.label}`}
                                      >
                                        <span className="inpostFieldBtnText">
                                          <span className="inpostFieldCaption">
                                            {row.label}
                                          </span>
                                          <span className="inpostFieldValue">
                                            {row.value}
                                          </span>
                                        </span>
                                      </div>
                                    ))}
                                </div>

                                {String(orderFromState?.deliveryType || "") ===
                                  "delivery" &&
                                  String(orderFromState?.deliveryMethod || "") ===
                                    "inpost" && (
                                  <div className="pickupCheckoutDeliveryFeeRow readonly">
                                    <span className="pickupCheckoutDeliveryFeeLabel">
                                      {t("Стоимость доставки", "Koszt dostawy")}
                                      <br />
                                      {t("InPost:", "InPost:")}
                                    </span>

                                    <div className="pickupCheckoutDeliveryFeePill">
                                      <span className="pickupCheckoutDeliveryFeeValue">
                                        {Number.isFinite(
                                          Number(readonlyInpostDeliveryFeeZl)
                                        )
                                          ? String(
                                              Number(readonlyInpostDeliveryFeeZl)
                                            )
                                          : "—"}
                                      </span>

                                      {Number.isFinite(
                                        Number(readonlyInpostDeliveryFeeZl)
                                      ) ? (
                                        <img
                                          className="pickupCheckoutDeliveryFeeCoin"
                                          src={zlotyIcon}
                                          alt=""
                                        />
                                      ) : null}
                                    </div>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>

                        <img
                          className="pickupCheckoutDuck"
                          src={getCheckoutDuck(orderFromState, orderDetailsPickupPoint) || deliverDuckMain}
                          alt=""
                          loading="eager"
                          fetchpriority="high"
                        />
                      </div>
                    ) : (
                    <div className={`pickupCheckoutReadonly ${getCheckoutCardClass(orderFromState, orderDetailsPickupPoint)}`}>
                      <div className="pickupCheckoutLeft">
                        <div className="pickupCheckoutHeader">{t("ДОСТАВКА", "DOSTAWA")}</div>

                        <div className="pickupCheckoutRow">
                          <span className="pickupCheckoutLabel">{t("Всего к оплате:", "Razem do zapłaty:")}</span>

                          <span className="pickupCheckoutTotal">
                            {Number(orderDetailsPillAmount || 0).toFixed(2)}
                            {orderDetailsPillCurrency === "PLN" ? (
                              <img className="pickupCheckoutCoin" src={zlotyIcon} alt="" />
                            ) : orderDetailsPillCurrency === "UAH" ? (
                              <img className="pickupCheckoutCoin" src={uahIcon} alt="" />
                            ) : orderDetailsPillCurrency === "USDT" ? (
                              <img className="pickupCheckoutCoin" src={tetherIcon} alt="" />
                            ) : (
                              <span className="pickupCheckoutCurrencyText">{orderDetailsPillCurrency}</span>
                            )}
                          </span>
                        </div>

                        <div className="pickupCheckoutSelect pickupCheckoutSelectReadonly">
                          {orderFromState?.courierAddress || t("Адрес не указан", "Adres nie został podany")}
                        </div>

                        <div className="pickupCheckoutArrival">
                          <span className="pickupCheckoutArrivalLabel">{t("ТИП ПОЛУЧЕНИЯ:", "TYP ODBIORU:")}</span>

                          <div className="pickupTimeControl pickupTimeControlReadonly">
                            <div className="pickupTimeBtn pickupTimeBtnReadonly">
                              {t("Курьер", "Kurier")}
                            </div>
                          </div>
                        </div>

                        {String(orderFromState?.deliveryType || "") === "delivery" &&
                          String(orderFromState?.deliveryMethod || "") === "courier" && (
                          <div className="pickupCheckoutDeliveryFeeRow readonly">
                            <span className="pickupCheckoutDeliveryFeeLabel">
                              {t("Для этого адреса", "Dla tego adresu")} <br />
                              {t("стоимость доставки:", "koszt dostawy:")}
                            </span>

                            <div className="pickupCheckoutDeliveryFeePill">
                              <span className="pickupCheckoutDeliveryFeeValue">
                                {Number.isFinite(Number(readonlyDeliveryFeeZl))
                                  ? String(Number(readonlyDeliveryFeeZl))
                                  : "—"}
                              </span>

                              {Number.isFinite(Number(readonlyDeliveryFeeZl)) ? (
                                <img className="pickupCheckoutDeliveryFeeCoin" src={zlotyIcon} alt="" />
                              ) : null}
                            </div>
                          </div>
                        )}

                        <div className="pickupCheckoutArrival">
                          <span className="pickupCheckoutArrivalLabel">
                            {t("ИНТЕРВАЛ ДОСТАВКИ:", "PRZEDZIAŁ DOSTAWY:")}
                          </span>

                          <div className="pickupTimeControl pickupTimeControlReadonly">
                            <div className="pickupTimeBtn pickupTimeBtnReadonly">
                              {orderFromState?.deliveryTimeWindow || deliveryTimeWindow || t("не указано", "nie podano")}
                            </div>
                          </div>
                        </div>

                      </div>

                      <img
                        className="pickupCheckoutDuck"
                        src={getCheckoutDuck(orderFromState, orderDetailsPickupPoint) || deliverDuckMain}
                        alt=""
                        loading="eager"
                        fetchpriority="high"
                      />
                    </div>
                  )
                  ) : (
                  <>
                  {/* Cart step: Smart Cena + спосіб отримання. Delivery step adds the address fields. */}
                  {!isDeliveryStep ? (
                  <div className="cartInfoBlock">
                    <div className="cartInfoSection">
                      <div className="cartInfoSectionTitle">
                        <div className="cartInfoSectionLine" />
                        <span className="cartInfoSectionText">Smart Cena</span>
                        <div className="cartInfoSectionLine" />
                      </div>

                      <div className="cartSmartPanel">
                        <div className="cartSmartPanelHead">
                          <div className="cartSmartPanelHeadCopy">
                            <span className="cartSmartPanelTitle">
                              <span className="cartSmartPanelStar" aria-hidden="true">
                                ★
                              </span>
                              SMART CENA
                            </span>
                            <p className="cartSmartPanelSub">
                              {t(
                                "Чем больше штук — тем ниже цена за штуку",
                                "Im więcej sztuk — tym niższa cena za sztukę"
                              )}
                            </p>
                          </div>
                          {smartInfo.hasSmartItems &&
                          smartInfo.qty >= 2 &&
                          smartInfo.currentSavings > 0 ? (
                            <span
                              className="cartSmartSavePill"
                              title={`${t("Экономия", "Oszczędność")} ${formatZlValue(smartInfo.currentSavings)} zł`}
                            >
                              <img
                                src={zlotyIcon}
                                className="cartSmartSavePillIcon"
                                alt=""
                                aria-hidden="true"
                              />
                              <b>−{formatZlValue(smartInfo.currentSavings)} zł</b>
                            </span>
                          ) : null}
                        </div>

                        {!smartInfo.hasSmartItems ? (
                          <p className="cartSmartHint">
                            {t(
                              "Добавьте smart-товары в корзину, чтобы активировать Smart Cena.",
                              "Dodaj smart-produkty do koszyka, aby aktywować Smart Cena."
                            )}
                          </p>
                        ) : (
                          <>
                            <div
                              className="cartSmartTierRow"
                              role="group"
                              aria-label={t("Ступени Smart Cena", "Stopnie Smart Cena")}
                            >
                              {smartInfo.steps.map((step, index) => (
                                <span
                                  key={`tier-${step.key}`}
                                  className={[
                                    "cartSmartTierChip",
                                    index === smartInfo.stepIndex
                                      ? "is-current"
                                      : index < smartInfo.stepIndex
                                        ? "is-done"
                                        : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {step.label}
                                  <small>{t("шт.", "szt.")}</small>
                                </span>
                              ))}
                            </div>

                            <div
                              className={`cartSmartRail ${smartInfo.isMax ? "is-max" : ""}`}
                              style={{
                                "--smart-progress": `${smartInfo.isMax ? 100 : smartInfo.progress}%`,
                              }}
                              role="img"
                              aria-label={`Smart Cena: ${smartInfo.qty} ${t("шт.", "szt.")}`}
                            >
                              <span className="cartSmartRailFill" aria-hidden="true" />
                              {smartInfo.steps.map((step, index) => (
                                <i
                                  key={step.key}
                                  className={[
                                    index <= smartInfo.stepIndex ? "is-active" : "",
                                    index === smartInfo.stepIndex ? "is-current" : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                  aria-hidden="true"
                                />
                              ))}
                            </div>

                            {smartInfo.isMax ? (
                              <p className="cartSmartFoot is-max">
                                {t(
                                  `Лучшая цена. Вы сэкономили ${formatZlValue(smartInfo.currentSavings)} zł`,
                                  `Najlepsza cena. Zaoszczędziłeś ${formatZlValue(smartInfo.currentSavings)} zł`
                                )}
                              </p>
                            ) : (
                              <>
                                <p className="cartSmartFoot">
                                  {(() => {
                                    const n = Math.max(1, Number(smartInfo.nextMissing || 1));
                                    const saveZl = formatZlValue(smartInfo.extraToNext);
                                    const hasDiscount =
                                      Number(smartInfo.currentSavings || 0) > 0;
                                    const ruPiece = smartCenaPieceWordRu(n);
                                    const plPiece = smartCenaPieceWordPl(n);
                                    const save = (
                                      <span className="cartSmartSaveAmount">
                                        {saveZl}&nbsp;zł
                                      </span>
                                    );
                                    return hasDiscount
                                      ? t(
                                          <>
                                            Добавь {n} {ruPiece} и сэкономь ещё{" "}
                                            {save}
                                          </>,
                                          <>
                                            Dodaj {n} {plPiece} i zaoszczędź jeszcze{" "}
                                            {save}
                                          </>
                                        )
                                      : t(
                                          <>
                                            Добавь {n} {ruPiece} и сэкономь{" "}
                                            {save}
                                          </>,
                                          <>
                                            Dodaj {n} {plPiece} i zaoszczędź{" "}
                                            {save}
                                          </>
                                        );
                                  })()}
                                </p>
                                {smartInfo.nextMissing > 0 ? (
                                  <button
                                    type="button"
                                    className="cartSmartAddBtn"
                                    onClick={() =>
                                      goAddMoreSmart(smartInfo.focusKey)
                                    }
                                  >
                                    {(() => {
                                      const n = Math.max(
                                        1,
                                        Number(smartInfo.nextMissing || 1)
                                      );
                                      return t(
                                        `ДОБАВИТЬ ${n} ${smartCenaPieceWordRuUpper(n)} →`,
                                        `DODAJ ${n} ${smartCenaPieceWordPlUpper(n)} →`
                                      );
                                    })()}
                                  </button>
                                ) : null}
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {!isFulfillmentEditorOpen && deliveryType ? (
                      <button
                        type="button"
                        className="cartChangeFulfillmentBtn"
                        onClick={openFulfillmentEditor}
                      >
                        {t(
                          "Изменить способ получения",
                          "Zmień sposób odbioru"
                        )}
                      </button>
                    ) : null}

                    {/* Editor replaces the link in-place — avoids layout collapse / white gap */}
                    {isFulfillmentEditorOpen ? (
                      <div
                        className="cartFulfillmentEditor"
                        ref={fulfillmentEditorRef}
                      >
                        <div className="cartFulfillmentEditorTitle">
                          {t(
                            "Способ получения заказа",
                            "Sposób odbioru zamówienia"
                          )}
                        </div>

                        <div className="checkoutDeliveryButtons cartFulfillmentTabs">
                          {showPickupTab ? (
                            <button
                              type="button"
                              className={`deliveryButton ${
                                (fulfillmentEditorType || deliveryType) ===
                                "pickup"
                                  ? "primary"
                                  : ""
                              }`}
                              onClick={() => {
                                haptic.light();
                                setFulfillmentEditorType("pickup");
                              }}
                            >
                              <img src={pickupIcon} alt="" />
                              <span>
                                {t("Самовывоз", "Odbiór osobisty")}
                              </span>
                            </button>
                          ) : null}

                          {showDeliveryTab ? (
                            <button
                              type="button"
                              className={`deliveryButton ${
                                (fulfillmentEditorType || deliveryType) ===
                                "delivery"
                                  ? "primary"
                                  : ""
                              }`}
                              onClick={() => {
                                haptic.light();
                                setFulfillmentEditorType("delivery");
                              }}
                            >
                              <img src={deliveryIcon} alt="" />
                              <span>{t("Доставка", "Dostawa")}</span>
                            </button>
                          ) : null}
                        </div>

                        {(fulfillmentEditorType || deliveryType) === "pickup" ? (
                          <div className="cartPickupPointList">
                            <div className="cartPickupPointListLabel">
                              {t(
                                "Выбери точку самовывоза",
                                "Wybierz punkt odbioru"
                              )}
                            </div>
                            {visiblePickupPoints.map((point) => {
                              const pointId = String(point?._id || "");
                              const active =
                                deliveryType === "pickup" &&
                                pointId ===
                                String(checkoutPickupPointId || "");
                              const accepting = isPointAcceptingOrders(point);
                              const inStock = canPickupPointFulfillCart(pointId);
                              const unavailable = !accepting || !inStock;
                              const placeLabel =
                                point?.address ||
                                point?.title ||
                                pointId;
                              return (
                                <button
                                  key={pointId || point?.key}
                                  type="button"
                                  className={`cartPickupPointBtn ${
                                    active ? "is-active" : ""
                                  } ${unavailable ? "is-unavailable" : ""} ${
                                    !accepting ? "scheduleDimmed" : ""
                                  }`}
                                  aria-disabled={unavailable}
                                  onClick={() => {
                                    if (!accepting) {
                                      haptic.heavy();
                                      showClosedFulfillmentAlert(point, "pickup");
                                      return;
                                    }
                                    if (!inStock) {
                                      haptic.heavy();
                                      showMissingStockFulfillmentAlert({
                                        kind: "pickup",
                                        placeLabel,
                                        contextId: pointId,
                                      });
                                      return;
                                    }
                                    haptic.light();
                                    applyFulfillmentChange({
                                      nextType: "pickup",
                                      nextPickupPointId: pointId,
                                      targetLabel: placeLabel,
                                    }).then((ok) => {
                                      if (ok) setIsFulfillmentEditorOpen(false);
                                    });
                                  }}
                                >
                                  <span className="cartPickupPointAddress">
                                    {placeLabel}
                                  </span>
                                  {!accepting ? (
                                    <span className="cartPickupPointMeta">
                                      {labelWithScheduleClosed("")}
                                    </span>
                                  ) : !inStock ? (
                                    <span className="cartPickupPointMeta">
                                      {t(
                                        "Нет выбранного вкуса или цвета",
                                        "Brak wybranego smaku lub koloru"
                                      )}
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}

                        {(fulfillmentEditorType || deliveryType) ===
                        "delivery" ? (
                          <div className="cartFulfillmentMethodBlock">
                            <div className="cartPickupPointListLabel">
                              {t(
                                "Выбери способ доставки",
                                "Wybierz sposób dostawy"
                              )}
                            </div>
                            <div className="deliveryMethodButtons cartFulfillmentMethodTabs">
                              {showCourierDeliveryBtn ? (
                                <button
                                  type="button"
                                  className={`deliveryMethodBtn-2 ${
                                    deliveryType === "delivery" &&
                                    deliveryMethod === "courier"
                                      ? "active"
                                      : ""
                                  } ${
                                    !hasAvailableCourier ||
                                    !canPickupPointFulfillCart(
                                      courierWarehouse?._id
                                    )
                                      ? "scheduleDimmed is-unavailable"
                                      : ""
                                  }`}
                                  aria-disabled={
                                    !hasAvailableCourier ||
                                    !canPickupPointFulfillCart(
                                      courierWarehouse?._id
                                    )
                                  }
                                  onClick={() => {
                                    const courierId = String(
                                      courierWarehouse?._id || ""
                                    ).trim();
                                    const courierLabel = t(
                                      "Доставка — Курьер",
                                      "Dostawa — Kurier"
                                    );
                                    if (!hasAvailableCourier) {
                                      haptic.heavy();
                                      showClosedFulfillmentAlert(
                                        courierWarehouse,
                                        "delivery"
                                      );
                                      return;
                                    }
                                    if (
                                      !courierId ||
                                      !canPickupPointFulfillCart(courierId)
                                    ) {
                                      haptic.heavy();
                                      showMissingStockFulfillmentAlert({
                                        kind: "delivery",
                                        placeLabel: courierLabel,
                                        contextId: courierId,
                                      });
                                      return;
                                    }
                                    haptic.light();
                                    applyFulfillmentChange({
                                      nextType: "delivery",
                                      nextMethod: "courier",
                                      targetLabel: courierLabel,
                                    }).then((ok) => {
                                      if (ok) {
                                        setInpostStep(1);
                                        setIsFulfillmentEditorOpen(false);
                                      }
                                    });
                                  }}
                                >
                                  <span className="deliveryMethodText">
                                    {hasAvailableCourier
                                      ? t("Курьер", "Kurier")
                                      : labelWithScheduleClosed(
                                          t("Курьер", "Kurier")
                                        )}
                                  </span>
                                </button>
                              ) : null}

                              {showInpostDeliveryBtn ? (
                                <button
                                  type="button"
                                  className={`deliveryMethodBtn-2 ${
                                    deliveryType === "delivery" &&
                                    (deliveryMethod === "inpost" ||
                                      deliveryMethod === "dpd")
                                      ? "active"
                                      : ""
                                  } ${
                                    !hasAvailableInpost ||
                                    !canPickupPointFulfillCart(
                                      inpostWarehouse?._id
                                    )
                                      ? "scheduleDimmed is-unavailable"
                                      : ""
                                  }`}
                                  aria-disabled={
                                    !hasAvailableInpost ||
                                    !canPickupPointFulfillCart(
                                      inpostWarehouse?._id
                                    )
                                  }
                                  onClick={() => {
                                    const inpostId = String(
                                      inpostWarehouse?._id || ""
                                    ).trim();
                                    if (!hasAvailableInpost) {
                                      haptic.heavy();
                                      showClosedFulfillmentAlert(
                                        inpostWarehouse,
                                        "delivery"
                                      );
                                      return;
                                    }
                                    if (
                                      !inpostId ||
                                      !canPickupPointFulfillCart(inpostId)
                                    ) {
                                      haptic.heavy();
                                      showMissingStockFulfillmentAlert({
                                        kind: "delivery",
                                        placeLabel: "InPost",
                                        contextId: inpostId,
                                      });
                                      return;
                                    }
                                    haptic.light();
                                    applyFulfillmentChange({
                                      nextType: "delivery",
                                      nextMethod: "inpost",
                                      targetLabel: "InPost",
                                    }).then((ok) => {
                                      if (!ok) return;
                                      setInpostStep(1);
                                      setInpostService("locker");
                                      if (normalizedSavedInpost) {
                                        const soft = buildInpostSoftFillFromSaved(
                                          normalizedSavedInpost,
                                          deliveryCountry || "PL"
                                        );
                                        setInpostForm((prev) =>
                                          mergeInpostSoftFill(prev, soft)
                                        );
                                      }
                                      setIsFulfillmentEditorOpen(false);
                                    });
                                  }}
                                >
                                  <span className="deliveryMethodText">
                                    {hasAvailableInpost
                                      ? "InPost"
                                      : labelWithScheduleClosed("InPost")}
                                  </span>
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ) : null}

                        <button
                          type="button"
                          className="cartFulfillmentDoneBtn"
                          onClick={() => {
                            haptic.light();
                            setIsFulfillmentEditorOpen(false);
                          }}
                        >
                          {t("Готово", "Gotowe")}
                        </button>
                      </div>
                    ) : null}
                  </div>
                  ) : null}

                  <>
                  <div className="checkoutBlock">

                    {/* Page already has «Данные доставки» title — no second strip here */}

                    {/* Pickup summary — classic card (not --flat); same as before page split */}
                    {isDeliveryStep &&
                      deliveryType === "pickup" &&
                      !isFulfillmentEditorOpen ? (
                      <div
                        className={`pickupCheckoutCard ${getCheckoutCardClass(
                          { deliveryType: "pickup" },
                          selectedPickupPoint
                        )}`}
                      >
                        <div className="pickupCheckoutLeft">
                          <div className="pickupCheckoutHeader">
                            {t("САМОВЫВОЗ", "ODBIÓR OSOBISTY")}
                          </div>
                          <div className="pickupCheckoutSelect">
                            {pickupLabel}
                          </div>
                          {selectedPickupPoint &&
                          !isPointAcceptingOrders(selectedPickupPoint) ? (
                            <p className="cartFulfillmentHint">
                              {labelWithScheduleClosed(
                                t(
                                  "Точка сейчас не принимает заказы",
                                  "Punkt obecnie nie przyjmuje zamówień"
                                )
                              )}
                            </p>
                          ) : null}
                        </div>
                        <img
                          className="pickupCheckoutDuck"
                          src={
                            getCheckoutDuck(
                              { deliveryType: "pickup" },
                              selectedPickupPoint
                            ) || duckUrlOrImport
                          }
                          alt=""
                          loading="eager"
                          fetchpriority="high"
                        />
                      </div>
                    ) : null}

                    {/* Guest contacts only for courier delivery (InPost has its own fields; pickup — none) */}
                    {isDeliveryStep &&
                      isGuestBrowser &&
                      deliveryType === "delivery" &&
                      deliveryMethod === "courier" && (
                        <div className="cartInfoBlock guestContactBlock">
                          <div className="cartInfoSectionTitle">
                            <div className="cartInfoSectionLine" />
                            <span className="cartInfoSectionText">
                              {t("Контактные данные", "Dane kontaktowe")}
                            </span>
                            <div className="cartInfoSectionLine" />
                          </div>
                          <label className="guestContactField">
                            <span>{t("Имя и Фамилия", "Imię i nazwisko")}</span>
                            <input
                              type="text"
                              value={guestProfileForm.fullName}
                              onChange={(e) =>
                                setGuestProfileForm((p) => ({
                                  ...p,
                                  fullName: e.target.value,
                                }))
                              }
                              placeholder={t("Введите имя и фамилию", "Wpisz imię i nazwisko")}
                            />
                          </label>
                          <label className="guestContactField">
                            <span>{t("Номер телефона", "Numer telefonu")}</span>
                            <input
                              type="tel"
                              inputMode="tel"
                              value={guestProfileForm.phone}
                              onChange={(e) =>
                                setGuestProfileForm((p) => ({
                                  ...p,
                                  phone: sanitizePhone(e.target.value),
                                }))
                              }
                              placeholder="+48 ..."
                            />
                          </label>
                          <label className="guestContactField">
                            <span>{t("Электронная почта", "Adres e-mail")}</span>
                            <input
                              type="email"
                              inputMode="email"
                              value={guestProfileForm.email}
                              onChange={(e) =>
                                setGuestProfileForm((p) => ({
                                  ...p,
                                  email: sanitizeEmail(e.target.value),
                                }))
                              }
                              placeholder="email@example.com"
                            />
                          </label>
                        </div>
                      )}

                    {/* Courier / InPost switcher — only in delivery mode (TZ #12) */}
                    {isDeliveryStep &&
                      deliveryType === "delivery" && (
                      <>
                        <div className="deliveryMethodButtons">
                          {showCourierDeliveryBtn && (
                            <button
                              type="button"
                              className={`deliveryMethodBtn-2 ${deliveryMethod === "courier" ? "active" : ""} ${
                                !hasAvailableCourier ||
                                !canPickupPointFulfillCart(courierWarehouse?._id)
                                  ? "scheduleDimmed is-unavailable"
                                  : ""
                              }`}
                              aria-disabled={
                                !hasAvailableCourier ||
                                !canPickupPointFulfillCart(courierWarehouse?._id)
                              }
                              onPointerDown={(e) => {
                                if (isAddressEditing || isSavingAddressRef.current) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  return;
                                }
                                e.preventDefault();
                                e.stopPropagation();
                                const courierId = String(
                                  courierWarehouse?._id || ""
                                ).trim();
                                const courierLabel = t(
                                  "Доставка — Курьер",
                                  "Dostawa — Kurier"
                                );
                                if (!hasAvailableCourier) {
                                  haptic.heavy();
                                  showClosedFulfillmentAlert(
                                    courierWarehouse,
                                    "delivery"
                                  );
                                  return;
                                }
                                if (
                                  !courierId ||
                                  !canPickupPointFulfillCart(courierId)
                                ) {
                                  haptic.heavy();
                                  showMissingStockFulfillmentAlert({
                                    kind: "delivery",
                                    placeLabel: courierLabel,
                                    contextId: courierId,
                                  });
                                  return;
                                }
                                haptic.light();

                                const ok = trySwitchCheckout({
                                  nextType: "delivery",
                                  nextMethod: "courier",     // явный склад
                                  nextPickupPointId: null,
                                  targetLabel: courierLabel,
                                });

                                if (ok) setInpostStep(1);
                              }}
                            >
                              <span className="deliveryMethodText">
                                {hasAvailableCourier
                                  ? t("Курьер", "Kurier")
                                  : labelWithScheduleClosed(t("Курьер", "Kurier"))}
                              </span>
                            </button>
                          )}

                          {showInpostDeliveryBtn && (
                            <button
                              type="button"
                              className={`deliveryMethodBtn-2 ${deliveryMethod === "inpost" ? "active" : ""} ${
                                !hasAvailableInpost ||
                                !canPickupPointFulfillCart(inpostWarehouse?._id)
                                  ? "scheduleDimmed is-unavailable"
                                  : ""
                              }`}
                              aria-disabled={
                                !hasAvailableInpost ||
                                !canPickupPointFulfillCart(inpostWarehouse?._id)
                              }
                              onPointerDown={(e) => {
                                if (isAddressEditing || isSavingAddressRef.current) {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  return;
                                }
                                e.preventDefault();
                                e.stopPropagation();
                                const inpostId = String(
                                  inpostWarehouse?._id || ""
                                ).trim();
                                if (!hasAvailableInpost) {
                                  haptic.heavy();
                                  showClosedFulfillmentAlert(
                                    inpostWarehouse,
                                    "delivery"
                                  );
                                  return;
                                }
                                if (
                                  !inpostId ||
                                  !canPickupPointFulfillCart(inpostId)
                                ) {
                                  haptic.heavy();
                                  showMissingStockFulfillmentAlert({
                                    kind: "delivery",
                                    placeLabel: "InPost",
                                    contextId: inpostId,
                                  });
                                  return;
                                }
                                haptic.light();

                                const ok = trySwitchCheckout({
                                  nextType: "delivery",
                                  nextMethod: "inpost",      // явный склад
                                  nextPickupPointId: null,
                                  targetLabel: "Доставка — InPost",
                                });

                                if (ok) {
                                  setInpostStep(1);
                                  setInpostService("locker");
                                  // Soft-fill contact only; paczkomat stays empty
                                  // until typed or «use previous data».
                                  if (normalizedSavedInpost) {
                                    const soft = buildInpostSoftFillFromSaved(
                                      normalizedSavedInpost,
                                      deliveryCountry || "PL"
                                    );
                                    setInpostForm((prev) =>
                                      mergeInpostSoftFill(prev, soft)
                                    );
                                  }
                                }
                              }}
                            >
                              <span className="deliveryMethodText">
                                {hasAvailableInpost
                                  ? "InPost"
                                  : labelWithScheduleClosed("InPost")}
                              </span>
                            </button>
                          )}
                        </div>
                      </>
                    )}

                    {isDeliveryStep &&
                      deliveryType === "delivery" &&
                      deliveryMethod === "courier" && (
                      <div className="deliveryFormStack">
                          <DeliveryPromoBanners variant="courier" />

                          <div className="deliveryFlatFields">
                            <label className="deliveryFlatField" htmlFor="courier-address-input">
                              <span className="deliveryFieldLabel">
                                <span className="deliveryFieldLabelLine" />
                                <span className="deliveryFieldLabelText">
                                  {t("Адрес доставки", "Adres dostawy")}
                                </span>
                                <span className="deliveryFieldLabelLine" />
                              </span>
                              <input
                                id="courier-address-input"
                                type="text"
                                className="deliveryFlatInput"
                                value={courierAddress}
                                placeholder={getPlaceholderForField("courierAddress")}
                                inputMode={getInputModeForField("courierAddress")}
                                autoComplete="street-address"
                                onChange={(e) => {
                                  const nextDraft = e.target.value;
                                  setSavedCourierDistrict("");
                                  setSavedDeliveryFeeZl(0);
                                  const trimmedDraft = String(nextDraft || "").trim();
                                  setIsCalculatingDelivery(false);
                                  setCourierPricingStatus(trimmedDraft ? "editing" : "idle");
                                  setCourierAddress(nextDraft);
                                }}
                                onBlur={() => {
                                  const trimmed = String(courierAddress || "").trim();
                                  if (trimmed !== String(courierAddress || "")) {
                                    setCourierAddress(trimmed);
                                  }
                                  commitCourierAddress(trimmed);
                                }}
                              />
                            </label>

                            <label className="deliveryFlatField" htmlFor="courier-contact-phone">
                              <span className="deliveryFieldLabel">
                                <span className="deliveryFieldLabelLine" />
                                <span className="deliveryFieldLabelText">
                                  {t("Номер телефона", "Numer telefonu")}
                                </span>
                                <span className="deliveryFieldLabelLine" />
                              </span>
                              <input
                                id="courier-contact-phone"
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                className="deliveryFlatInput"
                                value={normalizedCourierContactPhone}
                                maxLength={40}
                                placeholder={t("+48 ___ ___ ___", "+48 ___ ___ ___")}
                                onChange={(e) => {
                                  const nextPhone = sanitizePhone(e.target.value).slice(0, 40);
                                  setCourierContactPhone(nextPhone);
                                  if (isGuestBrowser) {
                                    setGuestProfileForm((prev) => ({
                                      ...prev,
                                      phone: nextPhone,
                                    }));
                                  }
                                }}
                              />
                            </label>

                            <label className="deliveryFlatField" htmlFor="courier-order-comment">
                              <span className="deliveryFieldLabel">
                                <span className="deliveryFieldLabelLine" />
                                <span className="deliveryFieldLabelText">
                                  {t("Комментарий для курьера", "Komentarz dla kuriera")}
                                </span>
                                <span className="deliveryFieldLabelLine" />
                              </span>
                              <input
                                id="courier-order-comment"
                                type="text"
                                className="deliveryFlatInput"
                                value={normalizedOrderComment}
                                maxLength={500}
                                placeholder={t("Необязательно", "Opcjonalnie")}
                                onChange={(e) =>
                                  setOrderComment(String(e.target.value || "").slice(0, 500))
                                }
                              />
                            </label>
                          </div>

                          <div className="deliveryFlatTime">
                            <DeliveryTimeWindowPicker
                              compact
                              options={courierTimeWindowOptions}
                              value={deliveryTimeWindow}
                              onChange={(nextWindow) => {
                                setDeliveryTimeWindow(nextWindow);
                                if (isLateCourierDeliveryAlertDue(getWarsawNowMinutes())) {
                                  setLateDeliveryAlertOpen(true);
                                }
                              }}
                              scheduleTo={
                                todayCourierSchedule?.isOpen && todayCourierSchedule?.to
                                  ? todayCourierSchedule.to
                                  : ""
                              }
                            />
                          </div>

                          {courierAddress && (() => {
                            const itemsSubtotalZl = (
                              Array.isArray(pricedCartItems) ? pricedCartItems : cartItems
                            ).reduce((sum, item) => sum + lineChargeZl(item), 0);

                            const isFreeDelivery = itemsSubtotalZl >= COURIER_FREE_DELIVERY_ZL;
                            const visibleDeliveryFeeZl = isFreeDelivery
                              ? 0
                              : editableDeliveryFeeZl > 0
                                ? editableDeliveryFeeZl
                                : savedDeliveryFeeZl;

                            const hasResolvedDistrict = Boolean(
                              String(savedCourierDistrict || "").trim()
                            );
                            const hasVisibleDeliveryFee =
                              isFreeDelivery || hasResolvedDistrict;
                            const showUnsupported =
                              !hasResolvedDistrict &&
                              courierPricingStatus !== "calculating" &&
                              isCourierAddressUnsupported;

                            if (courierPricingStatus === "editing") return null;

                            if (showUnsupported) {
                              return (
                                <div className="deliveryFlatSummary">
                                  <div className="pickupCheckoutDeliveryUnsupported">
                                    {t(
                                      "Мы не доставляем на этот адрес",
                                      "Nie dostarczamy pod ten adres"
                                    )}
                                  </div>
                                </div>
                              );
                            }

                            const remainingToFreeZl = Math.max(
                              0,
                              Number(
                                (COURIER_FREE_DELIVERY_ZL - itemsSubtotalZl).toFixed(2)
                              )
                            );
                            const freeProgressPct = Math.min(
                              100,
                              Math.max(
                                0,
                                (Number(itemsSubtotalZl || 0) / COURIER_FREE_DELIVERY_ZL) *
                                  100
                              )
                            );
                            const feeLabel = !hasVisibleDeliveryFee
                              ? t("Поиск...", "Wyszukiwanie...")
                              : String(Number(visibleDeliveryFeeZl || 0));

                            return (
                              <div className="deliveryFlatSummary">
                                <div className="pickupCheckoutDeliveryFeeRow">
                                  <span className="pickupCheckoutDeliveryFeeLabel">
                                    {t("Стоимость доставки", "Koszt dostawy")}
                                  </span>
                                  <div className="pickupCheckoutDeliveryFeePill">
                                    <span
                                      className={`pickupCheckoutDeliveryFeeValue${
                                        isFreeDelivery ? " is-free" : ""
                                      }`}
                                    >
                                      {feeLabel}
                                      {hasVisibleDeliveryFee ? " zł" : ""}
                                    </span>
                                  </div>
                                </div>

                                {!isFreeDelivery && hasVisibleDeliveryFee ? (
                                  <div className="courierFreeDeliveryPanel">
                                    <div className="courierFreeDeliveryTitle">
                                      {t("БЕСПЛАТНАЯ ДОСТАВКА", "DARMOWA DOSTAWA")}
                                    </div>
                                    <p className="courierFreeDeliveryHint">
                                      {t(
                                        <>
                                          Добавь товаров на{" "}
                                          <span className="courierFreeDeliveryAmount">
                                            {formatZlValue(remainingToFreeZl)}&nbsp;zł
                                          </span>{" "}
                                          и получи бесплатную доставку
                                        </>,
                                        <>
                                          Dodaj produkty za{" "}
                                          <span className="courierFreeDeliveryAmount">
                                            {formatZlValue(remainingToFreeZl)}&nbsp;zł
                                          </span>{" "}
                                          i uzyskaj darmową dostawę
                                        </>
                                      )}
                                    </p>
                                    <div
                                      className="courierFreeDeliveryRail"
                                      style={{
                                        "--free-progress": `${freeProgressPct}%`,
                                      }}
                                      role="img"
                                      aria-label={`${formatZlValue(itemsSubtotalZl)} / ${COURIER_FREE_DELIVERY_ZL} zł`}
                                    >
                                      <span
                                        className="courierFreeDeliveryRailFill"
                                        aria-hidden="true"
                                      />
                                    </div>
                                    <div className="courierFreeDeliveryMarks">
                                      <span>{formatZlValue(itemsSubtotalZl)} zł</span>
                                      <span>{COURIER_FREE_DELIVERY_ZL} zł</span>
                                    </div>
                                    <button
                                      type="button"
                                      className="courierFreeDeliveryBtn"
                                      onClick={goCatalogForFreeCourierDelivery}
                                    >
                                      {t("В КАТАЛОГ →", "DO KATALOGU →")}
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })()}
                      </div>
                    )}

                    {isDeliveryStep &&
                      deliveryType === "delivery" &&
                      (deliveryMethod === "inpost" || deliveryMethod === "dpd") && (
                      <div
                        className={`deliveryFormStack${
                          isInpostCountryOpen ? " is-dropdown-open" : ""
                        }`}
                        onClick={(e) => {
                          if (
                            isInpostCountryOpen &&
                            !e.target.closest(".inpostCountryBlock")
                          ) {
                            setIsInpostCountryOpen(false);
                          }
                        }}
                      >
                          <DeliveryPromoBanners variant="inpost" />

                          <div className="deliveryFlatFields">
                            <div
                              className={`deliveryFlatField inpostCountryBlock ${
                                isInpostCountryOpen ? "open" : ""
                              }`}
                            >
                              <span className="deliveryFieldLabel">
                                <span className="deliveryFieldLabelLine" />
                                <span className="deliveryFieldLabelText">
                                  {t("Страна доставки", "Kraj dostawy")}
                                </span>
                                <span className="deliveryFieldLabelLine" />
                              </span>
                              <div className="inpostCountryMain">
                                <button
                                  type="button"
                                  className="deliveryFlatInput deliveryFlatSelect inpostCountrySelect"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    haptic.light();
                                    setIsPickupOpen(false);
                                    setIsInpostCountryOpen((prev) => !prev);
                                  }}
                                >
                                  <span className="inpostFieldValue">
                                    {deliveryCountry === "PL"
                                      ? t("Польша", "Polska")
                                      : getDpdCountryLabel(
                                          deliveryCountry,
                                          getCurrentLanguage()
                                        )}
                                  </span>
                                  <span
                                    className={`pickupCheckoutCaret ${
                                      isInpostCountryOpen ? "open" : ""
                                    }`}
                                  />
                                </button>

                                {isInpostCountryOpen && (
                                  <div
                                    className="pickupTimeDropdown inpostCountryDropdown"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {[
                                      {
                                        code: "PL",
                                        label: t("Польша", "Polska"),
                                      },
                                      ...DPD_COUNTRIES.map((row) => ({
                                        code: row.code,
                                        label: getDpdCountryLabel(
                                          row.code,
                                          getCurrentLanguage()
                                        ),
                                      })),
                                    ].map((opt, index) => (
                                      <div
                                        className="pickupTimeDropdownOptionRow"
                                        key={opt.code}
                                      >
                                        <span className="pickupTimeDropdownOptionIndex">
                                          {index + 1}.
                                        </span>
                                        <span className="pickupTimeDropdownOptionValue">
                                          {opt.label}
                                        </span>
                                        <button
                                          type="button"
                                          className={`pickupTimeDropdownChooseBtn ${
                                            deliveryCountry === opt.code
                                              ? "active"
                                              : ""
                                          }`}
                                          onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            haptic.light();
                                            const code = String(
                                              opt.code || "PL"
                                            ).toUpperCase();
                                            setDeliveryCountry(code);
                                            setInpostForm((prev) => ({
                                              ...prev,
                                              country: code,
                                            }));
                                            if (code === "PL") {
                                              setDeliveryMethod("inpost");
                                              setInpostService("locker");
                                            } else {
                                              setDeliveryMethod("dpd");
                                              setInpostService("courier");
                                            }
                                            setInpostStep(1);
                                            setIsInpostCountryOpen(false);
                                          }}
                                        >
                                          {t("выбрать", "wybierz")}
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            {deliveryCountry === "PL" ? (
                              <div className="inpostServiceSwitch">
                                <button
                                  type="button"
                                  className={`inpostServiceBtn ${
                                    inpostService === "locker" ? "active" : ""
                                  }`}
                                  onClick={() => {
                                    haptic.light();
                                    const switchingFromCourier =
                                      inpostService === "courier";
                                    setInpostService("locker");
                                    setDeliveryMethod("inpost");
                                    setInpostStep(1);
                                    setIsInpostCountryOpen(false);
                                    // New paczkomat flow after courier: ask for locker again.
                                    if (switchingFromCourier) {
                                      setInpostForm((prev) => ({
                                        ...prev,
                                        lockerAddress: "",
                                      }));
                                    }
                                  }}
                                >
                                  {t("Пачкомат", "Paczkomat")}
                                </button>
                                <button
                                  type="button"
                                  className={`inpostServiceBtn ${
                                    inpostService === "courier" ? "active" : ""
                                  }`}
                                  onClick={() => {
                                    haptic.light();
                                    setInpostService("courier");
                                    setDeliveryMethod("inpost");
                                    setInpostStep(1);
                                    setIsInpostCountryOpen(false);
                                  }}
                                >
                                  {t("Курьер InPost", "Kurier InPost")}
                                </button>
                              </div>
                            ) : (
                              <div className="inpostMethodBanner">
                                {t(
                                  "Международная доставка",
                                  "Dostawa międzynarodowa"
                                )}
                              </div>
                            )}

                            {showSavedInpostOffer && (
                                <button
                                  type="button"
                                  className="inpostReuseOffer"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    applySavedInpostData();
                                  }}
                                >
                                  <span className="inpostReuseOfferTitle">
                                    {t(
                                      "Использовать прошлые данные",
                                      "Użyj poprzednich danych"
                                    )}
                                  </span>
                                  <span className="inpostReuseOfferMeta">
                                    {[
                                      normalizedSavedInpost.fullName,
                                      normalizedSavedInpost.phone,
                                      inpostService === "locker"
                                        ? normalizedSavedInpost.lockerAddress
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                </button>
                              )}

                            {parcelFormSteps.map((step) => {
                              const fieldKey = step.key;
                              const fieldValue = String(
                                inpostForm?.[fieldKey] || ""
                              );

                              return (
                                <label
                                  className="deliveryFlatField"
                                  key={`inpost-field-${fieldKey}`}
                                  htmlFor={`inpost-field-${fieldKey}`}
                                >
                                  <span className="deliveryFieldLabel">
                                    <span className="deliveryFieldLabelLine" />
                                    <span className="deliveryFieldLabelText">
                                      {step.label}
                                    </span>
                                    <span className="deliveryFieldLabelLine" />
                                  </span>
                                  <input
                                    id={`inpost-field-${fieldKey}`}
                                    type={
                                      fieldKey === "email"
                                        ? "email"
                                        : fieldKey === "phone"
                                          ? "tel"
                                          : "text"
                                    }
                                    className="deliveryFlatInput"
                                    value={fieldValue}
                                    placeholder={getPlaceholderForField(fieldKey)}
                                    inputMode={getInputModeForField(fieldKey)}
                                    autoComplete={
                                      fieldKey === "email"
                                        ? "email"
                                        : fieldKey === "phone"
                                          ? "tel"
                                          : fieldKey === "fullName"
                                            ? "name"
                                            : "off"
                                    }
                                    onFocus={() => setIsInpostCountryOpen(false)}
                                    onChange={(e) => {
                                      const rawValue = e.target.value;
                                      let nextValue = rawValue;

                                      if (fieldKey === "phone") {
                                        nextValue = sanitizePhone(rawValue);
                                      } else if (fieldKey === "email") {
                                        nextValue = sanitizeEmail(rawValue);
                                      } else if (fieldKey === "lockerAddress") {
                                        nextValue =
                                          sanitizeLatinAddress(rawValue);
                                      } else if (
                                        fieldKey === "postalCode" ||
                                        fieldKey === "houseNumber" ||
                                        fieldKey === "apartment"
                                      ) {
                                        nextValue =
                                          sanitizeLatinAddress(rawValue);
                                      } else {
                                        nextValue = sanitizeLatinText(rawValue);
                                      }

                                      setInpostForm((prev) => {
                                        const next = {
                                          ...prev,
                                          [fieldKey]: nextValue,
                                        };
                                        if (fieldKey === "fullName") {
                                          const parts = String(nextValue || "")
                                            .trim()
                                            .split(/\s+/)
                                            .filter(Boolean);
                                          next.firstName = parts[0] || "";
                                          next.lastName =
                                            parts.slice(1).join(" ") || "";
                                        }
                                        return next;
                                      });
                                    }}
                                  />
                                </label>
                              );
                            })}
                          </div>

                          <div className="deliveryFlatSummary">
                            {(deliveryMethod === "inpost" ||
                              deliveryMethod === "dpd") && (
                              <div className="pickupCheckoutDeliveryFeeRow">
                                <span className="pickupCheckoutDeliveryFeeLabel">
                                  {t("Стоимость доставки", "Koszt dostawy")}
                                </span>

                                <div className="pickupCheckoutDeliveryFeePill">
                                  <span className="pickupCheckoutDeliveryFeeValue">
                                    {t("По тарифу", "Według taryfy")}
                                  </span>
                                </div>
                              </div>
                            )}

                            {deliveryMethod === "inpost" &&
                              deliveryCountry === "PL" &&
                              Number(cartItemsSubtotalZl || 0) <
                                COURIER_FREE_DELIVERY_ZL && (
                                <div className="courierFreeDeliveryPanel">
                                  <div className="courierFreeDeliveryTitle">
                                    {t(
                                      "БЕСПЛАТНАЯ ДОСТАВКА",
                                      "DARMOWA DOSTAWA"
                                    )}
                                  </div>
                                  <p className="courierFreeDeliveryHint">
                                    {(() => {
                                      const rem = formatZlValue(
                                        Math.max(
                                          0,
                                          COURIER_FREE_DELIVERY_ZL -
                                            Number(cartItemsSubtotalZl || 0)
                                        )
                                      );
                                      const amt = (
                                        <span className="courierFreeDeliveryAmount">
                                          {rem}&nbsp;zł
                                        </span>
                                      );
                                      return t(
                                        <>
                                          Добавь товаров на {amt} и получи
                                          бесплатную доставку
                                        </>,
                                        <>
                                          Dodaj produkty za {amt} i uzyskaj
                                          darmową dostawę
                                        </>
                                      );
                                    })()}
                                  </p>
                                  <div
                                    className="courierFreeDeliveryRail"
                                    style={{
                                      "--free-progress": `${Math.min(
                                        100,
                                        Math.max(
                                          0,
                                          (Number(cartItemsSubtotalZl || 0) /
                                            COURIER_FREE_DELIVERY_ZL) *
                                            100
                                        )
                                      )}%`,
                                    }}
                                    role="img"
                                    aria-label={`${formatZlValue(cartItemsSubtotalZl)} / ${COURIER_FREE_DELIVERY_ZL} zł`}
                                  >
                                    <span
                                      className="courierFreeDeliveryRailFill"
                                      aria-hidden="true"
                                    />
                                  </div>
                                  <div className="courierFreeDeliveryMarks">
                                    <span>
                                      {formatZlValue(cartItemsSubtotalZl)} zł
                                    </span>
                                    <span>{COURIER_FREE_DELIVERY_ZL} zł</span>
                                  </div>
                                  <button
                                    type="button"
                                    className="courierFreeDeliveryBtn"
                                    onClick={goCatalogForFreeCourierDelivery}
                                  >
                                    {t("В КАТАЛОГ →", "DO KATALOGU →")}
                                  </button>
                                </div>
                              )}
                          </div>
                      </div>
                    )}

                    {/* ===== Комментарий к заказу ===== */}
                    {/* {(isOrderDetailsMode ? orderFromState?.comment : true) && (
                      <div className="orderCommentSection">
                        <div className="checkoutSubsectionTitle">
                          <span className="checkoutSectionLine" />
                          <span className="checkoutSectionText">
                            {t("Комментарий", "Komentarz")}
                          </span>
                          <span className="checkoutSectionLine" />
                        </div>
                        {isOrderDetailsMode ? (
                          <div className="orderCommentReadonly">
                            {orderFromState?.comment}
                          </div>
                        ) : (
                          <>
                            <textarea
                              className="orderCommentInput"
                              placeholder={t(
                                "Пожелания к заказу...",
                                "Uwagi do zamówienia..."
                              )}
                              maxLength={500}
                              value={orderComment}
                              onChange={(e) => setOrderComment(e.target.value)}
                            />
                            {orderComment.length > 0 && (
                              <div className="orderCommentCounter">
                                {orderComment.length}/500
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )} */}

                    {isDeliveryStep && shouldShowOrderCommentBlock && (
                      <div className="orderCommentSection reveal delay-4 visible">
                        <div className="sectionCartTitle orderCommentTitle">
                          <div className="sectionCartLine" />
                          <div className="sectionCartText">
                            {t("Примечание", "Uwagi")}
                          </div>
                          <div className="sectionCartLine" />
                        </div>

                        <label className="courierPhoneLabel" htmlFor="courier-contact-phone">
                          {t("Номер телефона", "Numer telefonu")}
                          <span className="courierPhoneRequired">*</span>
                        </label>
                        <input
                          id="courier-contact-phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          className="courierPhoneInput"
                          value={normalizedCourierContactPhone}
                          maxLength={40}
                          placeholder={t("+48 ___ ___ ___", "+48 ___ ___ ___")}
                          onChange={(e) => {
                            const nextPhone = sanitizePhone(e.target.value).slice(
                              0,
                              40
                            );
                            setCourierContactPhone(nextPhone);
                            if (isGuestBrowser) {
                              setGuestProfileForm((prev) => ({
                                ...prev,
                                phone: nextPhone,
                              }));
                            }
                          }}
                        />

                        <label className="courierPhoneLabel" htmlFor="courier-order-comment">
                          {t("Комментарий для курьера", "Komentarz dla kuriera")}
                        </label>
                        <textarea
                          id="courier-order-comment"
                          className="orderCommentInput"
                          value={normalizedOrderComment}
                          maxLength={500}
                          rows={3}
                          placeholder={t("Необязательно", "Opcjonalnie")}
                          onChange={(e) => setOrderComment(String(e.target.value || "").slice(0, 500))}
                        />

                        <div className="orderCommentCounter">
                          {normalizedOrderComment.length}/500
                        </div>
                      </div>
                    )}

                    {shouldShowOrderDetailsCommentBlock && (
                      <div className="orderCommentSection reveal delay-4 visible">
                        <div className="sectionCartTitle orderCommentTitle">
                          <div className="sectionCartLine" />
                          <div className="sectionCartText">
                            {t("Примечание", "Uwagi")}
                          </div>
                          <div className="sectionCartLine" />
                        </div>

                        {orderDetailsCourierPhone ? (
                          <div className="orderCommentReadonly">
                            {t("Телефон", "Telefon")}: {orderDetailsCourierPhone}
                          </div>
                        ) : null}

                        {orderDetailsComment ? (
                          <div className="orderCommentReadonly">
                            {orderDetailsComment}
                          </div>
                        ) : null}
                      </div>
                    )}

                  </div>
                  </>

                  </>
                )}

                        </div>
                        )}

                        <div className={`footerBar reveal delay-6 ${mounted ? "visible" : ""}`}>
                          <div
                            className="footerLeft"
                            onClick={() => {
                              haptic.light();

                              const channelUrl = "https://t.me/elfduck_channel";
                              const tg = window.Telegram?.WebApp;

                              try {
                                if (tg?.openLink) {
                                  tg.openLink(channelUrl);
                                  return;
                                }

                                if (tg?.openTelegramLink) {
                                  tg.openTelegramLink(channelUrl);
                                  return;
                                }
                              } catch (e) {
                                console.error("Failed to open Telegram channel:", e);
                              }

                              window.open(channelUrl, "_blank", "noopener,noreferrer");
                            }}
                          >
                            <span>{t("ELF DUCK", "ELF DUCK")}</span>
                            <img src={telegramIcon} alt="" />
                          </div>

                          <div
                            className="footerRight"
                            onClick={() => {
                              haptic.light();
                              navigate("/managers");
                            }}
                          >
                            <span>{t("Поддержка 24/7", "Wsparcie 24/7")}</span>
                            <img src={supportIcon} alt="" />
                          </div>
                        </div>
                        <NewYearFooterDecor />
          </div>

                {!isOrderDetailsMode && cartItems.length > 0 ? (
                  <div className="cartConfirmDock">
                  {isHolidayMinOrderActive() ? (
                    <div className="cartHolidayMinNotice">
                      {t(
                        `Только 31.12: заказ от ${HOLIDAY_MIN_ORDER_TOTAL_ZL} zł. Это ограничение действует только в этот день.`,
                        `Tylko 31.12: zamówienie od ${HOLIDAY_MIN_ORDER_TOTAL_ZL} zł. To ograniczenie obowiązuje tylko tego dnia.`
                      )}
                      {holidayMinOrderShortfallZl(cartItemsSubtotalZl) > 0
                        ? ` ${t(
                            `До минимума ещё ${holidayMinOrderShortfallZl(cartItemsSubtotalZl).toFixed(2)} zł.`,
                            `Do minimum brakuje jeszcze ${holidayMinOrderShortfallZl(cartItemsSubtotalZl).toFixed(2)} zł.`
                          )}`
                        : ""}
                    </div>
                  ) : null}
                  <button
                    ref={cartCheckoutBtnRef}
                    type="button"
                    className="cartCheckoutBtn confirm"
                    disabled={orderSubmitting}
                    onPointerDown={() => {
                      import("./OrdersPage");
                    }}
                    onClick={async () => {
                      haptic.heavy();

                      if (orderSubmittingRef.current || orderSubmitting) return;

                      if (
                        isHolidayMinOrderActive() &&
                        Number(cartItemsSubtotalZl || 0) < HOLIDAY_MIN_ORDER_TOTAL_ZL
                      ) {
                        haptic.heavy();
                        showTgAlert(
                          t(
                            `31.12 заказ можно оформить минимум на ${HOLIDAY_MIN_ORDER_TOTAL_ZL} zł. Это ограничение действует только в этот день.`,
                            `31.12 zamówienie można złożyć na minimum ${HOLIDAY_MIN_ORDER_TOTAL_ZL} zł. To ograniczenie obowiązuje tylko tego dnia.`
                          )
                        );
                        return;
                      }

                      // Cart step → delivery page only for courier/InPost (pickup confirms here)
                      if (!isDeliveryStep && deliveryType !== "pickup") {
                        navigate(appPath("/cart/delivery"));
                        return;
                      }

                      if (
                        deliveryType === "delivery" &&
                        deliveryMethod === "courier" &&
                        isCourierAddressUnsupported
                      ) {
                        haptic.heavy();
                        showTgAlert(
                          t(
                            "Мы не доставляем на этот адрес. Измените адрес или выберите другой метод доставки.",
                            "Nie dostarczamy pod ten adres. Zmień adres lub wybierz inną metodę dostawy."
                          )
                        );
                        return;
                      }

                      const courierItemsSubtotalZl = cartItems.reduce(
                        (sum, it) => sum + lineChargeZl(it),
                        0
                      );

                      if (
                        deliveryType === "delivery" &&
                        deliveryMethod === "courier" &&
                        Number(courierItemsSubtotalZl || 0) < COURIER_MIN_ORDER_TOTAL_ZL
                      ) {
                        haptic.heavy();
                        showTgAlert(
                          t(
                            "Чтобы заказать курьерскую доставку, оформите заказ минимум на 80 zł.",
                            "Aby zamówić dostawę kurierem, złóż zamówienie na minimum 80 zł."
                          )
                        );
                        return;
                      }

                      if (orderSubmittingRef.current || orderSubmitting) return;

                      orderSubmittingRef.current = true;
                      setOrderSubmitting(true);

                      try {
                        const telegramId = String(user?.telegramId || "").trim();
                        if (!telegramId && !isGuestBrowser) return;

                        const ny111Error = getNy111CompletenessError(cartItems);
                        if (ny111Error) {
                          haptic.heavy();
                          showTelegramWarning(
                            t("⚠️ Акция 1+1=3", "⚠️ Promocja 1+1=3"),
                            t(
                              "В акции 1+1=3 нужно выбрать третье устройство в подарок. Удалите неполный набор и соберите акцию заново.",
                              "W promocji 1+1=3 trzeba wybrać trzecie urządzenie w prezencie. Usuń niekompletny zestaw i złóż promocję od nowa."
                            )
                          );
                          return;
                        }

                        // 0) Проверяем заполнение обязательных полей оформления
                        let pickupPointForConfirm = selectedPickupPoint;
                        if (deliveryType === "pickup") {
                          if (!checkoutPickupPointId) {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t(
                                "Для самовывоза нужно выбрать точку в каталоге при выборе товара.",
                                "Aby skorzystać z odbioru osobistego, wybierz punkt w katalogu przy wyborze produktu."
                              )
                            );
                            navigate(appPath("/"), {
                              state: { openCatalogView: "all", scrollToCatalog: true },
                            });
                            return;
                          }
                          pickupPointForConfirm =
                            pickupPointsRef.current.find(
                              (p) => String(p?._id) === String(checkoutPickupPointId)
                            ) || selectedPickupPoint || null;
                          if (!pickupPointForConfirm) {
                            try {
                              const freshPoints = await loadPickupPoints();
                              pickupPointForConfirm =
                                (freshPoints || []).find(
                                  (p) => String(p?._id) === String(checkoutPickupPointId)
                                ) || null;
                            } catch (e) {
                              console.error("pickup points confirm reload error", e);
                            }
                          }
                          if (!pickupPointForConfirm) {
                            showTelegramWarning(
                              t("⚠️ Точка ещё загружается", "⚠️ Punkt jeszcze się ładuje"),
                              t(
                                "Не удалось проверить график точки. Подождите секунду и нажмите ещё раз.",
                                "Nie udało się sprawdzić grafiku punktu. Poczekaj chwilę i naciśnij jeszcze raz."
                              )
                            );
                            return;
                          }
                          if (!isPointAcceptingOrders(pickupPointForConfirm)) {
                            showTelegramWarning(
                              t("⚠️ Точка временно закрыта", "⚠️ Punkt tymczasowo zamknięty"),
                              t(
                                "Выбранная точка самовывоза сейчас не принимает заказы. Выберите другую точку в каталоге.",
                                "Wybrany punkt odbioru obecnie nie przyjmuje zamówień. Wybierz inny punkt w katalogu."
                              )
                            );
                            navigate(appPath("/"), {
                              state: { openCatalogView: "all", scrollToCatalog: true },
                            });
                            return;
                          }
                        }

                        if (deliveryType === "delivery" && deliveryMethod === "courier") {
                          const addr = String(courierAddress || "").trim();
                          if (!addr) {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки курьером нужно заполнить адрес доставки.", "Aby skorzystać z dostawy kurierem, trzeba podać adres dostawy.")
                            );
                            return;
                          }

                          const phoneDigits = String(
                            normalizedCourierContactPhone || ""
                          ).replace(/\D/g, "");
                          if (phoneDigits.length < 9) {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t(
                                "Для доставки курьером нужно указать контактный номер телефона.",
                                "Aby skorzystać z dostawy kurierem, trzeba podać kontaktowy numer telefonu."
                              )
                            );
                            return;
                          }

                          const safeWindow = String(deliveryTimeWindow || "").trim();
                          if (!safeWindow) {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки курьером нужно выбрать временной промежуток доставки.", "Aby skorzystać z dostawy kurierem, trzeba wybrać przedział czasowy dostawy.")
                            );
                            return;
                          }

                          if (
                            isLateCourierDeliveryAlertDue(getWarsawNowMinutes()) &&
                            !lateDeliveryAckRef.current
                          ) {
                            lateDeliveryPendingCheckoutRef.current = true;
                            setLateDeliveryAlertOpen(true);
                            return;
                          }
                        }

                        if (
                          deliveryType === "delivery" &&
                          (deliveryMethod === "inpost" || deliveryMethod === "dpd")
                        ) {
                          const checkoutInpostForm = readLiveInpostForm(
                            inpostForm,
                            deliveryCountry
                          );
                          if (
                            checkoutInpostForm.fullName !==
                              String(inpostForm.fullName || "").trim() ||
                            checkoutInpostForm.phone !==
                              String(inpostForm.phone || "").trim() ||
                            checkoutInpostForm.email !==
                              String(inpostForm.email || "").trim() ||
                            checkoutInpostForm.lockerAddress !==
                              String(inpostForm.lockerAddress || "").trim()
                          ) {
                            setInpostForm(checkoutInpostForm);
                          }
                          const missingField = parcelFormSteps.find((f) => {
                            const value =
                              f.key === "fullName"
                                ? resolveInpostFullName(checkoutInpostForm)
                                : String(checkoutInpostForm?.[f.key] || "").trim();
                            return !f.optional && !value;
                          });

                          if (missingField) {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t(
                                `Для доставки нужно заполнить поле: ${missingField.label}.`,
                                `Aby skorzystać z dostawy, uzupełnij pole: ${missingField.label}.`
                              )
                            );
                            return;
                          }

                          // Paczkomat: номер обов’язковий навіть якщо кроки зібрались без нього.
                          if (
                            deliveryMethod === "inpost" &&
                            inpostService === "locker" &&
                            !String(checkoutInpostForm?.lockerAddress || "").trim()
                          ) {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t(
                                "Для доставки InPost нужно заполнить поле: Адрес пачкомата InPost.",
                                "Aby skorzystać z dostawy InPost, uzupełnij pole: Adres paczkomatu InPost."
                              )
                            );
                            return;
                          }
                        }

                        if (
                          isGuestBrowser &&
                          deliveryType === "delivery" &&
                          deliveryMethod === "courier"
                        ) {
                          const guestContact = resolveGuestContactForOrder();
                          if (!guestContact.fullName || !guestContact.phone) {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t(
                                "Укажите имя и номер телефона для связи по заказу.",
                                "Podaj imię i numer telefonu do kontaktu w sprawie zamówienia."
                              )
                            );
                            return;
                          }
                          saveGuestProfile(guestContact);
                        }

                        // Самовивіз: час прибуття — після оплати (OrdersPage).
                        if (deliveryType === "pickup") {
                          const schedulePoint = pickupPointForConfirm || selectedPickupPoint;
                          const accept = canAcceptOrdersToday(
                            schedulePoint,
                            new Date()
                          );
                          const todaySchedule = getTodayScheduleForPoint(schedulePoint);
                          if (
                            !schedulePoint ||
                            !accept.ok ||
                            isPickupScheduleDayOff(todaySchedule)
                          ) {
                            if (!schedulePoint) {
                              showTelegramWarning(
                                t("⚠️ Точка ещё загружается", "⚠️ Punkt jeszcze się ładuje"),
                                t(
                                  "Не удалось проверить график точки. Подождите секунду и нажмите ещё раз.",
                                  "Nie udało się sprawdzić grafiku punktu. Poczekaj chwilę i naciśnij jeszcze raz."
                                )
                              );
                              return;
                            }
                            const nextLabel = formatNextOpenLabel(
                              getNextDayOpenInfo(schedulePoint, new Date()),
                              t
                            );
                            showTelegramWarning(
                              t("⚠️ Точка недоступна", "⚠️ Punkt niedostępny"),
                              t(
                                `Сегодня точка уже недоступна.${nextLabel ? ` ${nextLabel}.` : ""} Выберите другую точку или дождитесь 00:00 (график нового дня).`,
                                `Punkt jest dziś niedostępny.${nextLabel ? ` ${nextLabel}.` : ""} Wybierz inny punkt lub poczekaj do 00:00 (grafik nowego dnia).`
                              )
                            );
                            return;
                          }
                        }

                        // 1) Дожидаемся фонового PUT /cart (debounce)
                        checkoutCartLockRef.current = true;
                        cartSavePendingRef.current = false;
                        await waitForCartSaveIdle();

                        // 2) Наличие: текущий каталог в памяти. Полный /products (~1 МБ)
                        //    перед confirm давал 1–10 с «зависания». Сервер всё равно
                        //    перепроверяет сток в POST /orders/confirm.
                        const contextId = getStockContextIdFor({
                          type: deliveryType,
                          method: deliveryType === "delivery" ? deliveryMethod : null,
                          pickupPointId: deliveryType === "pickup" ? checkoutPickupPointId : null,
                        });

                        let productsForCheck = productsByKey;
                        if (!productsForCheck || !Object.keys(productsForCheck).length) {
                          productsForCheck = (await refreshProducts()) || productsByKey;
                        }
                        const availability = checkCartAvailability(
                          contextId,
                          productsForCheck
                        );

                        if (!availability.ok) {
                          showTelegramWarning(
                            t("❌ Наличие изменилось", "❌ Dostępność się zmieniła"),
                            buildOrderStockMismatchMessage(availability.missing, getCheckoutContextLabel())
                          );
                          await refreshProducts();
                          return;
                        }

                        // 3) FORCE SYNC корзины прямо перед созданием заказа
                        const canLockCheckout =
                          deliveryType === "delivery" || (deliveryType === "pickup" && !!checkoutPickupPointId);

                        const checkoutTypeToSend = canLockCheckout ? deliveryType : null;
                        const checkoutMethodToSend =
                          canLockCheckout && checkoutTypeToSend === "delivery"
                            ? effectiveParcelDeliveryMethod || deliveryMethod
                            : null;

                        console.time("checkout:sync-cart");
                        let syncRes;
                        let syncData = {};

                        if (isGuestBrowser) {
                          try {
                            const saved = await saveCart(
                              null,
                              cartItems,
                              checkoutPickupPointId,
                              checkoutTypeToSend,
                              checkoutMethodToSend,
                              canLockCheckout,
                              {
                                courierAddress,
                                courierDistrict:
                                  editableDeliveryPricing?.districtLabel || null,
                                deliveryFeeZl: editableDeliveryFeeZl,
                                inpostData: readLiveInpostForm(
                                  inpostForm,
                                  deliveryCountry
                                ),
                                deliveryCountry,
                                inpostService:
                                  checkoutMethodToSend === "inpost"
                                    ? inpostService
                                    : null,
                                arrivalTime:
                                  deliveryType === "pickup" ? "" : arrivalTime,
                                deliveryTimeWindow,
                                comment: normalizedOrderComment,
                                courierContactPhone:
                                  normalizedCourierContactPhone || null,
                              }
                            );
                            syncData = {
                              ok: true,
                              cart:
                                saved?.cart && typeof saved.cart === "object"
                                  ? saved.cart
                                  : saved,
                            };
                            syncRes = { ok: true };
                          } catch (e) {
                            syncRes = { ok: false };
                            syncData = {
                              ok: false,
                              error: e?.message,
                              field: e?.field,
                            };
                          }
                        } else {
                          syncRes = await fetch(`${API_URL}/cart`, {
                            method: "PUT",
                            headers: buildApiHeaders({
                              "Content-Type": "application/json",
                            }),
                            body: JSON.stringify({
                              items: cartItems,
                              checkoutPickupPointId,
                              checkoutDeliveryType: checkoutTypeToSend,
                              checkoutDeliveryMethod: checkoutMethodToSend,
                              forceCheckoutSelection: canLockCheckout,
                              courierAddress,
                              courierDistrict:
                                editableDeliveryPricing?.districtLabel || null,
                              deliveryFeeZl: editableDeliveryFeeZl,
                              inpostData: readLiveInpostForm(
                                inpostForm,
                                deliveryCountry
                              ),
                              deliveryCountry,
                              inpostService:
                                checkoutMethodToSend === "inpost"
                                  ? inpostService
                                  : null,
                              arrivalTime:
                                deliveryType === "pickup" ? "" : arrivalTime,
                              deliveryTimeWindow,
                              comment: normalizedOrderComment,
                              courierContactPhone:
                                normalizedCourierContactPhone || null,
                            }),
                          });
                          syncData = await syncRes.json().catch(() => ({}));
                        }

                        console.timeEnd("checkout:sync-cart");
                        console.log("checkout:sync-cart response", syncData);

                        if (!syncRes.ok || syncData?.ok === false || !syncData?.cart) {
                          await refreshProducts();

                          const field = String(syncData?.field || "");

                          if (field === "checkoutPickupPointId") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для самовывоза нужно выбрать точку самовывоза.", "Aby skorzystać z odbioru osobistego, trzeba wybrać punkt odbioru.")
                            );
                            return;
                          }

                          if (field === "courierAddress") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки курьером нужно заполнить адрес доставки.", "Aby skorzystać z dostawy kurierem, trzeba podać adres dostawy.")
                            );
                            return;
                          }

                          if (field === "courierContactPhone") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t(
                                "Для доставки курьером нужно указать контактный номер телефона.",
                                "Aby skorzystać z dostawy kurierem, trzeba podać kontaktowy numer telefonu."
                              )
                            );
                            return;
                          }

                          if (field === "fullName") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Имя и Фамилия.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Imię i nazwisko.")
                            );
                            return;
                          }

                          if (field === "phone") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Номер телефона.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Numer telefonu.")
                            );
                            return;
                          }

                          if (field === "email") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Электронная почта.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Adres e-mail.")
                            );
                            return;
                          }

                          if (field === "city") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Город.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Miasto.")
                            );
                            return;
                          }

                          if (field === "lockerAddress") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Адрес пачкомата InPost.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Adres paczkomatu InPost.")
                            );
                            return;
                          }

                          showTelegramWarning(
                            t("❌ Наличие недоступно!", "❌ Brak dostępności!"),
                            syncData?.message ||
                              syncData?.error ||
                              t("Не удалось синхронизировать корзину. Скорректируйте количество и попробуйте снова.", "Nie udało się zsynchronizować koszyka. Popraw ilość i spróbuj ponownie.")
                          );
                          return;
                        }

                        // 4) Теперь эти qty точно синхронизированы с backend reserve
                        syncedCartQtyRef.current = sumCartQty(cartItems);
                        // await refreshProducts();

                        // 5) И только теперь создаём заказ
                        console.time("checkout:confirm-order");
                        const guestContactPayload = isGuestBrowser
                          ? resolveGuestContactForOrder()
                          : null;
                        const confirmBody = isGuestBrowser
                          ? buildGuestConfirmPayload(
                              buildCartPayloadForConfirm(),
                              guestContactPayload
                            )
                          : {};

                        const r = await fetch(`${API_URL}/orders/confirm`, {
                          method: "POST",
                          headers: buildApiHeaders({
                            "Content-Type": "application/json",
                          }),
                          body: JSON.stringify(confirmBody),
                        });

                        const data = await r.json().catch(() => ({}));
                        console.timeEnd("checkout:confirm-order");
                        console.log("checkout:confirm-order response", data);

                        if (!r.ok || data?.ok === false) {
                          const field = String(data?.field || "");

                          if (String(data?.error || "") === "NY_111_NEED_GIFT") {
                            showTelegramWarning(
                              t("⚠️ Акция 1+1=3", "⚠️ Promocja 1+1=3"),
                              data?.message ||
                                t(
                                  "В акции 1+1=3 нужно выбрать третье устройство в подарок.",
                                  "W promocji 1+1=3 trzeba wybrać trzecie urządzenie w prezencie."
                                )
                            );
                            return;
                          }

                          if (
                            r.status === 409 &&
                            (field === "confirm" ||
                              String(data?.error || "") === "ORDER_CONFIRM_IN_PROGRESS")
                          ) {
                            showTelegramWarning(
                              t("Подождите", "Poczekaj"),
                              t(
                                "Заказ уже оформляется. Если экран завис — откройте «История заказов».",
                                "Zamówienie jest już składane. Jeśli ekran się zawiesił — otwórz «Historia zamówień»."
                              )
                            );
                            return;
                          }

                          if (field === "checkoutPickupPointId") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для самовывоза нужно выбрать точку самовывоза.", "Aby skorzystać z odbioru osobistego, trzeba wybrać punkt odbioru.")
                            );
                            return;
                          }

                          if (field === "checkoutDeliveryMethod") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Выберите способ доставки перед подтверждением заказа.", "Wybierz metodę dostawy przed potwierdzeniem zamówienia.")
                            );
                            return;
                          }

                          if (field === "holidayMinOrder") {
                            showTelegramWarning(
                              t("⚠️ Минимум заказа 31.12", "⚠️ Minimalne zamówienie 31.12"),
                              t(
                                "31.12 заказ можно оформить минимум на 80 zł. Это ограничение действует только в этот день.",
                                "31.12 zamówienie można złożyć na minimum 80 zł. To ograniczenie obowiązuje tylko tego dnia."
                              )
                            );
                            return;
                          }

                          if (field === "schedule") {
                            showTelegramWarning(
                              t("⏰ Заказы временно недоступны", "⏰ Zamówienia są chwilowo niedostępne"),
                              data?.error || t(
                                "Сейчас оформить заказ этим способом нельзя из-за графика работы.",
                                "Teraz nie można złożyć zamówienia tą metodą z powodu godzin pracy."
                              )
                            );
                            return;
                          }

                          if (field === "courierAddress") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки курьером нужно заполнить адрес доставки.", "Aby skorzystać z dostawy kurierem, trzeba podać adres dostawy.")
                            );
                            return;
                          }

                          if (field === "courierContactPhone") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t(
                                "Для доставки курьером нужно указать контактный номер телефона.",
                                "Aby skorzystać z dostawy kurierem, trzeba podać kontaktowy numer telefonu."
                              )
                            );
                            return;
                          }

                          if (field === "fullName") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Имя и Фамилия.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Imię i nazwisko.")
                            );
                            return;
                          }

                          if (field === "phone") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Номер телефона.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Numer telefonu.")
                            );
                            return;
                          }

                          if (field === "email") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Электронная почта.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Adres e-mail.")
                            );
                            return;
                          }

                          if (field === "city") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Город.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Miasto.")
                            );
                            return;
                          }

                          if (field === "lockerAddress") {
                            showTelegramWarning(
                              t("⚠️ Не заполнены данные", "⚠️ Dane nie zostały uzupełnione"),
                              t("Для доставки InPost нужно заполнить поле: Адрес пачкомата InPost.", "Aby skorzystać z dostawy InPost, uzupełnij pole: Adres paczkomatu InPost.")
                            );
                            return;
                          }

                          if ((r.status === 409 || String(data?.error || "") === "Not enough stock") && Array.isArray(data?.missing) && data.missing.length) {
                            showTelegramWarning(
                              t("❌ Наличие изменилось", "❌ Dostępność się zmieniła"),
                              buildOrderStockMismatchMessage(data.missing, getCheckoutContextLabel())
                            );
                            await refreshProducts();
                            return;
                          }

                          showTelegramWarning(
                            t("Ошибка", "Błąd"),
                            data?.error || t("Не удалось оформить заказ", "Nie udało się złożyć zamówienia")
                          );
                          return;
                        }

                        const createdOrder = data?.order || null;
                        const paymentAlreadySubmitted = Boolean(
                          data?.paymentAlreadySubmitted ||
                            ["checking", "awaiting", "paid"].includes(
                              String(createdOrder?.payment?.status || "")
                                .trim()
                                .toLowerCase()
                            )
                        );

                        if (
                          deliveryType === "delivery" &&
                          (deliveryMethod === "inpost" ||
                            deliveryMethod === "dpd") &&
                          (inpostForm?.fullName || inpostForm?.firstName) &&
                          inpostForm?.phone
                        ) {
                          const justSaved = buildInpostFormState(
                            {
                              ...inpostForm,
                              country: deliveryCountry,
                            },
                            deliveryCountry
                          );
                          setSavedInpostData(justSaved);
                          if (isGuestBrowser) {
                            saveGuestSavedInpostData(justSaved);
                          }
                        }

                        if (
                          deliveryType === "delivery" &&
                          deliveryMethod === "courier" &&
                          String(courierAddress || "").trim()
                        ) {
                          const justSavedCourier = {
                            address: String(courierAddress || "").trim(),
                            phone:
                              normalizedCourierContactPhone ||
                              (isGuestBrowser
                                ? guestProfileForm?.phone
                                : "") ||
                              "",
                            comment: normalizedOrderComment || "",
                            district:
                              String(savedCourierDistrict || "").trim() ||
                              null,
                          };
                          setSavedCourierData(justSavedCourier);
                          if (isGuestBrowser) {
                            saveGuestSavedCourierData(justSavedCourier);
                          }
                        }

                        if (isGuestBrowser && createdOrder) {
                          addGuestOrder(createdOrder);
                          setCartItems([]);
                          await saveCart(null, [], null, null, null, true);
                        }

                        clearCheckoutReturnPath();

                        const createdId = String(createdOrder?._id || "").trim();
                        if (!createdId) {
                          navigate(appPath("/orders"), { replace: true });
                        } else if (paymentAlreadySubmitted) {
                          if (orderNeedsArrivalConfirm(createdOrder)) {
                            navigate(checkoutArrivalPath(createdId), {
                              replace: true,
                              state: { seedOrder: createdOrder },
                            });
                          } else {
                            navigate(checkoutThanksPath(createdId), {
                              replace: true,
                              state: { seedOrder: createdOrder },
                            });
                          }
                        } else {
                          const payPoint =
                            (pickupPoints || []).find(
                              (p) =>
                                String(p?._id || "") ===
                                String(
                                  createdOrder?.pickupPointId ||
                                    checkoutPickupPointId ||
                                    ""
                                )
                            ) || selectedPickupPoint;
                          if (
                            !guardPickupPaymentNavigation({
                              order: createdOrder,
                              point: payPoint,
                              t,
                            })
                          ) {
                            navigate(appPath("/orders"), { replace: true });
                          } else {
                            navigate(checkoutPaymentPath(createdId), {
                              replace: true,
                              state: { seedOrder: createdOrder },
                            });
                          }
                        }

                        setTimeout(() => {
                          refreshProducts().catch((e) => {
                            console.error("post-confirm refreshProducts failed", e);
                          });
                        }, 0);

                        return;
                        } catch (e) {
                          showTelegramWarning(
                            t("Ошибка", "Błąd"),
                            e?.message || t("Не удалось оформить заказ", "Nie udało się złożyć zamówienia")
                          );
                        } finally {
                          checkoutCartLockRef.current = false;
                          orderSubmittingRef.current = false;
                          setOrderSubmitting(false);
                        }
                        }}
                        >
                          {orderSubmitting
                            ? t("ПОДТВЕРЖДЕНИЕ ЗАКАЗА...", "POTWIERDZANIE ZAMÓWIENIA...")
                            : t("ПОДТВЕРДИТЬ ЗАКАЗ →", "POTWIERDŹ ZAMÓWIENIE →")}
                        </button>
                  </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              };

export default CartPage;
