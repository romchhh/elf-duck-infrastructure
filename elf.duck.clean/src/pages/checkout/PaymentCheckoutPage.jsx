import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  useDeferredValue,
  startTransition,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import { isAndroidPlatform } from "../../utils/platformPerf.js";
import "../../styles/OrdersPage.css";
import "../../styles/checkoutTimePickers.css";
import { useUser } from "../../UserContext";
import { haptic } from "../../utils/haptics";
import { showAppAlert } from "../../utils/appNotice";
import { getCurrentLanguage, t } from "../../utils/i18n";
import { API_URL } from "../../api.js";
import { appPath } from "../../utils/appMode.js";
import { orderNeedsArrivalConfirm } from "../../utils/orderArrivalConfirm.js";
import {
  formatCloseCountdown,
  getPickupPaymentCloseWindow,
  isPickupCheckoutOrder,
  resolvePickupManagerUrl,
  showPickupPaymentBlockedNotice,
  showPickupPaymentWarnNotice,
} from "../../utils/pickupPaymentCloseWindow.js";
import PaymentBlikPreferCashCopy from "../../components/PaymentBlikPreferCashCopy.jsx";
import OrderClosedModal from "../../components/OrderClosedModal.jsx";
import duckPaymentHero from "../../assets/checkout/duck-payment.webp";
import {
  isOrderClosedApiError,
  orderClosedKindFromError,
} from "../../utils/orderClosedFeedback.js";
import { resolveZabkaMapsUrl } from "../../utils/blikCheckoutHints.js";
import { orderHasNyOffer } from "../../utils/nyOffers.js";
import zlotyIcon from "../../assets/zlotyIcon.webp";
import uahIcon from "../../assets/uahIcon.webp";
import tetherIcon from "../../assets/tetherIcon.webp";
import selectPaymentMethod from "../../assets/selectPaymentMethod.webp";
import promoTicketIcon from "../../assets/promoTicketIcon.svg";
import cashbackCoinsIcon from "../../assets/cashbackCoinsIcon.svg";
import paymentBlikPreferCashPl from "../../assets/paymentBlikPreferCash-pl.webp";
import paymentBlikPreferCashRu from "../../assets/paymentBlikPreferCash-ru.webp";
import blikIcon from "../../assets/blikIcon.webp";
import cryptoIcon from "../../assets/cryptoIcon.webp";
import uaCardIcon from "../../assets/uaCardIcon.webp";
import cashIcon from "../../assets/cashIcon.webp";
import CartInfoIcon from "../../assets/CartInfoIcon.webp";
import CheckoutPageShell from "./CheckoutPageShell.jsx";
import useCheckoutOrder from "./useCheckoutOrder.js";
import {
  checkoutArrivalPath,
  checkoutThanksPath,
  checkoutNextAfterPayment,
} from "./checkoutPaths.js";

const PROMO_MIN_ORDER_TOTAL_ZL = 50;
/** Мінімальна сума замовлення для списання кэшбэку. */
const CASHBACK_MIN_ORDER_TOTAL_ZL = 40;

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

