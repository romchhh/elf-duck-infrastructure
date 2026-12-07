import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  useDeferredValue,
  startTransition,
} from "react";
import { isAndroidPlatform } from "../utils/platformPerf.js";
import "../styles/sideMenuLanguage.css";
import "../styles/MainPage.css";
import "../styles/OrdersPage.css";
import "../styles/ComplaintSheet.css";
import { useUser } from "../UserContext";
import { useNavigate, useLocation } from "react-router-dom";
import { haptic } from "../utils/haptics";
import { scrollBannerToIndex, useBannerAutoplay } from "../utils/useBannerAutoplay";
import { preloadImage, preloadImages } from "../utils/preloadImage";
import {

  getCurrentLanguage,

  switchAppLanguage,

  t,

} from "../utils/i18n";

const API_URL =
  import.meta.env.VITE_API_URL ||
  "https://elfduck-api.telebots.site";

import {
  isMerryMiNewBanner,
  isMerryOnePlusOneBanner,
  isReferralBanner,
  MERRY_MI_NEW_CATALOG_SEARCH,
} from "../utils/homeBanners";
import { useCachedHomeBanners } from "../hooks/useCachedHomeBanners.js";
import { appPath } from "../utils/appMode";
import GiveawayBannerSlide from "../components/GiveawayBannerSlide.jsx";
import { useGiveawayPublic } from "../hooks/useGiveawayPublic.js";
import PaymentBlikPreferCashCopy from "../components/PaymentBlikPreferCashCopy.jsx";
import ArrivalTimeWheels from "../components/checkout/ArrivalTimeWheels.jsx";
import ComplaintSheet from "../components/ComplaintSheet.jsx";
import OrderClosedModal from "../components/OrderClosedModal.jsx";
import NewYearFooterDecor from "../components/NewYearFooterDecor.jsx";
import duckPaymentHero from "../assets/checkout/duck-payment.webp";
import duckArrivalHero from "../assets/checkout/duck-arrival.webp";
import duckConfirmedHero from "../assets/checkout/duck-confirmed.webp";
import googlePinIcon from "../assets/googlePinIcon.webp";
import {
  isOrderClosedApiError,
  orderClosedKindFromError,
} from "../utils/orderClosedFeedback.js";
import { resolveZabkaMapsUrl } from "../utils/blikCheckoutHints.js";
import {
  getPointOpenStateNow,
  getWarsawNowMinutes,
  timeToMinutes,
} from "../utils/pickupSchedule.js";
import menuIcon from "../assets/menuIcon.webp";
import BrandLogo from "../components/BrandLogo.jsx"; 
  
import telegramIcon from "../assets/telegramIcon.webp";
import supportIcon from "../assets/supportIcon.webp";
import zlotyIcon from "../assets/zlotyIcon.webp";
import uahIcon from "../assets/uahIcon.webp";
import tetherIcon from "../assets/tetherIcon.webp";

import sideMenuBackIcon from "../assets/sideMenuBackIcon.webp";  
import hideSideMenuIcon from "../assets/hideSideMenuIcon.webp"
import backIcon from "../assets/backIcon.webp";
import bucketDuckIMG from "../assets/bucketDuckIMG.webp";

import historyDuckIMG from "../assets/historyDuckIMG.webp";
import managerDuckIMG from "../assets/managerDuckIMG.webp";
import empyHistoryDuckIMG from "../assets/empyHistoryDuckIMG.webp";
import refferalDucksIMG from "../assets/refferalDucksIMG.webp"
import supportDuckIMG from "../assets/supportDuckIMG.webp"
import savedDuckIMG from "../assets/savedDuckIMG.webp";

import orderBG from "../assets/orderBG.webp";
import srodmiescieManagerBG from "../assets/srodmiescieManagerBG.webp";
import srodmiescieManagerDuckIMG from "../assets/srodmiescieManagerDuck.webp";
import selectPaymentMethod from "../assets/selectPaymentMethod.webp";
import promoTicketIcon from "../assets/promoTicketIcon.svg";
import cashbackCoinsIcon from "../assets/cashbackCoinsIcon.svg";

import paymentBlikIMG from "../assets/paymentBlikIMG.webp";
import paymentCryptoIMG from "../assets/paymentCryptoIMG.webp";
import paymentUaCardIMG from "../assets/paymentUaCardIMG.webp";
import paymentCashIMG from "../assets/paymentCashIMG.webp";
import paymentBlikPreferCashPl from "../assets/paymentBlikPreferCash-pl.webp";
import paymentBlikPreferCashRu from "../assets/paymentBlikPreferCash-ru.webp";

import blikIcon from "../assets/blikIcon.webp";
import cryptoIcon from "../assets/cryptoIcon.webp";
import uaCardIcon from "../assets/uaCardIcon.webp";
import cashIcon from "../assets/cashIcon.webp";
import CartInfoIcon from "../assets/CartInfoIcon.webp";
import { getGuestOrders } from "../utils/guestLocalStore";