export default function PaymentCheckoutPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const {
    user,
    setUser,
    isGuestBrowser,
    telegramId: sessionTelegramId,
  } = useUser();
  const telegramId = sessionTelegramId;
  const lang = getCurrentLanguage();
  const { order, setOrder, loading, error } = useCheckoutOrder(orderId);

  const [pickupPoints, setPickupPoints] = useState([]);
  const [pickupPointsReady, setPickupPointsReady] = useState(false);
  const [closeWindowNow, setCloseWindowNow] = useState(() => Date.now());
  const closeWarnShownRef = useRef("");
  const closeBlockShownRef = useRef("");
  const [orderClosedDialog, setOrderClosedDialog] = useState(null);

  const activePaymentOrder = order;
  const setActivePaymentOrder = setOrder;

  const goOrders = () => navigate(appPath("/orders"), { replace: true });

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
        console.error("PaymentCheckoutPage pickup points load error", e);
        if (alive) setPickupPoints([]);
      } finally {
        if (alive) setPickupPointsReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setCloseWindowNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const getOrderPickupPoint = (o = {}) => {
    const id = String(o?.pickupPointId || o?.pickupPoint?._id || "").trim();
    if (!id) return null;
    return pickupPoints.find((p) => String(p?._id || "") === id) || null;
  };

  const paymentClosePoint = getOrderPickupPoint(activePaymentOrder || {});
  const paymentCloseWindow = getPickupPaymentCloseWindow(
    paymentClosePoint,
    new Date(closeWindowNow)
  );
  const pickupPaymentBlocked =
    isPickupCheckoutOrder(activePaymentOrder) &&
    pickupPointsReady &&
    (paymentCloseWindow.mode === "block" || paymentCloseWindow.mode === "closed");
  const pickupPaymentWarn =
    isPickupCheckoutOrder(activePaymentOrder) &&
    pickupPointsReady &&
    paymentCloseWindow.mode === "warn";

  useEffect(() => {
    const orderId = String(activePaymentOrder?._id || "").trim();
    if (!orderId || !pickupPointsReady) return;
    if (!isPickupCheckoutOrder(activePaymentOrder)) return;

    if (pickupPaymentBlocked) {
      if (closeBlockShownRef.current === orderId) return;
      closeBlockShownRef.current = orderId;
      haptic.heavy();
      showPickupPaymentBlockedNotice({
        point: paymentClosePoint,
        order: activePaymentOrder,
        t,
      });
      return;
    }

    if (pickupPaymentWarn) {
      if (closeWarnShownRef.current === orderId) return;
      closeWarnShownRef.current = orderId;
      haptic.warning();
      showPickupPaymentWarnNotice({
        point: paymentClosePoint,
        t,
        secondsUntilClose: paymentCloseWindow.secondsUntilClose,
      });
    }
  }, [
    activePaymentOrder,
    pickupPointsReady,
    pickupPaymentBlocked,
    pickupPaymentWarn,
    paymentClosePoint,
    paymentCloseWindow.secondsUntilClose,
  ]);

  const getOrderVisualBlob = (o = {}) => {
    const point = getOrderPickupPoint(o);
    return normalizePickupVisualKey(
      [
        point?.key,
        point?.title,
        point?.address,
        o?.pickupPointKey,
        o?.pickupPointTitle,
        o?.pickupPointAddress,
        o?.pickupPoint?.key,
        o?.pickupPoint?.title,
        o?.pickupPoint?.address,
        o?.methodLabel,
      ]
        .filter(Boolean)
        .join(" | ")
    );
  };

  const isWolaOrderPoint = (o = {}) => {
    const point = getOrderPickupPoint(o);
    const key = String(point?.key || o?.pickupPointKey || o?.pickupPoint?.key || "")
      .trim()
      .toLowerCase();
    if (key.includes("wola")) return true;
    return getOrderVisualBlob(o).includes("wola");
  };

  const isMokotowOrderPoint = (o = {}) => {
    const point = getOrderPickupPoint(o);
    const key = String(point?.key || o?.pickupPointKey || o?.pickupPoint?.key || "")
      .trim()
      .toLowerCase();
    if (key.includes("mokot")) return true;
    return getOrderVisualBlob(o).includes("mokot");
  };

  const shouldShowBlikRequisites = (o = {}) => {
    const deliveryType = String(o?.checkoutDeliveryType || o?.deliveryType || "")
      .trim()
      .toLowerCase();
    const deliveryMethod = String(o?.deliveryMethod || "").trim().toLowerCase();
    if (deliveryType === "delivery" && deliveryMethod === "inpost") return true;
    const point = getOrderPickupPoint(o);
    const key = String(point?.key || o?.pickupPointKey || o?.pickupPoint?.key || "")
      .trim()
      .toLowerCase();
    if (key === "delivery-2" || key.includes("inpost")) return true;
    if (getOrderVisualBlob(o).includes("inpost")) return true;
    return false;
  };

  const shouldHideBlikTransferHint = (o = {}) => {
    if (!shouldShowBlikRequisites(o)) return true;
    if (isWolaOrderPoint(o)) return true;
    const deliveryType = String(o?.deliveryType || "").trim().toLowerCase();
    const deliveryMethod = String(o?.deliveryMethod || "").trim().toLowerCase();
    if (
      deliveryType === "delivery" ||
      deliveryMethod === "courier" ||
      deliveryMethod === "inpost"
    ) {
      return true;
    }
    return false;
  };

  const getBlikRecipientFirstName = (o = {}) => {
    if (isMokotowOrderPoint(o)) return "Vitalii";
    return "Dmytro";
  };

  const [paymentMethod, setPaymentMethod] = useState("");
  const [isPaymentMethodOpen, setIsPaymentMethodOpen] = useState(false);
  const [blikCashInfoOpen, setBlikCashInfoOpen] = useState(false);
  const [paymentDetailsVisible, setPaymentDetailsVisible] = useState(false);
  const [cashChangeType, setCashChangeType] = useState("");
  const [copied, setCopied] = useState(false);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState({ methods: [] });
  const [paymentConfigLoading, setPaymentConfigLoading] = useState(false);
  const [usdtPlnRate, setUsdtPlnRate] = useState(0);
  const [usdtRateLoading, setUsdtRateLoading] = useState(false);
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
  const paymentInitDoneRef = useRef("");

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
  const maxAvailableCashbackZl = roundMoney(cashbackBalance + cashbackAppliedZl);
  const CASHBACK_ORDER_SHARE_LIMIT = 0.4;
  const maxCashbackByOrderLimitZl = roundMoney(activeOrderTotal * CASHBACK_ORDER_SHARE_LIMIT);
  const maxCashbackApplicableZl = roundMoney(
    Math.min(maxAvailableCashbackZl, maxCashbackByOrderLimitZl, payableAfterPromoZl)
  );
  const cashbackFullyPaid =
    Boolean(activePaymentOrder?.payment?.cashbackFullyPaid) ||
    (activeOrderTotal > 0 &&
      cashbackRemainingToPayZl <= 0 &&
      (cashbackAppliedZl > 0 || promoDiscountZl > 0));

  const nyOfferLock = orderHasNyOffer(activePaymentOrder);
  const promoMeetsMinOrderTotal = activeOrderTotal >= PROMO_MIN_ORDER_TOTAL_ZL;
  const promoMinOrderBlocked =
    !nyOfferLock &&
    !promoCodeApplied &&
    !cashbackFullyPaid &&
    activeOrderTotal > 0 &&
    !promoMeetsMinOrderTotal;
  const promoMinProgressPct = promoMeetsMinOrderTotal
    ? 100
    : Math.min(
        100,
        Math.max(0, Math.round((activeOrderTotal / PROMO_MIN_ORDER_TOTAL_ZL) * 100))
      );
  const promoRemainingForMinZl = roundMoney(
    Math.max(0, PROMO_MIN_ORDER_TOTAL_ZL - activeOrderTotal)
  );

  const cashbackMeetsMinOrderTotal =
    activeOrderTotal >= CASHBACK_MIN_ORDER_TOTAL_ZL;
  const promoBlocksCashback = Boolean(promoCodeApplied && promoDiscountZl > 0);
  const canUseCashback =
    !nyOfferLock &&
    maxAvailableCashbackZl > 0 &&
    payableAfterPromoZl > 0 &&
    !cashbackFullyPaid &&
    cashbackMeetsMinOrderTotal &&
    !promoBlocksCashback;
  /* Keep button clickable when blocked only by min total / promo — show alert */
  const cashbackBtnInteractive =
    !cashbackFullyPaid &&
    !nyOfferLock &&
    maxAvailableCashbackZl > 0 &&
    (!cashbackMeetsMinOrderTotal || promoBlocksCashback || canUseCashback);
  const canFullyPayWithCashback =
    maxCashbackApplicableZl >= payableAfterPromoZl &&
    payableAfterPromoZl > 0 &&
    !cashbackFullyPaid;
  const shouldAllowDirectCashbackConfirm = cashbackFullyPaid;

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
      t(
        "2. Кэшбек начисляется на ваш баланс после покупки",
        "2. Cashback jest naliczany na saldo po zakupie"
      ),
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

  // Redirect if payment already chosen / needs arrival / done
  useEffect(() => {
    if (!activePaymentOrder?._id) return;
    const paymentStatus = String(activePaymentOrder?.payment?.status || "unpaid")
      .trim()
      .toLowerCase();
    const paymentMethodAlready = String(activePaymentOrder?.payment?.method || "").trim();
    if (orderNeedsArrivalConfirm(activePaymentOrder)) {
      navigate(checkoutArrivalPath(activePaymentOrder._id), {
        replace: true,
        state: { seedOrder: activePaymentOrder },
      });
      return;
    }
    if (paymentStatus === "checking" || paymentStatus === "awaiting" || paymentStatus === "paid") {
      navigate(checkoutThanksPath(activePaymentOrder._id), {
        replace: true,
        state: { seedOrder: activePaymentOrder },
      });
      return;
    }
    if (paymentStatus !== "unpaid" || paymentMethodAlready) {
      haptic.warning();
      showAppAlert(
        t(
          "Способ оплаты для этого заказа уже выбран. Новый заказ создавать не нужно.",
          "Metoda płatności dla tego zamówienia jest już wybrana. Nie twórz nowego zamówienia."
        )
      );
      navigate(appPath("/orders"), { replace: true });
    }
  }, [activePaymentOrder, navigate]);

  // Load payment config once per order
  useEffect(() => {
    const id = String(activePaymentOrder?._id || "").trim();
    if (!id || paymentInitDoneRef.current === id) return;
    paymentInitDoneRef.current = id;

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
      Number(activePaymentOrder?.payment?.cashbackAppliedZl || 0) > 0
        ? String(Math.floor(Number(activePaymentOrder.payment.cashbackAppliedZl)))
        : ""
    );
    setPaymentConfig({ methods: [] });

    (async () => {
      try {
        setPaymentConfigLoading(true);
        const r = await fetch(`${API_URL}/orders/${id}/payment-config`, {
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
    })();
  }, [activePaymentOrder?._id]);

  useEffect(() => {
    if (paymentMethod !== "crypto") return;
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
  }, [paymentMethod]);

  const selectedPaymentMethodConfig = Array.isArray(paymentConfig?.methods)
    ? paymentConfig.methods.find(
        (m) => String(m?.key || "") === String(paymentMethod || "")
      ) || null
    : null;

  const translatePaymentMethodLabel = (value) => {
    const raw = String(value || "").trim().toLowerCase();
    if (!raw) return "";
    if (raw === "blik") return "BLIK";
    if (raw === "криптовалюта") return t("Криптовалюта", "Kryptowaluta");
    if (raw === "украинская карта") return t("Украинская карта", "Ukraińska karta");
    if (raw === "наличные при получении")
      return t("Наличные при получении", "Gotówka przy odbiorze");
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
          subtitle: t(
            "Оплатите заказ через BLIK по реквизитам ниже",
            "Opłać zamówienie przez BLIK według danych poniżej"
          ),
          heroClass: "theme-blik",
          heroImage: duckPaymentHero,
          detailsValue: selectedPaymentMethodConfig?.detailsValue || "",
          badge: selectedPaymentMethodConfig?.badge || "BLIK",
          composed: true,
        }
      : paymentMethod === "crypto"
        ? {
            accent: "117, 201, 133",
            title: t("ОПЛАТА\nКРИПТОЙ", "PŁATNOŚĆ\nKRYPTO"),
            subtitle: t(
              "Переведите USDT TRC20 по указанному адресу",
              "Prześlij USDT TRC20 na podany adres"
            ),
            heroClass: "theme-crypto",
            heroImage: duckPaymentHero,
            detailsValue: selectedPaymentMethodConfig?.detailsValue || "",
            badge: selectedPaymentMethodConfig?.badge || "USDT TRC20",
            composed: true,
          }
        : paymentMethod === "ua_card"
          ? {
              accent: "198, 174, 75",
              title: t("ОПЛАТА\nУКР. КАРТА", "PŁATNOŚĆ\nKARTA UA"),
              subtitle: t(
                "Оплатите перевод на украинскую карту",
                "Opłać przelewem na ukraińską kartę"
              ),
              heroClass: "theme-ua-card",
              heroImage: duckPaymentHero,
              detailsValue: selectedPaymentMethodConfig?.detailsValue || "",
              badge:
                selectedPaymentMethodConfig?.badge ||
                t("Укр. карта", "Ukraińska karta"),
              composed: true,
            }
          : paymentMethod === "cash"
            ? {
                accent: "74, 168, 224",
                title: t("ОПЛАТА\nНАЛИЧНЫЕ", "PŁATNOŚĆ\nGOTÓWKĄ"),
                subtitle: t(
                  "Оплатите заказ наличными при получении",
                  "Zapłać gotówką przy odbiorze"
                ),
                heroClass: "theme-cash",
                heroImage: duckPaymentHero,
                detailsValue:
                  selectedPaymentMethodConfig?.detailsValue ||
                  t("Оплата на месте", "Płatność na miejscu"),
                badge:
                  selectedPaymentMethodConfig?.badge ||
                  t("Наличные", "Gotówka"),
                composed: true,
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
    cash: cashIcon,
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
    const maxVal = Math.max(
      0,
      Math.min(maxCashbackApplicableZl, maxAvailableCashbackZl, maxCashbackByOrderLimitZl)
    );
    setCashbackDraft(String(Math.floor(maxVal)));
  };

  const handleOrderClosedApiResponse = useCallback(
    (data, orderRef) => {
      const code = String(data?.error || "");
      if (!isOrderClosedApiError(code)) return false;
      const kind = orderClosedKindFromError(code);
      if (Number.isFinite(Number(data?.cashbackBalance))) {
        const nextBalance = Number(data.cashbackBalance);
        setUser((prev) =>
          prev ? { ...prev, cashbackBalance: nextBalance } : prev
        );
      }
      setActivePaymentOrder(null);
      haptic.heavy();
      setOrderClosedDialog({
        kind,
        orderNo: String(orderRef?.orderNo || "").trim(),
      });
      return true;
    },
    [setUser, setActivePaymentOrder]
  );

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
    if (orderHasNyOffer(activePaymentOrder)) {
      showTgAlert(
        t(
          "Для новогодней акции кэшбэк недоступен",
          "Przy akcji noworocznej cashback jest niedostępny"
        )
      );
      return false;
    }
    if (amount > 0 && promoCodeApplied && promoDiscountZl > 0) {
      showTgAlert(
        t(
          "Кэшбэк и промокод нельзя использовать одновременно",
          "Cashbacku i kodu promocyjnego nie można używać jednocześnie"
        )
      );
      return false;
    }
    try {
      setPaymentSubmitting(true);
      const r = await fetch(
        `${API_URL}/orders/${activePaymentOrder._id}/apply-cashback`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
          },
          body: JSON.stringify({ mode, amountZl: amount }),
        }
      );
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data?.ok === false) {
        if (handleOrderClosedApiResponse(data, activePaymentOrder)) {
          return false;
        }
        const errorCode = String(data?.error || "");
        throw new Error(
          errorCode === "CASHBACK_PROMO_MUTEX"
            ? t(
                "Кэшбэк и промокод нельзя использовать одновременно",
                "Cashbacku i kodu promocyjnego nie można używać jednocześnie"
              )
            : data?.message ||
                data?.error ||
                t("Не удалось применить кэшбек", "Nie udało się zastosować cashbacku")
        );
      }
      const updatedOrder = data?.order || null;
      if (updatedOrder?._id) {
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
        showTgAlert(
          t("Сумма превышает стоимость заказа", "Kwota przekracza zamówienie")
        );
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

  const activatePaymentPromoCode = async () => {
    const code = String(paymentPromoCode || "").trim().toUpperCase();
    if (orderHasNyOffer(activePaymentOrder)) {
      showTgAlert(
        t(
          "Для новогодней акции промокод недоступен",
          "Przy akcji noworocznej kod promocyjny jest niedostępny"
        )
      );
      return;
    }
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
    if (cashbackAppliedZl > 0) {
      setPaymentPromoHint({
        type: "error",
        message: t(
          "Кэшбэк и промокод нельзя использовать одновременно",
          "Cashbacku i kodu promocyjnego nie można używać jednocześnie"
        ),
      });
      showTgAlert(
        t(
          "Кэшбэк и промокод нельзя использовать одновременно",
          "Cashbacku i kodu promocyjnego nie można używać jednocześnie"
        )
      );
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
                ? t("Промокод недействителен.", "Kod promocyjny jest nieprawidłowy.")
                : errorCode === "PROMO_EXPIRED"
                  ? t("Срок действия промокода истёк.", "Kod promocyjny wygasł.")
                  : errorCode === "PROMO_LIMIT_REACHED"
                    ? t(
                        "Лимит активаций промокода исчерпан.",
                        "Limit aktywacji kodu został wyczerpany."
                      )
                    : errorCode === "NY_OFFER_NO_PROMO"
                      ? t(
                          "Для новогодней акции промокод недоступен.",
                          "Przy akcji noworocznej kod promocyjny jest niedostępny."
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
    } catch (err) {
      console.error("payment promo apply error", err);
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
    if (cashbackAppliedZl > 0) {
      haptic.heavy();
      showTgAlert(
        t(
          "Кэшбэк и промокод нельзя использовать одновременно",
          "Cashbacku i kodu promocyjnego nie można używać jednocześnie"
        )
      );
      return;
    }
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

  const submitPaymentForCheck = async () => {
    if (!activePaymentOrder?._id) return;
    const payPoint = getOrderPickupPoint(activePaymentOrder);
    const closeWindow = getPickupPaymentCloseWindow(
      payPoint,
      new Date(closeWindowNow)
    );
    if (
      isPickupCheckoutOrder(activePaymentOrder) &&
      (closeWindow.mode === "block" || closeWindow.mode === "closed")
    ) {
      haptic.heavy();
      showPickupPaymentBlockedNotice({
        point: payPoint,
        order: activePaymentOrder,
        t,
      });
      return;
    }
    if (
      !paymentDetailsVisible &&
      !shouldAllowDirectCashbackConfirm &&
      paymentMethod !== "cash"
    )
      return;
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
      const r = await fetch(
        `${API_URL}/orders/${activePaymentOrder._id}/payment-check`,
        {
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
            cashAmount: cashbackFullyPaid ? "" : cashAmountDraft || "",
            managerDisplayAmount: cashbackFullyPaid
              ? activeOrderTotal
              : managerPaymentAmount,
            managerDisplayCurrency: cashbackFullyPaid
              ? "PLN"
              : managerPaymentCurrency,
            managerDisplayRate:
              paymentMethod === "crypto" && usdtPlnRate > 0
                ? usdtPlnRate
                : paymentMethod === "ua_card"
                  ? 13
                  : null,
          }),
        }
      );
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data?.ok === false) {
        if (handleOrderClosedApiResponse(data, activePaymentOrder)) {
          return;
        }
        if (String(data?.error || "") === "POINT_CLOSING_SOON") {
          showPickupPaymentBlockedNotice({
            point: getOrderPickupPoint(activePaymentOrder),
            order: activePaymentOrder,
            t,
          });
          return;
        }
        throw new Error(
          data?.error ||
            t(
              "Не удалось отправить оплату на проверку",
              "Nie udało się wysłać płatności do weryfikacji"
            )
        );
      }
      const updatedOrder = data?.order || null;
      if (updatedOrder) setActivePaymentOrder(updatedOrder);
      const needsArrival =
        Boolean(data?.needsArrivalConfirm) ||
        Boolean(updatedOrder?.payment?.awaitingArrivalConfirm) ||
        orderNeedsArrivalConfirm(updatedOrder);
      const nextOrder = updatedOrder || activePaymentOrder;
      if (needsArrival && nextOrder?._id) {
        navigate(checkoutArrivalPath(nextOrder._id), {
          replace: true,
          state: { seedOrder: nextOrder },
        });
      } else if (nextOrder?._id) {
        navigate(checkoutThanksPath(nextOrder._id), {
          replace: true,
          state: { seedOrder: nextOrder },
        });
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

  // closePaymentRoll unused — back uses goOrders
  const closePaymentRoll = goOrders;

  if (loading || (isPickupCheckoutOrder(activePaymentOrder) && !pickupPointsReady)) {
    return (
      <CheckoutPageShell
        title={t("Способ оплаты", "Sposób płatności")}
        onBack={goOrders}
        footer={false}
      >
        <div className="checkoutPageLoading">
          {t("Загрузка…", "Ładowanie…")}
        </div>
      </CheckoutPageShell>
    );
  }

  if (!activePaymentOrder || error) {
    return (
      <CheckoutPageShell
        title={t("Способ оплаты", "Sposób płatności")}
        onBack={goOrders}
        footer={false}
      >
        <div className="checkoutPageError">
          <p>{t("Заказ не найден", "Nie znaleziono zamówienia")}</p>
          <button type="button" className="checkoutPageErrorBtn" onClick={goOrders}>
            {t("К заказам", "Do zamówień")}
          </button>
        </div>
      </CheckoutPageShell>
    );
  }

  if (pickupPaymentBlocked) {
    const managerUrl = resolvePickupManagerUrl(
      paymentClosePoint,
      activePaymentOrder
    );
    return (
      <CheckoutPageShell
        title={t("Способ оплаты", "Sposób płatności")}
        onBack={goOrders}
        footer={false}
      >
        <div className="paymentCloseBlockCard">
          <p className="paymentCloseBlockTitle">
            {t("Точка скоро закрывается", "Punkt wkrótce się zamyka")}
          </p>
          <p className="paymentCloseBlockText">
            {t(
              `До закрытия осталось меньше 5 минут${
                paymentCloseWindow.closeLabel
                  ? ` (до ${paymentCloseWindow.closeLabel})`
                  : ""
              }. Страницу оплаты сейчас открыть нельзя. Напишите менеджеру точки.`,
              `Do zamknięcia zostało mniej niż 5 minut${
                paymentCloseWindow.closeLabel
                  ? ` (do ${paymentCloseWindow.closeLabel})`
                  : ""
              }. Strony płatności teraz nie otworzymy. Napisz do menedżera punktu.`
            )}
          </p>
          {managerUrl ? (
            <button
              type="button"
              className="paymentCloseBlockBtn"
              onClick={() => {
                haptic.light();
                const tg = window.Telegram?.WebApp;
                try {
                  if (tg?.openTelegramLink) tg.openTelegramLink(managerUrl);
                  else window.open(managerUrl, "_blank", "noopener,noreferrer");
                } catch {
                  window.open(managerUrl, "_blank", "noopener,noreferrer");
                }
              }}
            >
              {t("Связаться с менеджером", "Napisz do menedżera")}
            </button>
          ) : null}
        </div>
      </CheckoutPageShell>
    );
  }

  return (
    <CheckoutPageShell
      title={t("Способ оплаты", "Sposób płatności")}
      onBack={goOrders}
      footer={false}
    >
      <div
        className="paymentCheckoutPageInner"
        style={{ "--accent-color": paymentTheme.accent }}
      >
            {pickupPaymentWarn ? (
              <div className="paymentCloseWarnBanner" role="status">
                <p>
                  {t(
                    "Точка скоро закрывается. Успейте оплатить и указать время прибытия.",
                    "Punkt wkrótce się zamyka. Zdąż zapłacić i podać godzinę przybycia."
                  )}
                </p>
                <b>
                  {t("До закрытия:", "Do zamknięcia:")}{" "}
                  {formatCloseCountdown(paymentCloseWindow.secondsUntilClose)}
                </b>
              </div>
            ) : null}

            {blikCashInfoOpen && (
                <div
                    className="paymentInputOverlay"
                    onClick={() => setBlikCashInfoOpen(false)}
                >
                    <div
                        className="paymentInputModal paymentBlikCashInfoModal"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            type="button"
                            className="modalCloseX"
                            aria-label={t("Закрыть", "Zamknij")}
                            onClick={() => setBlikCashInfoOpen(false)}
                        >
                            ×
                        </button>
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
<div className="checkoutContent checkoutContentStack paymentCheckoutContent">
                    <div
                        className={`paymentCheckoutHero paymentCheckoutHero--composed ${
                            paymentTheme.heroClass || ""
                        }`}
                    >
                        <div className="paymentHeroGlow" aria-hidden />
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
                            className="paymentHeroDuck"
                            alt=""
                            draggable="false"
                        />
                    </div>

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

                    {nyOfferLock ? (
                        <p className="paymentNyOfferLock">
                            {t(
                                "Новогодняя акция: кэшбэк и промокод недоступны",
                                "Akcja noworoczna: cashback i kod promocyjny niedostępne"
                            )}
                        </p>
                    ) : (
                    <>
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
                                nyOfferLock ||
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
                    disabled={
                      cashbackFullyPaid ||
                      paymentSubmitting ||
                      isSavingCashback ||
                      !cashbackBtnInteractive
                    }
                    onClick={async () => {

                        if (cashbackFullyPaid) return;

                        if (!canUseCashback) {

                            haptic.heavy();

                            if (promoBlocksCashback) {
                              showTgAlert(
                                t(
                                  "Кэшбэк и промокод нельзя использовать одновременно",
                                  "Cashbacku i kodu promocyjnego nie można używać jednocześnie"
                                )
                              );
                            } else if (
                              maxAvailableCashbackZl > 0 &&
                              !cashbackMeetsMinOrderTotal
                            ) {
                              const missingZl = roundMoney(
                                Math.max(
                                  0,
                                  CASHBACK_MIN_ORDER_TOTAL_ZL - activeOrderTotal
                                )
                              );
                              showTgAlert(
                                [
                                  t(
                                    `Для использования кэшбэка не хватает ${formatMoney(missingZl)} zł`,
                                    `Do użycia cashbacku brakuje ${formatMoney(missingZl)} zł`
                                  ),
                                  "",
                                  t(
                                    `Кэшбэк доступен при заказе от ${formatMoney(CASHBACK_MIN_ORDER_TOTAL_ZL)} zł.`,
                                    `Cashback jest dostępny przy zamówieniu od ${formatMoney(CASHBACK_MIN_ORDER_TOTAL_ZL)} zł.`
                                  ),
                                ].join("\n")
                              );
                            } else {
                              showTgAlert(
                                t("У вас пока нет кэшбека", "Brak cashbacku")
                              );
                            }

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
                        : maxAvailableCashbackZl > 0 && !nyOfferLock
                        ? t("ИСПОЛЬЗОВАТЬ КЭШБЕК", "UŻYJ CASHBACKU")
                        : t("У ВАС ПОКА НЕТ КЭШБЕКА ДЛЯ СКИДКИ", "NIE MASZ JESZCZE CASHBACKU NA ZNIŻKĘ")}
                    </button>
                    </>
                    )}

                    {paymentDetailsVisible && showPaymentRequisitesUi && (
                    <>
                        <div
                          className={`paymentHintText${
                            paymentMethod === "ua_card" ||
                            paymentMethod === "crypto"
                              ? " paymentHintText--compact"
                              : ""
                          }`}
                        >
                        {paymentMethod === "ua_card" ||
                        paymentMethod === "crypto"
                          ? t(
                              "Нажми на реквизиты, чтобы скопировать",
                              "Kliknij dane, aby skopiować"
                            )
                          : t(
                              "Вы можете быстро скопировать реквизиты",
                              "Możesz szybko skopiować dane"
                            )}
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

                        <div
                          className={`paymentHintText${
                            paymentMethod === "ua_card" ||
                            paymentMethod === "crypto"
                              ? " paymentHintText--compact"
                              : ""
                          }`}
                        >
                        {paymentMethod === "ua_card" ||
                        paymentMethod === "crypto"
                          ? t(
                              "Если оплата не поступит в течение 10 минут после подтверждения, заказ будет отменён",
                              "Jeśli płatność nie wpłynie w ciągu 10 minut po potwierdzeniu, zamówienie zostanie anulowane"
                            )
                          : (
                            <>
                              {t(
                                "Если мы не получим оплату в течение 10 минут",
                                "Jeśli nie otrzymamy płatności w ciągu 10 minut"
                              )}
                              <br />
                              {t(
                                "после подтверждения - заказ будет отменен!",
                                "po potwierdzeniu — zamówienie zostanie anulowane!"
                              )}
                            </>
                          )}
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

                <div
                  className={`paymentCashRow ${
                    cashChangeType ? "paymentCashRow--set" : "paymentCashRow--attention"
                  }`}
                >
                <div className="paymentCashLabel">
                    <img
                      src={cashIcon}
                      alt=""
                      className="paymentCashLabelIcon"
                      aria-hidden="true"
                    />
                    <span>{t("Нужна сдача?", "Potrzebna reszta?")}</span>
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
                    <img
                      src={cashIcon}
                      alt=""
                      className="paymentCashBtnIcon"
                      aria-hidden="true"
                    />
                    <span className="paymentCashBtnTitle">
                      {cashChangeType === "need_change" && cashAmountDraft
                        ? t("Сдача", "Reszta")
                        : t("Указать сдачу", "Podaj resztę")}
                    </span>
                    {cashChangeType === "need_change" && cashAmountDraft ? (
                      <span className="paymentCashBtnValue">{cashAmountDraft} zł</span>
                    ) : null}
                    </button>

                    <button
                    type="button"
                    className={`paymentCashBtn ${cashChangeType === "no_change" ? "active" : ""}`}
                    onClick={() => {
                        haptic.light();
                        setCashChangeType("no_change");
                        setCashAmountDraft("");
                    }}
                    >
                    <span className="paymentCashBtnIcon paymentCashBtnIcon--none" aria-hidden="true">
                      —
                    </span>
                    <span className="paymentCashBtnTitle">
                      {t("Без сдачи", "Bez reszty")}
                    </span>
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

                    <div className="checkoutCtaDock">
                    <button
                        type="button"
                        className={`checkoutFlowCta paymentConfirmBtn pressableScale ${((paymentDetailsVisible || shouldAllowDirectCashbackConfirm) || paymentMethod === "cash") ? "active" : ""}`.trim()}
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
                        : t("ПОДТВЕРДИТЬ ОПЛАТУ →", "POTWIERDŹ PŁATNOŚĆ →")}
                    </button>
                    </div>
                </div>

      </div>

      {orderClosedDialog ? (
        <OrderClosedModal
          open
          kind={orderClosedDialog.kind}
          orderNo={orderClosedDialog.orderNo}
          onClose={() => {
            setOrderClosedDialog(null);
            goOrders();
          }}
        />
      ) : null}
    </CheckoutPageShell>
  );
}