const OrdersPage = () => {

    const {
        user,
        setUser,
        userLoading,
        isGuestBrowser,
        telegramId: sessionTelegramId,
        initials,
        displayName,
        displayUsername,
    } = useUser();
    const navigate = useNavigate();

    const location = useLocation();
    const debugTgid = new URLSearchParams(location.search).get("tgid");
    const telegramId = sessionTelegramId || debugTgid;

const [pickupPoints, setPickupPoints] = useState([]);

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

const getOrderPickupPoint = (order = {}) => {
  const id = String(order?.pickupPointId || order?.pickupPoint?._id || "").trim();

  if (!id) return null;

  return pickupPoints.find((p) => String(p?._id || "") === id) || null;
};

const getOrderVisualBlob = (order = {}) => {
  const point = getOrderPickupPoint(order);

  return normalizePickupVisualKey([
    point?.key,
    point?.title,
    point?.address,
    order?.pickupPointKey,
    order?.pickupPointTitle,
    order?.pickupPointAddress,
    order?.pickupPoint?.key,
    order?.pickupPoint?.title,
    order?.pickupPoint?.address,
    order?.methodLabel,
  ].filter(Boolean).join(" | "));
};

const getOrderCardBg = (order = {}) => {
  if (order?.bgUrl) return order.bgUrl;

  const blob = getOrderVisualBlob(order);

  if (blob.includes("srodmiescie")) return srodmiescieManagerBG;

  return orderBG;
};

const getOrderCardDuck = (order = {}) => {
  if (order?.duckUrl) return order.duckUrl;

  const blob = getOrderVisualBlob(order);

  if (blob.includes("srodmiescie")) return srodmiescieManagerDuckIMG;

  return "";
};

const isWolaOrderPoint = (order = {}) => {
  const point = getOrderPickupPoint(order);
  const key = String(point?.key || order?.pickupPointKey || order?.pickupPoint?.key || "")
    .trim()
    .toLowerCase();
  if (key.includes("wola")) return true;
  return getOrderVisualBlob(order).includes("wola");
};

const isMokotowOrderPoint = (order = {}) => {
  const point = getOrderPickupPoint(order);
  const key = String(point?.key || order?.pickupPointKey || order?.pickupPoint?.key || "")
    .trim()
    .toLowerCase();
  if (key.includes("mokot")) return true;
  return getOrderVisualBlob(order).includes("mokot");
};

/** Промокод на будь-яку суму замовлення. */
const PROMO_MIN_ORDER_TOTAL_ZL = 0;

/** Реквізити BLIK лише для InPost (самовивіз / курʼєр — без номера рахунку). */
const shouldShowBlikRequisites = (order = {}) => {
  const deliveryType = String(
    order?.checkoutDeliveryType || order?.deliveryType || ""
  )
    .trim()
    .toLowerCase();
  const deliveryMethod = String(order?.deliveryMethod || "")
    .trim()
    .toLowerCase();
  if (deliveryType === "delivery" && deliveryMethod === "inpost") return true;

  const point = getOrderPickupPoint(order);
  const key = String(point?.key || order?.pickupPointKey || order?.pickupPoint?.key || "")
    .trim()
    .toLowerCase();
  if (key === "delivery-2" || key.includes("inpost")) return true;

  const blob = getOrderVisualBlob(order);
  if (blob.includes("inpost")) return true;

  return false;
};

/** Підказка Tytuł/Imię — ховаємо, якщо немає реквізитів або це доставка/InPost. */
const shouldHideBlikTransferHint = (order = {}) => {
  if (!shouldShowBlikRequisites(order)) return true;
  if (isWolaOrderPoint(order)) return true;

  const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
  const deliveryMethod = String(order?.deliveryMethod || "").trim().toLowerCase();
  if (deliveryType === "delivery" || deliveryMethod === "courier" || deliveryMethod === "inpost") {
    return true;
  }

  return false;
};

/** Imię for BLIK transfer hint — Mokotów: Vitalii; other points: Dmytro. */
const getBlikRecipientFirstName = (order = {}) => {
  if (isMokotowOrderPoint(order)) return "Vitalii";
  return "Dmytro";
};

useEffect(() => {
  let alive = true;

  (async () => {
    try {
      const r = await fetch(`${API_URL}/pickup-points?active=0&_ts=${Date.now()}`);
      const data = await r.json().catch(() => ({}));

      const list = Array.isArray(data?.pickupPoints)
        ? data.pickupPoints
        : Array.isArray(data)
        ? data
        : [];

      if (alive) setPickupPoints(list);
    } catch (e) {
      console.error("OrdersPage pickup points load error", e);
      if (alive) setPickupPoints([]);
    }
  })();

  return () => {
    alive = false;
  };
}, []);

    const [avatarLoaded, setAvatarLoaded] = useState(false);
    const [mounted, setMounted] = useState(false);
    const lang = getCurrentLanguage();

    const [activeProduct, setActiveProduct] = useState(null);

    const [orders, setOrders] = useState([]);
    const [ordersLoading, setOrdersLoading] = useState(true);
    const [repeatOrderSubmittingId, setRepeatOrderSubmittingId] = useState("");
    const [cancelOrderSubmittingId, setCancelOrderSubmittingId] = useState("");

    const openCancelOrderConfirm = (order) => {
        haptic.light();
        setCancelConfirmOrder(order || null);
        };

        const closeCancelOrderConfirm = () => {
        if (cancelOrderSubmittingId) return;

        haptic.light();
        setCancelConfirmOrder(null);
    };

    const [cancelConfirmOrder, setCancelConfirmOrder] = useState(null);
    const [orderClosedDialog, setOrderClosedDialog] = useState(null);

    const ARRIVAL_NOTIFY_COOLDOWN_MS = 5 * 60 * 1000;
    const ARRIVAL_NOTIFY_STORAGE_KEY = "orders_arrival_notify_cooldowns";

    const ARRIVAL_NOTIFY_SYNC_EVENT = "elfduck:arrival-cooldowns-changed";

    const readArrivalCooldowns = () => {
        try {
            const raw = localStorage.getItem(ARRIVAL_NOTIFY_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
            return {};
        }
    };

    const [arrivalNotifyCooldowns, setArrivalNotifyCooldowns] = useState(() => readArrivalCooldowns());

    const [nowTs, setNowTs] = useState(Date.now());

    const [isPaymentOpen, setIsPaymentOpen] = useState(false);
    const [activePaymentOrder, setActivePaymentOrder] = useState(null);
    const activePaymentOrderRef = useRef(null);
    const isPaymentOpenRef = useRef(false);
    isPaymentOpenRef.current = isPaymentOpen;

    const [isArrivalConfirmOpen, setIsArrivalConfirmOpen] = useState(false);
    const [arrivalConfirmOrder, setArrivalConfirmOrder] = useState(null);
    const [arrivalConfirmTime, setArrivalConfirmTime] = useState("");
    const [arrivalConfirmSubmitting, setArrivalConfirmSubmitting] = useState(false);
    const [isOrderThanksOpen, setIsOrderThanksOpen] = useState(false);
    const [thanksOrder, setThanksOrder] = useState(null);

    const minutesToTimeLabel = (totalMinutes) => {
      const safe = Math.max(0, Math.min(24 * 60 - 1, Number(totalMinutes) || 0));
      const hh = String(Math.floor(safe / 60)).padStart(2, "0");
      const mm = String(safe % 60).padStart(2, "0");
      return `${hh}:${mm}`;
    };

    const arrivalConfirmBounds = useMemo(() => {
      const order = arrivalConfirmOrder;
      if (!order) return { min: "", max: "", suggested: "" };
      const point = getOrderPickupPoint(order);
      const openState = getPointOpenStateNow(point);
      const periods = Array.isArray(openState?.periods) ? openState.periods : [];
      const fromMin = periods.length
        ? timeToMinutes(periods[0].openFrom)
        : openState?.openFrom
          ? timeToMinutes(openState.openFrom)
          : 0;
      const toMin = periods.length
        ? timeToMinutes(periods[periods.length - 1].openTo)
        : openState?.openTo
          ? timeToMinutes(openState.openTo)
          : 24 * 60 - 1;
      const minMin = Math.max(getWarsawNowMinutes() + 10, fromMin);
      return {
        min: minutesToTimeLabel(minMin),
        max: minutesToTimeLabel(toMin),
        suggested: minutesToTimeLabel(minMin),
      };
    }, [arrivalConfirmOrder, pickupPoints, nowTs]);

    const arrivalConfirmTimeOptions = useMemo(() => {
      const minMin = timeToMinutes(arrivalConfirmBounds.min);
      const maxMin = timeToMinutes(arrivalConfirmBounds.max);
      if (!Number.isFinite(minMin) || !Number.isFinite(maxMin) || maxMin < minMin) {
        return [];
      }
      const step = 5;
      const first = Math.ceil(minMin / step) * step;
      const list = [];
      // якщо now+10 не кратне 5 — додаємо точний мінімум першим слотом
      if (first !== minMin && minMin <= maxMin) {
        list.push(minutesToTimeLabel(minMin));
      }
      for (let m = first; m <= maxMin; m += step) {
        list.push(minutesToTimeLabel(m));
      }
      return Array.from(new Set(list));
    }, [arrivalConfirmBounds.min, arrivalConfirmBounds.max]);

    useEffect(() => {
      if (!isArrivalConfirmOpen) return;
      if (!arrivalConfirmTimeOptions.length) {
        if (arrivalConfirmTime) setArrivalConfirmTime("");
        return;
      }
      if (!arrivalConfirmTimeOptions.includes(arrivalConfirmTime)) {
        setArrivalConfirmTime(
          arrivalConfirmBounds.suggested || arrivalConfirmTimeOptions[0] || ""
        );
      }
    }, [
      isArrivalConfirmOpen,
      arrivalConfirmTimeOptions,
      arrivalConfirmBounds.suggested,
      arrivalConfirmTime,
    ]);

    useEffect(() => {
        // Tick while arrival sheet is open (10-хв буфер); інакше раз на секунду для таймерів.
        if (isPaymentOpen && !isArrivalConfirmOpen) return;
        const intervalMs = isArrivalConfirmOpen ? 15000 : 1000;
        const t = setInterval(() => {
            setNowTs(Date.now());
        }, intervalMs);
        return () => clearInterval(t);
    }, [isPaymentOpen, isArrivalConfirmOpen]);

    const [paymentSheetOffsetY, setPaymentSheetOffsetY] = useState(0);
    const [isPaymentDragging, setIsPaymentDragging] = useState(false);

    const paymentDragStartYRef = useRef(0);
    const paymentDragOffsetRef = useRef(0);
    const paymentDragActiveRef = useRef(false);

    const [paymentMethod, setPaymentMethod] = useState("");
    const [isPaymentMethodOpen, setIsPaymentMethodOpen] = useState(false);
    const [blikCashInfoOpen, setBlikCashInfoOpen] = useState(false);
    const [paymentDetailsVisible, setPaymentDetailsVisible] = useState(false);
    const [complaintOpen, setComplaintOpen] = useState(false);
    const [complaintOrder, setComplaintOrder] = useState(null);
    const [complaintPickupPoint, setComplaintPickupPoint] = useState(null);
    const [cashChangeType, setCashChangeType] = useState("");
    const [copied, setCopied] = useState(false);

    const [paymentSubmitting, setPaymentSubmitting] = useState(false);

    const [paymentConfig, setPaymentConfig] = useState({ methods: [] });

    const roundMoney = (v) => Number(Number(v || 0).toFixed(2));
    const formatMoney = (v) => roundMoney(v).toFixed(2);

    const cashbackBalance = roundMoney(user?.cashbackBalance || 0);
    const activeOrderTotal = roundMoney(activePaymentOrder?.totalZl || 0);
    const promoDiscountZl = roundMoney(activePaymentOrder?.payment?.promoDiscountZl || 0);
    const promoCodeApplied = String(activePaymentOrder?.payment?.promoCode || "").trim();
    const cashbackAppliedZl = roundMoney(activePaymentOrder?.payment?.cashbackAppliedZl || 0);
    const payableAfterPromoZl = roundMoney(Math.max(0, activeOrderTotal - promoDiscountZl));
    const cashbackRemainingToPayZl = roundMoney(
        Math.max(0, payableAfterPromoZl - cashbackAppliedZl)
    );
    // Wallet left + already applied on this order = total cashback that can still be assigned.
    // Requires cashbackBalance to stay in sync after apply (see setUser below).
    const maxAvailableCashbackZl = roundMoney(cashbackBalance + cashbackAppliedZl);
    const CASHBACK_ORDER_SHARE_LIMIT = 0.4;
    const maxCashbackByOrderLimitZl = roundMoney(activeOrderTotal * CASHBACK_ORDER_SHARE_LIMIT);
    const maxCashbackApplicableZl = roundMoney(
        Math.min(maxAvailableCashbackZl, maxCashbackByOrderLimitZl, payableAfterPromoZl)
    );
    const cashbackFullyPaid =
        Boolean(activePaymentOrder?.payment?.cashbackFullyPaid) ||
        (activeOrderTotal > 0 && cashbackRemainingToPayZl <= 0 && (cashbackAppliedZl > 0 || promoDiscountZl > 0));

    const promoMeetsMinOrderTotal = activeOrderTotal >= PROMO_MIN_ORDER_TOTAL_ZL;
    const promoMinOrderBlocked =
        !promoCodeApplied &&
        !cashbackFullyPaid &&
        activeOrderTotal > 0 &&
        !promoMeetsMinOrderTotal;
    const promoMinProgressPct = promoMeetsMinOrderTotal
        ? 100
        : Math.min(
              100,
              Math.max(
                  0,
                  Math.round((activeOrderTotal / PROMO_MIN_ORDER_TOTAL_ZL) * 100)
              )
          );
    const promoRemainingForMinZl = roundMoney(
        Math.max(0, PROMO_MIN_ORDER_TOTAL_ZL - activeOrderTotal)
    );


    const canUseCashback =
        maxAvailableCashbackZl > 0 && payableAfterPromoZl > 0 && !cashbackFullyPaid;
    const canFullyPayWithCashback =
        maxCashbackApplicableZl >= payableAfterPromoZl &&
        payableAfterPromoZl > 0 &&
        !cashbackFullyPaid;
    const shouldAllowDirectCashbackConfirm = cashbackFullyPaid;

    const [paymentConfigLoading, setPaymentConfigLoading] = useState(false);

    const [usdtPlnRate, setUsdtPlnRate] = useState(0);
    const [usdtRateLoading, setUsdtRateLoading] = useState(false);

    const paymentModalDisplayTotal = cashbackFullyPaid
        ? cashbackAppliedZl
        : cashbackRemainingToPayZl;

    const paymentModalPillAmount =
        paymentMethod === "ua_card"
            ? roundMoney(paymentModalDisplayTotal * 13)
            : paymentMethod === "crypto" && usdtPlnRate > 0
            ? roundMoney(paymentModalDisplayTotal / usdtPlnRate)
            : paymentModalDisplayTotal;

    const paymentModalPillCurrency =
        paymentMethod === "crypto"
            ? "USDT"
            : paymentMethod === "ua_card"
            ? "₴"
            : "zł";

    const managerPaymentAmount =
    paymentMethod === "ua_card"
        ? roundMoney(paymentModalDisplayTotal * 13)
        : paymentMethod === "crypto" && usdtPlnRate > 0
        ? roundMoney(paymentModalDisplayTotal / usdtPlnRate)
        : paymentModalDisplayTotal;

    const managerPaymentCurrency =
        paymentMethod === "ua_card"
            ? "UAH"
            : paymentMethod === "crypto"
            ? "USDT"
            : "PLN";

    const isCashMissingChangeChoice =
        !cashbackFullyPaid &&
        paymentMethod === "cash" &&
        !cashChangeType;

    const [isCashAmountEditing, setIsCashAmountEditing] = useState(false);
    const [isCashbackEditing, setIsCashbackEditing] = useState(false);
    const [cashbackDraft, setCashbackDraft] = useState("");
    const [isSavingCashback, setIsSavingCashback] = useState(false);
    const [paymentPromoCode, setPaymentPromoCode] = useState("");
    const [paymentPromoSubmitting, setPaymentPromoSubmitting] = useState(false);
    const [paymentPromoHint, setPaymentPromoHint] = useState(null);
    const [paymentPromoOpen, setPaymentPromoOpen] = useState(false);
    const [paymentPromoMinGateOpen, setPaymentPromoMinGateOpen] = useState(false);
    const paymentPromoInputRef = useRef(null);

    const [cashAmountDraft, setCashAmountDraft] = useState("");
    const cashAmountInputRef = useRef(null);

    const overlayDuckSide =
    activeProduct?.classCardDuck?.toLowerCase().includes("left")
    ? "left"
    : "right";

    const preloadOrderItemVisuals = (rawItems) => {
        const sources = (Array.isArray(rawItems) ? rawItems : []).flatMap((it) => {
            const snapshot = it?.snapshot || it?.__snapshot || null;
            const product = it?.product || null;

            return [
                it?.cardBgUrl,
                it?.cardDuckUrl,
                it?.orderImgUrl,
                snapshot?.cardBgUrl,
                snapshot?.cardDuckUrl,
                snapshot?.orderImgUrl,
                product?.cardBgUrl,
                product?.cardDuckUrl,
                product?.orderImgUrl,
            ];
        });

        preloadImages(sources);
    };

    const openPaymentRoll = async (order) => {
        const paymentStatus = String(order?.payment?.status || "unpaid")
            .trim()
            .toLowerCase();
        const paymentMethodAlready = String(order?.payment?.method || "").trim();

        // Старе повідомлення в боті з кнопкою оплати не має знову відкривати лист,
        // якщо спосіб уже обрано / заказ уже у менеджера.
        if (
            paymentStatus !== "unpaid" ||
            paymentMethodAlready
        ) {
            haptic.warning();
            try {
                window?.Telegram?.WebApp?.showAlert?.(
                    t(
                        "Способ оплаты для этого заказа уже выбран. Новый заказ создавать не нужно.",
                        "Metoda płatności dla tego zamówienia jest już wybrana. Nie twórz nowego zamówienia."
                    )
                );
            } catch {
                // ignore
            }
            return;
        }

        setPaymentSheetOffsetY(0);
        setIsPaymentDragging(false);
        setActivePaymentOrder(order || null);
        setPaymentMethod("");
        setIsPaymentMethodOpen(false);
        setPaymentDetailsVisible(false);
        setCashChangeType("");
        setIsCashAmountEditing(false);
        setCashAmountDraft("");
        setIsCashbackEditing(false);
        setPaymentPromoCode("");
        setPaymentPromoHint(null);
        setPaymentPromoSubmitting(false);
        setPaymentPromoOpen(false);
        setPaymentPromoMinGateOpen(false);
        setCashbackDraft(
            Number(order?.payment?.cashbackAppliedZl || 0) > 0
                ? String(Math.floor(Number(order.payment.cashbackAppliedZl)))
                : ""
        );
        setPaymentConfig({ methods: [] });
        setIsPaymentOpen(true);

        try {
            if (!order?._id || !telegramId) return;
            setPaymentConfigLoading(true);

            const r = await fetch(`${API_URL}/orders/${order._id}/payment-config`, {
                headers: {
                    "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
                },
            });

            const data = await r.json().catch(() => ({}));

            if (!r.ok || data?.ok === false) {
                throw new Error(data?.error || "Не удалось получить способы оплаты");
            }

            setPaymentConfig(data?.paymentConfig || { methods: [] });
        } catch (e) {
            console.error("payment config load error", e);
            setPaymentConfig({ methods: [] });
        } finally {
            setPaymentConfigLoading(false);
        }
    };

    const orderNeedsArrivalConfirm = (order) =>
        String(order?.deliveryType || "")
            .trim()
            .toLowerCase() === "pickup" &&
        Boolean(order?.payment?.awaitingArrivalConfirm) &&
        !String(order?.arrivalTime || "").trim() &&
        ["checking", "awaiting"].includes(
            String(order?.payment?.status || "")
                .trim()
                .toLowerCase()
        );

    const openArrivalConfirmForOrder = (order) => {
        if (!order?._id) return;
        haptic.light();
        setArrivalConfirmOrder(order);
        const point = getOrderPickupPoint(order);
        const openState = getPointOpenStateNow(point);
        const periods = Array.isArray(openState?.periods) ? openState.periods : [];
        const fromMin = periods.length
            ? timeToMinutes(periods[0].openFrom)
            : openState?.openFrom
              ? timeToMinutes(openState.openFrom)
              : 0;
        const suggested = minutesToTimeLabel(
            Math.max(getWarsawNowMinutes() + 10, fromMin)
        );
        setArrivalConfirmTime(suggested);
        setIsArrivalConfirmOpen(true);
    };

    const paymentAutoOpenHandledRef = useRef("");
    const arrivalAutoOpenHandledRef = useRef("");

    useEffect(() => {
        const seedOrder = location.state?.seedOrder;
        if (!seedOrder?._id) return;

        setOrders((prev) => {
            const id = String(seedOrder._id);
            if (prev.some((o) => String(o?._id || "") === id)) return prev;
            return [seedOrder, ...prev];
        });
        setOrdersLoading(false);
    }, [location.state?.seedOrder]);

    useEffect(() => {
        const queryPayOrderId = String(
            new URLSearchParams(location.search).get("payOrderId") ||
                new URLSearchParams(location.search).get("orderId") ||
                ""
        ).trim();
        const queryArrivalOrderId = String(
            new URLSearchParams(location.search).get("arrivalOrderId") || ""
        ).trim();
        const orderId = String(
            location.state?.openPaymentOrderId ||
            location.state?.justCreatedOrderId ||
            queryPayOrderId ||
            ""
        ).trim();

        const seedOrder = location.state?.seedOrder;

        if (queryArrivalOrderId) {
            if (arrivalAutoOpenHandledRef.current === queryArrivalOrderId) return;
            const arrivalTarget =
                orders.find(
                    (order) => String(order?._id || "") === queryArrivalOrderId
                ) ||
                (seedOrder && String(seedOrder?._id || "") === queryArrivalOrderId
                    ? seedOrder
                    : null);
            if (!arrivalTarget) return;
            arrivalAutoOpenHandledRef.current = queryArrivalOrderId;
            if (orderNeedsArrivalConfirm(arrivalTarget)) {
                openArrivalConfirmForOrder(arrivalTarget);
            }
            navigate(location.pathname, {
                replace: true,
                state: {},
            });
            return;
        }

        if (!orderId) return;
        if (paymentAutoOpenHandledRef.current === orderId) return;

        const targetOrder =
            orders.find((order) => String(order?._id || "") === orderId) ||
            (seedOrder && String(seedOrder?._id || "") === orderId ? seedOrder : null);

        if (!targetOrder) return;

        paymentAutoOpenHandledRef.current = orderId;
        if (orderNeedsArrivalConfirm(targetOrder)) {
            openArrivalConfirmForOrder(targetOrder);
        } else {
            openPaymentRoll(targetOrder);
        }

        navigate(location.pathname, {
            replace: true,
            state: {},
        });
    }, [
        location.state?.openPaymentOrderId,
        location.state?.justCreatedOrderId,
        location.state?.seedOrder,
        location.search,
        orders,
        navigate,
        location.pathname,
    ]);

    // Якщо клієнт вийшов після оплати без часу — знову показуємо шторку.
    useEffect(() => {
        if (ordersLoading || isPaymentOpen || isArrivalConfirmOpen || isOrderThanksOpen) return;
        const stuck = (orders || []).find((o) => orderNeedsArrivalConfirm(o));
        if (!stuck?._id) return;
        const stuckId = String(stuck._id);
        if (arrivalAutoOpenHandledRef.current === stuckId) return;
        arrivalAutoOpenHandledRef.current = stuckId;
        openArrivalConfirmForOrder(stuck);
    }, [orders, ordersLoading, isPaymentOpen, isArrivalConfirmOpen, isOrderThanksOpen]);

    const openOrderThanks = (order) => {
        if (!order) return;
        setThanksOrder(order);
        setIsOrderThanksOpen(true);
    };

    const closeOrderThanks = () => {
        setIsOrderThanksOpen(false);
        setTimeout(() => setThanksOrder(null), 220);
    };

    const thanksItems = useMemo(() => {
        const raw = Array.isArray(thanksOrder?.items)
            ? thanksOrder.items
            : Array.isArray(thanksOrder?.lines)
              ? thanksOrder.lines
              : [];
        return raw.flatMap((it) => {
            const productTitle = String(
                it?.productTitle ||
                    it?.title ||
                    it?.name ||
                    it?.product?.title ||
                    it?.snapshot?.productTitle ||
                    it?.snapshot?.title ||
                    it?.productKey ||
                    "ELF DUCK"
            ).trim();
            const flavorLabel = String(
                it?.flavorLabel ||
                    it?.flavor?.label ||
                    it?.snapshot?.flavorLabel ||
                    it?.snapshot?.label ||
                    ""
            ).trim();
            const qty = Math.max(1, Number(it?.qty || it?.quantity || 1) || 1);
            const unitPrice = Number(
                it?.unitPrice || it?.price || it?.snapshot?.unitPrice || 0
            );
            const thumb =
                it?.orderImgUrl ||
                it?.cardDuckUrl ||
                it?.cardBgUrl ||
                it?.snapshot?.orderImgUrl ||
                it?.snapshot?.cardDuckUrl ||
                it?.product?.orderImgUrl ||
                "";
            const gradient = Array.isArray(it?.flavor?.gradient)
                ? it.flavor.gradient.slice(0, 2)
                : Array.isArray(it?.gradient)
                  ? it.gradient.slice(0, 2)
                  : Array.isArray(it?.snapshot?.gradient)
                    ? it.snapshot.gradient.slice(0, 2)
                    : null;
            if (Array.isArray(it?.flavors) && it.flavors.length) {
                return it.flavors.map((fl) => ({
                    key: `${productTitle}-${fl?.flavorKey || fl?.label || Math.random()}`,
                    productTitle,
                    flavorLabel: String(
                        fl?.flavorLabel || fl?.label || fl?.snapshot?.flavorLabel || ""
                    ).trim(),
                    qty: Math.max(1, Number(fl?.qty || fl?.quantity || 1) || 1),
                    unitPrice: Number(
                        fl?.unitPrice || it?.unitPrice || it?.price || 0
                    ),
                    thumb:
                        fl?.orderImgUrl ||
                        fl?.cardDuckUrl ||
                        it?.orderImgUrl ||
                        it?.cardDuckUrl ||
                        "",
                    gradient: Array.isArray(fl?.gradient)
                        ? fl.gradient.slice(0, 2)
                        : gradient,
                }));
            }
            return [
                {
                    key: `${productTitle}-${flavorLabel}-${qty}`,
                    productTitle,
                    flavorLabel,
                    qty,
                    unitPrice,
                    thumb,
                    gradient,
                },
            ];
        });
    }, [thanksOrder]);

    const closePaymentRoll = () => {
        paymentDragActiveRef.current = false;
        paymentDragOffsetRef.current = 0;
        setIsPaymentDragging(false);
        setPaymentSheetOffsetY(0);
        setIsPaymentMethodOpen(false);
        setBlikCashInfoOpen(false);
        setPaymentDetailsVisible(false);
        setCashChangeType("");
        setIsCashAmountEditing(false);
        setCashAmountDraft("");
        setPaymentPromoCode("");
        setPaymentPromoHint(null);
        setPaymentPromoSubmitting(false);
        setPaymentPromoOpen(false);
        setPaymentPromoMinGateOpen(false);
        setIsPaymentOpen(false);

        setTimeout(() => {
            setActivePaymentOrder(null);
        }, 220);
    };

    const closeArrivalConfirm = ({ warn = true } = {}) => {
        if (
            warn &&
            arrivalConfirmOrder &&
            orderNeedsArrivalConfirm(arrivalConfirmOrder)
        ) {
            showTgAlert(
                t(
                    "Пока не укажете время прибытия, заказ не уйдёт менеджеру.",
                    "Dopóki nie podasz godziny przybycia, zamówienie nie trafi do menedżera."
                )
            );
        }
        setIsArrivalConfirmOpen(false);
        setArrivalConfirmSubmitting(false);
        setTimeout(() => {
            setArrivalConfirmOrder(null);
            setArrivalConfirmTime("");
        }, 220);
    };

    const submitPickupArrivalConfirm = async () => {
        if (!arrivalConfirmOrder?._id || arrivalConfirmSubmitting) return;
        let nextTime = String(arrivalConfirmTime || "").trim();
        if (!nextTime) {
            haptic.heavy();
            showTgAlert(
                t("Укажите время прибытия", "Podaj godzinę przybycia")
            );
            return;
        }

        const minAllowed = timeToMinutes(arrivalConfirmBounds.min);
        const maxAllowed = timeToMinutes(arrivalConfirmBounds.max);
        if (timeToMinutes(nextTime) < minAllowed) {
            nextTime = arrivalConfirmBounds.suggested || arrivalConfirmBounds.min;
            setArrivalConfirmTime(nextTime);
            showTgAlert(
                t(
                    `До выбранного времени меньше 10 минут. Ближайшее: ${nextTime}`,
                    `Do wybranej godziny zostało mniej niż 10 minut. Najbliższa: ${nextTime}`
                )
            );
        }
        if (timeToMinutes(nextTime) > maxAllowed) {
            haptic.heavy();
            showTgAlert(
                t(
                    `Выберите время не позже ${arrivalConfirmBounds.max}`,
                    `Wybierz godzinę nie później niż ${arrivalConfirmBounds.max}`
                )
            );
            return;
        }

        try {
            setArrivalConfirmSubmitting(true);
            const r = await fetch(
                `${API_URL}/orders/${arrivalConfirmOrder._id}/confirm-pickup-arrival`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-telegram-init-data":
                            window?.Telegram?.WebApp?.initData || "",
                    },
                    body: JSON.stringify({ arrivalTime: nextTime }),
                }
            );
            const data = await r.json().catch(() => ({}));
            if (!r.ok || data?.ok === false) {
                if (handleOrderClosedApiResponse(data, arrivalConfirmOrder)) {
                    return;
                }
                if (data?.suggestedArrivalTime || data?.minArrivalTime) {
                    const suggested = String(
                        data.suggestedArrivalTime || data.minArrivalTime || ""
                    );
                    if (suggested) setArrivalConfirmTime(suggested);
                }
                throw new Error(
                    data?.error ||
                        t(
                            "Не удалось подтвердить время",
                            "Nie udało się potwierdzić godziny"
                        )
                );
            }
            const updatedOrder = data?.order || null;
            if (updatedOrder?._id) {
                setOrders((prev) =>
                    prev.map((x) =>
                        String(x._id) === String(updatedOrder._id)
                            ? updatedOrder
                            : x
                    )
                );
            }
            haptic.light();
            closeArrivalConfirm({ warn: false });
            openOrderThanks(updatedOrder || {
                ...arrivalConfirmOrder,
                arrivalTime: nextTime,
            });
        } catch (e) {
            console.error("confirm-pickup-arrival error", e);
            const msg = String(e?.message || "");
            if (!isOrderClosedApiError(msg)) {
                showTgAlert(
                    msg ||
                        t(
                            "Не удалось подтвердить время",
                            "Nie udało się potwierdzić godziny"
                        )
                );
            }
        } finally {
            setArrivalConfirmSubmitting(false);
        }
    };

    const handleOrderClosedApiResponse = useCallback(
        (data, orderRef) => {
            const code = String(data?.error || "");
            if (!isOrderClosedApiError(code)) return false;

            const kind = orderClosedKindFromError(code);
            const orderId = String(orderRef?._id || "").trim();

            if (Number.isFinite(Number(data?.cashbackBalance))) {
                const nextBalance = Number(data.cashbackBalance);
                setUser((prev) =>
                    prev ? { ...prev, cashbackBalance: nextBalance } : prev
                );
            }

            if (orderId) {
                setOrders((prev) =>
                    prev.map((o) =>
                        String(o._id) === orderId ? { ...o, status: kind } : o
                    )
                );
            }

            setActivePaymentOrder(null);
            closePaymentRoll();
            haptic.heavy();
            setOrderClosedDialog({
                kind,
                orderNo: String(orderRef?.orderNo || "").trim(),
            });
            return true;
        },
        [setUser]
    );

    const activatePaymentPromoCode = async () => {
        const code = String(paymentPromoCode || "")
            .trim()
            .toUpperCase();

        if (!code || paymentPromoSubmitting || isGuestBrowser || !activePaymentOrder?._id) {
            if (isGuestBrowser) {
                showTgAlert(
                    t(
                        "Промокод доступен только в Telegram-приложении",
                        "Kod promocyjny jest dostępny tylko w aplikacji Telegram"
                    )
                );
            }
            return;
        }

        if (promoCodeApplied && promoDiscountZl > 0) {
            setPaymentPromoHint({
                type: "error",
                message: t(
                    "К этому заказу уже применён промокод.",
                    "Do tego zamówienia już zastosowano kod promocyjny."
                ),
            });
            return;
        }

        if (Number(activeOrderTotal || 0) < PROMO_MIN_ORDER_TOTAL_ZL) {
            setPaymentPromoHint({
                type: "error",
                message: t(
                    `Промокод действует только для заказов от ${PROMO_MIN_ORDER_TOTAL_ZL} zł.`,
                    `Kod promocyjny działa tylko dla zamówień od ${PROMO_MIN_ORDER_TOTAL_ZL} zł.`
                ),
            });
            return;
        }

        setPaymentPromoSubmitting(true);
        setPaymentPromoHint(null);

        try {
            const telegramInitData = String(
                window?.Telegram?.WebApp?.initData || ""
            ).trim();

            const response = await fetch(
                `${API_URL}/orders/${activePaymentOrder._id}/apply-promo-code`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-telegram-init-data": telegramInitData,
                    },
                    body: JSON.stringify({ code }),
                }
            );

            const data = await response.json().catch(() => ({}));

            if (!response.ok || data?.ok === false) {
                const errorCode = String(data?.error || "");
                const message =
                    errorCode === "PROMO_ALREADY_USED"
                        ? t(
                              "Вы уже использовали этот промокод.",
                              "Ten kod promocyjny został już wykorzystany."
                          )
                        : errorCode === "PROMO_ALREADY_ON_ORDER"
                          ? t(
                                "К этому заказу уже применён промокод.",
                                "Do tego zamówienia już zastosowano kod promocyjny."
                            )
                          : errorCode === "PROMO_NOT_FOUND"
                            ? t(
                                  "Промокод недействителен.",
                                  "Kod promocyjny jest nieprawidłowy."
                              )
                            : errorCode === "PROMO_EXPIRED"
                              ? t(
                                    "Срок действия промокода истёк.",
                                    "Kod promocyjny wygasł."
                                )
                              : errorCode === "PROMO_LIMIT_REACHED"
                                ? t(
                                      "Лимит активаций промокода исчерпан.",
                                      "Limit aktywacji kodu został wyczerpany."
                                  )
                                : errorCode === "PROMO_MIN_ORDER_TOTAL"
                                  ? t(
                                        `Промокод действует только для заказов от ${PROMO_MIN_ORDER_TOTAL_ZL} zł.`,
                                        `Kod promocyjny działa tylko dla zamówień od ${PROMO_MIN_ORDER_TOTAL_ZL} zł.`
                                    )
                                  : errorCode === "ORDER_ALREADY_FULLY_COVERED"
                                  ? t(
                                        "Заказ уже полностью покрыт.",
                                        "Zamówienie jest już w pełni pokryte."
                                    )
                                  : t(
                                        "Не удалось применить промокод.",
                                        "Nie udało się zastosować kodu promocyjnego."
                                    );

                setPaymentPromoHint({ type: "error", message });
                haptic.heavy();
                return;
            }

            const updatedOrder = data?.order || null;
            const discountZl = roundMoney(
                data?.promoDiscountZl ?? updatedOrder?.payment?.promoDiscountZl ?? 0
            );

            if (updatedOrder?._id) {
                setOrders((prev) =>
                    prev.map((x) =>
                        String(x._id) === String(updatedOrder._id) ? updatedOrder : x
                    )
                );
                setActivePaymentOrder(updatedOrder);
            }

            setPaymentPromoCode("");
            setPaymentPromoOpen(false);
            setPaymentPromoHint({
                type: "success",
                message: t(
                    `Промокод применён: −${formatMoney(discountZl)} ZŁ к сумме заказа.`,
                    `Kod zastosowany: −${formatMoney(discountZl)} ZŁ od kwoty zamówienia.`
                ),
            });
            haptic.light();
        } catch (error) {
            console.error("payment promo apply error", error);
            setPaymentPromoOpen(true);
            setPaymentPromoHint({
                type: "error",
                message: t(
                    "Не удалось применить промокод.",
                    "Nie udało się zastosować kodu promocyjnego."
                ),
            });
            haptic.heavy();
        } finally {
            setPaymentPromoSubmitting(false);
        }
    };

    const togglePaymentPromoOpen = () => {
        if (promoCodeApplied && promoDiscountZl > 0) return;
        if (cashbackFullyPaid) return;
        if (promoMinOrderBlocked) {
            haptic.light();
            setPaymentPromoMinGateOpen((prev) => !prev);
            return;
        }
        haptic.light();
        setPaymentPromoOpen((prev) => {
            const next = !prev;
            if (next) {
                setTimeout(() => paymentPromoInputRef.current?.focus?.(), 40);
            }
            return next;
        });
    };

    useEffect(() => {
        activePaymentOrderRef.current = activePaymentOrder || null;
    }, [activePaymentOrder]);

    const beginPaymentDrag = (clientY) => {
        paymentDragStartYRef.current = Number(clientY || 0);
        paymentDragOffsetRef.current = 0;
        paymentDragActiveRef.current = true;
        setIsPaymentDragging(true);
    };

    const updatePaymentDrag = (clientY) => {
        if (!paymentDragActiveRef.current) return;

        const startY = Number(paymentDragStartYRef.current || 0);
        const currentY = Number(clientY || 0);
        const delta = Math.max(0, currentY - startY);

        paymentDragOffsetRef.current = delta;
        setPaymentSheetOffsetY(delta);
    };

    const endPaymentDrag = () => {
        if (!paymentDragActiveRef.current) return;

        const shouldClose = Number(paymentDragOffsetRef.current || 0) > 110;

        paymentDragActiveRef.current = false;
        paymentDragOffsetRef.current = 0;
        setIsPaymentDragging(false);

        if (shouldClose) {
            closePaymentRoll();
            return;
        }

        setPaymentSheetOffsetY(0);
    };

    useEffect(() => {
        if (!isPaymentOpen) return;

        const handlePointerMove = (e) => updatePaymentDrag(e.clientY);
        const handlePointerUp = () => endPaymentDrag();

        const handleTouchMove = (e) => {
            updatePaymentDrag(e.touches?.[0]?.clientY || 0);
        };

        const handleTouchEnd = () => endPaymentDrag();

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("touchmove", handleTouchMove, { passive: true });
        window.addEventListener("touchend", handleTouchEnd);

        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
            window.removeEventListener("touchmove", handleTouchMove);
            window.removeEventListener("touchend", handleTouchEnd);
        };
    }, [isPaymentOpen]);

    useEffect(() => {
  if (!isPaymentOpen || paymentMethod !== "crypto") return;

  let cancelled = false;

  const loadUsdtRate = async () => {
    try {
      setUsdtRateLoading(true);

      const r = await fetch(
        "https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=pln",
        { cache: "no-store" }
      );

      const data = await r.json().catch(() => ({}));
      const rate = Number(data?.tether?.pln || 0);

      if (!cancelled && Number.isFinite(rate) && rate > 0) {
        setUsdtPlnRate(rate);
      }
    } catch (e) {
      console.error("loadUsdtRate error", e);
    } finally {
      if (!cancelled) setUsdtRateLoading(false);
    }
  };

  loadUsdtRate();

  return () => {
    cancelled = true;
  };
}, [isPaymentOpen, paymentMethod]);

    const selectedPaymentMethodConfig =
        Array.isArray(paymentConfig?.methods)
            ? paymentConfig.methods.find((m) => String(m?.key || "") === String(paymentMethod || "")) || null
            : null;

    const translatePaymentMethodLabel = (value) => {
        const raw = String(value || "").trim().toLowerCase();

        if (!raw) return "";
        if (raw === "blik") return "BLIK";
        if (raw === "криптовалюта") return t("Криптовалюта", "Kryptowaluta");
        if (raw === "украинская карта") return t("Украинская карта", "Ukraińska karta");
        if (raw === "наличные при получении") return t("Наличные при получении", "Gotówka przy odbiorze");
        if (raw === "наличные") return t("Наличные", "Gotówka");

        return String(value || "").trim();
    };

    const paymentMethodLabel =
        paymentMethod === "blik"
            ? "BLIK"
            : paymentMethod === "crypto"
            ? t("Криптовалюта", "Kryptowaluta")
            : paymentMethod === "ua_card"
            ? t("Украинская карта", "Ukraińska karta")
            : paymentMethod === "cash"
            ? t("Наличные", "Gotówka")
            : t("Выберите способ оплаты", "Wybierz metodę płatności");

    const paymentBlikPreferCashBannerSrc =
        lang === "pl" ? paymentBlikPreferCashPl : paymentBlikPreferCashRu;

    const blikRequisitesEnabled = shouldShowBlikRequisites(activePaymentOrder);
    const blikBlockedExceptInpost = !blikRequisitesEnabled;
    const showPaymentRequisitesUi =
        paymentMethod !== "cash" &&
        (paymentMethod !== "blik" || blikRequisitesEnabled);

    useEffect(() => {
      if (paymentMethod === "blik" && blikBlockedExceptInpost) {
        setPaymentMethod("");
        setPaymentDetailsVisible(false);
      }
    }, [paymentMethod, blikBlockedExceptInpost]);

    const paymentThemeImmediate =
    paymentMethod === "blik"
        ? {
            accent: "221, 43, 67",
            title: t("ОПЛАТА\nBLIK", "PŁATNOŚĆ\nBLIK"),
            heroClass: "theme-blik",
            heroImage: paymentBlikIMG,
            detailsValue: selectedPaymentMethodConfig?.detailsValue || "",
            badge: selectedPaymentMethodConfig?.badge || "BLIK",
        }
        : paymentMethod === "crypto"
        ? {
            accent: "117, 201, 133",
            title: t("ОПЛАТА\nКРИПТОЙ", "PŁATNOŚĆ\nKRYPTO"),
            heroClass: "theme-crypto",
            heroImage: paymentCryptoIMG,
            detailsValue: selectedPaymentMethodConfig?.detailsValue || "",
            badge: selectedPaymentMethodConfig?.badge || "USDT TRC20",
        }
        : paymentMethod === "ua_card"
        ? {
            accent: "198, 174, 75",
            title: t("ОПЛАТА\nУКР. КАРТА", "PŁATNOŚĆ\nKARTA UA"),
            heroClass: "theme-ua-card",
            heroImage: paymentUaCardIMG,
            detailsValue: selectedPaymentMethodConfig?.detailsValue || "",
            badge: selectedPaymentMethodConfig?.badge || t("Укр. карта", "Ukraińska karta"),
        }
        : paymentMethod === "cash"
        ? {
            accent: "160, 160, 160",
            title: t("ОПЛАТА\nНАЛИЧНЫЕ", "PŁATNOŚĆ\nGOTÓWKĄ"),
            heroClass: "theme-cash",
            heroImage: paymentCashIMG,
            detailsValue: selectedPaymentMethodConfig?.detailsValue || t("Оплата на месте", "Płatność na miejscu"),
            badge: selectedPaymentMethodConfig?.badge || t("Наличные", "Gotówka"),
        }
        : {
            accent: "137, 117, 201",
            title: t("УДОБНАЯ\nОПЛАТА", "WYGODNA\nPŁATNOŚĆ"),
            subtitle: t(
                "Выберите подходящий способ оплаты",
                "Wybierz dogodny sposób płatności"
            ),
            heroClass: "theme-default",
            heroImage: duckPaymentHero,
            detailsValue: "",
            badge: "",
            composed: true,
        };

    const paymentThemeDeferred = useDeferredValue(paymentThemeImmediate);
    const paymentTheme = isAndroidPlatform()
      ? paymentThemeDeferred
      : paymentThemeImmediate;

    const paymentIcons = {
        blik: blikIcon,
        crypto: cryptoIcon,
        ua_card: uaCardIcon,
        cash: cashIcon
    };

    const openCashAmountEditor = () => {
        haptic.light();
        setIsCashAmountEditing(true);

        setTimeout(() => {
            cashAmountInputRef.current?.focus?.();
        }, 30);
    };

    const closeCashAmountEditor = () => {
        setIsCashAmountEditing(false);
    };

    const openCashbackEditor = () => {
        setCashbackDraft(
            cashbackAppliedZl > 0
                ? String(Math.floor(cashbackAppliedZl))
                : String(Math.floor(maxCashbackApplicableZl))
        );
        setIsCashbackEditing(true);
    };

    const closeCashbackEditor = () => {
        setIsCashbackEditing(false);
        setCashbackDraft("");
    };

    const fillMaxCashback = () => {
        haptic.light();
        // Total cashback that can be assigned to this order (wallet left + already applied),
        // capped by 40% of order total — never above the real available pool.
        const maxVal = Math.max(
            0,
            Math.min(maxCashbackApplicableZl, maxAvailableCashbackZl, maxCashbackByOrderLimitZl)
        );
        setCashbackDraft(String(Math.floor(maxVal)));
    };

    const saveCashbackAmount = async () => {
        if (isSavingCashback) return;

        setIsSavingCashback(true);

        try {
            const value = Math.max(
                0,
                Number(String(cashbackDraft ?? "").replace(",", "."))
            );

            if (!Number.isFinite(value)) {
                showTgAlert(t("Введите сумму", "Podaj kwotę"));
                return;
            }

            if (value === 0) {
                if (cashbackAppliedZl > 0) {
                    const cleared = await applyCashbackToOrder("custom", 0);
                    if (!cleared) return;
                }
                setIsCashbackEditing(false);
                setCashbackDraft("");
                return;
            }

            if (value > maxAvailableCashbackZl) {
                showTgAlert(t("Недостаточно кэшбека", "Za mało cashbacku"));
                return;
            }

            if (value > maxCashbackByOrderLimitZl) {
                showTgAlert(
                    t(
                        "Кешбэком можно оплатить до 40% стоимости вашего заказа",
                        "Cashbackiem można opłacić do 40% wartości Twojego zamówienia"
                    )
                );
                return;
            }

            if (value > activeOrderTotal) {
                showTgAlert(t("Сумма превышает стоимость заказа", "Kwota przekracza zamówienie"));
                return;
            }

            await applyCashbackToOrder("custom", value);

            setIsCashbackEditing(false);
            setCashbackDraft(String(Math.floor(value)));
        } catch (e) {
            console.error("saveCashbackAmount error", e);
            showTgAlert(
                e?.message ||
                t("Не удалось сохранить кэшбек", "Nie udało się zapisać cashbacku")
            );
        } finally {
            setIsSavingCashback(false);
        }
    };

    const saveCashAmount = (event) => {

        event?.preventDefault?.();

        event?.stopPropagation?.();

        const v = String(cashAmountDraft || "")

            .replace(/[^0-9]/g, "")

            .trim();

        setCashAmountDraft(v);

        cashAmountInputRef.current?.blur?.();

        setIsCashAmountEditing(false);

    };

    const getOrderStatusMeta = (order) => {
        const status = String(order?.status || "created").toLowerCase();
        const deliveryType = String(order?.deliveryType || "").toLowerCase();
        const deliveryMethod = String(order?.deliveryMethod || "").toLowerCase();

        const isCourierDelivery =
            deliveryType === "delivery" && deliveryMethod === "courier";

        if (orderNeedsArrivalConfirm(order)) {
            return {
                label: t("Укажите время", "Podaj godzinę"),
                className: "processing",
            };
        }

        if (status === "completed") {
            return {
                label: isCourierDelivery
                    ? t("Курьер прибыл", "Kurier dotarł")
                    : t("Выполнен", "Zrealizowane"),
                className: "done",
            };
        }

        if (status === "annulled") {
            return { label: t("Аннулирован", "Unieważnione"), className: "canceled" };
        }

        if (status === "canceled") {
            return { label: t("Отменён", "Anulowane"), className: "canceled" };
        }

        if (status === "processing") {
            return { label: t("В процессе", "W trakcie"), className: "processing" };
        }

        if (status === "assembled") {
            return { label: t("Собран", "Skompletowane"), className: "processing" };
        }

        if (status === "shipped") {
            return { label: t("Отправлен", "Wysłane"), className: "processing" };
        }

        return { label: t("Создан", "Utworzone"), className: "default" };
    };

    const getPaymentButtonState = (order) => {
        const status = String(order?.payment?.status || "unpaid");
        const orderStatus = String(order?.status || "").toLowerCase();
        const orderId = String(order?._id || "").trim();
        const isRepeatSubmitting =
            orderId && String(repeatOrderSubmittingId || "") === orderId;

        if (orderStatus === "canceled") {
            return {
                label: "",
                className: "pay",
                disabled: true,
                hidden: true,
                action: "none",
            };
        }

        if (orderStatus === "annulled") {
            return {
                label: "",
                className: "pay",
                disabled: true,
                hidden: true,
                action: "none",
            };
        }

        if (orderStatus === "completed") {
            return {
                label: isRepeatSubmitting
                    ? t("Заказ создается...", "Zamówienie jest tworzone...")
                    : t("Повторить заказ", "Powtórz zamówienie"),
                className: isRepeatSubmitting ? "checking" : "pay",
                disabled: isRepeatSubmitting,
                hidden: false,
                action: isRepeatSubmitting ? "none" : "repeat",
            };
        }

        // Поки час прибуття не вибрано — головна CTA саме про час, не «на проверке».
        if (orderNeedsArrivalConfirm(order)) {
            return {
                label: t("Указать время прибытия", "Podaj godzinę przybycia"),
                className: "pay",
                disabled: false,
                hidden: false,
                action: "arrival",
            };
        }

        if (status === "checking") {
            return {
                label: t("Оплата на проверке", "Płatność w weryfikacji"),
                className: "checking",
                disabled: true,
                hidden: false,
                action: "none",
            };
        }

        if (status === "paid") {
            return {
                label: t("Оплачено", "Opłacono"),
                className: "paid",
                disabled: true,
                hidden: false,
                action: "none",
            };
        }

        if (status === "awaiting") {
            return {
                label: t("Ожидаю вас", "Czekam na Ciebie"),
                className: "checking",
                disabled: true,
                hidden: false,
                action: "none",
            };
        }

        return {
            label: t("Способ оплаты", "Metoda płatności"),
            className: "pay",
            disabled: false,
            hidden: false,
            action: "pay",
        };
    };

    const applyCashbackToOrder = async (mode, customAmount = 0) => {

        let requestedCashbackAmountZl = 0;

        if (mode === "full") {
            requestedCashbackAmountZl = maxCashbackApplicableZl;
        } else if (mode === "partial") {
            requestedCashbackAmountZl = maxCashbackApplicableZl;
        } else if (mode === "custom") {
            requestedCashbackAmountZl = customAmount;
        }

        const amount = roundMoney(requestedCashbackAmountZl);

        if (!activePaymentOrder?._id) return;
        if (!telegramId) return;
        if (paymentSubmitting) return;

        try {
            setPaymentSubmitting(true);

            const r = await fetch(`${API_URL}/orders/${activePaymentOrder._id}/apply-cashback`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
                },
                body: JSON.stringify({
                    mode,
                    amountZl: amount,
                }),
            });

            const data = await r.json().catch(() => ({}));
            if (!r.ok || data?.ok === false) {
                if (
                    handleOrderClosedApiResponse(data, activePaymentOrder)
                ) {
                    return false;
                }
                throw new Error(data?.error || t("Не удалось применить кэшбек", "Nie udało się zastosować cashbacku"));
            }

            const updatedOrder = data?.order || null;

            if (updatedOrder?._id) {
                setOrders((prev) =>
                    prev.map((x) =>
                        String(x._id) === String(updatedOrder._id) ? updatedOrder : x
                    )
                );
                setActivePaymentOrder(updatedOrder);
            }

            if (Number.isFinite(Number(data?.cashbackBalance))) {
                const nextBalance = roundMoney(data.cashbackBalance);
                setUser((prev) =>
                    prev ? { ...prev, cashbackBalance: nextBalance } : prev
                );
            }
            return true;
        } catch (e) {
            console.error("applyCashbackToOrder error", e);
            const msg = String(e?.message || "");
            if (!isOrderClosedApiError(msg)) {
                alert(
                    msg ||
                        t(
                            "Не удалось применить кэшбек",
                            "Nie udało się zastosować cashbacku"
                        )
                );
            }
            return false;
        } finally {
            setPaymentSubmitting(false);
        }
    };

    const submitPaymentForCheck = async () => {
        if (!activePaymentOrder?._id) return;
        if (!paymentDetailsVisible && !shouldAllowDirectCashbackConfirm && paymentMethod !== "cash") return;
        if (paymentSubmitting) return;

        if (!cashbackFullyPaid && paymentMethod === "cash" && !cashChangeType) {
            haptic.heavy();
            showTgAlert(
                t(
                    "Обязательно укажите, нужна ли сдача или без сдачи",
                    "Koniecznie wskaż, czy potrzebna jest reszta, czy bez reszty"
                )
            );
            return;
        }

        if (
            !cashbackFullyPaid &&
            paymentMethod === "crypto" &&
            !(Number(usdtPlnRate || 0) > 0)
        ) {
            haptic.heavy();
            showTgAlert(
                t(
                    "Курс USDT ещё загружается. Подождите пару секунд и попробуйте снова.",
                    "Kurs USDT jest jeszcze ładowany. Poczekaj chwilę i spróbuj ponownie."
                )
            );
            return;
        }

        try {
            setPaymentSubmitting(true);

            const r = await fetch(`${API_URL}/orders/${activePaymentOrder._id}/payment-check`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
                },
                body: JSON.stringify({
                    paymentMethod: cashbackFullyPaid ? "cashback" : paymentMethod,
                    paymentMethodLabel: cashbackFullyPaid
                        ? t("Кэшбек", "Cashback")
                        : paymentMethodLabel,
                    cashChangeType: cashbackFullyPaid ? "" : cashChangeType,
                    cashAmount: cashbackFullyPaid ? "" : (cashAmountDraft || ""),
                    managerDisplayAmount: cashbackFullyPaid ? activeOrderTotal : managerPaymentAmount,
                    managerDisplayCurrency: cashbackFullyPaid ? "PLN" : managerPaymentCurrency,
                    managerDisplayRate:
                        paymentMethod === "crypto" && usdtPlnRate > 0
                            ? usdtPlnRate
                            : paymentMethod === "ua_card"
                            ? 13
                            : null,
                }),
            });

            const data = await r.json().catch(() => ({}));

            if (!r.ok || data?.ok === false) {
                if (
                    handleOrderClosedApiResponse(data, activePaymentOrder)
                ) {
                    return;
                }
                throw new Error(
                    data?.error || t("Не удалось отправить оплату на проверку", "Nie udało się wysłać płatności do weryfikacji")
                );
            }

            const updatedOrder = data?.order || null;

            if (updatedOrder?._id) {
                setOrders((prev) =>
                    prev.map((x) =>
                        String(x._id) === String(updatedOrder._id) ? updatedOrder : x
                    )
                );
            }

            const needsArrival =
                Boolean(data?.needsArrivalConfirm) ||
                Boolean(updatedOrder?.payment?.awaitingArrivalConfirm);

            closePaymentRoll();

            if (needsArrival && updatedOrder?._id) {
                arrivalAutoOpenHandledRef.current = String(updatedOrder._id);
                openArrivalConfirmForOrder(updatedOrder);
            } else if (updatedOrder) {
                openOrderThanks(updatedOrder);
            }
        } catch (e) {
            console.error("submitPaymentForCheck error", e);
            const msg = String(e?.message || "");
            if (!isOrderClosedApiError(msg)) {
                alert(
                    msg ||
                        t(
                            "Не удалось отправить оплату на проверку",
                            "Nie udało się wysłać płatności do weryfikacji"
                        )
                );
            }
        } finally {
            setPaymentSubmitting(false);
        }
    };

    const canCancelOrder = (order) => {
        const status = String(order?.status || "")
            .trim()
            .toLowerCase();

        const paymentStatus = String(order?.payment?.status || "")
            .trim()
            .toLowerCase();

        const deliveryType = String(
            order?.checkoutDeliveryType ||
            order?.deliveryType ||
            ""
        )
            .trim()
            .toLowerCase();

        const deliveryMethod = String(
            order?.deliveryMethod || ""
        )
            .trim()
            .toLowerCase();

        const isInpostOrder =
            deliveryType === "delivery" &&
            deliveryMethod === "inpost";

        if (
            status === "completed" ||
            status === "canceled" ||
            status === "annulled" ||
            status === "shipped"
        ) {
            return false;
        }

        if (
            isInpostOrder &&
            paymentStatus === "paid"
        ) {
            return false;
        }

        return true;
    };

    const ARRIVAL_NOTIFY_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

    const canShowArrivalNotify = (order) => {
        const status = String(order?.status || "").toLowerCase();
        const deliveryType = String(
            order?.checkoutDeliveryType || order?.deliveryType || ""
        ).toLowerCase();

        if (deliveryType !== "pickup") return false;
        if (["completed", "canceled", "annulled", "shipped"].includes(status)) {
            return false;
        }

        // Кнопка «Я на месте» — тільки після підтвердження менеджером
        // (mgr_pay_paid → status assembled).
        if (status !== "assembled") return false;

        const anchor =
            order?.stockCommittedAt || order?.createdAt || null;
        if (anchor) {
            const ageMs = Date.now() - new Date(anchor).getTime();
            if (Number.isFinite(ageMs) && ageMs > ARRIVAL_NOTIFY_MAX_AGE_MS) {
                return false;
            }
        }

        return true;
    };

    const handleCancelOrder = async (order) => {
        try {
            const orderId = String(order?._id || "").trim();

            if (!orderId) {
                alert(t("Не удалось отменить заказ", "Nie udało się anulować zamówienia"));
                return;
            }

            setCancelOrderSubmittingId(orderId);

            const r = await fetch(`${API_URL}/orders/${orderId}/cancel`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
                },
                body: JSON.stringify({}),
            });

            const data = await r.json().catch(() => ({}));
            if (!r.ok || data?.ok === false) {
                throw new Error(data?.error || t("Не удалось отменить заказ", "Nie udało się anulować zamówienia"));
            }

            const updatedOrder = data?.order || null;

            if (updatedOrder?._id) {
                setOrders((prev) =>
                    prev.map((x) =>
                        String(x?._id) === String(updatedOrder._id) ? updatedOrder : x
                    )
                );

                if (String(activePaymentOrderRef.current?._id || "") === String(updatedOrder._id)) {
                    setActivePaymentOrder(updatedOrder);
                }
            }

            if (Number.isFinite(Number(data?.cashbackBalance))) {
                const nextBalance = roundMoney(data.cashbackBalance);
                setUser((prev) =>
                    prev ? { ...prev, cashbackBalance: nextBalance } : prev
                );
            }

            haptic.heavy();
        } catch (e) {
            console.error("handleCancelOrder error", e);
            alert(e?.message || t("Не удалось отменить заказ", "Nie udało się anulować zamówienia"));
        } finally {
            setCancelOrderSubmittingId("");
        }
    };

    const handleRepeatOrder = async (order) => {
        try {
            const repeatOrderId = String(order?._id || "").trim();
            if (repeatOrderId) {
                setRepeatOrderSubmittingId(repeatOrderId);
            }
            const telegramIdForRepeat = String(user?.telegramId || debugTgid || "").trim();
            if (!telegramIdForRepeat) {
                alert(t("Не удалось определить telegramId для повторного заказа", "Nie udało się określić telegramId do ponownego zamówienia"));
                return;
            }

            const rawItems = Array.isArray(order?.items)
                ? order.items
                : Array.isArray(order?.lines)
                    ? order.lines
                    : [];

            if (!rawItems.length) {
                alert(t("В этом заказе нет товаров для повторного добавления", "W tym zamówieniu nie ma produktów do ponownego dodania"));
                return;
            }

            preloadOrderItemVisuals(rawItems);

            const normalizedItems = rawItems
                .flatMap((it) => {
                    const productKey = String(
                        it?.productKey ||
                        it?.product?.productKey ||
                        it?.snapshot?.productKey ||
                        ""
                    ).trim();

                    const baseGradient = Array.isArray(it?.gradient)
                        ? it.gradient.slice(0, 2)
                        : Array.isArray(it?.snapshot?.gradient)
                            ? it.snapshot.gradient.slice(0, 2)
                            : [];

                    // 1) если это плоский item с одним вкусом
                    const directFlavorKey = String(
                        it?.flavorKey ||
                        it?.flavor?.flavorKey ||
                        it?.snapshot?.flavorKey ||
                        ""
                    ).trim();

                    if (productKey && directFlavorKey) {
                        const flavorLabel = String(
                            it?.flavorLabel ||
                            it?.flavor?.label ||
                            it?.snapshot?.flavorLabel ||
                            it?.snapshot?.label ||
                            ""
                        ).trim();

                        const qty = Math.max(1, Number(it?.qty || it?.quantity || 1));

                        const unitPrice = Number(
                            it?.unitPrice ||
                            it?.price ||
                            it?.snapshot?.unitPrice ||
                            0
                        );

                        const gradient = Array.isArray(it?.flavor?.gradient)
                            ? it.flavor.gradient.slice(0, 2)
                            : baseGradient;

                        return [{
                            productKey,
                            flavorKey: directFlavorKey,
                            qty,
                            unitPrice,
                            flavorLabel,
                            gradient,
                        }];
                    }

                    // 2) если это item с массивом flavors
                    const flavors = Array.isArray(it?.flavors) ? it.flavors : [];
                    if (!productKey || !flavors.length) return [];

                    return flavors
                        .map((fl) => {
                            const flavorKey = String(
                                fl?.flavorKey ||
                                fl?.snapshot?.flavorKey ||
                                ""
                            ).trim();

                            if (!flavorKey) return null;

                            const qty = Math.max(1, Number(fl?.qty || fl?.quantity || 1));

                            const unitPrice = Number(
                                fl?.unitPrice ||
                                it?.unitPrice ||
                                it?.price ||
                                fl?.snapshot?.unitPrice ||
                                0
                            );

                            const flavorLabel = String(
                                fl?.flavorLabel ||
                                fl?.label ||
                                fl?.snapshot?.flavorLabel ||
                                fl?.snapshot?.label ||
                                ""
                            ).trim();

                            const gradient = Array.isArray(fl?.gradient)
                                ? fl.gradient.slice(0, 2)
                                : Array.isArray(fl?.snapshot?.gradient)
                                    ? fl.snapshot.gradient.slice(0, 2)
                                    : baseGradient;

                            return {
                                productKey,
                                flavorKey,
                                qty,
                                unitPrice,
                                flavorLabel,
                                gradient,
                            };
                        })
                        .filter(Boolean);
                })
                .filter((it) => it.productKey && it.flavorKey);

    if (!normalizedItems.length) {
        console.error("handleRepeatOrder normalize failed", rawItems);
        alert(t("Не удалось подготовить товары для повторного заказа", "Nie udało się przygotować produktów do ponownego zamówienia"));
        return;
    }

    const currentCartRes = await fetch(
        `${API_URL}/cart?telegramId=${encodeURIComponent(telegramIdForRepeat)}`,
        {
            method: "GET",
            cache: "no-store",
            headers: {
                "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
            },
        }
    );

    const currentCartData = await currentCartRes.json().catch(() => ({}));
    const currentCart = currentCartData?.cart || currentCartData || {};
    const existingItems = Array.isArray(currentCart?.items) ? currentCart.items : [];
    const hasExistingCartItems = existingItems.length > 0;

    const repeatCheckoutPickupPointId = hasExistingCartItems
        ? (currentCart?.checkoutPickupPointId ?? null)
        : (order?.pickupPointId ?? currentCart?.checkoutPickupPointId ?? null);

    const repeatCheckoutDeliveryType = hasExistingCartItems
        ? (currentCart?.checkoutDeliveryType ?? null)
        : (order?.deliveryType ?? currentCart?.checkoutDeliveryType ?? null);

    const repeatCheckoutDeliveryMethod = hasExistingCartItems
        ? (currentCart?.checkoutDeliveryMethod ?? null)
        : (order?.deliveryMethod ?? currentCart?.checkoutDeliveryMethod ?? null);

    const repeatCourierAddress = hasExistingCartItems
        ? String(currentCart?.courierAddress || "").trim()
        : String(order?.courierAddress || currentCart?.courierAddress || "").trim();

    const repeatDeliveryTimeWindow = hasExistingCartItems
        ? String(currentCart?.deliveryTimeWindow || "").trim()
        : String(order?.deliveryTimeWindow || currentCart?.deliveryTimeWindow || "").trim();

    const canLockRepeatCheckout = !(
        repeatCheckoutDeliveryType === "delivery" &&
        repeatCheckoutDeliveryMethod === "courier"
    );

    const repeatInpostData = hasExistingCartItems
        ? (currentCart?.inpostData ?? null)
        : (order?.inpostData ?? currentCart?.inpostData ?? null);

    const repeatArrivalTime = hasExistingCartItems
        ? (currentCart?.arrivalTime ?? null)
        : (order?.arrivalTime ?? currentCart?.arrivalTime ?? null);

    const keyOf = (it) =>
        `${String(it?.productKey || "").trim()}__${String(it?.flavorKey || "").trim()}`;

    const mergedMap = new Map(existingItems.map((it) => [keyOf(it), { ...it }]));

    for (const item of normalizedItems) {
        const key = keyOf(item);
        const prev = mergedMap.get(key);

        if (!prev) {
            mergedMap.set(key, item);
        } else {
            mergedMap.set(key, {
                ...prev,
                qty:
                    Math.max(1, Number(prev?.qty || 1)) +
                    Math.max(1, Number(item?.qty || 1)),
                unitPrice: Number(prev?.unitPrice || item?.unitPrice || 0),
                flavorLabel: String(prev?.flavorLabel || item?.flavorLabel || ""),
                gradient: Array.isArray(prev?.gradient) && prev.gradient.length
                    ? prev.gradient
                    : item.gradient,
            });
        }
    }

    const mergedItems = Array.from(mergedMap.values());

    const saveRes = await fetch(`${API_URL}/cart`, {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
            "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
        },
        body: JSON.stringify({
            telegramId: telegramIdForRepeat,
            items: mergedItems,
            checkoutPickupPointId: repeatCheckoutPickupPointId,
            checkoutDeliveryType: repeatCheckoutDeliveryType,
            checkoutDeliveryMethod: repeatCheckoutDeliveryMethod,
            courierAddress: repeatCourierAddress,
            inpostData: repeatInpostData,
            arrivalTime: repeatArrivalTime,
            deliveryTimeWindow: repeatDeliveryTimeWindow,
            forceCheckoutSelection: canLockRepeatCheckout,

        }),
    });

    const saveData = await saveRes.json().catch(() => ({}));
    if (!saveRes.ok || saveData?.ok === false) {
        if (String(saveData?.error || "") === "OUT_OF_STOCK") {
            throw new Error(
                t(
                    "Часть товаров из этого заказа сейчас недоступна для выбранной точки или способа получения. Очистите корзину или выберите другой способ получения и попробуйте снова.",
                    "Część produktów z tego zamówienia jest teraz niedostępna dla wybranego punktu lub sposobu odbioru. Wyczyść koszyk albo wybierz inny sposób odbioru i spróbuj ponownie."
                )
            );
        }

        throw new Error(saveData?.error || t("Не удалось повторить заказ", "Nie udało się powtórzyć zamówienia"));
    }

    haptic.heavy();
    if (
        repeatCheckoutDeliveryType === "delivery" &&
        repeatCheckoutDeliveryMethod === "courier"
    ) {
        alert(t("Товары добавлены в корзину. Для доставки курьером укажите адрес и временной промежуток в корзине.", "Produkty zostały dodane do koszyka. W przypadku dostawy kurierem podaj adres i przedział czasowy w koszyku."));
    }
    navigate("/cart");
    } catch (e) {
        console.error("handleRepeatOrder error", e);
        alert(e?.message || t("Не удалось повторить заказ", "Nie udało się powtórzyć zamówienia"));
    } finally {
        setRepeatOrderSubmittingId("");
    }
    };


    const [menuVisible, setMenuVisible] = useState(false);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isMenuClosing, setIsMenuClosing] = useState(false);

        const [languageMenuOpen, setLanguageMenuOpen] = useState(false);

    const [language, setLanguage] = useState(() => getCurrentLanguage());

    const openMenu = () => {
        if (menuVisible) return;

        setMenuVisible(true);          // 1️⃣ смонтировали (ещё закрыто)
        requestAnimationFrame(() => {
        setIsMenuOpen(true);         // 2️⃣ В СЛЕДУЮЩЕМ КАДРЕ → анимация
        });
    };

    const closeMenu = () => {
        if (isMenuClosing) return;

        setIsMenuClosing(true);
        setIsMenuOpen(false); // запускаем анимацию закрытия

        setTimeout(() => {
        setMenuVisible(false); // ⬅️ ВОТ ЭТОГО НЕ ХВАТАЛО
        setIsMenuClosing(false);
        }, 280); // = transition-duration
    };

        const selectLanguage = async (nextLanguage) => {
        haptic.light();
        setLanguageMenuOpen(false);
        await switchAppLanguage(nextLanguage);
    };

    useEffect(() => {
        if (menuVisible) {
        document.body.style.overflow = "hidden";
        } else {
        document.body.style.overflow = "";
        }
    }, [menuVisible]);

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && closeMenu();
        if (isMenuOpen) window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isMenuOpen]);

    useEffect(() => {
    requestAnimationFrame(() => {
        setMounted(true);
    });
    }, []);

    useEffect(() => {
        if (isGuestBrowser && !debugTgid) {
            setOrders(getGuestOrders());
            setOrdersLoading(false);
            return;
        }

        if (!telegramId) {
            if (!userLoading) setOrdersLoading(false);
            return;
        }

        let cancelled = false;

        const loadOrders = async ({ silent = false } = {}) => {
            try {
                if (!silent && !cancelled) setOrdersLoading(true);

                const r = await fetch(
                    `${API_URL}/orders?_ts=${Date.now()}`,
                    {
                        method: "GET",
                        cache: "no-store",
                        headers: {
                            "x-telegram-init-data": window.Telegram?.WebApp?.initData || "",
                        },
                    }
                );

                const data = await r.json().catch(() => ({}));
                if (cancelled) return;

                if (!r.ok || data?.ok === false) {
                    throw new Error(data?.error || t("Не удалось загрузить заказы", "Nie udało się załadować zamówień"));
                }

                const nextOrders = Array.isArray(data?.orders) ? data.orders : [];
                setOrders(nextOrders);

                const currentActivePaymentOrder = activePaymentOrderRef.current;

                if (currentActivePaymentOrder?._id) {
                    const freshActive = nextOrders.find(
                        (x) => String(x?._id) === String(currentActivePaymentOrder?._id)
                    );
                    if (freshActive) {
                        setActivePaymentOrder(freshActive);
                    }
                }
            } catch (e) {
                console.error("OrdersPage loadOrders error", e);
            } finally {
                if (!silent && !cancelled) setOrdersLoading(false);
            }
        };

        loadOrders();

        const intervalId = setInterval(() => {
            // Polling while payment sheet is open causes lag and stale cashback math.
            if (isPaymentOpenRef.current) return;
            loadOrders({ silent: true });
        }, 5000);

        const handleFocusRefresh = () => {
            if (isPaymentOpenRef.current) return;
            if (document.visibilityState === "visible") {
                loadOrders({ silent: true });
            }
        };

        window.addEventListener("focus", handleFocusRefresh);
        document.addEventListener("visibilitychange", handleFocusRefresh);

        return () => {
            cancelled = true;
            clearInterval(intervalId);
            window.removeEventListener("focus", handleFocusRefresh);
            document.removeEventListener("visibilitychange", handleFocusRefresh);
        };
    }, [telegramId, userLoading, isGuestBrowser, debugTgid]);

    useEffect(() => {
        try {
            localStorage.setItem(
                ARRIVAL_NOTIFY_STORAGE_KEY,
                JSON.stringify(arrivalNotifyCooldowns || {})
            );
        } catch {}
    }, [arrivalNotifyCooldowns]);

    useEffect(() => {
        const syncArrivalCooldowns = () => {
            setArrivalNotifyCooldowns(
            readArrivalCooldowns()
            );

            setNowTs(Date.now());
        };

        window.addEventListener(
            "storage",
            syncArrivalCooldowns
        );

        window.addEventListener(
            ARRIVAL_NOTIFY_SYNC_EVENT,
            syncArrivalCooldowns
        );

        window.addEventListener(
            "focus",
            syncArrivalCooldowns
        );

        document.addEventListener(
            "visibilitychange",
            syncArrivalCooldowns
        );

        return () => {
            window.removeEventListener(
            "storage",
            syncArrivalCooldowns
            );

            window.removeEventListener(
            ARRIVAL_NOTIFY_SYNC_EVENT,
            syncArrivalCooldowns
            );

            window.removeEventListener(
            "focus",
            syncArrivalCooldowns
            );

            document.removeEventListener(
            "visibilitychange",
            syncArrivalCooldowns
            );
        };
    }, []);

    useEffect(() => {
        if (isPaymentOpen) return;

        const timer = setInterval(() => {
            setArrivalNotifyCooldowns((prev) => {
                const now = Date.now();
                let changed = false;
                const next = { ...(prev || {}) };

                Object.keys(next).forEach((key) => {
                    const ts = Number(next[key] || 0);
                    if (!ts || ts <= now) {
                        delete next[key];
                        changed = true;
                    }
                });

                return changed ? next : prev;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [isPaymentOpen]);

    const getArrivalCooldownLeftMs = (orderId) => {
        const until = Number(arrivalNotifyCooldowns?.[String(orderId || "")] || 0);
        return Math.max(0, until - nowTs);
    };

    const formatArrivalCooldown = (ms) => {
        const totalSeconds = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    };

    /* ================= BANNER DOTS SECTION ================= */

    const { banners, sources: bannerSources } = useCachedHomeBanners(language);
    const { carouselSlides: giveawaySlides } = useGiveawayPublic();
    const bannerSlideCount = banners.length + giveawaySlides.length;

    const goToCatalogFromGiveaway = useCallback(() => {
      navigate(appPath("/"), {
        state: { openCatalogView: "all", scrollToCatalog: true },
      });
    }, [navigate]);

    const [activeBannerIndex, setActiveBannerIndex] = useState(0);

    const bannerScrollRef = useRef(null);

    const rafScrollRef = useRef(0);

    const handleBannerScroll = () => {
    const container = bannerScrollRef.current;
    if (!container) return;

    if (rafScrollRef.current) return;
    rafScrollRef.current = requestAnimationFrame(() => {
        rafScrollRef.current = 0;

        const firstSlide = container.querySelector(".bannerSlide");
        if (!firstSlide) return;

        const slideWidth = firstSlide.offsetWidth;
        if (!slideWidth) return;

        // Read flex gap from CSS (fallback to 0 if not set)
        const styles = window.getComputedStyle(container);
        const gap = parseFloat(styles.columnGap || styles.gap || "0") || 0;

        const step = slideWidth + gap;
        if (!step) return;

        const raw = container.scrollLeft / step;
        if (!Number.isFinite(raw)) return;

        let idx = Math.round(raw);
        // Clamp to valid range to avoid a transient "no active dot" state
        idx = Math.max(0, Math.min(bannerSlideCount - 1, idx));

        setActiveBannerIndex((prev) => (prev === idx ? prev : idx));
    });
    };

    useBannerAutoplay(bannerScrollRef, bannerSlideCount, activeBannerIndex, {
      intervalMs: 5000,
      enabled: !isPaymentOpen,
    });

    const showTgAlert = (text) => {
    try {
        const tg = window?.Telegram?.WebApp;
        if (tg?.showAlert) return tg.showAlert(String(text));
    } catch (_) {}
    alert(String(text));
    };

    const openComplaintForOrder = (order) => {
        haptic.light();
        setComplaintOrder(order || null);
        setComplaintPickupPoint(getOrderPickupPoint(order) || null);
        setComplaintOpen(true);
    };

    const closeComplaintSheet = (result) => {
        setComplaintOpen(false);
        setComplaintOrder(null);
        setComplaintPickupPoint(null);
        if (result?.submitted) {
            showTgAlert(
                t(
                    "Жалоба отправлена. Мы свяжемся с вами при необходимости.",
                    "Skarga została wysłana. Skontaktujemy się w razie potrzeby."
                )
            );
        }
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
        ].join("\n");

        showTgAlert(text);
    };



    return (

    <>
    <OrderClosedModal
      open={Boolean(orderClosedDialog)}
      kind={orderClosedDialog?.kind}
      orderNo={orderClosedDialog?.orderNo}
      onClose={() => setOrderClosedDialog(null)}
    />

    <div className={`App reveal delay-5 ${mounted ? "visible" : ""}`}>

    {cancelConfirmOrder && (

        <div

            className="paymentInputOverlay"

            onClick={() => {

                if (cancelOrderSubmittingId) return;

                setCancelConfirmOrder(null);

            }}

        >

            <div

                className="paymentInputModal"

                onClick={(e) => e.stopPropagation()}

            >

                <div className="paymentInputTitle">

                    {t("Отменить заказ?", "Anulować zamówienie?")}

                </div>

                <div

                    className="paymentInputField"

                    style={{

                        display: "flex",

                        alignItems: "center",

                        justifyContent: "center",

                        minHeight: 52,

                        textAlign: "center",

                        whiteSpace: "normal",

                        cursor: "default",

                    }}

                >

                    {t(

                        "Вы уверены, что хотите отменить заказ?",

                        "Czy na pewno chcesz anulować zamówienie?"

                    )}

                </div>

                <div className="paymentInputActions">

                    <button

                        type="button"

                        className="paymentInputBtn secondary"

                        disabled={Boolean(cancelOrderSubmittingId)}

                        onClick={() => {

                            if (cancelOrderSubmittingId) return;

                            setCancelConfirmOrder(null);

                        }}

                    >

                        {t("Нет", "Nie")}

                    </button>

                    <button

                        type="button"

                        className="paymentInputBtn primary"

                        disabled={Boolean(cancelOrderSubmittingId)}

                        onClick={async () => {

                            if (

                                !cancelConfirmOrder ||

                                cancelOrderSubmittingId

                            ) {

                                return;

                            }

                            haptic.medium();

                            const orderToCancel = cancelConfirmOrder;

                            await handleCancelOrder(orderToCancel);

                            setCancelConfirmOrder(null);

                        }}

                    >

                        {cancelOrderSubmittingId

                            ? t("Отмена...", "Anulowanie...")

                            : t("Да, отменить", "Tak, anuluj")}

                    </button>

                </div>

            </div>

        </div>

    )}

        {isArrivalConfirmOpen && arrivalConfirmOrder && (
        <>
            <div
                className="checkoutBackdrop"
                onClick={closeArrivalConfirm}
                aria-hidden="true"
            />
            <div className="checkoutSheet paymentSheet arrivalConfirmSheet">
                <div className="checkoutSheetDragZone">
                    <div className="sheetHandle" />
                </div>
                <div className="checkoutScrollArea">
                    <div className="checkoutSectionTitle-pay paymentSectionTitle">
                        <span className="checkoutSectionLine" />
                        <span className="checkoutSectionText">
                            {t("Время прибытия", "Godzina przybycia")}
                        </span>
                        <span className="checkoutSectionLine" />
                    </div>
                    <div className="checkoutContent checkoutContentStack">
                        <div className="nyCheckoutHero arrivalHeroCard">
                            <div className="nyCheckoutHeroCopy">
                                <div className="nyCheckoutHeroTitle">
                                    {t(
                                        "УКАЖИТЕ УДОБНОЕ ВРЕМЯ ПРИБЫТИЯ",
                                        "PODAJ WYGODNĄ GODZINĘ PRZYBYCIA"
                                    )}
                                </div>
                                <div className="nyCheckoutHeroSub">
                                    {t(
                                        "Выберите время, когда будете на точке, чтобы менеджер подготовил ваш заказ.",
                                        "Wybierz godzinę, kiedy będziesz na punkcie, żeby menedżer przygotował zamówienie."
                                    )}
                                </div>
                            </div>
                            <img
                                src={duckArrivalHero}
                                className="nyCheckoutHeroDuck"
                                alt=""
                            />
                        </div>

                        <div className="arrivalMinHint" role="note">
                            <span className="arrivalMinHintIcon" aria-hidden>
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                                    <circle cx="12" cy="12" r="9" stroke="#7eb6ff" strokeWidth="1.8" />
                                    <path d="M12 7.5V12l3 2" stroke="#7eb6ff" strokeWidth="1.8" strokeLinecap="round" />
                                </svg>
                            </span>
                            <p>
                                {t(
                                    "Можно выбрать любое время, но не ранее чем",
                                    "Można wybrać dowolną godzinę, ale nie wcześniej niż"
                                )}{" "}
                                <strong>
                                    {t("через 10 минут", "za 10 minut")}
                                </strong>{" "}
                                {t(
                                    "от текущего момента.",
                                    "od bieżącej chwili."
                                )}
                            </p>
                        </div>

                        {arrivalConfirmTimeOptions.length > 0 ? (
                            <ArrivalTimeWheels
                                value={arrivalConfirmTime}
                                options={arrivalConfirmTimeOptions}
                                onChange={setArrivalConfirmTime}
                                hourLabel={t("Часы", "Godziny")}
                                minuteLabel={t("Минуты", "Minuty")}
                            />
                        ) : (
                            <p className="arrivalTimeSlotEmpty">
                                {t(
                                    "Сейчас нет доступного времени до закрытия точки",
                                    "Teraz nie ma dostępnych godzin do zamknięcia punktu"
                                )}
                            </p>
                        )}

                        <div className="arrivalSelectedRow">
                            <span>
                                {t("Вы приедете в:", "Przyjedziesz o:")}
                            </span>
                            <span className="arrivalSelectedPill">
                                {arrivalConfirmTime || "--:--"}
                            </span>
                        </div>

                        <button
                            type="button"
                            className="paymentInputBtn primary arrivalConfirmSubmit nyCheckoutPrimaryBtn"
                            disabled={
                                arrivalConfirmSubmitting ||
                                !arrivalConfirmTime ||
                                !arrivalConfirmTimeOptions.length
                            }
                            onClick={() => {
                                haptic.medium();
                                submitPickupArrivalConfirm();
                            }}
                        >
                            {arrivalConfirmSubmitting
                                ? t("Отправка…", "Wysyłanie…")
                                : t("ПОДТВЕРДИТЬ ВРЕМЯ", "POTWIERDŹ GODZINĘ")}
                            <span aria-hidden> →</span>
                        </button>

                        <div className="checkoutFooter">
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
                </div>
            </div>
        </>
        )}

        {isOrderThanksOpen && thanksOrder && (
        <>
            <div
                className="checkoutBackdrop"
                onClick={() => {
                    haptic.light();
                    closeOrderThanks();
                }}
                aria-hidden="true"
            />
            <div className="checkoutSheet paymentSheet orderThanksSheet">
                <div className="checkoutSheetDragZone">
                    <div className="sheetHandle" />
                </div>
                <div className="checkoutScrollArea">
                    <div className="checkoutContent checkoutContentStack orderThanksContent">
                        <div className="orderThanksStatus">
                            <div className="orderThanksCheck" aria-hidden>
                                <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                                    <path
                                        d="M5 12.5l4.2 4.2L19 7.5"
                                        stroke="#fff"
                                        strokeWidth="2.6"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                            </div>
                            <h2 className="orderThanksTitle">
                                {t(
                                    "Спасибо! Заказ подтверждён",
                                    "Dziękujemy! Zamówienie potwierdzone"
                                )}
                            </h2>
                        </div>

                        <div className="nyCheckoutHero orderThanksHero">
                            <img
                                src={duckConfirmedHero}
                                className="orderThanksDuck"
                                alt=""
                            />
                        </div>

                        <div className="orderThanksMetaCard">
                            <div className="orderThanksMetaRow">
                                <span className="orderThanksMetaLeft">
                                    <span className="orderThanksMetaIcon" aria-hidden>▦</span>
                                    <span>
                                        {t("Номер заказа", "Numer zamówienia")}{" "}
                                        #{thanksOrder?.orderNo || "—"}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    className="orderThanksIconBtn"
                                    aria-label={t("Скопировать", "Kopiuj")}
                                    onClick={() => {
                                        const no = String(thanksOrder?.orderNo || "").trim();
                                        if (!no) return;
                                        navigator.clipboard?.writeText?.(no);
                                        haptic.light();
                                    }}
                                >
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                                        <rect x="8" y="8" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.7" />
                                        <path d="M6 16V6a2 2 0 0 1 2-2h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                                    </svg>
                                </button>
                            </div>
                            {(() => {
                                const point = getOrderPickupPoint(thanksOrder);
                                const pointTitle = String(
                                    point?.title ||
                                        thanksOrder?.pickupPointTitle ||
                                        thanksOrder?.pickupPoint?.title ||
                                        ""
                                ).trim();
                                if (!pointTitle) return null;
                                return (
                                    <div className="orderThanksMetaRow">
                                        <span className="orderThanksMetaLeft">
                                            <span className="orderThanksMetaIcon" aria-hidden>⌂</span>
                                            <span>
                                                {t("Точка самовывоза", "Punkt odbioru")}{" "}
                                                {pointTitle}
                                            </span>
                                        </span>
                                        <img
                                            src={googlePinIcon}
                                            className="orderThanksPin"
                                            alt=""
                                        />
                                    </div>
                                );
                            })()}
                            {thanksOrder?.arrivalTime ? (
                                <div className="orderThanksMetaRow">
                                    <span className="orderThanksMetaLeft">
                                        <span className="orderThanksMetaIcon" aria-hidden>◷</span>
                                        <span>
                                            {t("Время прибытия", "Godzina przybycia")}{" "}
                                            {thanksOrder.arrivalTime}
                                        </span>
                                    </span>
                                    <span className="orderThanksMetaIconSoft" aria-hidden>▦</span>
                                </div>
                            ) : null}
                        </div>

                        <div className="orderThanksItemsCard">
                            {thanksItems.map((it) => (
                                <div className="orderThanksItemRow" key={it.key}>
                                    <div className="orderThanksItemLeft">
                                        <div className="orderThanksThumb">
                                            {it.thumb ? (
                                                <img src={it.thumb} alt="" />
                                            ) : null}
                                        </div>
                                        <div className="orderThanksItemText">
                                            <div className="orderThanksItemName">
                                                {it.productTitle}
                                            </div>
                                            {it.flavorLabel ? (
                                                <div className="orderThanksItemFlavor">
                                                    <span
                                                        className="orderThanksFlavorDot"
                                                        style={
                                                            it.gradient?.length
                                                                ? {
                                                                      background: `linear-gradient(90deg, ${it.gradient[0]}, ${it.gradient[1] || it.gradient[0]})`,
                                                                  }
                                                                : undefined
                                                        }
                                                    />
                                                    {it.flavorLabel}
                                                </div>
                                            ) : null}
                                        </div>
                                    </div>
                                    <div className="orderThanksItemRight">
                                        <span className="orderThanksQty">×{it.qty}</span>
                                        <span className="orderThanksItemPrice">
                                            {formatMoney(Number(it.unitPrice || 0) * it.qty)}
                                            <img src={zlotyIcon} alt="" />
                                        </span>
                                    </div>
                                </div>
                            ))}
                            <div className="orderThanksTotalRow">
                                <span className="orderThanksTotalLeft">
                                    <span className="orderThanksMetaIcon" aria-hidden>✦</span>
                                    {t("Итого к оплате:", "Razem do zapłaty:")}
                                </span>
                                <span className="orderThanksTotalPill">
                                    {formatMoney(
                                        Math.max(
                                            0,
                                            Number(thanksOrder?.totalZl || 0) -
                                                Number(
                                                    thanksOrder?.payment
                                                        ?.promoDiscountZl || 0
                                                ) -
                                                Number(
                                                    thanksOrder?.payment
                                                        ?.cashbackAppliedZl || 0
                                                )
                                        ) || Number(thanksOrder?.totalZl || 0)
                                    )}
                                    <img src={zlotyIcon} alt="" />
                                </span>
                            </div>
                        </div>

                        <button
                            type="button"
                            className="paymentInputBtn primary nyCheckoutPrimaryBtn"
                            onClick={() => {
                                haptic.light();
                                closeOrderThanks();
                            }}
                        >
                            {t("Вернуться", "Wróć")}
                            <span aria-hidden> →</span>
                        </button>

                        <div className="checkoutFooter">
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
                </div>
            </div>
        </>
        )}

        {isPaymentOpen && activePaymentOrder && (
        <>
            <div
                className="checkoutBackdrop"
                onClick={closePaymentRoll}
                aria-hidden="true"
            />

            {blikCashInfoOpen && (
                <div
                    className="paymentInputOverlay"
                    onClick={() => setBlikCashInfoOpen(false)}
                >
                    <div
                        className="paymentInputModal paymentBlikCashInfoModal"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="paymentInputTitle">
                            {t(
                                "BLIK сейчас недоступен",
                                "BLIK jest teraz niedostępny"
                            )}
                        </div>
                        <div className="paymentBlikPreferCashBannerWrap paymentBlikPreferCashBannerWrap--inModal">
                            <img
                                src={paymentBlikPreferCashBannerSrc}
                                className="paymentBlikPreferCashBanner"
                                alt=""
                            />
                        </div>
                        <PaymentBlikPreferCashCopy
                            mapsHref={resolveZabkaMapsUrl(
                                getOrderPickupPoint(activePaymentOrder)?.key,
                                getOrderPickupPoint(activePaymentOrder)?.address
                            )}
                        />
                        <div className="paymentInputActions">
                            <button
                                type="button"
                                className="paymentInputBtn primary"
                                onClick={() => setBlikCashInfoOpen(false)}
                            >
                                {t("Понятно", "Rozumiem")}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {isCashAmountEditing && (
                <div className="paymentInputOverlay" onClick={closeCashAmountEditor}>
                    <div
                        className="paymentInputModal"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="paymentInputTitle">{t("Укажите сумму сдачи", "Podaj kwotę do wydania reszty")}</div>

                        <input
                            ref={cashAmountInputRef}
                            type="tel"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            className="paymentInputField"
                            placeholder={t("Например: 200", "Na przykład: 200")}
                            value={cashAmountDraft}
                            onChange={(e) => {
                                setCashAmountDraft(
                                    String(e.target.value || "").replace(/[^0-9]/g, "")
                                );
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") saveCashAmount(e);
                            }}
                        />

                        <div className="paymentInputActions">
                            <button
                                type="button"
                                className="paymentInputBtn secondary"
                                onClick={closeCashAmountEditor}
                            >
                                {t("Отмена", "Anuluj")}
                            </button>

                            <button
                                type="button"
                                className="paymentInputBtn primary"
                                onClick={saveCashAmount}
                            >
                                {t("Сохранить", "Zapisz")}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* {isCashbackEditing && (
            <div className="paymentInputOverlay" onClick={closeCashbackEditor}>
                <div
                className="paymentInputModal"
                onClick={(e) => e.stopPropagation()}
                >
                <div className="paymentInputTitle">
                    {t("Введите сумму кэшбека", "Podaj kwotę cashbacku")}
                </div>

                <input
                    type="tel"
                    inputMode="numeric"
                    className="paymentInputField"
                    placeholder={t("Например: 20", "Na przykład: 20")}
                    value={cashbackDraft}
                    onChange={(e) => {
                    setCashbackDraft(
                        String(e.target.value || "").replace(/[^0-9]/g, "")
                    );
                    }}
                    onKeyDown={(e) => {
                    if (e.key === "Enter") saveCashbackAmount();
                    }}
                />

                <div className="paymentInputActions">
                    <button
                    className="paymentInputBtn secondary"
                    onClick={closeCashbackEditor}
                    >
                    {t("Отмена", "Anuluj")}
                    </button>

                    <button
                    className="paymentInputBtn primary"
                    onClick={saveCashbackAmount}
                    >
                    {t("Сохранить", "Zapisz")}
                    </button>
                </div>
                </div>
            </div>
            )} */}

            {isCashbackEditing && (
                <div
                    className="paymentInputOverlay"
                    onClick={isSavingCashback ? undefined : closeCashbackEditor}
                >
                    <div
                    className="paymentInputModal"
                    onClick={(e) => e.stopPropagation()}
                    >
                    <div className="paymentInputTitle">
                        {t("Введите сумму кэшбека", "Podaj kwotę cashbacku")}
                    </div>

                    <div className="paymentCashbackInputRow">
                        <input
                            type="tel"
                            inputMode="numeric"
                            className="paymentInputField paymentCashbackAmountInput"
                            placeholder={t("Например: 20", "Na przykład: 20")}
                            value={cashbackDraft}
                            disabled={isSavingCashback}
                            onChange={(e) => {
                            setCashbackDraft(
                                String(e.target.value || "").replace(/[^0-9]/g, "")
                            );
                            }}
                            onKeyDown={(e) => {
                            if (e.key === "Enter") saveCashbackAmount();
                            }}
                        />
                        <button
                            type="button"
                            className="paymentCashbackMaxBtn"
                            onClick={fillMaxCashback}
                            disabled={isSavingCashback || maxCashbackApplicableZl <= 0}
                        >
                            Max
                        </button>
                    </div>

                    <div className="paymentCashbackHint">
                        {t(
                            "Кешбэком можно оплатить до 40% стоимости вашего заказа",
                            "Cashbackiem można opłacić do 40% wartości Twojego zamówienia"
                        )}
                    </div>

                    <div className="paymentInputActions">
                        <button
                        type="button"
                        className="paymentInputBtn secondary"
                        onClick={closeCashbackEditor}
                        disabled={isSavingCashback}
                        style={{ opacity: isSavingCashback ? 0.6 : 1 }}
                        >
                        {t("Отмена", "Anuluj")}
                        </button>

                        <button
                        type="button"
                        className="paymentInputBtn primary"
                        onClick={saveCashbackAmount}
                        disabled={isSavingCashback}
                        style={{
                            opacity: isSavingCashback ? 0.6 : 1,
                            pointerEvents: isSavingCashback ? "none" : "auto",
                        }}
                        >
                        {isSavingCashback
                            ? t("Сохранение...", "Zapisywanie...")
                            : t("Сохранить", "Zapisz")}
                        </button>
                    </div>
                    </div>
                </div>
            )}

            <div
                className={`checkoutSheet paymentSheet ${isPaymentDragging ? "dragging" : ""}`}
                style={{
                    "--accent-color": paymentTheme.accent,
                    transform: `translateY(${paymentSheetOffsetY}px)`,
                    transition: isPaymentDragging ? "none" : "transform 220ms ease",
                    willChange: isPaymentDragging ? "transform" : undefined,
                }}
            >
            <div
                className="checkoutSheetDragZone"
                onPointerDown={(e) => beginPaymentDrag(e.clientY)}
                onTouchStart={(e) => beginPaymentDrag(e.touches?.[0]?.clientY || 0)}
            >
                <div className="sheetHandle" />
            </div>


            <div className="checkoutScrollArea">

                <div className="paymentTopActions">

                    <button
                    type="button"
                    className="sheetBackButton"
                    onClick={() => {
                        haptic.light();
                        closePaymentRoll();
                    }}
                    >
                        <img src={backIcon} />
                        <span>{t("Вернуться назад", "Wróć")}</span>
                    </button>

                </div>

                <div className="checkoutSectionTitle-pay paymentSectionTitle">
                    <span className="checkoutSectionLine" />
                    <span className="checkoutSectionText">{t("Способ оплаты", "Sposób płatności")}</span>
                    <span className="checkoutSectionLine" />
                </div>

                <div className="checkoutContent">
                <div className="checkoutCard paymentCheckoutCard">
                    <div
                        className={`checkoutHero paymentCheckoutHero ${
                            paymentTheme.composed ? "paymentCheckoutHero--composed" : ""
                        } ${paymentTheme.heroClass || ""}`}
                    >
                        {paymentTheme.composed ? (
                            <>
                                <div className="paymentHeroGlow" aria-hidden />
                                <div className="paymentHeroOverlay">
                                    <div className="paymentHeroCopy">
                                        <div className="paymentHeroText">
                                            {String(paymentTheme.title || "")
                                                .split("\n")
                                                .map((line) => (
                                                    <span key={line}>
                                                        {line}
                                                        <br />
                                                    </span>
                                                ))}
                                        </div>
                                        {paymentTheme.subtitle ? (
                                            <div className="paymentHeroSub">
                                                {paymentTheme.subtitle}
                                            </div>
                                        ) : null}
                                    </div>
                                    <img
                                        src={paymentTheme.heroImage || duckPaymentHero}
                                        className={`paymentHeroDuck ${paymentTheme.heroClass || ""}`}
                                        alt=""
                                    />
                                </div>
                            </>
                        ) : (
                            <img
                                src={
                                    paymentTheme.heroImage ||
                                    activePaymentOrder?.bgUrl ||
                                    orderBG
                                }
                                className="checkoutHeroImg"
                                alt=""
                            />
                        )}
                    </div>

                    <div className="checkoutCardBody">
                    <div className="checkoutMetaRow">
                        <div className="checkoutName paymentOrderName">
                        {t("ЗАКАЗ", "ZAMÓWIENIE")} #{activePaymentOrder?.orderNo || "—"}
                        </div>

                        <div className="checkoutPriceBadge">
                        <span className="checkoutPriceValue">
                            {formatMoney(paymentModalPillAmount)}
                        </span>
                        {paymentModalPillCurrency === "zł" ? (
                        <img className="checkoutPriceCoin" src={zlotyIcon} alt="" />
                        ) : paymentModalPillCurrency === "₴" ? (
                        <img className="checkoutPriceCoin" src={uahIcon} alt="" />
                        ) : paymentModalPillCurrency === "USDT" ? (
                        <img className="checkoutPriceCoin" src={tetherIcon} alt="" />
                        ) : (
                        <span className="checkoutPriceCoin">{paymentModalPillCurrency}</span>
                        )}
                        </div>
                    </div>

                    <button
                        type="button"
                        className="checkoutSelect paymentMethodSelect"
                        onClick={() => {
                        haptic.light();
                        setIsPaymentMethodOpen((v) => !v);
                        }}
                    >
                        <span className="checkoutSelectLeft">
                        <img src={selectPaymentMethod} className="checkoutSelectIcon" alt="" />
                        <span className="checkoutSelectText">{paymentMethodLabel}</span>
                        </span>
                        <span className="checkoutSelectCaret" />
                    </button>

                    {isPaymentMethodOpen && (
                    <div className="pickupDropdown-pay paymentMethodDropdown">
                        {paymentConfigLoading ? (
                        <div className="pickupItem paymentMethodItem">
                            <span>{t("Загрузка способов оплаты...", "Ładowanie metod płatności...")}</span>
                        </div>
                        ) : Array.isArray(paymentConfig?.methods) && paymentConfig.methods.length ? (
                        paymentConfig.methods.map((method) => {
                            const methodKey = String(method?.key || "").trim();
                            const isBlikBlocked =
                              methodKey === "blik" && blikBlockedExceptInpost;
                            return (
                            <button
                            key={methodKey || method.label}
                            type="button"
                            className={`pickupItem paymentMethodItem ${
                              isBlikBlocked ? "is-disabled" : ""
                            }`}
                            onClick={() => {
                                haptic.light();
                                if (isBlikBlocked) {
                                  setIsPaymentMethodOpen(false);
                                  setBlikCashInfoOpen(true);
                                  return;
                                }
                                startTransition(() => {
                                  setPaymentMethod(methodKey);
                                  setPaymentDetailsVisible(false);

                                  if (methodKey !== "cash") {
                                    setCashChangeType("");
                                    setCashAmountDraft("");
                                  }

                                  setIsPaymentMethodOpen(false);
                                });
                            }}
                            >
                            <span>{translatePaymentMethodLabel(method.label || methodKey)}</span>
                            <span className={`pickupAction-pay ${
                              isBlikBlocked
                                ? "disabled"
                                : paymentMethod === methodKey
                                  ? "selected"
                                  : ""
                            }`}>
                                {isBlikBlocked
                                  ? t("недоступно", "niedostępne")
                                  : paymentMethod === methodKey
                                    ? t("выбран", "wybrano")
                                    : t("выбрать", "wybierz")}
                            </span>
                            </button>
                            );
                        })
                        ) : (
                        <div className="pickupItem paymentMethodItem">
                            <span>{t("Нет доступных способов оплаты", "Brak dostępnych metod płatności")}</span>
                        </div>
                        )}
                    </div>
                    )}

                    <button
                    type="button"
                    className={`checkoutActionBtn paymentPrimaryBtn ${paymentMethod ? "active" : ""}`}
                    disabled={!paymentMethod || paymentConfigLoading}
                    onClick={() => {
                        if (!paymentMethod) return;
                        haptic.light();
                        setPaymentDetailsVisible(true);
                    }}
                    >
                    {paymentMethod === "cash"
                        ? t("ВЫБРАТЬ", "WYBIERZ")
                        : t("ПОЛУЧИТЬ РЕКВИЗИТЫ", "POBIERZ DANE")}
                    </button>

                    {paymentMethod === "blik" &&
                      blikRequisitesEnabled &&
                      !shouldHideBlikTransferHint(activePaymentOrder) && (
                    <div className="paymentBlikNotice" role="note">
                        <div className="paymentBlikNoticeTitle">
                            <img
                                src={CartInfoIcon}
                                className="paymentBlikInlineIcon paymentBlikInlineIcon--warn"
                                alt=""
                            />
                            <span>
                                {t(
                                    "Важно при переводе BLIK",
                                    "Ważne przy przelewie BLIK"
                                )}
                            </span>
                        </div>
                        <div className="paymentBlikNoticeBody">
                            <div className="paymentBlikNoticeRow">
                                {t("Укажите в поле", "W polu")}{" "}
                                <span className="paymentBlikNoticeKey">Tytuł</span>
                                {": "}
                                <span className="paymentBlikNoticeValue">zwrot</span>
                            </div>
                            <div className="paymentBlikNoticeRow">
                                {t("В поле", "W polu")}{" "}
                                <span className="paymentBlikNoticeKey">Imię</span>
                                {": "}
                                <span className="paymentBlikNoticeValue">
                                    {getBlikRecipientFirstName(activePaymentOrder)}
                                </span>
                            </div>
                        </div>
                    </div>
                    )}

                    <div className="paymentPromoBlock">
                        <button
                            type="button"
                            className={`paymentCashbackField paymentPromoField ${
                                promoCodeApplied && promoDiscountZl > 0
                                    ? "is-applied"
                                    : ""
                            } ${paymentPromoOpen || paymentPromoMinGateOpen ? "is-open" : ""} ${
                                promoMinOrderBlocked && paymentPromoMinGateOpen
                                    ? "is-below-min"
                                    : ""
                            }`}
                            disabled={
                                Boolean(promoCodeApplied && promoDiscountZl > 0) ||
                                cashbackFullyPaid
                            }
                            aria-expanded={
                                promoCodeApplied && promoDiscountZl > 0
                                    ? undefined
                                    : paymentPromoOpen || paymentPromoMinGateOpen
                            }
                            onClick={togglePaymentPromoOpen}
                        >
                            <span className="checkoutSelectLeft paymentCashbackFieldLeft">
                                <img
                                    src={promoTicketIcon}
                                    className="checkoutSelectIcon paymentPerkIcon paymentPerkIconTicket"
                                    alt=""
                                />
                                <span className="checkoutSelectText">
                                    {promoCodeApplied && promoDiscountZl > 0
                                        ? t("ПРОМОКОД", "KOD PROMO")
                                        : t(
                                              "У ВАС ЕСТЬ ПРОМОКОД?",
                                              "MASZ KOD PROMOCYJNY?"
                                          )}
                                </span>
                            </span>

                            <span className="paymentCashbackValueWrap">
                                {promoCodeApplied && promoDiscountZl > 0 ? (
                                    <span className="paymentCashbackValue paymentPromoAppliedValue">
                                        {promoCodeApplied} −{formatMoney(promoDiscountZl)}
                                    </span>
                                ) : (
                                    <span
                                        className={`paymentPromoChevron ${
                                            paymentPromoOpen || paymentPromoMinGateOpen
                                                ? "is-open"
                                                : ""
                                        }`}
                                        aria-hidden
                                    />
                                )}
                            </span>
                        </button>

                        {promoMinOrderBlocked && paymentPromoMinGateOpen ? (
                            <div className="paymentPromoMinGate" role="status">
                                <p className="paymentPromoMinGateTitle">
                                    {t(
                                        `Промокод доступен от ${PROMO_MIN_ORDER_TOTAL_ZL} zł`,
                                        `Kod promocyjny od ${PROMO_MIN_ORDER_TOTAL_ZL} zł`
                                    )}
                                </p>
                                <div
                                    className="paymentPromoMinProgressTrack"
                                    aria-valuemin={0}
                                    aria-valuemax={PROMO_MIN_ORDER_TOTAL_ZL}
                                    aria-valuenow={activeOrderTotal}
                                    role="progressbar"
                                >
                                    <div
                                        className="paymentPromoMinProgressFill"
                                        style={{ width: `${promoMinProgressPct}%` }}
                                    />
                                </div>
                                <p className="paymentPromoMinGateMeta">
                                    <span>
                                        {formatMoney(activeOrderTotal)} /{" "}
                                        {PROMO_MIN_ORDER_TOTAL_ZL} zł
                                    </span>
                                    {promoRemainingForMinZl > 0 ? (
                                        <span className="paymentPromoMinGateRemain">
                                            {t(
                                                `ещё ${formatMoney(promoRemainingForMinZl)} zł до промокода`,
                                                `jeszcze ${formatMoney(promoRemainingForMinZl)} zł do kodu`
                                            )}
                                        </span>
                                    ) : null}
                                </p>
                            </div>
                        ) : null}

                        {promoCodeApplied && promoDiscountZl > 0 ? null : paymentPromoOpen ? (
                            <div className="paymentPromoExpand">
                                <div className="paymentCashbackInputRow paymentPromoInputRow">
                                    <input
                                        ref={paymentPromoInputRef}
                                        type="text"
                                        autoCapitalize="characters"
                                        autoCorrect="off"
                                        spellCheck={false}
                                        className="paymentInputField paymentPromoInput"
                                        placeholder={t(
                                            "Введите промокод",
                                            "Wpisz kod promocyjny"
                                        )}
                                        value={paymentPromoCode}
                                        disabled={
                                            paymentPromoSubmitting ||
                                            paymentSubmitting ||
                                            cashbackFullyPaid
                                        }
                                        onChange={(e) => {
                                            setPaymentPromoHint(null);
                                            setPaymentPromoCode(
                                                String(e.target.value || "")
                                                    .toUpperCase()
                                                    .replace(/\s+/g, "")
                                            );
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                activatePaymentPromoCode();
                                            }
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className="paymentCashbackMaxBtn paymentPromoApplyBtn"
                                        disabled={
                                            paymentPromoSubmitting ||
                                            paymentSubmitting ||
                                            cashbackFullyPaid ||
                                            !String(paymentPromoCode || "").trim()
                                        }
                                        onClick={() => {
                                            haptic.light();
                                            activatePaymentPromoCode();
                                        }}
                                    >
                                        {paymentPromoSubmitting
                                            ? "…"
                                            : t("ОК", "OK")}
                                    </button>
                                </div>
                                {paymentPromoHint ? (
                                    <div
                                        className={`paymentPromoHint ${
                                            paymentPromoHint.type === "success"
                                                ? "is-success"
                                                : "is-error"
                                        }`}
                                    >
                                        {paymentPromoHint.message}
                                    </div>
                                ) : (
                                    <div className="paymentCashbackHint paymentPromoHintIdle">
                                        {t(
                                            "Скидка применяется к сумме заказа",
                                            "Zniżka jest stosowana do kwoty zamówienia"
                                        )}
                                    </div>
                                )}
                            </div>
                        ) : paymentPromoHint?.type === "error" ? (
                            <div className="paymentPromoHint is-error">
                                {paymentPromoHint.message}
                            </div>
                        ) : null}
                    </div>

                    <button
                        type="button"
                        className={`paymentCashbackField ${
                            canUseCashback && !cashbackFullyPaid ? "is-tappable" : ""
                        }`}
                        disabled={cashbackFullyPaid || !canUseCashback}
                        onClick={() => {
                            if (cashbackFullyPaid || !canUseCashback) return;
                            haptic.light();
                            openCashbackEditor();
                        }}
                    >
                        <span className="checkoutSelectLeft paymentCashbackFieldLeft">
                            <img
                                src={cashbackCoinsIcon}
                                className="checkoutSelectIcon paymentPerkIcon paymentPerkIconCoins"
                                alt=""
                            />
                            <span className="checkoutSelectText">
                                {cashbackAppliedZl > 0
                                    ? t("К СПИСАНИЮ", "DO POTRĄCENIA")
                                    : t("КЭШБЕК", "CASHBACK")}
                            </span>
                        </span>

                        <span className="paymentCashbackValueWrap">
                            <span className="paymentCashbackValue">
                                {cashbackAppliedZl > 0
                                    ? `−${formatMoney(cashbackAppliedZl)}`
                                    : formatMoney(cashbackBalance)}
                            </span>
                            <img
                                className="paymentCashbackCoin"
                                src={zlotyIcon}
                                alt=""
                            />
                        </span>
                    </button>

                    <button
                    type="button"
                    className={`checkoutActionBtn paymentCashbackBtn ${canUseCashback ? "active" : ""}`}
                    disabled={cashbackFullyPaid ? true : (!canUseCashback || paymentSubmitting || isSavingCashback)}
                    onClick={async () => {

                        if (cashbackFullyPaid) return;

                        if (!canUseCashback) {

                            haptic.heavy();

                            showTgAlert(t("У вас пока нет кэшбека", "Brak cashbacku"));

                            return;

                        }

                        haptic.light();

                        if (!String(cashbackDraft || "").trim()) {
                            const maxVal = Math.floor(
                                Math.min(
                                    maxCashbackApplicableZl,
                                    maxAvailableCashbackZl,
                                    maxCashbackByOrderLimitZl
                                )
                            );
                            setCashbackDraft(String(maxVal));
                            if (maxVal > 0) {
                                await applyCashbackToOrder("custom", maxVal);
                            }
                            return;
                        }

                        await saveCashbackAmount();

                    }}
                    >
                    {cashbackFullyPaid
                        ? t("КЭШБЕК ПРИМЕНЁН", "CASHBACK ZASTOSOWANY")
                        : cashbackAppliedZl > 0
                        ? `${t("ОСТАТОК К ОПЛАТЕ", "POZOSTAŁO DO ZAPŁATY")} — ${formatMoney(cashbackRemainingToPayZl)} ZŁ`
                        : canFullyPayWithCashback
                        ? t("ОПЛАТИТЬ ЗАКАЗ КЭШБЕКОМ", "OPŁAĆ ZAMÓWIENIE CASHBACKIEM")
                        : canUseCashback
                        ? t("ИСПОЛЬЗОВАТЬ КЭШБЕК", "UŻYJ CASHBACKU")
                        : t("У ВАС ПОКА НЕТ КЭШБЕКА ДЛЯ СКИДКИ", "NIE MASZ JESZCZE CASHBACKU NA ZNIŻKĘ")}
                    </button>

                    {paymentDetailsVisible && showPaymentRequisitesUi && (
                    <>
                        <div className="paymentHintText">
                        {t("Вы можете быстро скопировать реквизиты", "Możesz szybko skopiować dane")}
                        <br />
                        {t("просто один раз нажав на них!", "po prostu klikając je raz!")}
                        </div>

                        <div className="paymentDetailsBox">
                        <div className="paymentDetailsLeft">
                            <img
                                src={paymentIcons[paymentMethod]}
                                className="paymentMethodIcon"
                                alt={paymentMethod}
                            />
                        <div
                            className="paymentDetailsValue"
                            onClick={() => {
                                if (!paymentTheme.detailsValue) return;
                                navigator.clipboard.writeText(paymentTheme.detailsValue);
                                haptic.light();

                                setCopied(true);
                                setTimeout(() => setCopied(false), 1500);
                            }}
                        >
                            {copied ? t("Скопировано ✓", "Skopiowano ✓") : paymentTheme.detailsValue}
                        </div>
                        </div>

                        <div className="paymentRightBadge">{paymentTheme.badge}</div>
                        </div>

                        <div className="paymentHintText">
                        {t("Если мы не получим оплату в течение 10 минут", "Jeśli nie otrzymamy płatności w ciągu 10 minut")}
                        <br />
                        {t("после подтверждения - заказ будет отменен!", "po potwierdzeniu — zamówienie zostanie anulowane!")}
                        </div>
                    </>
        )}

        {paymentDetailsVisible && paymentMethod === "cash" && (
            <>
                <div className="paymentDetailsBox">
                <div className="paymentDetailsLeft">
                    <img
                        src={paymentIcons.cash}
                        className="paymentMethodIcon"
                        alt="cash"
                    />
                    <div
                        className="paymentDetailsValue"
                        onClick={() => {
                            navigator.clipboard.writeText(t("Оплата на месте", "Płatność na miejscu"));
                            haptic.light();

                            setCopied(true);
                            setTimeout(() => setCopied(false), 1500);
                        }}
                    >
                        {t("Оплата на месте", "Płatność na miejscu")}
                    </div>
                </div>

                <div className="paymentRightBadge">{t("Наличные", "Gotówka")}</div>
                </div>

                <div className="paymentCashRow">
                <div className="paymentCashLabel">
                    {lang === "pl" ? (
                    <>
                        CZY POTRZEBNA <br /> JEST RESZTA?
                    </>
                    ) : (
                    t("НУЖНА СДАЧА?", "CZY POTRZEBNA JEST RESZTA?")
                    )}
                </div>
                <div className="paymentCashActions">
                    <button
                    type="button"
                    className={`paymentCashBtn ${cashChangeType === "need_change" ? "active" : ""}`}
                    onClick={() => {
                        haptic.light();
                        setCashChangeType("need_change");
                        openCashAmountEditor();
                    }}
                    >
                    {cashChangeType === "need_change" && cashAmountDraft ? `${cashAmountDraft} zł` : t("указать", "podaj")}
                    </button>

                    <span className="paymentCashOr">{t("или", "lub")}</span>

                    <button
                    type="button"
                    className={`paymentCashBtn ${cashChangeType === "no_change" ? "active" : ""}`}
                    onClick={() => {
                        haptic.light();
                        setCashChangeType("no_change");
                        setCashAmountDraft("");
                    }}
                    >
                    {t("без сдачи", "bez reszty")}
                    </button>
                </div>
                </div>
            </>
        )}

                    {/* {copied && (
                      <div className="paymentCopiedToast">
                        Скопировано ✓
                      </div>
                    )} */}

                    <button
                        type="button"
                        className={`checkoutActionBtn paymentConfirmBtn pressableScale ${((paymentDetailsVisible || shouldAllowDirectCashbackConfirm) || paymentMethod === "cash") ? "active" : ""}`.trim()}
                        disabled={((!(paymentDetailsVisible || shouldAllowDirectCashbackConfirm)) && paymentMethod !== "cash") || paymentSubmitting}
                        onClick={() => {
                            haptic.light();

                            if (!cashbackFullyPaid && paymentMethod === "cash" && !cashChangeType) {
                                haptic.heavy();
                                showTgAlert(t("Обязательно укажите, нужна ли сдача или без сдачи", "Koniecznie wskaż, czy potrzebna jest reszta, czy bez reszty"));
                                return;
                            }

                            submitPaymentForCheck();
                        }}
                    >
                        {paymentSubmitting
                        ? t("ОТПРАВКА...", "WYSYŁANIE...")
                        : cashbackFullyPaid
                        ? t("ПОДТВЕРДИТЬ ОПЛАТУ КЭШБЕКОМ", "POTWIERDŹ PŁATNOŚĆ CASHBACKIEM")
                        : paymentMethod === "cash"
                        ? t("ОПЛАЧУ НА МЕСТЕ", "ZAPŁACĘ NA MIEJSCU")
                        : t("ПОДТВЕРДИТЬ ОПЛАТУ", "POTWIERDŹ PŁATNOŚĆ")}
                    </button>
                    
                    </div>
                </div>
                </div>

            <div className="checkoutFooter">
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
            
            </div>
        </>
        )}

        {menuVisible && (
        <>
            {/* Затемнение */}
            <div
                className={`sideMenuBackdrop ${isMenuClosing ? "closing" : ""}`}
                onClick={closeMenu}
            />

            {/* Левая штора */}
            <aside
                className={`sideMenu
                ${isMenuOpen ? "open" : ""}
                ${isMenuClosing ? "closing" : ""}
                `}
            >
                <div className="sideMenuInner">

                <div className="sideMenuScroll">

                    {/* 🔝 PROFILE BUTTON */}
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
                                        <span></span>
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

                    {/* персонаж */}
                        <img
                        src={bucketDuckIMG}
                        className="sideMenuCardDuck"
                        alt=""
                        />

                    <div className="sideMenuCardContent">

                        {/* текстовая часть */}
                        <div className="sideMenuCardInfo">
                        <div className="sideMenuCardTitle">
                            {t("КОРЗИНА", "KOSZYK")}
                        </div>

                        <button className="sideMenuCardAction"
                            onClick={() => {
                            haptic.light();
                            closeMenu();
                            navigate("/cart");
                        }}
                        >
                            {t("открыть", "otwórz")}
                        </button>

                        </div>

                    </div>
                    </div>

                    <div className="sideSavedCard">
                    <span className="sideSavedCardAccent" />

                    {/* персонаж */}
                        <img
                        src={savedDuckIMG}
                        className="sideSavedCardDuck"
                        alt=""
                        />

                    <div className="sideSavedCardContent">
                        {/* текстовая часть */}
                        <div className="sideSavedCardInfo">
                        <div className="sideSavedCardTitle">
                            {t("ИЗБРАННОЕ", "ULUBIONE")}
                        </div>

                        <button className="sideSavedCardAction"                          
                          onClick={() => {
                          haptic.light();
                          closeMenu();
                          navigate("/favorites");
                        }}
                        >
                          {t("открыть", "otwórz")}
                        </button>

                        </div>

                    </div>
                    </div>

                   <div className="sideHistoryCard">
                    <span className="sideHistoryCardAccent" />

                    {/* персонаж */}
                    <img
                        src={historyDuckIMG}
                        className="sideHistoryCardDuck"
                        alt=""
                    />

                    <div className="sideHistoryCardContent">
                        {/* текстовая часть */}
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
                                <div className="sideRefferalCardTitle">
                                    {t("РЕФЕРАЛЬНАЯ", "PROGRAM")} <br /> {t("ПРОГРАММА", "POLECEŃ")}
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

                        {/* персонаж */}
                        <img
                        src={managerDuckIMG}
                        className="sideSupportCardDuck"
                        alt=""
                        />

                        <div className="sideSupportCardContent">
                        {/* текстовая часть */}
                        <div className="sideSupportCardInfo">
                            <div className="sideSupportCardTitle">
                            {t("ПОДДЕРЖКА", "WSPARCIE")}
                            </div>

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

                    <div className="Orders_Window">
                    <div className="OrdersPageContainer">
                        <div className={`headerContainer reveal delay-1 ${mounted ? "visible" : ""}`}>
                        <div className="headerLeft">
                            <img
                            className="menuIcon"
                            src={menuIcon}
                            onClick={() => {
                                haptic.heavy();
                                openMenu();
                            }}
                            />
                            <BrandLogo
                            alt="ELF DUCK"
                            onClick={() => {
                                haptic.heavy();
                                navigate("/");
                            }}
                            />
                        </div>

                        <div className="headerRight">
                            <div
                            className="bonusBlock"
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
                            <span className="bonusText">
                                {Number.isInteger(Number(user?.cashbackBalance || 0))
                                ? String(Number(user?.cashbackBalance || 0))
                                : Number(user?.cashbackBalance || 0).toFixed(1)}
                            </span>
                            <img src={zlotyIcon} className="bonusIconLeft" />
                            </div>
                            <div className="avatarHeaderContainer">
                            {user?.photoUrl && (
                                <img
                                src={user.photoUrl}
                                className={`userAvatar ${avatarLoaded ? "visible" : "hidden"}`}
                                onLoad={() => setAvatarLoaded(true)}
                                />
                            )}
                            </div>
                        </div>
                        </div>

                        <div className="scrollContent">

                        <div className={`bannerSection reveal delay-2 ${mounted ? "visible" : ""}`}>
                            <div className="bannerScroll" ref={bannerScrollRef} onScroll={handleBannerScroll}>
                            {giveawaySlides.map(({ key, preview }) => (
                              <div key={key} className="bannerSlide giveawayBannerSlide">
                                <GiveawayBannerSlide
                                  preview={preview || undefined}
                                  onGoToCatalog={goToCatalogFromGiveaway}
                                />
                              </div>
                            ))}
                            {banners.map((src, i) => (
                                <div
                                key={`${bannerSources[i] || src}-${i}`}
                                className="bannerSlide"
                                onClick={() => {
                                    haptic.heavy();

                                    if (isReferralBanner(bannerSources[i])) {
                                        navigate("/referral");
                                        return;
                                    }

                                    if (isMerryMiNewBanner(bannerSources[i]) || isMerryOnePlusOneBanner(bannerSources[i])) {
                                      navigate("/", {
                                        state: {
                                          openCatalogView: "all",
                                          catalogSearch: MERRY_MI_NEW_CATALOG_SEARCH,
                                          scrollToCatalog: true,
                                        },
                                      });
                                    }
                                }}
                                >
                                <img
                                  src={src}
                                  alt={`Banner ${i + 1}`}
                                  className="bannerImage"
                                  loading="eager"
                                  decoding="async"
                                  fetchpriority={i === 0 ? "high" : "auto"}
                                />
                                </div>
                            ))}
                            </div>

                            <div className="bannerPagination" role="tablist" aria-label="Banners">
                                {Array.from({ length: bannerSlideCount }).map((_, i) => (
                                  <button
                                    key={i}
                                    type="button"
                                    className={`dot ${i === activeBannerIndex ? "active" : ""}`}
                                    aria-label={`Banner ${i + 1}`}
                                    aria-current={i === activeBannerIndex ? "true" : undefined}
                                    onClick={() => {
                                      haptic.light();
                                      scrollBannerToIndex(bannerScrollRef.current, i);
                                    }}
                                  />
                                ))}
                            </div>
                            </div>

                            <div className={`sectionTitle reveal delay-3 ${mounted ? "visible" : ""}`}>
                                <span className="sectionLine" />
                                <span className="sectionText">{t("История покупок", "Historia zakupów")}</span>
                                <span className="sectionLine" />
                            </div>

            {/* ================= ORDERS LIST ================= */}
            <div className={`ordersList reveal delay-4 ${mounted ? "visible" : ""}`}>
              {ordersLoading && (
                <div className="loadingSpinner">
                  <div className="loadingRing" />
                </div>
              )}
              {!ordersLoading && (!orders || orders.length === 0) && (
                <div className="ordersEmptyState">
                  <div className="ordersEmptyText">
                    {t("На данный момент вы не", "Na ten moment nie")}
                    <br />
                    {t("совершали покупок", "dokonałeś żadnych zakupów")}
                  </div>

                  <img
                    src={empyHistoryDuckIMG}
                    className="ordersEmptyImage"
                    alt=""
                  />

                  <button
                    className="cartEmptyActionBtn"
                    onClick={() => {
                      haptic.light();
                      navigate("/");
                    }}
                  >
                    {t("СОВЕРШИТЬ ПОКУПКИ", "PRZEJDŹ DO ZAKUPÓW")}
                  </button>
                </div>
              )}
              
              {!ordersLoading && orders && orders.length > 0 && orders.map((o) => {
                const itemCount = Array.isArray(o.items)
                  ? o.items.reduce((sum, it) => {
                      const flavors = Array.isArray(it.flavors) ? it.flavors : [];
                      return (
                        sum +
                        flavors.reduce(
                          (s, f) => s + Math.max(1, Number(f.qty || 1)),
                          0
                        )
                      );
                    }, 0)
                  : 0;

                const itemsLabel =
                  itemCount === 1
                    ? t("1 позиция", "1 pozycja")
                    : `${itemCount} ${t("позиций", "pozycji")}`;

                const dateLabel = new Date(o.createdAt).toLocaleString(lang === "pl" ? "pl-PL" : "ru-RU", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                });

                const statusMeta = getOrderStatusMeta(o);

                const cardCashbackAppliedZl = Number(o?.payment?.cashbackAppliedZl || 0);
                const cardPromoDiscountZl = Number(o?.payment?.promoDiscountZl || 0);
                const cardRemainingPln = Number(
                  Math.max(
                    0,
                    Number(o?.totalZl || 0) - cardPromoDiscountZl - cardCashbackAppliedZl
                  )
                );
                const cardManagerDisplayAmount = Number(o?.payment?.managerDisplayAmount || 0);
                const cardManagerDisplayCurrency = String(o?.payment?.managerDisplayCurrency || "").trim();

                const cardPillAmount =
                cardCashbackAppliedZl > 0 && cardManagerDisplayAmount > 0
                    ? cardManagerDisplayAmount
                    : cardCashbackAppliedZl > 0 || cardPromoDiscountZl > 0
                    ? cardRemainingPln
                    : Number(o?.totalZl || 0);

                const cardPillCurrency =
                cardCashbackAppliedZl > 0 && cardManagerDisplayCurrency
                    ? cardManagerDisplayCurrency
                    : "PLN";

                // «Я на месте» — только после подтверждения менеджером (status assembled)
                const showNotifyBlock = canShowArrivalNotify(o);

                const arrivalCooldownLeftMs = getArrivalCooldownLeftMs(o?._id);

                const orderStatusKey = String(o?.status || "created").trim().toLowerCase();

                const cardDeliveryType = String(
                    o?.checkoutDeliveryType ||
                    o?.deliveryType ||
                    ""
                    )
                    .trim()
                    .toLowerCase();

                    const cardDeliveryMethod = String(
                    o?.deliveryMethod || ""
                    )
                    .trim()
                    .toLowerCase();

                    const cardPaymentStatus = String(
                    o?.payment?.status || "unpaid"
                    )
                    .trim()
                    .toLowerCase();

                    const isInpostOrder =
                    cardDeliveryType === "delivery" &&
                    cardDeliveryMethod === "inpost";

                    const isInpostPaymentConfirmed =
                    isInpostOrder &&
                    (
                        cardPaymentStatus === "paid" ||
                        [
                        "assembled",
                        "shipped",
                        "completed",
                        "done",
                        ].includes(orderStatusKey)
                    );

                const orderStatusView =
                    orderStatusKey === "completed"
                        ? { label: t("Выполнен", "Zrealizowane"), className: "completed" }
                        : orderStatusKey === "assembled"
                        ? { label: t("Заказ собран", "Zamówienie skompletowane"), className: "assembled" }
                        : { label: t("Создан", "Utworzone"), className: "created" };

                return (
                <React.Fragment key={o._id || o.orderNo}>
                    <div className="orderCard" style={{ "--orderCardBg": `url(${getOrderCardBg(o)})` }}>

                    {/* {getOrderCardDuck(o) && (

                        <img

                        className="orderCardDuck"

                        src={getOrderCardDuck(o)}

                        alt=""

                        aria-hidden="true"

                        />

                    )} */}

                    <div className="orderCardTop">
                      <div className="orderCardLeft">
                        <div className="orderCardId">#{o.orderNo}</div>
                        <div className="orderCardMeta">
                          {dateLabel} • {itemsLabel}
                        </div>
                      </div>

                      <div className="orderCardRight">
                        <div className={`orderCardStatus ${statusMeta.className}`}>
                          {statusMeta.label}
                        </div>
                      </div>
                    </div>

                    <div className="orderCardMiddle">
                      <div className="orderCardMiddleLeft">
                        <span className="orderCardMiddleLabel">
                          {t("Стоимость заказа:", "Koszt zamówienia:")}
                        </span>

                        <div className="orderCardCostPill">
                          <span className="orderCardCostValue">
                            {formatMoney(cardPillAmount)}
                          </span>
                        {cardPillCurrency === "PLN" ? (
                        <img
                            className="orderCardCostIcon"
                            src={zlotyIcon}
                            alt=""
                        />
                        ) : cardPillCurrency === "UAH" ? (
                        <img
                            className="orderCardCostIcon"
                            src={uahIcon}
                            alt=""
                        />
                        ) : cardPillCurrency === "USDT" ? (
                        <img
                            className="orderCardCostIcon"
                            src={tetherIcon}
                            alt=""
                        />
                        ) : (
                        <span className="orderCardPriceCurrency">
                            {cardPillCurrency}
                        </span>
                        )}
                        </div>
                      </div>

                      <div className="orderCardActions">
                        {(() => {
                            const paymentBtn = getPaymentButtonState(o);

                            return (
                                <>
                                    {!paymentBtn.hidden && (
                                        <button
                                            type="button"
                                            className={`orderCardActionBtn ${paymentBtn.className}`}
                                            disabled={paymentBtn.disabled}
                                            onClick={() => {
                                                if (paymentBtn.disabled) return;
                                                haptic.light();

                                                if (paymentBtn.action === "repeat") {
                                                    handleRepeatOrder(o);
                                                    return;
                                                }

                                                if (paymentBtn.action === "arrival") {
                                                    openArrivalConfirmForOrder(o);
                                                    return;
                                                }

                                                if (paymentBtn.action === "pay") {
                                                    openPaymentRoll(o);
                                                }
                                            }}
                                        >
                                            {paymentBtn.label}
                                        </button>
                                    )}

                                    {canCancelOrder(o) &&

                                    !isInpostPaymentConfirmed && (

                                        <button

                                        type="button"

                                        className="orderCardActionBtn cancel"

                                        disabled={

                                            String(cancelOrderSubmittingId || "") ===

                                            String(o?._id || "")

                                        }

                                        onClick={(e) => {

                                            e.preventDefault();

                                            e.stopPropagation();

                                            if (

                                            String(cancelOrderSubmittingId || "") ===

                                            String(o?._id || "")

                                            ) {

                                            return;

                                            }

                                            haptic.light();

                                            setCancelConfirmOrder(o);

                                        }}

                                        >

                                        {String(cancelOrderSubmittingId || "") ===

                                        String(o?._id || "")

                                            ? t("Отмена...", "Anulowanie...")

                                            : t(

                                                "Отменить заказ",

                                                "Anuluj zamówienie"

                                            )}

                                        </button>

                                    )}
                                </>
                            );
                        })()}
                      </div>
                    </div>

                    <div className="orderCardBottom">
                      <div className="orderCardMethod">
                        {o.methodLabel || t("—", "—")}
                      </div>

                      <button
                        type="button"
                        className="orderCardBtn"
                        onClick={() => {
                        haptic.light();
                        navigate("/cart", {
                            state: {
                            mode: "orderDetails",
                            order: o,
                            },
                        });
                        }}
                      >
                        {t("детали заказа", "szczegóły zamówienia")}
                      </button>
                    </div>

                    <div className="orderCardComplaintRow">
                      <button
                        type="button"
                        className="orderCardComplaintBtn"
                        onClick={() => openComplaintForOrder(o)}
                      >
                        {t("Оставить жалобу", "Zgłoś skargę")}
                      </button>
                    </div>
                  </div>

                    {showNotifyBlock && (
                    <div className="orderNotifyCard" style={{ "--orderCardBg": `url(${o.bgUrl || orderBG})` }}>
                        <div className="orderNotifyLeft">
                        <div className="orderNotifyTitle">#{o.orderNo}</div>
                        <div className="orderNotifySub">{t("Уведомить менеджера:", "Powiadom menedżera:")}</div>
                        </div>

                        <button
                        type="button"
                        className="orderNotifyBtn"
                        onClick={async () => {
                            try {
                            if (!telegramId || !o?._id) return;

                            if (!canShowArrivalNotify(o)) {
                                haptic.heavy();
                                alert(
                                t(
                                    "Кнопка «Я на месте» появится после подтверждения заказа менеджером",
                                    "Przycisk «Jestem na miejscu» pojawi się po potwierdzeniu zamówienia przez menedżera"
                                )
                                );
                                return;
                            }

                            const leftMs = getArrivalCooldownLeftMs(o?._id);
                            if (leftMs > 0) {
                                haptic.light();
                                alert(
                                `${t("Повторно уведомить менеджера можно через", "Menedżera będzie można powiadomić ponownie za")} ${formatArrivalCooldown(leftMs)}`
                                );
                                return;
                            }

                            haptic.light();

                            const r = await fetch(
                                `${API_URL}/orders/${o._id}/arrived-at-pickup`,
                                {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json",
                                    "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
                                },
                                body: JSON.stringify({ telegramId: String(telegramId) }),
                                }
                            );

                            const data = await r.json().catch(() => ({}));
                            if (!r.ok || data?.ok === false) {
                                throw new Error(
                                data?.error || t("Не удалось отправить уведомление", "Nie udało się wysłać powiadomienia")
                                );
                            }

                            const updatedOrder = data?.order || null;

                            if (updatedOrder?._id) {
                                setOrders((prev) =>
                                prev.map((x) =>
                                    String(x._id) === String(updatedOrder._id) ? updatedOrder : x
                                )
                                );
                            }

                            const cooldownUntil = Date.now() + ARRIVAL_NOTIFY_COOLDOWN_MS;

                                setArrivalNotifyCooldowns((prev) => {

                                const next = {

                                    ...(prev || {}),

                                    [String(o._id)]: cooldownUntil,

                                };

                                try {

                                    localStorage.setItem(

                                    ARRIVAL_NOTIFY_STORAGE_KEY,

                                    JSON.stringify(next)

                                    );

                                    window.dispatchEvent(

                                    new Event(ARRIVAL_NOTIFY_SYNC_EVENT)

                                    );

                                } catch {}

                                return next;

                            });

                            } catch (e) {
                            console.error("arrived-at-pickup error", e);
                            alert(
                                e?.message || t("Не удалось отправить уведомление менеджеру", "Nie udało się wysłać powiadomienia do menedżera")
                            );
                            }
                        }}
                        >
                        {arrivalCooldownLeftMs > 0
                            ? formatArrivalCooldown(arrivalCooldownLeftMs)
                            : t("Я НА МЕСТЕ", "JESTEM NA MIEJSCU")}
                        </button>
                    </div>
                    )}
                    </React.Fragment>
                    );
                    })}
                    </div>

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
    </div>
    </div>
    </div>

    <ComplaintSheet
      open={complaintOpen}
      onClose={closeComplaintSheet}
      order={complaintOrder}
      pickupPoint={complaintPickupPoint}
    />
    </>
    );
};

export default OrdersPage;
