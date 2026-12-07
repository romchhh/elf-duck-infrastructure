import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
} from "react";
import { isAndroidPlatform } from "../utils/platformPerf.js";
import Lottie from "lottie-react";
import "../styles/sideMenuLanguage.css";
import "../styles/MainPage.css";
import { useUser } from "../UserContext";
import { useNavigate, useLocation } from "react-router-dom";
import { haptic } from "../utils/haptics";
import { scrollBannerToIndex, useBannerAutoplay } from "../utils/useBannerAutoplay";
import { preloadImage, preloadImages } from "../utils/preloadImage";
import { scheduleWriteProductVisualCache } from "../utils/visualCache";
import { fetchProductsCached } from "../utils/productsApiCache";
import { hexToRgbTriplet } from "../lib/flavorGradients.js";
import {
  isCartridgesCategory,
  isCompactCatalogDuck,
  productMatchesCategoryKey,
  resolveCatalogCategoryKey,
} from "../lib/productCategories.js";
import {
  orderProductsForTwoColumnGrid,
  resolveProductActionsClass,
} from "../lib/productCardLayout.js";
import {
  getAggregatedStockForFlavor,
  getFlavorAssortmentSortIndexForContext,
  getFlavorSheetLabelForContext,
  isFlavorListedOnAssortmentForContext,
} from "../utils/stockByContext";
import { API_URL } from "../api.js";


import { flushSync } from "react-dom";

import { getCart, saveCart } from "../cartApi";
import { getPersonalizedTelegramId } from "../utils/telegramSession";
import {
  getGuestFavorites,
  toggleGuestFavorite,
} from "../utils/guestLocalStore";
import { setPendingCart } from "../pendingCart";
import { applyMerryOnePlusOne } from "../utils/merryOnePlusOne";
import {
  isSalePromoProduct,
  isLiquidSmartPriceProduct,
  isDisposableSmartPriceProduct as isDisposableSmartPriceProductFn,
} from "../utils/smartPricing";
import {
  canAcceptOrdersToday,
  formatNextOpenLabel,
  getNextDayOpenInfo,
  getPointScheduleUiState,
  isPickupPointKey,
  labelWithScheduleClosed,
  SCHEDULE_CLOSED_MARK,
} from "../utils/pickupSchedule";

import menuIcon from "../assets/menuIcon.webp";
import coinIcon from "../assets/coinIcon.webp";
import swapIcon from "../assets/swapIcon.webp";
import {
  isMerryMiNewBanner,
  isMerryOnePlusOneBanner,
  isReferralBanner,
  MERRY_MI_NEW_CATALOG_SEARCH,
} from "../utils/homeBanners";
import { useCachedHomeBanners } from "../hooks/useCachedHomeBanners.js";
import GiveawayBannerSlide from "../components/GiveawayBannerSlide.jsx";
import FlavorRestockNotifyModal from "../components/FlavorRestockNotifyModal.jsx";
import { useGiveawayPublic } from "../hooks/useGiveawayPublic.js";
import categoriesIcon from "../assets/categoriesIcon.webp";
import allItemsIcon from "../assets/allItemsIcon.webp";    
  
import telegramIcon from "../assets/telegramIcon.webp";
import supportIcon from "../assets/supportIcon.webp";
import backIcon from "../assets/backIcon.webp";
import likedIcon from "../assets/likedIcon.webp";
import buyIcon from "../assets/buyIcon.webp";
import zlotyIcon from "../assets/zlotyIcon.webp";

import deliveryIcon from "../assets/deliveryIcon.webp";
import pickupIcon from "../assets/pickupIcon.webp";
import percentIcon from "../assets/percentIcon.webp";
import sideMenuBackIcon from "../assets/sideMenuBackIcon.webp";
import hideSideMenuIcon from "../assets/hideSideMenuIcon.webp"
import managerDuckIMG from "../assets/managerDuckIMG.webp";
import bucketDuckIMG from "../assets/bucketDuckIMG.webp";
import historyDuckIMG from "../assets/historyDuckIMG.webp";
import refferalDucksIMG from "../assets/refferalDucksIMG.webp"
import supportDuckIMG from "../assets/supportDuckIMG.webp"
import savedDuckIMG from "../assets/savedDuckIMG.webp";
import trashIcon from "../assets/trashIcon.webp";

import cashbackSfx from "../assets/cashback.mp3";
import discountSfx from "../assets/cashback2.mp3";

import editIcon from "../assets/editIcon.webp";
import curierIcon from "../assets/curierIcon.webp";
import curierInPostIcon from "../assets/curier-InPost-Icon.webp";

import saveIcon from "../assets/saveIcon.webp";
import doneIcon from "../assets/doneIcon.webp";

import moneyAnimation from "../assets/moneyAnimation.json";

import {

  getCurrentLanguage,

  switchAppLanguage,

  t,

} from "../utils/i18n";
import {
  getProductHeroUrl,
} from "../lib/cardMedia.js";
import { isPromoOnlyCatalogCard } from "../lib/productImages.js";
import CatalogCardMedia from "../components/CatalogCardMedia.jsx";
import BrandLogo from "../components/BrandLogo.jsx";
import NewYearFooterDecor from "../components/NewYearFooterDecor.jsx";
import NewYearGarland from "../components/NewYearGarland.jsx";
import { isNewYearDecorActive } from "../utils/newYearDecor";
import { getChristmasCardFrame } from "../utils/christmasCardFrames.js";
import {
  orderNeedsArrivalConfirm,
  getOrderPaymentStepLabel,
} from "../utils/orderArrivalConfirm.js";

const MainPageProductCard = React.memo(function MainPageProductCard({
  product,
  eager = false,
  zlotyIcon,
  buyIcon,
  likedIcon,
  preloadImage,
  isFavorite,
  onOpenProduct,
  onToggleFavorite,
  newYearDecor = false,
  cardIndex = 0,
}) {
  const compactDuck = isCompactCatalogDuck(product);
  const cartridgeDuck = isCartridgesCategory(product);
  const promoOnlyCard = isPromoOnlyCatalogCard(product);
  const christmasFrame = newYearDecor ? getChristmasCardFrame(cardIndex) : null;

  return (
    <div
      className={`productCard${compactDuck ? " productCard--compactDuck" : ""}${
        cartridgeDuck ? " productCard--cartridgeDuck" : ""
      }${promoOnlyCard ? " productCard--promoPhoto" : ""}${
        newYearDecor ? " productCard--ny" : ""
      }`}
      data-product-key={String(product?.productKey || "").trim()}
      onClick={() => {
        onOpenProduct(product);
      }}
    >
      {!promoOnlyCard ? <div className="cardBg" /> : null}

      <CatalogCardMedia item={product} eager={eager} />

      {christmasFrame ? (
        <>
          <img
            className="nyCardHeader"
            src={christmasFrame.headerSrc}
            alt=""
            aria-hidden="true"
            draggable="false"
          />
          <img
            className="nyCardFooter"
            src={christmasFrame.footerSrc}
            alt=""
            aria-hidden="true"
            draggable="false"
          />
        </>
      ) : null}

      <div className="productTop">
        <div className="productTitle">
          <span className="productTitleLine">{product.title1}</span>
          {product.title2 ? (
            <span className="productTitleLine">{product.title2}</span>
          ) : (
            <span className="productTitleLine productTitleLinePlaceholder" aria-hidden="true">
              &nbsp;
            </span>
          )}
        </div>

        <div className="priceBadge">
          <span className="priceValue">{product.price}</span>
          <img src={zlotyIcon} className="priceCoin" alt="" />
        </div>
      </div>

      <div className={resolveProductActionsClass(product)}>
        {product.newBadge ? (
          <div className={product.classNewBadge || "actionBadge"}>
            {product.newBadge}
          </div>
        ) : null}

        <button
          className="actionButton cart"
          onPointerDown={() => {
            preloadImage(getProductHeroUrl(product));
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onOpenProduct(product);
          }}
        >
          <img src={buyIcon} alt="" />
        </button>

        <button
          type="button"
          className={`actionButton fav ${isFavorite ? "active" : ""}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleFavorite(product);
          }}
        >
          <img src={likedIcon} alt="" />
        </button>
      </div>
    </div>
  );
});

const MainPage = () => {
  const {
    user,
    setUser,
    userLoading,
    isGuestBrowser,
    telegramId,
    initials,
    displayName,
    displayUsername,
  } = useUser();

  const preloadProductVisuals = useCallback((product) => {
    if (!product) return;

    const hero = getProductHeroUrl(product);
    if (hero) {
      preloadImages([hero]);
      return;
    }
    preloadImages([
      product?.cardBgUrl,
      product?.cardDuckUrl,
      product?.orderImgUrl,
    ]);
  }, []);

  const getEffectiveTelegramId = () => telegramId || getPersonalizedTelegramId(user);

  const isFavoriteProduct = (product) => {
    const key = String(product?.productKey || "").trim();
    if (!key) return false;
    return favoriteProductKeys.includes(key);
  };

  const loadFavorites = async () => {
    if (isGuestBrowser) {
      setFavoriteProductKeys(getGuestFavorites());
      lastFavoritesTelegramIdRef.current = "guest";
      return;
    }

    const telegramId = getEffectiveTelegramId();

    if (!telegramId) {
      setFavoriteProductKeys([]);
      lastFavoritesTelegramIdRef.current = "";
      return;
    }

    if (loadFavoritesInFlightRef.current) return;
    if (lastFavoritesTelegramIdRef.current === telegramId && favoriteProductKeys.length > 0) return;

    loadFavoritesInFlightRef.current = true;

    try {
      setFavoritesLoading(true);

      const r = await fetch(`${API_URL}/favorites`, {
        headers: {
          "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
        },
      });

      const data = await r.json().catch(() => ({}));

      const list = Array.isArray(data?.favoriteProductKeys)
        ? data.favoriteProductKeys.map((x) => String(x))
        : [];

      setFavoriteProductKeys(list);
      lastFavoritesTelegramIdRef.current = telegramId;
    } catch (e) {
      console.error("favorites load failed", e);
    } finally {
      loadFavoritesInFlightRef.current = false;
      setFavoritesLoading(false);
    }
  };

  const [showPostAddOverlay, setShowPostAddOverlay] = useState(false); // КЭШБЕК

  // FX (coins) should play once, then disappear; overlay stays until user closes it
  const [showPostAddFx, setShowPostAddFx] = useState(false);
  const cashbackAudioRef = useRef(null);
  const fxTimerRef = useRef(null);
  const [fxRunId, setFxRunId] = useState(0);
  const cashbackLottieRef = useRef(null);
  const [lastShownCashbackPercent, setLastShownCashbackPercent] = useState(0);
  const [baseCartTotalForCashback, setBaseCartTotalForCashback] = useState(0);
  const modalCartQtyRef = useRef(0);
  const [baseCartLiquidQtyForSmartPrice, setBaseCartLiquidQtyForSmartPrice] = useState(0);

  const [activeProduct, setActiveProduct] = useState(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isCheckoutClosing, setIsCheckoutClosing] = useState(false);
  const [flavorTasteFilters, setFlavorTasteFilters] = useState({
    sweet: false,
    sour: false,
  });
  const [flavorCoolingFilter, setFlavorCoolingFilter] = useState(""); // ice | no_ice | ""
  const [cartridgeHintOpen, setCartridgeHintOpen] = useState(false);

  const openProductCheckout = useCallback(
    (product) => {
      haptic.heavy();
      setActiveProduct(product);
      setFlavorTasteFilters({ sweet: false, sour: false });
      setFlavorCoolingFilter("");
      setCartridgeHintOpen(false);
      setIsCheckoutClosing(false);
      setIsCheckoutOpen(true);
    },
    []
  );

  const checkoutSheetRef = useRef(null);
  const [checkoutDragOffset, setCheckoutDragOffset] = useState(0);
  const [isCheckoutDragging, setIsCheckoutDragging] = useState(false);

  const checkoutDragStateRef = useRef({
    pointerId: null,
    startY: 0,
    currentY: 0,
    dragging: false,
  });
  const checkoutDragOffsetRef = useRef(0);

  const applyCheckoutSheetDragTransform = (dy) => {
    const el = checkoutSheetRef.current;
    if (!el) return;
    el.style.transform = `translateY(${dy}px)`;
  };

  const clearCheckoutSheetDragTransform = () => {
    const el = checkoutSheetRef.current;
    if (el) el.style.transform = "";
  };

  // список добавленных вкусов в текущем заказе
  // [{ flavor: {...}, qty: number }]
  const [orderFlavors, setOrderFlavors] = useState([]);
  const [isFlavorOpen, setIsFlavorOpen] = useState(false);
  const [selectedFlavor, setSelectedFlavor] = useState(null);
  const [restockNotifyFlavor, setRestockNotifyFlavor] = useState(null);
  const [autoOpenHandledProductKey, setAutoOpenHandledProductKey] = useState("");


  const [avatarLoaded, setAvatarLoaded] = useState(false);
  const [mounted, setMounted] = useState(false);
  const lang = getCurrentLanguage();

  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [catalogReady, setCatalogReady] = useState(false);

  const [favoriteProductKeys, setFavoriteProductKeys] = useState([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const loadFavoritesInFlightRef = useRef(false);
  const lastFavoritesTelegramIdRef = useRef("");
  const loadCartSummaryInFlightRef = useRef(false);

  const toggleFavoriteProduct = useCallback(
    async (product) => {
      const productKey = String(product?.productKey || "").trim();
      if (!productKey) return;

      if (isGuestBrowser) {
        try {
          haptic.light();
          setFavoriteProductKeys(toggleGuestFavorite(productKey));
        } catch (e) {
          console.error("toggleFavoriteProduct guest error", e);
        }
        return;
      }

      const effectiveTelegramId =
        telegramId || getPersonalizedTelegramId(user);
      if (!effectiveTelegramId) return;

      try {
        haptic.light();

        const r = await fetch(`${API_URL}/favorites/toggle`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
          },
          body: JSON.stringify({
            productKey,
          }),
        });

        const data = await r.json().catch(() => ({}));

        if (!r.ok || data?.ok === false) {
          throw new Error(data?.error || "Не удалось обновить избранное");
        }

        const list = Array.isArray(data?.favoriteProductKeys)
          ? data.favoriteProductKeys.map((x) => String(x))
          : [];

        setFavoriteProductKeys(list);
      } catch (e) {
        console.error("toggleFavoriteProduct error", e);
      }
    },
    [isGuestBrowser, telegramId, user]
  );

  // ================= PRODUCTS FROM API =================
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [catalogLoadError, setCatalogLoadError] = useState("");

  const [activeOrder, setActiveOrder] = useState(null);

  const [activeOrderCanceling, setActiveOrderCanceling] = useState(false);

  const [activeOrderCancelConfirmOpen, setActiveOrderCancelConfirmOpen] =
  useState(false);

  const ARRIVAL_NOTIFY_COOLDOWN_MS = 5 * 60 * 1000;
  const ARRIVAL_NOTIFY_STORAGE_KEY = "orders_arrival_notify_cooldowns";
  const ARRIVAL_NOTIFY_SYNC_EVENT = "elfduck:arrival-cooldowns-changed";

  const readActiveOrderArrivalCooldowns = () => {
    try {
      const raw = localStorage.getItem(
        ARRIVAL_NOTIFY_STORAGE_KEY
      );

      const parsed = raw ? JSON.parse(raw) : {};

      return parsed && typeof parsed === "object"
        ? parsed
        : {};
    } catch {
      return {};
    }
  };

  const [
    activeOrderArrivalCooldowns,
    setActiveOrderArrivalCooldowns,
  ] = useState(() => readActiveOrderArrivalCooldowns());

  const [activeOrderArrivalNow, setActiveOrderArrivalNow] =
    useState(Date.now());

  const [
    activeOrderArrivalSubmitting,
    setActiveOrderArrivalSubmitting,
  ] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        ARRIVAL_NOTIFY_STORAGE_KEY,
        JSON.stringify(
          activeOrderArrivalCooldowns || {}
        )
      );
    } catch {}
  }, [activeOrderArrivalCooldowns]);

  useEffect(() => {
    const syncArrivalCooldowns = () => {
      setActiveOrderArrivalCooldowns(
        readActiveOrderArrivalCooldowns()
      );

      setActiveOrderArrivalNow(Date.now());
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

  const formatActiveOrderArrivalCooldown = (ms) => {
    const totalSeconds = Math.max(
      0,
      Math.ceil(Number(ms || 0) / 1000)
    );

    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(
      seconds
    ).padStart(2, "0")}`;
  };

  const handleActiveOrderArrivedAtPickup = async () => {
    const orderId = String(activeOrder?._id || "").trim();

    if (!orderId || activeOrderArrivalSubmitting) return;

    const orderStatus = String(activeOrder?.status || "")
      .trim()
      .toLowerCase();

    if (orderStatus !== "assembled") {
      haptic.heavy();

      showMainPageAlert(
        t(
          "Кнопка «Я на месте» появится после подтверждения заказа менеджером",
          "Przycisk «Jestem na miejscu» pojawi się po potwierdzeniu zamówienia przez menedżera"
        )
      );

      return;
    }

    const cooldownLeftMs = Math.max(

      0,

      Number(

        activeOrderArrivalCooldowns?.[

          String(orderId)

        ] || 0

      ) - Date.now()

    );

    if (cooldownLeftMs > 0) {
      haptic.light();

      showMainPageAlert(
        `${t(
          "Повторно уведомить менеджера можно через",
          "Menedżera będzie można powiadomić ponownie za"
        )} ${formatActiveOrderArrivalCooldown(
          cooldownLeftMs
        )}`
      );

      return;
    }

    try {
      setActiveOrderArrivalSubmitting(true);
      haptic.light();

      const telegramId = getEffectiveTelegramId();

      const response = await fetch(
        `${API_URL}/orders/${orderId}/arrived-at-pickup`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-telegram-init-data":
              window?.Telegram?.WebApp?.initData || "",
          },
          body: JSON.stringify({
            telegramId: String(telegramId || ""),
          }),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok || data?.ok === false) {
        throw new Error(
          data?.error ||
            t(
              "Не удалось отправить уведомление",
              "Nie udało się wysłać powiadomienia"
            )
        );
      }

      if (data?.order?._id) {
        setActiveOrder(data.order);
      }

      const cooldownUntil =
        Date.now() + ARRIVAL_NOTIFY_COOLDOWN_MS;

      setActiveOrderArrivalNow(Date.now());

      setActiveOrderArrivalCooldowns((prev) => {
        const next = {
          ...(prev || {}),
          [String(orderId)]: cooldownUntil,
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
    } catch (error) {
      console.error("arrived-at-pickup error", error);

      showMainPageAlert(
        error?.message ||
          t(
            "Не удалось отправить уведомление менеджеру",
            "Nie udało się wysłać powiadomienia do menedżera"
          )
      );
    } finally {
      setActiveOrderArrivalSubmitting(false);
    }
  };

  const showMainPageAlert = (message) => {
    const text = String(message || "").trim();

    if (!text) return;

    try {
      const tg = window?.Telegram?.WebApp;

      if (tg?.showAlert) {
        tg.showAlert(text);
        return;
      }
    } catch {}

    window.alert(text);
  };

  const handleCancelActiveOrder = async () => {
    const orderId = String(activeOrder?._id || "").trim();

    if (!orderId || activeOrderCanceling) return;

    try {
      setActiveOrderCanceling(true);

      const response = await fetch(
        `${API_URL}/orders/${orderId}/cancel`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-telegram-init-data":
              window?.Telegram?.WebApp?.initData || "",
          },
          body: JSON.stringify({}),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok || data?.ok === false) {
        throw new Error(
          data?.error ||
            t(
              "Не удалось отменить заказ",
              "Nie udało się anulować zamówienia"
            )
        );
      }

      haptic.heavy();

      if (Number.isFinite(Number(data?.cashbackBalance))) {
        const nextBalance = Number(Number(data.cashbackBalance || 0).toFixed(2));
        setUser((prev) =>
          prev ? { ...prev, cashbackBalance: nextBalance } : prev
        );
      }

      // Сразу скрываем карточку активного заказа.
      // Баннеры появятся без ожидания polling.
      setActiveOrder(null);
    } catch (error) {
      console.error("handleCancelActiveOrder error", error);

      showMainPageAlert(
        error?.message ||
          t(
            "Не удалось отменить заказ",
            "Nie udało się anulować zamówienia"
          )
      );
    } finally {
      setActiveOrderCanceling(false);
    }
  };

  const handleOpenActiveOrderManager = async () => {
    if (!activeOrder) return;

    haptic.light();

    const normalizePointKey = (value) =>
      String(value || "")
        .trim()
        .toLowerCase()
        .replace(/,+$/, "");

    const managerLinks = {
      praga: "https://t.me/elfduck_praga",
      "mokot-w": "https://t.me/elfduck_mokotow",
      mokotow: "https://t.me/elfduck_mokotow",
      wola: "https://t.me/elfduck_wola",
      "r-dmie-cie": "https://t.me/elfduck_srodmiescie",
      srodmiescie: "https://t.me/elfduck_srodmiescie",
      delivery: "https://t.me/elfduck_dostawa",
      "delivery-2": "https://t.me/elfduck_inpost",
    };

    try {
      const deliveryType = normalizePointKey(
        activeOrder?.deliveryType
      );

      const deliveryMethod = normalizePointKey(
        activeOrder?.deliveryMethod
      );

      let pointKey = normalizePointKey(
        activeOrder?.pickupPointKey ||
          activeOrder?.pickupPoint?.key ||
          activeOrder?.paymentPoint?.key
      );

      if (deliveryType === "delivery") {
        pointKey =
          deliveryMethod === "inpost"
            ? "delivery-2"
            : "delivery";
      }

      if (!pointKey) {
        const pickupPointId = String(
          activeOrder?.pickupPointId ||
            activeOrder?.pickupPoint?._id ||
            ""
        ).trim();

        const response = await fetch(
          `${API_URL}/pickup-points?active=0&_ts=${Date.now()}`
        );

        const data = await response.json().catch(() => ({}));

        const pickupPoints = Array.isArray(data?.pickupPoints)
          ? data.pickupPoints
          : Array.isArray(data)
          ? data
          : [];

        const matchedPoint = pickupPoints.find((point) => {
          return (
            pickupPointId &&
            String(point?._id || "").trim() === pickupPointId
          );
        });

        pointKey = normalizePointKey(matchedPoint?.key);
      }

      if (!pointKey) {
        const methodLabel = normalizePointKey(
          activeOrder?.methodLabel
        );

        if (methodLabel.includes("praga")) {
          pointKey = "praga";
        } else if (methodLabel.includes("mokot")) {
          pointKey = "mokotow";
        } else if (methodLabel.includes("wola")) {
          pointKey = "wola";
        } else if (
          methodLabel.includes("śródmieście") ||
          methodLabel.includes("srodmiescie")
        ) {
          pointKey = "srodmiescie";
        }
      }

      const directUrl = managerLinks[pointKey] || "";

      if (!directUrl) {
        console.log("[MANAGER POINT DEBUG]", {
          pickupPointId: activeOrder?.pickupPointId,
          pickupPointKey: activeOrder?.pickupPointKey,
          methodLabel: activeOrder?.methodLabel,
          deliveryType: activeOrder?.deliveryType,
          deliveryMethod: activeOrder?.deliveryMethod,
          resolvedPointKey: pointKey,
        });

        showMainPageAlert(
          t(
            "Менеджер для этой точки не найден",
            "Nie znaleziono menedżera dla tego punktu"
          )
        );

        return;
      }

      const tg = window?.Telegram?.WebApp;

      if (tg?.openTelegramLink) {
        tg.openTelegramLink(directUrl);
        return;
      }

      if (tg?.openLink) {
        tg.openLink(directUrl);
        return;
      }

      window.open(directUrl, "_blank");
    } catch (error) {
      console.error(
        "handleOpenActiveOrderManager error",
        error
      );

      showMainPageAlert(
        t(
          "Не удалось открыть чат с менеджером",
          "Nie udało się otworzyć czatu z menedżerem"
        )
      );
    }
  };

  const isActiveOrder = (order) => {

    const status = String(order?.status || "")

      .trim()

      .toLowerCase();

    return ![

      "completed",

      "canceled",

      "annulled",

      "shipped",

    ].includes(status);

  };

  useEffect(() => {
    let alive = true;

    (async () => {
      setCatalogLoadError("");

      // Categories are small and enough for the default catalog view —
      // don't block the spinner on the heavy /products payload.
      const categoriesPromise = fetch(`${API_URL}/categories?active=1`).then(
        async (r) => {
          const data = await r.json().catch(() => ({}));
          if (!r.ok) {
            throw new Error(data?.error || `HTTP ${r.status}`);
          }
          return data;
        }
      );
      const productsPromise = fetchProductsCached(API_URL, { active: "1" });

      let catList = [];
      let catOk = false;
      let catErr = "";
      try {
        const data = await categoriesPromise;
        if (!alive) return;
        catList = Array.isArray(data) ? data : data?.categories || [];
        setCategories(catList);
        catOk = true;
      } catch (reason) {
        console.error("Failed to load categories:", reason);
        catErr = reason?.message || String(reason || "");
        if (!alive) return;
        setCategories([]);
      }
      if (!alive) return;
      setCategoriesLoading(false);

      // Unlock category grid as soon as categories are ready
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (alive) setCatalogReady(true);
        });
      });

      let prodList = [];
      let prodOk = false;
      let prodErr = "";
      try {
        prodList = await productsPromise;
        if (!alive) return;
        setProducts(prodList);
        scheduleWriteProductVisualCache(prodList);
        prodOk = true;
      } catch (reason) {
        console.error("Failed to load products:", reason);
        prodErr = reason?.message || String(reason || "");
        if (!alive) return;
        setProducts([]);
      }
      if (!alive) return;
      setProductsLoading(false);

      if (!catOk && !prodOk) {
        const reason = catErr || prodErr;
        const devHint = import.meta.env.DEV
          ? t(
              " Запустите API: cd elf.duck.back.clean && npm start (порт 3000).",
              " Uruchom API: cd elf.duck.back.clean && npm start (port 3000)."
            )
          : "";
        setCatalogLoadError(
          t(
            "Не удалось загрузить каталог.",
            "Nie udało się załadować katalogu."
          ) +
            (reason ? ` (${reason})` : "") +
            devHint
        );
      } else if (!catList.length && !prodList.length) {
        setCatalogLoadError(
          t(
            "Каталог пуст. Товары появятся после добавления в админке.",
            "Katalog jest pusty. Produkty pojawią się po dodaniu w panelu."
          )
        );
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (userLoading) {
      return;
    }

    if (isGuestBrowser) {
      setActiveOrder(null);
      return;
    }

    if (!telegramId) {
      setActiveOrder(null);
      return;
    }

    const loadActiveOrder = async ({ bustCache = false } = {}) => {
      try {
        const url = bustCache
          ? `${API_URL}/orders?_ts=${Date.now()}`
          : `${API_URL}/orders`;

        const response = await fetch(url, {
          method: "GET",
          cache: bustCache ? "no-store" : "default",
          headers: {
            "x-telegram-init-data":
              window?.Telegram?.WebApp?.initData || "",
          },
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok || data?.ok === false) {
          throw new Error(
            data?.error || "Не удалось загрузить заказы"
          );
        }

        if (cancelled) return;

        const orders = Array.isArray(data?.orders)
          ? data.orders
          : Array.isArray(data)
          ? data
          : [];

        const currentActiveOrder =
          orders.find(isActiveOrder) || null;

        setActiveOrder(currentActiveOrder);
      } catch (error) {
        console.error(
          "MainPage active order load error:",
          error
        );

        if (!cancelled) {
          setActiveOrder(null);
        }
      }
    };

    loadActiveOrder({ bustCache: true });

    const onVisibilityRefresh = () => {
      if (document.visibilityState === "visible") {
        loadActiveOrder();
      }
    };

    document.addEventListener(
      "visibilitychange",
      onVisibilityRefresh
    );

    return () => {
      cancelled = true;
      document.removeEventListener(
        "visibilitychange",
        onVisibilityRefresh
      );
    };
  }, [userLoading, isGuestBrowser, telegramId]);

  const ACTIVE_ORDER_POLL_MS = 20000;

  useEffect(() => {
    if (userLoading || isGuestBrowser || !telegramId) return;
    if (!activeOrder?._id) return;

    let cancelled = false;

    const loadActiveOrder = async () => {
      if (document.visibilityState !== "visible") return;

      try {
        const response = await fetch(`${API_URL}/orders`, {
          method: "GET",
          headers: {
            "x-telegram-init-data":
              window?.Telegram?.WebApp?.initData || "",
          },
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok || data?.ok === false) {
          throw new Error(
            data?.error || "Не удалось загрузить заказы"
          );
        }

        if (cancelled) return;

        const orders = Array.isArray(data?.orders)
          ? data.orders
          : Array.isArray(data)
          ? data
          : [];

        const currentActiveOrder =
          orders.find(isActiveOrder) || null;

        setActiveOrder(currentActiveOrder);
      } catch (error) {
        console.error(
          "MainPage active order poll error:",
          error
        );
      }
    };

    const intervalId = setInterval(
      loadActiveOrder,
      ACTIVE_ORDER_POLL_MS
    );

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [
    activeOrder?._id,
    userLoading,
    isGuestBrowser,
    telegramId,
  ]);



  const activeOrderPaymentStatus = String(

    activeOrder?.payment?.status || ""

  )

    .trim()

    .toLowerCase();

  const activeOrderDeliveryType = String(

    activeOrder?.checkoutDeliveryType ||

      activeOrder?.deliveryType ||

      ""

  )

    .trim()

    .toLowerCase();

  const activeOrderIsPickup =

    activeOrderDeliveryType === "pickup" ||

    String(activeOrder?.methodLabel || "")

      .trim()

      .toLowerCase()

      .includes("самовывоз") ||

    String(activeOrder?.methodLabel || "")

      .trim()

      .toLowerCase()

      .includes("odbiór");

  const activeOrderNeedsArrival = orderNeedsArrivalConfirm(activeOrder);
  const activeOrderPaymentStepLabel = getOrderPaymentStepLabel(
    activeOrder,
    t
  );
  const activeOrderPaymentActionLocked =
    ["paid", "checking", "awaiting"].includes(activeOrderPaymentStatus) &&
    !activeOrderNeedsArrival;

  // «Я на месте» — тільки після підтвердження менеджером (status assembled),
  // і не для застарілих assembled (інакше потрапляють у статистику дня).
  const ARRIVAL_NOTIFY_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
  const activeOrderArrivalAnchor =
    activeOrder?.stockCommittedAt || activeOrder?.createdAt || null;
  const activeOrderArrivalIsStale =
    activeOrderArrivalAnchor &&
    Number.isFinite(
      Date.now() - new Date(activeOrderArrivalAnchor).getTime()
    ) &&
    Date.now() - new Date(activeOrderArrivalAnchor).getTime() >
      ARRIVAL_NOTIFY_MAX_AGE_MS;

  const showActiveOrderArrivalBlock =
    activeOrderIsPickup &&
    String(activeOrder?.status || "")
      .trim()
      .toLowerCase() === "assembled" &&
    !activeOrderArrivalIsStale;

  const activeOrderArrivalCooldownLeftMs =

    Math.max(

      0,

      Number(

        activeOrderArrivalCooldowns?.[

          String(activeOrder?._id || "")

        ] || 0

      ) - activeOrderArrivalNow

    );

  useEffect(() => {
    if (!showActiveOrderArrivalBlock) return;

    const orderId = String(activeOrder?._id || "");
    const cooldownUntil = Number(
      activeOrderArrivalCooldowns?.[orderId] || 0
    );
    if (!orderId || cooldownUntil <= Date.now()) return;

    const timerId = setInterval(() => {
      const now = Date.now();
      setActiveOrderArrivalNow(now);
      if (cooldownUntil <= now) clearInterval(timerId);
    }, 1000);

    return () => clearInterval(timerId);
  }, [
    showActiveOrderArrivalBlock,
    activeOrder?._id,
    activeOrderArrivalCooldowns,
  ]);

  const CATEGORY_TITLE_MAP = {
    liquids: { ru: "ЖИДКОСТИ", pl: "PŁYNY" },
    disposables: { ru: "ОДНОРАЗКИ", pl: "JEDNORAZÓWKI" },
    pods: { ru: "ПОДЫ", pl: "PODY" },
    cartridges: { ru: "КАРТРИДЖИ", pl: "KARTRIDŻE" },
  };

  const getCategoryTitle = (category) => {
    const key = String(category?.key || "").trim().toLowerCase();
    const mapped = CATEGORY_TITLE_MAP[key];

    if (mapped) {
      return lang === "pl" ? mapped.pl : mapped.ru;
    }

    return String(category?.title || "").trim();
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

  // Duration of ONE loop of the GIF in ms (tune if needed)
  const FX_ONCE_MS = 3800;

  const getCashbackPercentByTotal = (totalZl) => {

    const total = Number(totalZl || 0);

    if (total >= 501) return 10;
    if (total >= 301) return 9;
    if (total >= 101) return 7;
    return total > 0 ? 4 : 0;
  };

  const getLiquidSmartDiscountPerItem = (qty) => {
    const n = Math.max(0, Number(qty || 0));
    if (n >= 5) return 15;
    if (n >= 3) return 10;
    if (n >= 2) return 5;
    return 0;
  };

  const getSmartDiscountPerItem = (qty) => {
    const n = Math.max(0, Number(qty || 0));
    if (n >= 5) return 15;
    if (n >= 3) return 10;
    if (n >= 2) return 5;
    return 0;
  };

  const getCartridgeSmartDiscountPerItem = (qty) => {
    const n = Math.max(0, Number(qty || 0));
    if (n >= 5) return 10;
    if (n >= 3) return 7;
    if (n >= 2) return 5;
    return 0;
  };

  const getProjectedSmartQtyForActiveProduct = () => {
    const modalQty = (orderFlavors || []).reduce(
      (sum, row) => sum + Math.max(0, Number(row?.qty || 0)),
      0
    );

    if (isLiquidProduct(activeProduct)) {
      return Number(baseCartLiquidQtyForSmartPrice || 0) + modalQty;
    }

    if (isDisposableSmartPriceProduct(activeProduct)) {
      return modalQty;
    }

    if (isCartridgeSmartPriceProduct(activeProduct)) {
      return modalQty;
    }

    return 0;
  };

  const getCheckoutUnitPrice = () => {
    const basePrice = Number(activeProduct?.price || 0);
    if (isSalePromoProduct(activeProduct)) {
      return Number(basePrice.toFixed(2));
    }
    const projectedQty = getProjectedSmartQtyForActiveProduct();

    if (isLiquidProduct(activeProduct)) {
      return Number(
        Math.max(0, basePrice - getLiquidSmartDiscountPerItem(projectedQty)).toFixed(2)
      );
    }

    if (isDisposableSmartPriceProduct(activeProduct)) {
      return Number(
        Math.max(0, basePrice - getSmartDiscountPerItem(projectedQty)).toFixed(2)
      );
    }

    if (isCartridgeSmartPriceProduct(activeProduct)) {
      return Number(
        Math.max(0, basePrice - getCartridgeSmartDiscountPerItem(projectedQty)).toFixed(2)
      );
    }

    return Number(basePrice.toFixed(2));
  };

  const getCurrentModalSubtotal = () => {
    const qtySum = (orderFlavors || []).reduce(
      (sum, row) => sum + Number(row?.qty || 0),
      0
    );

    return Number((getCheckoutUnitPrice() * qtySum).toFixed(2));
  };


  const [scheduleClock, setScheduleClock] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setScheduleClock(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const scheduleNow = useMemo(() => new Date(scheduleClock), [scheduleClock]);

  /** Можна замовити на сьогодні (вкл. до відкриття зміни; після кінця зміни — ні) */
  const isPointAcceptingOrders = (point) =>
    Boolean(canAcceptOrdersToday(point, scheduleNow).ok);

  const isCartridgeProduct = (product) => {
    const categoryKey = String(product?.categoryKey || "").trim().toLowerCase();
    return categoryKey === "cartridges";
  };

  const isPodProduct = (product) => {
    const categoryKey = String(product?.categoryKey || "").trim().toLowerCase();
    return categoryKey === "pods";
  };

const [addToCartSubmitting, setAddToCartSubmitting] = useState(false);

  const addToCartButtonText = useMemo(() => {
    if (addToCartSubmitting) return t("ДОБАВЛЕНИЕ...", "DODAWANIE...");
    return t("ДОБАВИТЬ В КОРЗИНУ", "DODAJ DO KOSZYKA");
  }, [addToCartSubmitting]);

  const getProjectedCashbackTotal = () => {
    return Number(baseCartTotalForCashback || 0) + Number(getCurrentModalSubtotal() || 0);
  };

  const stopPostAddFx = () => {
    if (fxTimerRef.current) {
      clearTimeout(fxTimerRef.current);
      fxTimerRef.current = null;
    }
    try {
      const a = cashbackAudioRef.current;
      if (a) {
        a.pause();
        a.currentTime = 0;
      }
    } catch {}
    setShowPostAddFx(false);
  };

  const startPostAddFxOnce = () => {
    // restart GIF (key) and show it
    setShowPostAddFx(true);
    setFxRunId((v) => v + 1);
    requestAnimationFrame(() => {
      try {
        cashbackLottieRef.current?.stop?.();
        cashbackLottieRef.current?.goToAndPlay?.(0, true);
      } catch {}
    });
    // start audio from user gesture
    try {
      const a = cashbackAudioRef.current;
      if (a) {
        a.pause();
        a.currentTime = 0;
        a.volume = 0.8;
        a.play().catch(() => {});
      }
    } catch {}

    if (fxTimerRef.current) clearTimeout(fxTimerRef.current);
    fxTimerRef.current = setTimeout(() => {
      stopPostAddFx();
    }, FX_ONCE_MS);
  };

  useEffect(() => {
    // cleanup on unmount
    return () => stopPostAddFx();
  }, []);

  useEffect(() => {
    if (!isCheckoutOpen || !activeProduct) {
      modalCartQtyRef.current = 0;
      if (lastShownCashbackPercent !== 0) setLastShownCashbackPercent(0);
      return;
    }

    const basePercent = getCashbackPercentByTotal(baseCartTotalForCashback);

    if (!orderFlavors.length) {
      modalCartQtyRef.current = 0;
      if (lastShownCashbackPercent !== basePercent) {
        setLastShownCashbackPercent(basePercent);
      }
      return;
    }

    const totalQty = (orderFlavors || []).reduce(
      (sum, row) => sum + Math.max(0, Number(row?.qty || 0)),
      0
    );
    const prevQty = modalCartQtyRef.current;

    if (totalQty > prevQty) {
      setShowPostAddOverlay(true);
      startPostAddFxOnce();
      setLastShownCashbackPercent(
        getCashbackPercentByTotal(getProjectedCashbackTotal())
      );
    }

    modalCartQtyRef.current = totalQty;
  }, [
    isCheckoutOpen,
    activeProduct,
    orderFlavors,
    baseCartTotalForCashback,
    lastShownCashbackPercent,
  ]);

  useEffect(() => {
    if (!isCheckoutOpen) return;

    const tgId = getEffectiveTelegramId();
    if (!tgId && !isGuestBrowser) {
      setBaseCartTotalForCashback(0);
      setBaseCartLiquidQtyForSmartPrice(0);
      return;
    }

    let cancelled = false;

    const loadCartSummary = async () => {
      if (loadCartSummaryInFlightRef.current) return;

      loadCartSummaryInFlightRef.current = true;

      try {
        const cart = await getCart();
        const items = Array.isArray(cart?.items) ? cart.items : [];

        const totalZl = items.reduce(
          (sum, item) => sum + Number(item?.qty || 0) * Number(item?.unitPrice || 0),
          0
        );

        const liquidQty = getLiquidQtyFromCartItems(items);

        if (!cancelled) {
          setBaseCartTotalForCashback((prev) =>
            prev === Number(totalZl || 0) ? prev : Number(totalZl || 0)
          );

          setBaseCartLiquidQtyForSmartPrice((prev) =>
            prev === liquidQty ? prev : liquidQty
          );
        }
      } catch (e) {
        console.error("loadCartSummary error", e);
        if (!cancelled) {
          setBaseCartTotalForCashback(0);
          setBaseCartLiquidQtyForSmartPrice(0);
        }
      } finally {
        loadCartSummaryInFlightRef.current = false;
      }
    };

    loadCartSummary();

    return () => {
      cancelled = true;
    };
  }, [isCheckoutOpen, user?.telegramId]);

    const [showDiscountOverlay, setShowDiscountOverlay] = useState(false); // СКИДКА

    // FX для скидки
    const [showDiscountFx, setShowDiscountFx] = useState(false);
    const discountAudioRef = useRef(null);
    const discountFxTimerRef = useRef(null);
    const [discountFxRunId, setDiscountFxRunId] = useState(0);

    // длительность 1 цикла гифки скидки (поставь свою)
    const DISCOUNT_FX_ONCE_MS = 3600;

    const stopDiscountFx = () => {
      if (discountFxTimerRef.current) {
        clearTimeout(discountFxTimerRef.current);
        discountFxTimerRef.current = null;
      }

      try {
        const a = discountAudioRef.current;
        if (a) {
          a.pause();
          a.currentTime = 0;
        }
      } catch {}

      setShowDiscountFx(false);
    };

    const startDiscountFxOnce = () => {
      setShowDiscountFx(true);
      setDiscountFxRunId((v) => v + 1); // перезапуск гифки через key

      // звук — стартуем прямо из клика (важно для Telegram mobile)
      try {
        const a = discountAudioRef.current;
        if (a) {
          a.pause();
          a.currentTime = 0;
          a.volume = 0.8;
          a.play().catch(() => {});
        }
      } catch {}

      if (discountFxTimerRef.current) clearTimeout(discountFxTimerRef.current);
      discountFxTimerRef.current = setTimeout(() => {
        stopDiscountFx();
      }, DISCOUNT_FX_ONCE_MS);
    };


  // const [activeProduct, setActiveProduct] = useState(null);

  const overlayDuckSide =
  activeProduct?.classCardDuck?.toLowerCase().includes("left")
    ? "left"
    : "right";

  const checkoutAccentRgbImmediate = useMemo(() => {
    const pageTint = String(activeProduct?.pageAccentRgb || "").trim();
    if (pageTint) return pageTint;

    if (selectedFlavor?.gradient?.[0]) {
      return hexToRgbTriplet(selectedFlavor.gradient[0]);
    }
    const fromProduct = String(activeProduct?.accentColor || "").trim();
    if (fromProduct) return fromProduct;
    return "137, 117, 201";
  }, [selectedFlavor, activeProduct?.pageAccentRgb, activeProduct?.accentColor]);

  const checkoutAccentRgbDeferred = useDeferredValue(checkoutAccentRgbImmediate);
  const checkoutAccentRgb =
    isAndroidPlatform() ? checkoutAccentRgbDeferred : checkoutAccentRgbImmediate;

  useEffect(() => {
    requestAnimationFrame(() => {
      setMounted(true);
    });
  }, []);

  useEffect(() => {
    if (!isCheckoutOpen) {
      resetCheckoutSheetDrag();
    }
  }, [isCheckoutOpen]);

  useEffect(() => {
    if (userLoading) return;

    const t = setTimeout(() => {
      loadFavorites();
    }, 250);

    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.telegramId, userLoading, isGuestBrowser]);

  /* ================= BANNER DOTS SECTION ================= */

  const { banners, sources: bannerSources } = useCachedHomeBanners();
  const { carouselSlides: giveawaySlides } = useGiveawayPublic();
  const bannerSlideCount = banners.length + giveawaySlides.length;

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
    enabled: true,
  });

  /* ================= CATALOG VIEW STATE ================= */

  const location = useLocation();
  const initialCategoryFilter = location.state?.categoryFilter
    ? {
        key: resolveCatalogCategoryKey(location.state.categoryFilter),
        title: getCategoryTitle(location.state.categoryFilter),
      }
    : null;

  const initialCatalogView = location.state?.openCatalogView === "all" ? "all" : "categories";
  const [catalogView, setCatalogView] = useState(initialCatalogView);
  const [catalogSearchQuery, setCatalogSearchQuery] = useState("");
  const catalogSearchPlaceholder = t(
    "Поиск модели и вкуса",
    "Szukaj modelu i smaku"
  );
  const catalogSearchSizerRef = useRef(null);
  const [catalogSearchTextWidth, setCatalogSearchTextWidth] = useState(null);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState(
    initialCategoryFilter?.key ? initialCategoryFilter : null
  );

  useLayoutEffect(() => {
    const el = catalogSearchSizerRef.current;
    if (!el) return;

    const measure = () => {
      const w = Math.ceil(el.getBoundingClientRect().width);
      if (w > 0) setCatalogSearchTextWidth(w);
    };

    measure();

    let alive = true;
    const fontsReady = document.fonts?.ready;
    if (fontsReady) {
      fontsReady.then(() => {
        if (alive) measure();
      });
    }

    window.addEventListener("resize", measure);

    return () => {
      alive = false;
      window.removeEventListener("resize", measure);
    };
  }, [catalogSearchPlaceholder, lang]);
  const pendingOpenProductKey = useMemo(() => {
    const fromState = String(location.state?.openProductKey || "").trim();
    const fromUrl =
      new URLSearchParams(location.search).get("openProductKey")?.trim() || "";
    return fromState || fromUrl;
  }, [location.state?.openProductKey, location.search]);

  const pendingOpenFlavorKey = useMemo(() => {
    const fromUrl =
      new URLSearchParams(location.search).get("flavorKey")?.trim() || "";
    return fromUrl;
  }, [location.search]);

  const [initialEnterPlayed, setInitialEnterPlayed] = useState(false);
  useEffect(() => {
    if (!catalogReady || initialEnterPlayed) return;
    const t = setTimeout(() => setInitialEnterPlayed(true), 900);
    return () => clearTimeout(t);
  }, [catalogReady, initialEnterPlayed]);

  useEffect(() => {
    if (categoriesLoading || productsLoading) return;
    if (!categories.length && products.length > 0) {
      setCatalogView("all");
    }
  }, [
    categoriesLoading,
    productsLoading,
    categories.length,
    products.length,
  ]);

  const switchCatalog = (view) => {
    if (view === catalogView) {
      if (view === "categories") {
        setActiveCategoryFilter(null);
      }
      return;
    }

    // Instant swap — Apple-style crossfade handled purely in CSS on the
    // inner view (key change re-runs the single unified fade-in animation).
    setCatalogView(view);
    if (view === "categories") {
      setActiveCategoryFilter(null);
    }
  };

  const scrollToGiveawayCatalog = useCallback(() => {
    switchCatalog("all");
    window.setTimeout(() => {
      document
        .getElementById("giveaway-catalog-target")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 100);
  }, []);

  const openMerryMiNovelties = useCallback(() => {
    setActiveCategoryFilter(null);
    setCatalogSearchQuery(MERRY_MI_NEW_CATALOG_SEARCH);
    setCatalogView("all");
    window.setTimeout(() => {
      document
        .getElementById("giveaway-catalog-target")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 100);
  }, []);

  /* ================= NAVIGATION ================= */

  const navigate = useNavigate();

  useEffect(() => {
    if (location.state?.openCatalogView === "all") {
      setCatalogView("all");

      const nextFilter = location.state?.categoryFilter
        ? {
            key: resolveCatalogCategoryKey(location.state.categoryFilter),
            title: getCategoryTitle(location.state.categoryFilter),
          }
        : null;

      setActiveCategoryFilter(nextFilter?.key ? nextFilter : null);
    }

    const pendingSearch = String(location.state?.catalogSearch || "").trim();
    if (pendingSearch) {
      setActiveCategoryFilter(null);
      setCatalogSearchQuery(pendingSearch);
      setCatalogView("all");
    }

    if (!location.state?.scrollToCatalog && !pendingSearch) return undefined;

    const timer = window.setTimeout(() => {
      document.getElementById("giveaway-catalog-target")?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 180);

    return () => window.clearTimeout(timer);
  }, [location.state, location.key]);

  useEffect(() => {
    const openFromUrl = Boolean(
      new URLSearchParams(location.search).get("openProductKey")?.trim()
    );
    const openFromState = Boolean(location.state?.autoOpenProductModal);
    if (!openFromUrl && !openFromState) return;
    if (!pendingOpenProductKey) return;
    if (!Array.isArray(products) || !products.length) return;
    if (catalogView !== "all") return;
    if (autoOpenHandledProductKey === pendingOpenProductKey) return;

    const targetProduct = products.find(
      (p) => String(p?.productKey || "").trim() === pendingOpenProductKey
    );

    if (!targetProduct) return;

    setActiveProduct(targetProduct);
    setFlavorTasteFilters({ sweet: false, sour: false });
    setFlavorCoolingFilter("");
    setCartridgeHintOpen(false);
    setIsCheckoutClosing(false);
    setIsCheckoutOpen(true);

    if (pendingOpenFlavorKey) {
      const flavorMatch = (targetProduct.flavors || []).find(
        (row) =>
          String(row?.flavorKey || "").trim() === pendingOpenFlavorKey
      );
      if (flavorMatch) {
        setSelectedFlavor(flavorMatch);
      }
    }

    setAutoOpenHandledProductKey(pendingOpenProductKey);

    const cleanParams = new URLSearchParams(location.search);
    cleanParams.delete("openProductKey");
    cleanParams.delete("flavorKey");
    const nextQs = cleanParams.toString();
    window.history.replaceState(
      {},
      document.title,
      `${location.pathname}${nextQs ? `?${nextQs}` : ""}`
    );
  }, [
    location.state,
    location.search,
    location.pathname,
    pendingOpenProductKey,
    pendingOpenFlavorKey,
    products,
    catalogView,
    autoOpenHandledProductKey,
  ]);

  /* ================= CREATE ORDER ================= */

  // const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  // const [isCheckoutClosing, setIsCheckoutClosing] = useState(false);

  const resetCheckoutSheetDrag = () => {
    checkoutDragStateRef.current = {
      pointerId: null,
      startY: 0,
      currentY: 0,
      dragging: false,
    };
    checkoutDragOffsetRef.current = 0;
    clearCheckoutSheetDragTransform();

    setIsCheckoutDragging(false);
    setCheckoutDragOffset(0);
  };

  const handleCheckoutSheetPointerDown = (e) => {
    if (!isCheckoutOpen || isCheckoutClosing) return;

    const scrollEl = checkoutScrollRef.current;
    if (scrollEl && scrollEl.scrollTop > 0) return;

    checkoutDragStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      currentY: e.clientY,
      dragging: true,
    };

    checkoutDragOffsetRef.current = 0;
    clearCheckoutSheetDragTransform();
    setIsCheckoutDragging(true);
    setCheckoutDragOffset(0);

    if (typeof e.currentTarget?.setPointerCapture === "function") {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handleCheckoutSheetPointerMove = (e) => {
    const st = checkoutDragStateRef.current;
    if (!st.dragging || st.pointerId !== e.pointerId) return;

    const dyRaw = Math.max(0, e.clientY - st.startY);
    const dy = dyRaw > 140 ? 140 + (dyRaw - 140) * 0.32 : dyRaw;

    st.currentY = e.clientY;
    checkoutDragOffsetRef.current = dy;
    applyCheckoutSheetDragTransform(dy);
  };

  const handleCheckoutSheetPointerEnd = (e) => {
    const st = checkoutDragStateRef.current;
    if (!st.dragging || st.pointerId !== e.pointerId) return;

    const dy = Math.max(0, st.currentY - st.startY);
    const shouldClose = dy > 120;

    checkoutDragStateRef.current = {
      pointerId: null,
      startY: 0,
      currentY: 0,
      dragging: false,
    };

    if (typeof e.currentTarget?.releasePointerCapture === "function") {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }

    clearCheckoutSheetDragTransform();

    if (shouldClose) {
      setIsCheckoutDragging(false);
      setCheckoutDragOffset(window.innerHeight || 900);

      setTimeout(() => {
        closeCheckout();
      }, 260);
    } else {
      setIsCheckoutDragging(false);
      setCheckoutDragOffset(0);
    }
  };

  const closeCheckout = () => {
    if (isCheckoutClosing) return;

    setIsCheckoutClosing(true);

    setTimeout(() => {
      setIsCheckoutOpen(false);
      checkoutPrefillDoneRef.current = false;
      setIsCheckoutClosing(false);
      setOrderFlavors([]);
      setSelectedFlavor(null);
      setFlavorTasteFilters({ sweet: false, sour: false });
      setFlavorCoolingFilter("");
      setCartridgeHintOpen(false);
      setShowPostAddOverlay(false);
      setLastShownCashbackPercent(0);
      setBaseCartTotalForCashback(0);
      setBaseCartLiquidQtyForSmartPrice(0);
      setShowDiscountOverlay(false);
      stopPostAddFx();
      resetCheckoutSheetDrag();
    }, 300);
  };

  // helper: stable id for flavor (works for both old and new backend)
  const getFlavorId = (f) => String(f?._id || f?.flavorKey || f?.id || "");


const [headerPingFlags, setHeaderPingFlags] = useState({
  cart: false,
});


const refreshHeaderPingFlags = async () => {
  const telegramId = getEffectiveTelegramId();

  let hasCartPing = false;

  try {
    const cartData = await getCart().catch(() => null);
    const cartItems = Array.isArray(cartData?.items) ? cartData.items : [];

    hasCartPing = Array.isArray(cartItems) && cartItems.length > 0;
  } catch {
    hasCartPing = false;
  }

  setHeaderPingFlags({
    cart: hasCartPing,
  });
};

useEffect(() => {
  refreshHeaderPingFlags();
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [user?.telegramId]);

useEffect(() => {
  const onStorage = () => {
    refreshHeaderPingFlags();
  };

  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [user?.telegramId]);

const headerPingConfig = headerPingFlags.cart
  ? { icon: buyIcon, className: "cart" }
  : null;

  const addCurrentOrderToCart = async () => {
    if (addToCartSubmitting) return;
    if (!activeProduct) return;
    if (!orderFlavors.length) return;

    setAddToCartSubmitting(true);

    try {
      if (!stockContextId) {
        haptic.heavy();
        showTgAlert(
          t(
            "Сначала выберите точку самовывоза или склад доставки.",
            "Najpierw wybierz punkt odbioru lub magazyn dostawy."
          )
        );
        return;
      }

      if (deliveryType === "pickup") {
        const selectedPickupPoint = pickupPoint || null;
        const accept = canAcceptOrdersToday(selectedPickupPoint, new Date());

        if (!accept.ok) {
          const otherAvailablePoints = (pickupPoints || []).filter((p) => {
            if (!p?._id || String(p._id) === String(selectedPickupPoint?._id)) return false;
            if (p?.isActive === false) return false;
            if (!isPickupPointKey(p)) return false;
            return canAcceptOrdersToday(p, new Date()).ok;
          });

          const nextLabel = formatNextOpenLabel(
            getNextDayOpenInfo(selectedPickupPoint, new Date()),
            t
          );

          const pointsText = otherAvailablePoints.length
            ? `\n\n${t("Доступные сегодня точки:", "Punkty dostępne dziś:")}\n${otherAvailablePoints
                .map((p) => `• ${p.title || p.address || t("Точка самовывоза", "Punkt odbioru")}`)
                .join("\n")}`
            : `\n\n${t(
                "Сегодня все точки уже закрыты. Новый день и график — после 00:00.",
                "Dziś wszystkie punkty są już zamknięte. Nowy dzień i grafik — po 00:00."
              )}`;

          haptic.heavy();
          showTgAlert(
            t(
              `Точка «${selectedPickupPoint?.title || selectedPickupPoint?.address || "Точка самовывоза"}» сегодня уже недоступна.${nextLabel ? ` ${nextLabel}.` : ""}${pointsText}`,
              `Punkt „${selectedPickupPoint?.title || selectedPickupPoint?.address || "Punkt odbioru"}” jest dziś niedostępny.${nextLabel ? ` ${nextLabel}.` : ""}${pointsText}`
            )
          );
          setPickupPoint(null);
          return;
        }
      } else if (deliveryType === "delivery") {
        const warehouse = (pickupPoints || []).find((p) => {
          const key = String(p?.key || "")
            .trim()
            .toLowerCase()
            .replace(/,+$/, "");
          return deliveryMethod === "inpost" ? key === "delivery-2" : key === "delivery";
        });
        if (!canAcceptOrdersToday(warehouse, new Date()).ok) {
          haptic.heavy();
          showTgAlert(
            t(
              "Доставка сегодня уже недоступна по графику. Новый день — после 00:00.",
              "Dostawa jest dziś niedostępna według grafiku. Nowy dzień — po 00:00."
            )
          );
          return;
        }
      }

      const shortages = [];
      for (const row of orderFlavors) {
        const fl = row?.flavor;
        if (!fl) continue;

        const want = Number(row?.qty || 1);
        const have = getAvailableQtyForContext(fl, stockContextId);

        if (want > have) {
          shortages.push(
            t(
              `• ${String(fl?.label || fl?.flavorKey || "Вкус")}: нужно ${want}, доступно ${have}`,
              `• ${String(fl?.label || fl?.flavorKey || "Smak")}: potrzeba ${want}, dostępne ${have}`
            )
          );
        }
      }

      if (shortages.length) {
        haptic.heavy();
        showTgAlert(
          t("⚠️ Не хватает наличия для этого склада.", "⚠️ Brakuje dostępnego stanu dla tego magazynu.") +
            "\n\n" +
            shortages.join("\n") +
            "\n\n" +
            t("Уменьшите количество или выберите другой вкус.", "Zmniejsz ilość lub wybierz inny smak.")
        );
        return;
      }

      const telegramId = getEffectiveTelegramId();

      // 1) текущая корзина (API или localStorage для гостя)
      const cart = await getCart();

      const existing = Array.isArray(cart?.items) ? cart.items : [];
      const hasExistingItems = existing.length > 0;

      // 🚨 Проверка конфликта способа получения
      if (hasExistingItems) {
        const lockedType =
          cart?.checkoutDeliveryType ||
          (cart?.checkoutPickupPointId ? "pickup" : "delivery");

        const lockedMethod = cart?.checkoutDeliveryMethod || "courier";
        const lockedPickupId = cart?.checkoutPickupPointId
          ? String(cart.checkoutPickupPointId)
          : null;

        const currentPickupId = pickupPoint?._id
          ? String(pickupPoint._id)
          : null;

        const typeChanged = deliveryType !== lockedType;
        const methodChanged =
          deliveryType === "delivery" &&
          lockedType === "delivery" &&
          deliveryMethod !== lockedMethod;

        const pickupChanged =
          deliveryType === "pickup" &&
          lockedType === "pickup" &&
          currentPickupId !== lockedPickupId;

        if (typeChanged || methodChanged || pickupChanged) {
          haptic.heavy();
          alert(
            t(
              "⚠️ Для этой корзины уже выбран способ получения заказа.\n\nЧтобы изменить его скорректируйте способ получения в корзине или завершите текущий заказ и создайте новый.",
              "⚠️ Dla tego koszyka sposób odbioru zamówienia został już wybrany.\n\nAby go zmienić, popraw sposób odbioru w koszyku albo zakończ bieżące zamówienie i utwórz nowe."
            )
          );
          return;
        }
      }

      const selectedPickupPointId = pickupPoint?._id || null;
      const cartPickupPointId = cart?.checkoutPickupPointId || null;

      const nextCheckoutDeliveryType = hasExistingItems
        ? (cart?.checkoutDeliveryType || (cartPickupPointId ? "pickup" : "delivery"))
        : deliveryType;

      const nextCheckoutDeliveryMethod = hasExistingItems
        ? (cart?.checkoutDeliveryMethod || "courier")
        : (deliveryType === "delivery" ? deliveryMethod : null);

      const nextCheckoutPickupPointId =
        nextCheckoutDeliveryType === "pickup"
          ? (cartPickupPointId || selectedPickupPointId)
          : (cartPickupPointId || null);

      const nextCourierAddress = String(cart?.courierAddress || "").trim();
      const nextInpostData = cart?.inpostData || null;
      const nextArrivalTime = String(cart?.arrivalTime || "").trim();
      const nextDeliveryTimeWindow = String(cart?.deliveryTimeWindow || "").trim();

      const prodKey = String(activeProduct.productKey || "");

      const newItems = orderFlavors.map(({ flavor, qty }) => {
        const flavorKey = String(flavor?.flavorKey || "");
        return {
          productKey: prodKey,
          flavorKey,
          qty: Number(qty || 1),
          unitPrice: Number(activeProduct.price || 0),
          flavorLabel: flavor?.label || "",
          gradient: Array.isArray(flavor?.gradient) ? flavor.gradient.slice(0, 2) : [],
        };
      });

      const keyOf = (it) => `${it.productKey}__${it.flavorKey}`;
      const map = new Map(existing.map((it) => [keyOf(it), { ...it }]));

      for (const ni of newItems) {
        const k = keyOf(ni);
        const cur = map.get(k);
        if (!cur) map.set(k, ni);
        else map.set(k, { ...cur, qty: Number(cur.qty || 0) + Number(ni.qty || 0) });
      }

      const merged = Array.from(map.values());

const forceCheckoutSelection = !hasExistingItems;

// Fire saveCart without awaiting so we can navigate instantly.
// CartPage will await this same promise (via the pendingCart buffer) before
// running its getCart hydration, so it still sees the canonical server state.
const savePromise = saveCart(
  telegramId,
  merged,
  nextCheckoutPickupPointId,
  nextCheckoutDeliveryType,
  nextCheckoutDeliveryMethod,
  forceCheckoutSelection,
  {
    courierAddress: nextCourierAddress,
    inpostData: nextInpostData,
    arrivalTime: nextArrivalTime,
    deliveryTimeWindow: nextDeliveryTimeWindow,
  }
).catch((e) => {
  const msg = String(e?.message || "").trim();
  const meta = e?.meta || null;

  console.error("addCurrentOrderToCart saveCart error", {
    message: msg,
    meta,
    error: e,
    merged,
    nextCheckoutDeliveryType,
    nextCheckoutDeliveryMethod,
    nextCheckoutPickupPointId,
  });

  haptic.heavy();

  if (msg === "OUT_OF_STOCK" || msg === "RESERVE_CONFLICT") {
    showTgAlert(
      t(
        "Кто-то уже успел купить этот товар. Попробуйте уменьшить количество или выбрать другой вкус.",
        "Ktoś już zdążył kupić ten towar. Spróbuj zmniejszyć ilość lub wybrać inny smak."
      )
    );
  } else {
    showTgAlert(msg || t("Не удалось добавить товар в корзину", "Nie udało się dodać produktu do koszyka"));
  }

  // Re-throw so any awaiter (e.g. CartPage) can react too.
  throw e;
});

const productSnapshot = {
  title1: String(activeProduct?.title1 || ""),
  title2: String(activeProduct?.title2 || ""),
  cardBgUrl: String(activeProduct?.cardBgUrl || ""),
  cardDuckUrl: String(activeProduct?.cardDuckUrl || ""),
  cardImageUrl: String(activeProduct?.cardImageUrl || ""),
  orderImgUrl: String(activeProduct?.orderImgUrl || ""),
  orderImageUrl: String(activeProduct?.orderImageUrl || ""),
  classCardDuck: String(activeProduct?.classCardDuck || ""),
  newBadge: String(activeProduct?.newBadge || ""),
};

const mergedWithSnapshots = merged.map((item) =>
  String(item?.productKey || "").trim() === prodKey
    ? { ...item, __snapshot: productSnapshot }
    : item
);

// Pre-seed CartPage via module buffer so the cart renders immediately
// with the freshly merged items (no empty-cart flash, no loading delay).
setPendingCart({
  items: applyMerryOnePlusOne(mergedWithSnapshots),
  savePromise,
  checkoutPickupPointId: nextCheckoutPickupPointId,
  checkoutDeliveryType: nextCheckoutDeliveryType,
  checkoutDeliveryMethod: nextCheckoutDeliveryMethod,
  courierAddress: nextCourierAddress,
  inpostData: nextInpostData,
  arrivalTime: nextArrivalTime,
  deliveryTimeWindow: nextDeliveryTimeWindow,
});

haptic.heavy();
preloadProductVisuals(activeProduct);
closeCheckout();
navigate("/cart");
      } finally {
        setAddToCartSubmitting(false);
      }
    };


  const isLiquidProduct = (product) => isLiquidSmartPriceProduct(product);

  const isDisposableSmartPriceProduct = (product) =>
    isDisposableSmartPriceProductFn(product);

  const isCartridgeSmartPriceProduct = (product) =>
  String(product?.categoryKey || "").trim().toLowerCase() === "cartridges";

  const getLiquidQtyInCurrentModal = (rows) =>
    (Array.isArray(rows) ? rows : []).reduce(
      (sum, row) => sum + Math.max(0, Number(row?.qty || 0)),
      0
    );

  const getDisposableQtyInCurrentModal = (rows) =>
    (Array.isArray(rows) ? rows : []).reduce(
      (sum, row) => sum + Math.max(0, Number(row?.qty || 0)),
      0
    );

  const getCartridgeQtyInCurrentModal = (rows) =>
    (Array.isArray(rows) ? rows : []).reduce(
      (sum, row) => sum + Math.max(0, Number(row?.qty || 0)),
      0
    );

  const getLiquidQtyFromCartItems = (items) =>
    (Array.isArray(items) ? items : []).reduce((sum, item) => {
      const product = products.find(
        (p) => String(p?.productKey || "") === String(item?.productKey || "")
      );

      if (!isLiquidSmartPriceProduct(product)) return sum;
      if (isSalePromoProduct(product)) return sum;

      return sum + Math.max(0, Number(item?.qty || 0));
    }, 0);

  const getDisposableQtyFromCartItems = (items) =>
    (Array.isArray(items) ? items : []).reduce((sum, item) => {
      const product = products.find(
        (p) => String(p?.productKey || "") === String(item?.productKey || "")
      );

      if (!isDisposableSmartPriceProduct(product)) return sum;
      if (isSalePromoProduct(product)) return sum;

      return sum + Math.max(0, Number(item?.qty || 0));
    }, 0);

  const getCartridgeQtyFromCartItems = (items) =>
    (Array.isArray(items) ? items : []).reduce((sum, item) => {
      const product = products.find(
        (p) => String(p?.productKey || "") === String(item?.productKey || "")
      );

      if (!isCartridgeSmartPriceProduct(product)) return sum;
      if (isSalePromoProduct(product)) return sum;

      return sum + Math.max(0, Number(item?.qty || 0));
    }, 0);

  const getProjectedLiquidQtyForSmartPrice = (qtyInModal, baseQtyOverride = null) => {
    const baseQty =
      baseQtyOverride === null || baseQtyOverride === undefined
        ? Number(baseCartLiquidQtyForSmartPrice || 0)
        : Number(baseQtyOverride || 0);

    return baseQty + Math.max(0, Number(qtyInModal || 0));
  };

  const getProjectedDisposableQtyForSmartPrice = (qtyInModal, baseQtyOverride = null) => {
    const baseQty =
      baseQtyOverride === null || baseQtyOverride === undefined
        ? 0
        : Number(baseQtyOverride || 0);

    return baseQty + Math.max(0, Number(qtyInModal || 0));
  };

  const getProjectedCartridgeQtyForSmartPrice = (qtyInModal, baseQtyOverride = null) => {
    const baseQty =
      baseQtyOverride === null || baseQtyOverride === undefined
        ? 0
        : Number(baseQtyOverride || 0);

    return baseQty + Math.max(0, Number(qtyInModal || 0));
  };

  // const getLiquidSmartPriceAlertText = (totalLiquidQty) => {
  //   const qty = Math.max(0, Number(totalLiquidQty || 0));

  //   if (qty <= 0) {
  //     return t(
  //       "Добавьте 2 любые жидкости — и каждая станет дешевле на 5 zł.",
  //       "Dodaj 2 dowolne liquidy — a każdy będzie tańszy o 5 zł."
  //     );
  //   }
  //   if (qty === 1) {
  //     return t(
  //       "Добавьте всего 1  жидкость — и каждая станет дешевле на 5 zł",
  //       "Dodaj jeszcze tylko 1 liquid — a każdy będzie tańszy o 5 zł."
  //     );
  //   }
  //   if (qty === 2) {
  //     return t(
  //       "Добавьте всего 1  жидкость — и каждая станет дешевле на 10 zł",
  //       "Dodaj jeszcze tylko 1 liquid — a każdy będzie tańszy o 10 zł."
  //     );
  //   }
  //   if (qty === 3) {
  //     return t(
  //       "Добавьте всего 2  жидкости — и каждая станет дешевле на 15 zł",
  //       "Dodaj jeszcze 2 liquidy — a każdy będzie tańszy o 15 zł."
  //     );
  //   }
  //   if (qty === 4) {
  //     return t(
  //       "Добавьте всего 1  жидкость — и каждая станет дешевле на 15 zł",
  //       "Dodaj jeszcze tylko 1 liquid — a każdy będzie tańszy o 15 zł."
  //     );
  //   }

  //   return t(
  //     "У вас максимальная смарт-скидка: 15 zł на каждую жидкость.",
  //     "Masz maksymalną smart-zniżkę: 15 zł na każdy liquid."
  //   );
  // };

  // const getDisposableSmartPriceAlertText = (totalDisposableQty) => {
  //   const qty = Math.max(0, Number(totalDisposableQty || 0));

  //   if (qty <= 0) {
  //     return t(
  //       "Добавьте всего 2 курилки — и каждая станет дешевле на 5 zł. В смарт-цене участвуют все курилки, кроме 1.5k и 2k.",
  //       "Dodaj jeszcze 2 jednorazówki — a każda będzie tańsza o 5 zł. W smart-cenie biorą udział wszystkie jednorazówki oprócz 1.5k i 2k."
  //     );
  //   }
  //   if (qty === 1) {
  //     return t(
  //       "Добавьте всего 1 курилку — и каждая станет дешевле на 5 zł. В смарт-цене участвуют все курилки, кроме 1.5k и 2k.",
  //       "Dodaj jeszcze tylko 1 jednorazówkę — a każda będzie tańsza o 5 zł. W smart-cenie biorą udział wszystkie jednorazówki oprócz 1.5k i 2k."
  //     );
  //   }
  //   if (qty === 2) {
  //     return t(
  //       "Добавьте всего 1 курилку — и каждая станет дешевле на 10 zł. В смарт-цене участвуют все курилки, кроме 1.5k и 2k.",
  //       "Dodaj jeszcze tylko 1 jednorazówkę — a każda będzie tańsza o 10 zł. W smart-cenie biorą udział wszystkie jednorazówki oprócz 1.5k i 2k."
  //     );
  //   }
  //   if (qty === 3) {
  //     return t(
  //       "Добавьте всего 2 курилки — и каждая станет дешевле на 15 zł. В смарт-цене участвуют все курилки, кроме 1.5k и 2k.",
  //       "Dodaj jeszcze 2 jednorazówki — a każda będzie tańsza o 15 zł. W smart-cenie biorą udział wszystkie jednorazówki oprócz 1.5k i 2k."
  //     );
  //   }
  //   if (qty === 4) {
  //     return t(
  //       "Добавьте всего 1 курилку — и каждая станет дешевле на 15 zł. В смарт-цене участвуют все курилки, кроме 1.5k и 2k.",
  //       "Dodaj jeszcze tylko 1 jednorazówkę — a każda będzie tańsza o 15 zł. W smart-cenie biorą udział wszystkie jednorazówki oprócz 1.5k i 2k."
  //     );
  //   }

  //   return t(
  //     "У вас максимальная смарт-скидка: 15 zł на каждую курилку. В смарт-цене участвуют все курилки, кроме 1.5k и 2k.",
  //     "Masz maksymalną smart-zniżkę: 15 zł na każdą jednorazówkę. W smart-cenie biorą udział wszystkie jednorazówki oprócz 1.5k i 2k."
  //   );
  // };

  // const getCartridgeSmartPriceAlertText = (totalCartridgeQty) => {
  //   const qty = Math.max(0, Number(totalCartridgeQty || 0));

  //   if (qty <= 0) {
  //     return t(
  //       "1 картридж — 30 zł. Добавьте ещё 1 картридж — и цена станет 25 zł за штуку.",
  //       "1 kartridż — 30 zł. Dodaj jeszcze 1 kartridż — a cena wyniesie 25 zł za sztukę."
  //     );
  //   }
  //   if (qty === 1) {
  //     return t(
  //       "Добавьте ещё 1 картридж — и цена станет 25 zł за штуку.",
  //       "Dodaj jeszcze 1 kartridż — a cena wyniesie 25 zł za sztukę."
  //     );
  //   }
  //   if (qty === 2) {
  //     return t(
  //       "Добавьте ещё 1 картридж — и цена станет 23 zł за штуку.",
  //       "Dodaj jeszcze 1 kartridż — a cena wyniesie 23 zł za sztukę."
  //     );
  //   }
  //   if (qty === 3) {
  //     return t(
  //       "Добавьте ещё 2 картриджа — и цена станет 20 zł за штуку.",
  //       "Dodaj jeszcze 2 kartridże — a cena wyniesie 20 zł za sztukę."
  //     );
  //   }
  //   if (qty === 4) {
  //     return t(
  //       "Добавьте ещё 1 картридж — и цена станет 20 zł за штуку.",
  //       "Dodaj jeszcze 1 kartridż — a cena wyniesie 20 zł za sztukę."
  //     );
  //   }

  //   return t(
  //     "У вас максимальная смарт-цена: 20 zł за картридж.",
  //     "Masz maksymalną smart-cenę: 20 zł za kartridż."
  //   );
  // };

  const addSelectedFlavorToOrder = async () => {
    haptic.light();
    if (!selectedFlavor) return;

    const flavor = selectedFlavor;

    if (!stockContextId) {
      haptic.heavy();
      showTgAlert(
        t(
          "Сначала выберите точку самовывоза или способ доставки.",
          "Najpierw wybierz punkt odbioru lub sposób dostawy."
        )
      );
      return;
    }

    const available = getAvailableQtyForContext(flavor, stockContextId);
    if (available <= 0) {
      haptic.heavy();
      showTgAlert(
        t(
          "Этого вкуса сейчас нет в наличии для желаемого склада.",
          "Tego smaku nie ma teraz w magazynie dla wybranego sposobu odbioru."
        )
      );
      return;
    }

    // const isFirstAdd = orderFlavors.length === 0;

    const shouldShowLiquidSmartPriceWarning =
      isLiquidProduct(activeProduct) && !isSalePromoProduct(activeProduct);
    const shouldShowDisposableSmartPriceWarning =
      isDisposableSmartPriceProduct(activeProduct) && !isSalePromoProduct(activeProduct);
    const shouldShowCartridgeSmartPriceWarning =
      isCartridgeSmartPriceProduct(activeProduct) && !isSalePromoProduct(activeProduct);

    let latestBaseCartLiquidQty = Number(baseCartLiquidQtyForSmartPrice || 0);
    let latestBaseCartDisposableQty = 0;
    let latestBaseCartCartridgeQty = 0;

    if (
      shouldShowLiquidSmartPriceWarning ||
      shouldShowDisposableSmartPriceWarning ||
      shouldShowCartridgeSmartPriceWarning
    ) {
      try {
        const telegramId = getEffectiveTelegramId();
        if (telegramId) {
          const liveCart = await getCart();

          if (shouldShowLiquidSmartPriceWarning) {
            latestBaseCartLiquidQty = getLiquidQtyFromCartItems(liveCart?.items || []);
            setBaseCartLiquidQtyForSmartPrice(latestBaseCartLiquidQty);
          }

          if (shouldShowDisposableSmartPriceWarning) {
            latestBaseCartDisposableQty = getDisposableQtyFromCartItems(liveCart?.items || []);
          }

          if (shouldShowCartridgeSmartPriceWarning) {
            latestBaseCartCartridgeQty = getCartridgeQtyFromCartItems(liveCart?.items || []);
          }
        }
      } catch (e) {
        console.error("smart-price base qty refresh error", e);
      }
    }

    const selId = getFlavorId(flavor);
    const idx = orderFlavors.findIndex(
      (x) => String(x.flavor?._id || x.flavor?.flavorKey || "") === selId
    );

    let nextRows;

    if (idx !== -1) {
      const next = [...orderFlavors];
      const curQty = Number(next[idx].qty || 1);
      const nextQty = Math.min(curQty + 1, available);

      if (nextQty === curQty) {
        haptic.heavy();
        showQtyLimitWarning(flavor, available);
        return;
      }

      next[idx] = { ...next[idx], qty: nextQty };
      nextRows = next;
    } else {
      nextRows = [...orderFlavors, { flavor, qty: Math.min(1, available) }];
    }

    setSelectedFlavor(flavor);
    setOrderFlavors(nextRows);

    if (shouldShowLiquidSmartPriceWarning) {
      const nextLiquidQtyInModal = getLiquidQtyInCurrentModal(nextRows);
      const projectedLiquidQtyForAlert = getProjectedLiquidQtyForSmartPrice(
        nextLiquidQtyInModal,
        latestBaseCartLiquidQty
      );

      showTgAlert(getLiquidSmartPriceAlertText(projectedLiquidQtyForAlert));
    }

    if (shouldShowDisposableSmartPriceWarning) {
      const nextDisposableQtyInModal = getDisposableQtyInCurrentModal(nextRows);
      const projectedDisposableQtyForAlert = getProjectedDisposableQtyForSmartPrice(
        nextDisposableQtyInModal,
        latestBaseCartDisposableQty
      );

      showTgAlert(getDisposableSmartPriceAlertText(projectedDisposableQtyForAlert));
    }

    if (shouldShowCartridgeSmartPriceWarning) {
      const nextCartridgeQtyInModal = getCartridgeQtyInCurrentModal(nextRows);
      const projectedCartridgeQtyForAlert = getProjectedCartridgeQtyForSmartPrice(
        nextCartridgeQtyInModal,
        latestBaseCartCartridgeQty
      );

      showTgAlert(getCartridgeSmartPriceAlertText(projectedCartridgeQtyForAlert));
    }

    // setOrderFlavors((prev) => {
    //   const selId = getFlavorId(selectedFlavor)
    //   const idx = prev.findIndex(
    //     (x) => String(x.flavor?._id || x.flavor?.flavorKey || "") === selId
    //   );

    //   if (idx !== -1) {
    //     const next = [...prev];
    //     const curQty = Number(next[idx].qty || 1);
    //     const nextQty = Math.min(curQty + 1, available);

    //     if (nextQty === curQty) {
    //       haptic.heavy();
    //       showQtyLimitWarning(selectedFlavor, available);
    //       return prev; // не меняем state
    //     }

    //   next[idx] = { ...next[idx], qty: nextQty };
    //   nextLiquidQtyInModal = getLiquidQtyInCurrentModal(next);
    //   projectedLiquidQtyForAlert = getProjectedLiquidQtyForSmartPrice(
    //     nextLiquidQtyInModal,
    //     latestBaseCartLiquidQty
    //   );
    //   return next;
    //   }

    //   const next = [...prev, { flavor: selectedFlavor, qty: Math.min(1, available) }];
    //   nextLiquidQtyInModal = getLiquidQtyInCurrentModal(next);
    //   projectedLiquidQtyForAlert = getProjectedLiquidQtyForSmartPrice(
    //     nextLiquidQtyInModal,
    //     latestBaseCartLiquidQty
    //   );
    //   return next;
    // });

    // if (shouldShowLiquidSmartPriceWarning) {
    //   showTgAlert(getLiquidSmartPriceAlertText(projectedLiquidQtyForAlert));
    // }

    // if (isFirstAdd) {
    //   Show overlay content and play FX once (Telegram mobile audio requires user gesture)
    //   setShowPostAddOverlay(true);
    //   startPostAddFxOnce();
    // }
  };

  const incFlavorQty = async (flavorId) => {
    haptic.light();

    if (!stockContextId) {
      haptic.heavy();
      showTgAlert(
        t(
          "Сначала выберите точку самовывоза или способ доставки.",
          "Najpierw wybierz punkt odbioru lub sposób dostawy."
        )
      );
      return;
    }

    const row = orderFlavors.find(
      (x) => String(x.flavor?._id || x.flavor?.flavorKey || "") === String(flavorId)
    );
    if (!row) return;

    const available = getAvailableQtyForContext(row.flavor, stockContextId);
    const curQty = Number(row.qty || 1);

    if (available > 0 && curQty >= available) {
      haptic.heavy();
      showQtyLimitWarning(row.flavor, available);
      return;
    }

    if (available <= 0) {
      haptic.heavy();
      showTgAlert(
        t(
          "Этого вкуса сейчас нет в наличии для выбранного склада.",
          "Tego smaku nie ma teraz w magazynie dla wybranego magazynu."
        )
      );
      return;
    }

    const shouldShowLiquidSmartPriceWarning =
      isLiquidProduct(activeProduct) && !isSalePromoProduct(activeProduct);
    const shouldShowDisposableSmartPriceWarning =
      isDisposableSmartPriceProduct(activeProduct) && !isSalePromoProduct(activeProduct);
    const shouldShowCartridgeSmartPriceWarning =
      isCartridgeSmartPriceProduct(activeProduct) && !isSalePromoProduct(activeProduct);

    let latestBaseCartLiquidQty = Number(baseCartLiquidQtyForSmartPrice || 0);
    let latestBaseCartDisposableQty = 0;
    let latestBaseCartCartridgeQty = 0;

    if (
      shouldShowLiquidSmartPriceWarning ||
      shouldShowDisposableSmartPriceWarning ||
      shouldShowCartridgeSmartPriceWarning
    ) {
      try {
        const telegramId = getEffectiveTelegramId();
        if (telegramId) {
          const liveCart = await getCart();

          if (shouldShowLiquidSmartPriceWarning) {
            latestBaseCartLiquidQty = getLiquidQtyFromCartItems(liveCart?.items || []);
            setBaseCartLiquidQtyForSmartPrice(latestBaseCartLiquidQty);
          }

          if (shouldShowDisposableSmartPriceWarning) {
            latestBaseCartDisposableQty = getDisposableQtyFromCartItems(liveCart?.items || []);
          }

          if (shouldShowCartridgeSmartPriceWarning) {
            latestBaseCartCartridgeQty = getCartridgeQtyFromCartItems(liveCart?.items || []);
          }
        }
      } catch (e) {
        console.error("smart-price base qty refresh error", e);
      }
    }

    const nextRows = orderFlavors.map((x) => {
      const id = String(x.flavor?._id || x.flavor?.flavorKey || "");
      if (id !== String(flavorId)) return x;
      return { ...x, qty: Math.min(curQty + 1, available) };
    });

    setOrderFlavors(nextRows);

    if (shouldShowLiquidSmartPriceWarning) {
      const nextLiquidQtyInModal = getLiquidQtyInCurrentModal(nextRows);
      const projectedLiquidQtyForAlert = getProjectedLiquidQtyForSmartPrice(
        nextLiquidQtyInModal,
        latestBaseCartLiquidQty
      );

      showTgAlert(getLiquidSmartPriceAlertText(projectedLiquidQtyForAlert));
    }

    if (shouldShowDisposableSmartPriceWarning) {
      const nextDisposableQtyInModal = getDisposableQtyInCurrentModal(nextRows);
      const projectedDisposableQtyForAlert = getProjectedDisposableQtyForSmartPrice(
        nextDisposableQtyInModal,
        latestBaseCartDisposableQty
      );

      showTgAlert(getDisposableSmartPriceAlertText(projectedDisposableQtyForAlert));
    }

    if (shouldShowCartridgeSmartPriceWarning) {
      const nextCartridgeQtyInModal = getCartridgeQtyInCurrentModal(nextRows);
      const projectedCartridgeQtyForAlert = getProjectedCartridgeQtyForSmartPrice(
        nextCartridgeQtyInModal,
        latestBaseCartCartridgeQty
      );

      showTgAlert(getCartridgeSmartPriceAlertText(projectedCartridgeQtyForAlert));
    }
  };

  const decFlavorQty = (flavorId) => {
    haptic.light();
    setOrderFlavors((prev) => {
      const next = prev.map((x) =>
        String(x.flavor?._id || x.flavor?.flavorKey || "") === String(flavorId)
          ? { ...x, qty: x.qty - 1 }
          : x
      );
      return next.filter((x) => x.qty > 0);
    });
  };

  const removeFlavor = (flavorId) => {
    setOrderFlavors((prev) =>
      prev.filter(
        (x) => String(x.flavor?._id || x.flavor?.flavorKey || "") !== String(flavorId)
      )
    );
  };

  const [deliveryType, setDeliveryType] = useState("pickup");

  // delivery: courier / inpost
  const [deliveryMethod, setDeliveryMethod] = useState("courier"); // "courier" | "inpost"
  const [inpostStep, setInpostStep] = useState(1); // 1 | 2

  // чтобы при каждом открытии оформления префилл применялся один раз
  const checkoutPrefillDoneRef = useRef(false);

  const goInpostNext = () => {
    haptic.light();
    const addr = String(deliveryAddress || "").trim();
    if (!addr) {
      haptic.heavy();
      openAddressEditor(); // чтобы сразу открылся ввод
      return;
    }
    setInpostStep(2);
    setIsAddressEditing(false);
  };

  const goInpostBack = () => {
    haptic.light();
    setInpostStep(1);
  };

  // общий текст, но плейсхолдер будет разный
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [isAddressEditing, setIsAddressEditing] = useState(false);
  const addressInputRef = useRef(null);
  const isSavingAddressRef = useRef(false);
  const checkoutScrollRef = useRef(null);
  const addressViewportRafRef = useRef(0);

  const keepAddressInputInView = () => {
    const input = addressInputRef.current;
    if (!input) return;

    const scroller = checkoutScrollRef.current;
    const vv = window.visualViewport;
    const viewportH = vv?.height || window.innerHeight;

    const PAD = 38; // можно 32-44, я бы начал с 36
    const rect = input.getBoundingClientRect();
    const bottomLimit = viewportH - PAD;

    // если инпут уехал под клавиатуру — поднимаем скролл
    if (rect.bottom > bottomLimit) {
      const delta = rect.bottom - bottomLimit;
      if (scroller) scroller.scrollTop += delta;
      else window.scrollBy(0, delta);
      return;
    }

    // если слишком высоко — чуть опускаем
    if (rect.top < PAD) {
      const delta = rect.top - PAD;
      if (scroller) scroller.scrollTop += delta;
      else window.scrollBy(0, delta);
    }
  };

  const openAddressEditor = () => {
    haptic.light();

    // ВАЖНО: чтобы iOS открыл клавиатуру, focus должен быть в рамках того же тапа
    flushSync(() => {
      setIsAddressEditing(true);
    });

    const input = addressInputRef.current;
    if (input) {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }

      // показать курсор/каретку (иногда iOS без этого “не показывает”, будто не активен)
      try {
        const v = input.value || "";
        input.setSelectionRange(v.length, v.length);
      } catch {}
    }

    // во время анимации клавиатуры чуть подравниваем
    setTimeout(() => keepAddressInputInView(), 80);
  };

  useEffect(() => {
    if (!isAddressEditing) return;

    // стартовый "nudge"
    const t = setTimeout(() => {
      keepAddressInputInView();
    }, 60);

    const vv = window.visualViewport;
    if (!vv) return () => clearTimeout(t);

    const onVV = () => {
      if (addressViewportRafRef.current) return;
      addressViewportRafRef.current = requestAnimationFrame(() => {
        addressViewportRafRef.current = 0;
        keepAddressInputInView();
      });
    };

    vv.addEventListener("resize", onVV);
    vv.addEventListener("scroll", onVV);

    return () => {
      clearTimeout(t);
      if (addressViewportRafRef.current) {
        cancelAnimationFrame(addressViewportRafRef.current);
        addressViewportRafRef.current = 0;
      }
      vv.removeEventListener("resize", onVV);
      vv.removeEventListener("scroll", onVV);
    };
  }, [isAddressEditing]);

  const closeAddressEditor = () => {
    const el = checkoutScrollRef.current;
    const y = el ? el.scrollTop : 0;

    setIsAddressEditing(false);

    requestAnimationFrame(() => {
      if (checkoutScrollRef.current) checkoutScrollRef.current.scrollTop = y;
    });
  };

  const addressPlaceholder =
    deliveryMethod === "inpost"
      ? t("Укажите InPost (адрес/код пачкомата)", "Podaj InPost (adres / kod paczkomatu)")
      : t("Укажите адрес доставки", "Podaj adres dostawy");

  const [pickupPoint, setPickupPoint] = useState(null);
  const [isPickupOpen, setIsPickupOpen] = useState(false);


  useEffect(() => {
    // При смене типа получения сбрасываем зависимые состояния
    if (deliveryType === "delivery") {
      setPickupPoint(null);
      setIsPickupOpen(false);
    } else {
      setIsAddressEditing(false);
    }

    // ⚠️ Важно: при смене типа получения
    // сбрасываем выбранный вкус и список вкусов заказа,
    // т.к. наличие может отличаться между складами
    setSelectedFlavor(null);
    setOrderFlavors([]);
    setFlavorTasteFilters({ sweet: false, sour: false });
    setFlavorCoolingFilter("");
  }, [deliveryType]);

  useEffect(() => {
    // Если пользователь переключает метод доставки (courier / inpost),
    // тоже сбрасываем выбранный вкус и позиции,
    // т.к. склады доставки разные
    if (deliveryType === "delivery") {
      setSelectedFlavor(null);
      setOrderFlavors([]);
      setFlavorTasteFilters({ sweet: false, sour: false });
      setFlavorCoolingFilter("");
    }
  }, [deliveryMethod, deliveryType]);

  // const PICKUP_POINTS = [
  //   { id: "p1", label: "ul. Krucza 03, Śródmieście", available: true },
  //   { id: "p2", label: "ul. Opytków 7A, Praga-Południe", available: false },
  //   { id: "p3", label: "ul. Tagore’a 1, Mokotów", available: true },
  //   { id: "p4", label: "ul. Ordona-WSA, Wola", available: false },
  // ];

  // ================= PICKUP POINTS FROM API =================
  const [pickupPoints, setPickupPoints] = useState([]);

  // на всякий случай: если в базе key случайно "delivery," (с запятой)
  const normKey = (v) => String(v || "").trim().replace(/,+$/, "");

  // Усі активні точки самовивозу (закриті показуємо затемненими)
  const visiblePickupPoints = pickupPoints.filter((p) => {
    if (p?.isActive === false) return false;
    return isPickupPointKey(p);
  });

  const hasAcceptingPickup = visiblePickupPoints.some((p) =>
    isPointAcceptingOrders(p)
  );

  // Вкладки показуємо завжди, якщо точки/склади є в каталозі (навіть коли вже закриті на день)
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

  // Якщо вибрана точка вже після кінця зміни / вихідний — скинути вибір
  useEffect(() => {
    if (!pickupPoint) return;
    if (!isPointAcceptingOrders(pickupPoint)) {
      setPickupPoint(null);
    }
  }, [scheduleClock, pickupPoint, pickupPoints]);

  useEffect(() => {
    if (!hasAvailableDelivery && hasAvailablePickup) {
      setDeliveryType("pickup");
      return;
    }

    if (!hasAvailablePickup && hasAvailableDelivery) {
      setDeliveryType("delivery");
    }
  }, [hasAvailableDelivery, hasAvailablePickup]);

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

  // склады доставки
  const courierWarehouse = pickupPoints.find((p) => normKey(p?.key) === "delivery");
  const inpostWarehouse  = pickupPoints.find((p) => normKey(p?.key) === "delivery-2");

  const stockContextId =
    deliveryType === "pickup"
      ? pickupPoint?._id
      : deliveryMethod === "inpost"
        ? inpostWarehouse?._id
        : courierWarehouse?._id;

  // ================= STOCK HELPERS (context-aware availability) =================
  const getAvailableQtyForContext = (flavor, contextId) => {
    if (!contextId) return 0;
    const agg = getAggregatedStockForFlavor(flavor, contextId, pickupPoints);
    return agg.available;
  };

  const isFlavorOutOfStockForCurrentContext = (flavor) => {
    if (!flavor || !stockContextId) return false;
    return getAvailableQtyForContext(flavor, stockContextId) <= 0;
  };

  const openFlavorRestockNotify = (flavor) => {
    if (!flavor) return;
    haptic.light();
    if (!stockContextId) {
      showTgAlert(
        t(
          "Сначала выберите точку самовывоза или способ доставки.",
          "Najpierw wybierz punkt odbioru lub sposób dostawy."
        )
      );
      return;
    }
    if (isGuestBrowser || !getEffectiveTelegramId()) {
      showTgAlert(
        t(
          "Уведомления доступны при входе через Telegram.",
          "Powiadomienia są dostępne po zalogowaniu przez Telegram."
        )
      );
      return;
    }
    setRestockNotifyFlavor(flavor);
  };

  const matchesFlavorFilters = (flavor) => {
    const taste = String(flavor?.tasteTag || "").trim().toLowerCase();
    const cooling = String(flavor?.coolingTag || "").trim().toLowerCase();
    const selectedTastes = ["sweet", "sour"].filter(
      (tag) => flavorTasteFilters[tag]
    );
    if (selectedTastes.length && !selectedTastes.includes(taste)) return false;
    if (flavorCoolingFilter && cooling !== flavorCoolingFilter) return false;
    return true;
  };

  const getActiveProductFlavors = ({ applyFilters = true } = {}) => {
    const base = (activeProduct?.flavors || []).filter(
      (flavor) => flavor?.isActive !== false
    );
    if (!stockContextId) {
      const list = applyFilters ? base.filter(matchesFlavorFilters) : base;
      return list;
    }

    const listed = base.filter((flavor) =>
      isFlavorListedOnAssortmentForContext(flavor, stockContextId, pickupPoints)
    );

    const filtered = applyFilters
      ? listed.filter(matchesFlavorFilters)
      : listed;

    return filtered.slice().sort((a, b) => {
      const aOut = isFlavorOutOfStockForCurrentContext(a) ? 1 : 0;
      const bOut = isFlavorOutOfStockForCurrentContext(b) ? 1 : 0;
      if (aOut !== bOut) return aOut - bOut;

      const ai = getFlavorAssortmentSortIndexForContext(
        a,
        stockContextId,
        pickupPoints
      );
      const bi = getFlavorAssortmentSortIndexForContext(
        b,
        stockContextId,
        pickupPoints
      );
      if (ai !== bi) return ai - bi;
      return String(a?.label || "").localeCompare(String(b?.label || ""), "uk");
    });
  };

  const resetFlavorFilters = () => {
    setFlavorTasteFilters({ sweet: false, sour: false });
    setFlavorCoolingFilter("");
  };

  const hasFlavorTasteFilter = flavorTasteFilters.sweet || flavorTasteFilters.sour;

  const toggleFlavorTasteFilter = (value) => {
    setFlavorTasteFilters((prev) => ({ ...prev, [value]: !prev[value] }));
  };

  const toggleFlavorCoolingFilter = (value) => {
    setFlavorCoolingFilter((prev) => (prev === value ? "" : value));
  };

  const showFlavorAttributeFilters =
    Boolean(activeProduct) &&
    !isCartridgeProduct(activeProduct) &&
    !isPodProduct(activeProduct);

  const getFlavorDisplayLabel = (flavor) => {
    if (!stockContextId) return String(flavor?.label || "").trim();
    return getFlavorSheetLabelForContext(flavor, stockContextId, pickupPoints);
  };

  const showTgAlert = (text) => {
    try {
      const tg = window?.Telegram?.WebApp;
      if (tg?.showAlert) return tg.showAlert(String(text));
    } catch (_) {}
    alert(String(text));
  };

  const productLabelForAlert = () =>
    String(activeProduct?.titleModal || activeProduct?.title1 || activeProduct?.title2 || "Товар").trim();

  // Helper to resolve current stock context label
  const getStockContextLabel = () => {
    if (deliveryType === "pickup") {
      return pickupPoint?.title || pickupPoint?.address || t("самовывоз", "odbiór osobisty");
    }

    if (deliveryType === "delivery") {
      if (deliveryMethod === "inpost") {
        return t("Доставка — InPost", "Dostawa — InPost");
      }
      return t("Доставка — курьер", "Dostawa — kurier");
    }

    return t("выбранный склад", "wybrany magazyn");
  };

  const showQtyLimitWarning = (flavor, available) => {
    const prod = productLabelForAlert();
    const fl = String(flavor?.label || flavor?.flavorKey || t("Вкус", "Smak")).trim();

    const contextLabel = getStockContextLabel();

    showTgAlert(
      t(
        `⚠️ На складе ${contextLabel}, осталось:\n\n` +
          `${available} шт.${prod} — ${fl}\n\n` +
          `Вы можете выбрать другой вкус или оформить заказ на доступное количество.\n\n`,
        `⚠️ W magazynie ${contextLabel} pozostało:\n\n` +
          `${available} szt.${prod} — ${fl}\n\n` +
          `Możesz wybrać inny smak lub złożyć zamówienie na dostępną ilość.\n\n`
      )
    );
  };

  const [pickupPointsLoading, setPickupPointsLoading] = useState(true);

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const r = await fetch(`${API_URL}/pickup-points`);
        const data = await r.json();

        if (!alive) return;

        const list = Array.isArray(data)
          ? data
          : (data.pickupPoints || []);

        setPickupPoints(list);
      } catch (e) {
        console.error("Failed to load pickup points:", e);
        if (alive) setPickupPoints([]);
      } finally {
        if (alive) setPickupPointsLoading(false);
      }
    })();

    return () => { alive = false; };
  }, []);

  const visibleProducts = useMemo(() => {
    if (!activeCategoryFilter?.key) return products;
    return products.filter((p) =>
      productMatchesCategoryKey(p, activeCategoryFilter.key)
    );
  }, [products, activeCategoryFilter?.key]);

  const catalogSearchNorm = String(catalogSearchQuery || "").trim().toLowerCase();

  const displayedProducts = useMemo(() => {
    const baseList = (() => {
      if (!catalogSearchNorm) return visibleProducts;

    const productMatchesQuery = (p) => {
      const titleBits = [p?.title1, p?.title2, p?.titleModal, p?.productKey]
        .map((s) => String(s || "").trim().toLowerCase())
        .filter(Boolean);

      if (titleBits.some((t) => t.includes(catalogSearchNorm))) return true;

      return (Array.isArray(p?.flavors) ? p.flavors : []).some((f) => {
        const label = String(f?.label || "").trim().toLowerCase();
        const key = String(f?.flavorKey || "").trim().toLowerCase();
        return label.includes(catalogSearchNorm) || key.includes(catalogSearchNorm);
      });
    };

    return visibleProducts.filter(productMatchesQuery);
    })();

    return orderProductsForTwoColumnGrid(baseList, 2);
  }, [catalogSearchNorm, visibleProducts, products]);

  // ✅ Prefill типа/метода/точки из корзины (то есть из "первого товара")
  useEffect(() => {
    (async () => {
      if (!isCheckoutOpen) return;
      if (checkoutPrefillDoneRef.current) return;

      try {
        const cart = await getCart();
        const items = Array.isArray(cart?.items) ? cart.items : [];

        // ⛔️ если корзина пустая — это первый товар, ничего не префиллим
        if (items.length === 0) return;

        const lockedType =
          cart?.checkoutDeliveryType ||
          (cart?.checkoutPickupPointId ? "pickup" : "delivery");

        const lockedMethod = cart?.checkoutDeliveryMethod || "courier";
        const lockedPickupId = cart?.checkoutPickupPointId
          ? String(cart.checkoutPickupPointId)
          : "";

        setDeliveryType(lockedType);
        setDeliveryMethod(lockedMethod);
        setInpostStep(1);

        // закрываем лишние UI-режимы
        setIsAddressEditing(false);

        if (lockedType === "pickup") {
          // восстановим объект точки, чтобы UI показывал адрес
          if (lockedPickupId && Array.isArray(pickupPoints) && pickupPoints.length) {
            const found = pickupPoints.find((p) => String(p?._id || "") === lockedPickupId);
            if (found) setPickupPoint(found);
          }
        } else {
          setPickupPoint(null);
          setIsPickupOpen(false);
        }

        checkoutPrefillDoneRef.current = true;
      } catch (e) {
        console.error("Failed to prefill checkout selection:", e);
      }
    })();
  }, [isCheckoutOpen, pickupPoints]);

  /* ================= SIDE MENU STATE ================= */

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

  const newYearDecorActive = useMemo(() => isNewYearDecorActive(), []);

  return (
    <div
      className={`App reveal delay-5 ${mounted ? "visible" : ""}${
        newYearDecorActive ? " App--ny" : ""
      }`}
    >
    {activeOrderCancelConfirmOpen && (
      <div
        className="paymentInputOverlay"
        onClick={() => {
          if (activeOrderCanceling) return;
          setActiveOrderCancelConfirmOpen(false);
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
              disabled={activeOrderCanceling}
              onClick={() => {
                if (activeOrderCanceling) return;
                setActiveOrderCancelConfirmOpen(false);
              }}
            >
              {t("Нет", "Nie")}
            </button>

            <button
              type="button"
              className="paymentInputBtn primary"
              disabled={activeOrderCanceling}
              onClick={async () => {
                if (activeOrderCanceling) return;

                haptic.medium();

                await handleCancelActiveOrder();

                setActiveOrderCancelConfirmOpen(false);
              }}
            >
              {activeOrderCanceling
                ? t("Отмена...", "Anulowanie...")
                : t("Да, отменить", "Tak, anuluj")}
            </button>
          </div>
        </div>
      </div>
    )}

      <audio ref={cashbackAudioRef} src={discountSfx} preload="auto" />
      {/* <audio ref={discountAudioRef} src={discountSfx} preload="auto" /> */}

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
                                        <span aria-hidden="true"></span>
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
                                        <span aria-hidden="true"></span>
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

                        <button
                          className="sideMenuCardAction"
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

                        <button
                          className="sideSavedCardAction"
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

      <div className="Main_Window">

        <div className="mainHomePageContainer">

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
              <div
                className={`logoWrap${newYearDecorActive ? " logoWrap--ny" : ""}`}
                onClick={() => {
                  haptic.heavy();
                  navigate("/");
                }}
              >
                <BrandLogo />

              {headerPingConfig && (
                <div className={`headerLogoPing ${headerPingConfig.className}`}>
                  <div className="headerLogoPingGlow" />
                  <div className="headerLogoPingCore">
                    <img
                      className="headerLogoPingIcon"
                      src={headerPingConfig.icon}
                      alt=""
                    />
                  </div>
                </div>
              )}
              </div>
            </div>

            <div className="headerRight">
                <div className="bonusBlock"   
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

          <NewYearGarland className="nyGarland--banners" />

          <div className="scrollContent">

          {/* <div className={`sectionTitle reveal delay-2 ${mounted ? "visible" : ""}`}>
            <span className="sectionLine" />
            <span className="sectionText">Полезная информация</span>
            <span className="sectionLine" />
          </div> */}

          {activeOrder && (
            <div
              className={`mainActiveOrderSection reveal delay-2 ${
                mounted ? "visible" : ""
              }`}
            >
              <div
                className="mainActiveOrderCard"
                style={{
                  "--mainActiveOrderBg": activeOrder?.bgUrl
                    ? `url(${activeOrder.bgUrl})`
                    : "none",
                }}
              >
                <div className="mainActiveOrderTop">
                  <div>
                    <div className="mainActiveOrderTitle">
                      {t(
                        "Активный заказ",
                        "Aktywne zamówienie"
                      )}
                    </div>

                    <div className="mainActiveOrderNumber">
                      #{activeOrder?.orderNo || "—"}
                    </div>
                  </div>

                  <div className="mainActiveOrderStatus">
                    {activeOrderNeedsArrival
                      ? t("Укажите время", "Podaj godzinę")
                      : String(activeOrder?.status || "") ===
                        "assembled"
                      ? t(
                          "Заказ собран",
                          "Zamówienie skompletowane"
                        )
                      : String(activeOrder?.status || "") ===
                        "processing"
                      ? t("В процессе", "W realizacji")
                      : t("Создан", "Utworzone")}
                  </div>
                </div>

                <div className="mainActiveOrderAmountRow">
                  <span>
                    {t(
                      "Сумма заказа:",
                      "Kwota zamówienia:"
                    )}
                  </span>

                  <div className="mainActiveOrderAmountPill">
                    <span>
                      {Number(
                        activeOrder?.totalZl || 0
                      ).toFixed(2)}
                    </span>

                    <img src={zlotyIcon} alt="" />
                  </div>
                </div>

                <div
                  className={`mainActiveOrderActions ${
                    ["paid", "awaiting"].includes(activeOrderPaymentStatus) &&
                    !activeOrderNeedsArrival
                      ? "single"
                      : ""
                  }`}
                >
                  <button
                    type="button"
                    className={`mainActiveOrderBtn ${
                      activeOrderNeedsArrival
                        ? "primary"
                        : activeOrderPaymentStatus === "checking"
                        ? "checking"
                        : activeOrderPaymentStatus === "paid"
                        ? "paid"
                        : "primary"
                    }`}
                    onPointerDown={() => {
                      import("./OrdersPage");
                    }}
                    onClick={() => {
                      haptic.light();
                      import("./OrdersPage").finally(() => {
                        navigate("/orders", {
                          state: {
                            openPaymentOrderId: String(
                              activeOrder?._id || ""
                            ),
                          },
                        });
                      });
                    }}
                    disabled={activeOrderPaymentActionLocked}
                  >
                    {activeOrderPaymentStepLabel}
                  </button>

                  {!(
                    ["paid", "awaiting"].includes(activeOrderPaymentStatus) &&
                    !activeOrderNeedsArrival
                  ) && (

                    <button

                      type="button"

                      className="mainActiveOrderBtn cancel"

                      onClick={(e) => {

                        e.preventDefault();

                        e.stopPropagation();

                        if (activeOrderCanceling) return;

                        haptic.light();

                        setActiveOrderCancelConfirmOpen(true);

                      }}

                      disabled={activeOrderCanceling}

                    >

                      {activeOrderCanceling

                        ? t("Отмена...", "Anulowanie...")

                        : t(

                            "Отменить заказ",

                            "Anuluj zamówienie"

                          )}

                    </button>

                  )}
                </div>

                <button

                  type="button"

                  className="mainActiveOrderManagerBtn"

                  onClick={handleOpenActiveOrderManager}

                >
                  {t(
                    "Связаться с менеджером",
                    "Skontaktuj się z menedżerem"
                  )}
                </button>
              </div>
            </div>
          )}

          <div className={`bannerSection reveal delay-2 ${mounted ? "visible" : ""}`}>
              <div className="bannerScroll" ref={bannerScrollRef} onScroll={handleBannerScroll}>
                {giveawaySlides.map(({ key, preview }) => (
                  <div key={key} className="bannerSlide giveawayBannerSlide">
                    <GiveawayBannerSlide
                      preview={preview || undefined}
                      onGoToCatalog={scrollToGiveawayCatalog}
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

                      if (
                        isMerryMiNewBanner(bannerSources[i]) ||
                        isMerryOnePlusOneBanner(bannerSources[i])
                      ) {
                        openMerryMiNovelties();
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

          {showActiveOrderArrivalBlock && (
              <div className="mainActiveOrderArrivalCard"

                style={{

                  "--mainActiveOrderBg": activeOrder?.bgUrl

                    ? `url(${activeOrder.bgUrl})`

                    : "none",

                }}

              >
              <div className="mainActiveOrderArrivalInfo">
                <div className="mainActiveOrderArrivalOrderNo">
                  #{activeOrder?.orderNo || "—"}
                </div>

                <div className="mainActiveOrderArrivalLabel">
                  {t(
                    "Уведомить менеджера:",
                    "Powiadom menedżera:"
                  )}
                </div>
              </div>

              <button
                type="button"
                className="mainActiveOrderArrivalBtn"
                onClick={handleActiveOrderArrivedAtPickup}
                disabled={
                  activeOrderArrivalSubmitting ||
                  activeOrderArrivalCooldownLeftMs > 0
                }
              >
                {activeOrderArrivalSubmitting
                  ? t("ОТПРАВКА...", "WYSYŁANIE...")
                  : activeOrderArrivalCooldownLeftMs > 0
                  ? formatActiveOrderArrivalCooldown(
                      activeOrderArrivalCooldownLeftMs
                    )
                  : t(
                      "Я НА МЕСТЕ",
                      "JESTEM NA MIEJSCU"
                    )}
              </button>
            </div>
          )}

          <div
            id="giveaway-catalog-target"
            className={`sectionTitle reveal delay-3 ${mounted ? "visible" : ""}`}
          >
            <span className="sectionLine" />
            <span className="sectionText">{activeCategoryFilter?.title || t("Наш каталог", "Nasz katalog")}</span>
            <span className="sectionLine" />
          </div>

          <div className={`catalogButtons reveal delay-4 ${mounted ? "visible" : ""}`}>
            <button
              className={`catalogButton ${catalogView === "categories" ? "primary" : ""}`}
              onClick={() => {
                haptic.heavy();
                switchCatalog("categories");
              }}
            >
              <img src={categoriesIcon} />
              <span>{t("Категории", "Kategorie")}</span>
            </button>

            <button
              className={`catalogButton ${catalogView === "all" ? "primary" : ""}`}
              onClick={() => {
                haptic.heavy();
                setActiveCategoryFilter(null);
                switchCatalog("all");
              }}
            >
              <img src={allItemsIcon} />
              <span>{t("Все товары", "Wszystkie produkty")}</span>
            </button>
          </div>

          <div className={`catalogSearchWrap reveal delay-4 ${mounted ? "visible" : ""}`}>
            <label
              className="catalogSearchField"
              style={
                catalogSearchTextWidth
                  ? {
                      ["--catalog-search-text-width"]: `${catalogSearchTextWidth}px`,
                    }
                  : undefined
              }
            >
              <span
                ref={catalogSearchSizerRef}
                className="catalogSearchSizer"
                aria-hidden="true"
              >
                {catalogSearchPlaceholder}
              </span>
              <span className="catalogSearchIcon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <circle
                    cx="11"
                    cy="11"
                    r="6.25"
                    stroke="currentColor"
                    strokeWidth="2.25"
                  />
                  <path
                    d="M16.4 16.4L21 21"
                    stroke="currentColor"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <input
                type="search"
                className="catalogSearchInput"
                value={catalogSearchQuery}
                onChange={(e) => {
                  const v = e.target.value;
                  setCatalogSearchQuery(v);
                  if (String(v || "").trim() && catalogView !== "all") {
                    switchCatalog("all");
                  }
                }}
                placeholder={catalogSearchPlaceholder}
                aria-label={catalogSearchPlaceholder}
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </label>
          </div>

          <div className="catalogContent">
            {!catalogReady &&
              (catalogView === "categories"
                ? categoriesLoading
                : categoriesLoading || productsLoading) && (
              <div className="loadingSpinner">
                <div className="loadingRing" />
              </div>
            )}
            {catalogView === "all" &&
              productsLoading &&
              catalogReady &&
              !categoriesLoading && (
              <div className="loadingSpinner">
                <div className="loadingRing" />
              </div>
            )}
            {catalogLoadError && !categoriesLoading && !productsLoading && (
              <p className="catalogEmptyHint" role="status">
                {catalogLoadError}
              </p>
            )}
            {catalogView === "categories" && (
              <div
                key={catalogView}
                className={`categoriesGrid ${!initialEnterPlayed ? "initial-enter" : ""}`}
              >
                {categories.map((c, idx) => {
                  const christmasFrame = newYearDecorActive
                    ? getChristmasCardFrame(idx)
                    : null;
                  return (
                  <div
                    key={c._id}
                    className={`categoryCard${newYearDecorActive ? " categoryCard--ny" : ""}`}
                    onClick={() => {
                      haptic.heavy();
                      setCatalogSearchQuery("");
                      const filterKey = resolveCatalogCategoryKey(c);
                      setActiveCategoryFilter({
                        key: filterKey,
                        title: getCategoryTitle(c),
                      });
                      switchCatalog("all");
                    }}
                  >
                    <div className="cardBg" />

                    <CatalogCardMedia item={c} eager={idx < 4} />

                    {christmasFrame ? (
                      <>
                        <img
                          className="nyCardHeader"
                          src={christmasFrame.headerSrc}
                          alt=""
                          aria-hidden="true"
                          draggable="false"
                        />
                        <img
                          className="nyCardFooter"
                          src={christmasFrame.footerSrc}
                          alt=""
                          aria-hidden="true"
                          draggable="false"
                        />
                      </>
                    ) : null}

                    <div className="cardContent">
                      {c.badgeText ? (
                        <div
                          className={`newDropBadge ${
                            String(c.badgeText).toUpperCase() === "SALE" ? "sale" : "newdrop"
                          } ${c.badgeSide === "right" ? "right" : "left"}`}
                        >
                          {c.badgeText}
                        </div>
                      ) : null}

                      {/* если у тебя разные классы заголовка */}
                      <div className={c.titleClass || "cardTitle"}>{getCategoryTitle(c)}</div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}


            {catalogView === "all" &&
              (!productsLoading || products.length > 0) && (
              <div
                key={`${catalogView}__${activeCategoryFilter?.key || "all"}`}
                className={`categoriesGrid productsGrid ${!initialEnterPlayed ? "initial-enter" : ""}`}
              >
                {displayedProducts.length === 0 && !productsLoading && (
                  <p className="catalogEmptyHint" role="status">
                    {catalogSearchNorm
                      ? t(
                          "Ничего не найдено. Попробуйте другое название или вкус.",
                          "Nic nie znaleziono. Spróbuj innej nazwy lub smaku."
                        )
                      : activeCategoryFilter?.key
                        ? t(
                            "В этой категории пока нет товаров.",
                            "W tej kategorii nie ma jeszcze produktów."
                          )
                        : t(
                            "Товары скоро появятся.",
                            "Produkty wkrótce się pojawią."
                          )}
                  </p>
                )}
                {displayedProducts.map((product, idx) => (
                  <MainPageProductCard
                    key={product._id}
                    product={product}
                    eager={idx < 4}
                    zlotyIcon={zlotyIcon}
                    buyIcon={buyIcon}
                    likedIcon={likedIcon}
                    preloadImage={preloadImage}
                    isFavorite={isFavoriteProduct(product)}
                    onOpenProduct={openProductCheckout}
                    onToggleFavorite={toggleFavoriteProduct}
                    newYearDecor={newYearDecorActive}
                    cardIndex={idx}
                  />
                ))}
              </div>
            )}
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

          {(isCheckoutOpen || isCheckoutClosing) && activeProduct && (
            <>
              {/* Backdrop */}
              <div
                className={`checkoutBackdrop ${isCheckoutClosing ? "closing" : ""}`}
                onClick={() => setIsCheckoutOpen(false)}
              />

              {/* Bottom Sheet */}
              <div 

                ref={checkoutSheetRef}
                className={`checkoutSheet ${isCheckoutOpen ? "open" : ""} ${
                  isCheckoutClosing ? "closing" : ""
                }`}

                style={{
                  "--accent-color": checkoutAccentRgb,
                  transform: `translateY(${checkoutDragOffset}px)`,
                  transition: isCheckoutDragging
                    ? "none"
                    : isCheckoutClosing
                    ? "transform 300ms cubic-bezier(0.22, 1, 0.36, 1)"
                    : "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)",
                  willChange: isCheckoutDragging ? "transform" : undefined,
                }}

                >
                  
                <div
                  className="checkoutSheetDragZone"
                  onPointerDown={handleCheckoutSheetPointerDown}
                  onPointerMove={handleCheckoutSheetPointerMove}
                  onPointerUp={handleCheckoutSheetPointerEnd}
                  onPointerCancel={handleCheckoutSheetPointerEnd}
                  style={{ touchAction: "none" }}
                >
                  <div className="sheetHandle" />
                </div>

                <div className="checkoutScrollArea" ref={checkoutScrollRef}>

                  <button
                    className="sheetBackButton"
                    onClick={() => {
                      haptic.light();
                      closeCheckout();
                    }}
                  >
                    <img src={backIcon} />
                    <span>{t("Вернуться назад", "Wróć")}</span>
                  </button>

                  <div className="checkoutSectionTitle">
                    <span className="checkoutSectionLine" />
                    <span className="checkoutSectionText">
                      {t("В корзину", "Do koszyka")}
                    </span>
                    <span className="checkoutSectionLine" />
                  </div>

                  {/* {selectedFlavor && ( */}

                    <div className="checkoutDeliveryButtons">

                      {showPickupTab && (
                        <button
                          type="button"
                          className={`deliveryButton ${
                            deliveryType === "pickup" ? "primary" : ""
                          } ${!hasAvailablePickup ? "scheduleDimmed" : ""}`}
                          onClick={() => {
                            haptic.light();
                            setDeliveryType("pickup");
                          }}
                        >
                          <img src={pickupIcon} />
                          <span>{t("Самовывоз", "Odbiór osobisty")}</span>
                        </button>
                      )}

                      {showDeliveryTab && (
                        <button
                          type="button"
                          className={`deliveryButton ${
                            deliveryType === "delivery" ? "primary" : ""
                          } ${!hasAvailableDelivery ? "scheduleDimmed" : ""}`}
                          onClick={() => {
                            haptic.light();
                            setDeliveryType("delivery");
                          }}
                        >
                          <img src={deliveryIcon} />
                          <span>{t("Доставка", "Dostawa")}</span>
                        </button>
                      )}

                    </div>

                  {/* )} */}


                  {deliveryType === "delivery" && (
                    <>
                      {/* Заголовок подраздела */}
                      {/* <div className="checkoutSubsectionTitle">
                        <span className="checkoutSectionLine" />
                        <span className="checkoutSectionText">Выберите способ доставки</span>
                        <span className="checkoutSectionLine" />
                      </div> */}

                      {/* Кнопки выбора способа */}
                      <div className="deliveryMethodButtons">
                        {pickupPoints.some(
                          (p) =>
                            normKey(p?.key) === "delivery" && p?.isActive !== false
                        ) && (
                          <button
                            type="button"
                            className={`deliveryMethodBtn-2 ${deliveryMethod === "courier" ? "active" : ""} ${!hasAvailableCourier ? "scheduleDimmed" : ""}`}
                            disabled={!hasAvailableCourier}
                            onClick={() => {
                              if (!hasAvailableCourier) return;
                              haptic.light();
                              setDeliveryMethod("courier");
                              setInpostStep(1);
                            }}
                          >
                            <img className="deliveryMethodIcon" src={curierIcon} alt="" />
                            <span className="deliveryMethodText">
                              {hasAvailableCourier
                                ? t("Курьер", "Kurier")
                                : labelWithScheduleClosed(t("Курьер", "Kurier"))}
                            </span>
                          </button>
                        )}

                        {pickupPoints.some(
                          (p) =>
                            normKey(p?.key) === "delivery-2" &&
                            p?.isActive !== false
                        ) && (
                          <button
                            type="button"
                            className={`deliveryMethodBtn-2 ${deliveryMethod === "inpost" ? "active" : ""} ${!hasAvailableInpost ? "scheduleDimmed" : ""}`}
                            disabled={!hasAvailableInpost}
                            onClick={() => {
                              if (!hasAvailableInpost) return;
                              haptic.light();
                              setDeliveryMethod("inpost");
                              setInpostStep(1);
                            }}
                          >
                            <img className="deliveryMethodIcon" src={curierInPostIcon} alt="" />
                            <span className="deliveryMethodText">
                              {hasAvailableInpost
                                ? t("InPost", "InPost")
                                : labelWithScheduleClosed("InPost")}
                            </span>
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  <div className="checkoutContent">
                    <div className="checkoutCard">

                      <div className="checkoutHero">
                        <img
                          src={getProductHeroUrl(activeProduct)}
                          className="checkoutHeroImg"
                          decoding="async"
                          loading="lazy"
                          fetchpriority="low"
                          alt=""
                        />

                        {showPostAddOverlay && orderFlavors.length > 0 && (
                          <div className="heroPostAddOverlay">
                          {showPostAddFx && (
                            <div key={fxRunId} className="heroDiscountFX">
                              <Lottie
                                lottieRef={cashbackLottieRef}
                                animationData={moneyAnimation}
                                loop={false}
                                autoplay={true}
                                style={{ width: "100%", height: "100%" }}
                                rendererSettings={{
                                  preserveAspectRatio: "xMidYMid slice",
                                  progressiveLoad: true,
                                }}
                              />
                            </div>
                          )}

                           <div className="heroPostAddInner">
                              <div className="heroPostAddTop">
                                <span className="heroPostAddLine" />
                                <span className="heroPostAddTopText">
                                  {t("ПОСЛЕ ОПЛАТЫ ЗАКАЗА", "PO OPŁACENIU ZAMÓWIENIA")} <br /> {t("ВЫ ПОЛУЧИТЕ -", "OTRZYMASZ -")}
                                </span>
                                <span className="heroPostAddLine" />
                              </div>

                              <div className="heroPostAddBody">
                                <div className="heroPostAddHighlight">

                                  <div className="heroPostAddRow">
                                    <div className="heroPostAddBadge">
                                      <span className="heroPostAddValue">
                                        {getCashbackPercentByTotal(getProjectedCashbackTotal())}
                                      </span>
                                      <img className="heroPostAddCoin" src={percentIcon} alt="" />
                                    </div>

                                    <div className="heroPostAddBigText">{t("КЭШБЕКА", "CASHBACKU")}</div>

                                  </div>
                                  <div className="heroPostAddTitle">{t("НА ВАШ БАЛАНС!", "NA TWOJE SALDO!")}</div>
                                </div>

                                <button
                                  type="button"
                                  className="heroPostAddClose"
                                  onClick={() => {
                                    haptic.light();
                                    stopPostAddFx();
                                    setShowPostAddOverlay(false);
                                    requestAnimationFrame(() => setShowDiscountOverlay(true));
                                    // startDiscountFxOnce();
                                  }}
                                >
                                  <span className="heroPostAddCloseIcon">×</span>
                                  <span>{t("Закрыть", "Zamknij")}</span>
                                </button>
                              </div>

                              {/* утка именно из карточки товара */}
                              <img
                                src={activeProduct.cardDuckUrl}
                                className="heroPostAddDuck"
                                data-side={overlayDuckSide}
                                alt=""
                              />
                            </div>
                          </div>
                        )}

                      </div>

                      <div className="checkoutCardBody">
                        <div className="checkoutMetaRow">

                        <div className="checkoutName">
                          {String(
                            [activeProduct.title1, activeProduct.title2]
                              .filter(Boolean)
                              .join(" ") ||
                              activeProduct.titleModal ||
                              ""
                          ).trim()}
                        </div>

                          <div className="checkoutPriceBadge" aria-label="Price">
                            <span className="checkoutPriceValue">{getCheckoutUnitPrice()}</span>
                            <img className="checkoutPriceCoin" src={coinIcon} alt="" />
                          </div>
                        </div>

                        {deliveryType === "pickup" && (
                          <>
                            <button
                              type="button"
                              className={`checkoutSelect pickup ${isPickupOpen ? "open" : ""}`}
                              onClick={() => {
                                haptic.light();
                                setIsPickupOpen(v => !v);
                              }}
                            >
                              <div className="checkoutSelectLeft">
                                <img
                                  className="checkoutSelectIcon"
                                  src={pickupIcon}
                                  alt=""
                                />
                                <span className="checkoutSelectText">
                                  {pickupPoint
                                    ? (pickupPoint.address || t("Без адреса", "Bez adresu"))
                                    : t("Выбрать точку самовывоза", "Wybierz punkt odbioru")}
                                </span>
                              </div>

                              <span className={`checkoutSelectCaret ${isPickupOpen ? "up" : ""}`} />
                            </button>

                        {isPickupOpen && (
                          <div className="pickupDropdown">
                            {visiblePickupPoints.map((point) => {
                              const ui = getPointScheduleUiState(point, scheduleNow);
                              const available = ui.selectable;
                              const label = point.address || t("Без адреса", "Bez adresu");
                              const isSelected =
                                pickupPoint &&
                                String(pickupPoint._id) === String(point._id);
                              const closedHint =
                                !available && (ui.closedLabelRu || ui.closedLabelPl)
                                  ? t(ui.closedLabelRu || "", ui.closedLabelPl || "")
                                  : "";

                              return (
                                <div
                                  key={point._id}
                                  className={`pickupItem ${!available ? "disabled scheduleClosed" : ""} ${isSelected ? "selected" : ""}`}
                                  onClick={() => {
                                    if (!available) return;
                                    haptic.light();
                                    setPickupPoint(point);
                                    setIsPickupOpen(false);
                                  }}
                                >
                                  <div className="pickupLabelWrap">
                                    <span className="pickupLabel">{label}</span>
                                    {!available && closedHint ? (
                                      <span className="pickupScheduleHint">{closedHint}</span>
                                    ) : null}
                                  </div>

                                  <button
                                    type="button"
                                    className={`pickupAction ${!available ? "disabled" : ""} ${isSelected ? "selected" : ""}`}
                                    disabled={!available}
                                  >
                                    {!available
                                      ? SCHEDULE_CLOSED_MARK
                                      : isSelected
                                        ? t("выбран", "wybrano")
                                        : t("выбрать", "wybierz")}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        </>
                        )}

                        <button
                          type="button"
                          className={`checkoutSelect ${isFlavorOpen ? "open" : ""}`}
                          onClick={() => {
                            haptic.light();
                            setIsFlavorOpen(v => !v);
                          }}
                        >
                          <div className="checkoutSelectLeft">
                            {selectedFlavor ? (
                              <span
                                className="checkoutSelectFlavorBar"
                                style={{
                                  background: `linear-gradient(
                                    180deg,
                                    ${selectedFlavor.gradient[0]} 0%,
                                    ${selectedFlavor.gradient[1]} 100%
                                  )`,
                                }}
                              />
                            ) : (
                              <img
                                className="checkoutSelectIcon"
                                src={categoriesIcon}
                                alt=""
                              />
                            )}

                            <span className="checkoutSelectText">
                              {selectedFlavor
                                ? getFlavorDisplayLabel(selectedFlavor)
                                : (isCartridgeProduct(activeProduct)
                                ? t("Выберите картридж", "Wybierz kartridż")
                                : isPodProduct(activeProduct)
                                ? t("Выберите цвет", "Wybierz kolor")
                                : t("Выберите вкус", "Wybierz smak"))}
                            </span>
                          </div>

                          <span className={`checkoutSelectCaret ${isFlavorOpen ? "up" : ""}`} />
                        </button>

                        {isFlavorOpen && (
                          <div className="flavorDropdown">
                            {isCartridgeProduct(activeProduct) ? (
                              <div className="cartridgeHintBlock">
                                <button
                                  type="button"
                                  className={`cartridgeHintToggle ${cartridgeHintOpen ? "open" : ""}`}
                                  aria-expanded={cartridgeHintOpen}
                                  onClick={() => {
                                    haptic.light();
                                    setCartridgeHintOpen((v) => !v);
                                  }}
                                >
                                  <span className="cartridgeHintQuestionMark" aria-hidden="true">
                                    ?
                                  </span>
                                  <span className="cartridgeHintQuestion">
                                    {t(
                                      "Какой картридж мне подойдёт?",
                                      "Jaki kartridż będzie dla mnie odpowiedni?"
                                    )}
                                  </span>
                                  <span
                                    className={`cartridgeHintCaret ${cartridgeHintOpen ? "up" : ""}`}
                                    aria-hidden="true"
                                  />
                                </button>
                                {cartridgeHintOpen ? (
                                  <div className="cartridgeHintBody">
                                    <p>
                                      <b>0,8 Ω</b>
                                      {" — "}
                                      {t(
                                        "тугая тяга. Пара меньше, затяжка мягче. Жидкости и заряда хватает дольше.",
                                        "ciasny ciąg. Mniej pary, łagodniejszy zaciąg. Płynu i baterii starcza dłużej."
                                      )}
                                    </p>
                                    <p>
                                      <b>0,6 Ω</b>
                                      {" — "}
                                      {t(
                                        "средний вариант. Тяга свободнее, пара больше, вкус ярче. Расход жидкости умеренный.",
                                        "wariant pośredni. Luźniejszy ciąg, więcej pary, wyraźniejszy smak. Zużycie płynu umiarkowane."
                                      )}
                                    </p>
                                    <p>
                                      <b>0,4 Ω</b>
                                      {" — "}
                                      {t(
                                        "свободная тяга. Много тёплого пара, насыщенный вкус. Никотин может ощущаться сильнее. Жидкость и заряд расходуются быстрее.",
                                        "swobodny ciąg. Dużo ciepłej pary, intensywny smak. Nikotyna może być mocniej odczuwalna. Płyn i bateria zużywają się szybciej."
                                      )}
                                    </p>
                                  </div>
                                ) : null}
                              </div>
                            ) : null}
                            {!stockContextId ? (
                              <div className="flavorItem disabled">
                                <div className="flavorLeft">
                                  <span className="flavorLabel">
                                    {deliveryType === "pickup"
                                      ? t(
                                          "Сначала выберите точку самовывоза!",
                                          "Najpierw wybierz punkt odbioru!"
                                        )
                                      : t(
                                          "Сначала выберите способ доставки!",
                                          "Najpierw wybierz sposób dostawy!"
                                        )}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <>
                                {showFlavorAttributeFilters ? (
                                  <div className="flavorFilterBlock">
                                    <div className="flavorFilterHead">
                                      <span className="flavorFilterTitle">
                                        <svg
                                          className="flavorFilterIcon"
                                          viewBox="0 0 24 24"
                                          aria-hidden="true"
                                        >
                                          <path
                                            fill="currentColor"
                                            d="M4 6h16v2H4V6zm3 5h10v2H7v-2zm3 5h4v2h-4v-2z"
                                          />
                                        </svg>
                                        {t("Фильтр", "Filtr")}
                                      </span>
                                      {hasFlavorTasteFilter || flavorCoolingFilter ? (
                                        <button
                                          type="button"
                                          className="flavorFilterReset"
                                          onClick={() => {
                                            haptic.light();
                                            resetFlavorFilters();
                                          }}
                                        >
                                          {t("Сбросить", "Wyczyść")}
                                        </button>
                                      ) : null}
                                    </div>
                                    <div className="flavorFilterChips">
                                      {[
                                        {
                                          key: "sour",
                                          label: t("кислое", "kwaśne"),
                                          active: flavorTasteFilters.sour,
                                          onClick: () =>
                                            toggleFlavorTasteFilter("sour"),
                                        },
                                        {
                                          key: "sweet",
                                          label: t("сладкое", "słodkie"),
                                          active: flavorTasteFilters.sweet,
                                          onClick: () =>
                                            toggleFlavorTasteFilter("sweet"),
                                        },
                                        {
                                          key: "ice",
                                          label: t("с холодком", "z chłodkiem"),
                                          active: flavorCoolingFilter === "ice",
                                          onClick: () =>
                                            toggleFlavorCoolingFilter("ice"),
                                        },
                                        {
                                          key: "no_ice",
                                          label: t(
                                            "без холодка",
                                            "bez chłodku"
                                          ),
                                          active:
                                            flavorCoolingFilter === "no_ice",
                                          onClick: () =>
                                            toggleFlavorCoolingFilter("no_ice"),
                                        },
                                      ].map((chip) => (
                                        <button
                                          key={chip.key}
                                          type="button"
                                          className={`flavorFilterChip ${chip.active ? "active" : ""}`}
                                          onClick={() => {
                                            haptic.light();
                                            chip.onClick();
                                          }}
                                        >
                                          {chip.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}

                                {getActiveProductFlavors().length ? (
                                  getActiveProductFlavors().map((flavor) => {
                                    const fid = getFlavorId(flavor);
                                    const isOutOfStock =
                                      isFlavorOutOfStockForCurrentContext(
                                        flavor
                                      );
                                    const flavorLabelText =
                                      getFlavorDisplayLabel(flavor);

                                    return (
                                      <div
                                        key={fid}
                                        className={`flavorItem ${isOutOfStock ? "flavorOptionDisabled" : ""}`}
                                        onClick={() => {
                                          if (isOutOfStock) {
                                            openFlavorRestockNotify(flavor);
                                            return;
                                          }
                                          haptic.light();
                                          startTransition(() => {
                                            setSelectedFlavor(flavor);
                                            setIsFlavorOpen(false);
                                          });
                                        }}
                                      >
                                        <div className="flavorLeft">
                                          <span
                                            className="flavorBar"
                                            style={{
                                              background: `linear-gradient(
                                            180deg,
                                            ${flavor.gradient?.[0] || "#000"} 0%,
                                            ${flavor.gradient?.[1] || "#000"} 100%
                                          )`,
                                            }}
                                          />

                                          <span className="flavorLabel">
                                            {flavorLabelText}
                                          </span>
                                        </div>

                                        <button
                                          type="button"
                                          className={`flavorAction ${
                                            getFlavorId(selectedFlavor) === fid
                                              ? "selected"
                                              : ""
                                          } ${isOutOfStock ? "disabled" : ""}`}
                                          disabled={false}
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            if (isOutOfStock) {
                                              openFlavorRestockNotify(flavor);
                                              return;
                                            }
                                            haptic.light();
                                            startTransition(() => {
                                              setSelectedFlavor(flavor);
                                              setIsFlavorOpen(false);
                                            });
                                          }}
                                        >
                                          {isOutOfStock
                                            ? t(
                                                "нет в наличии",
                                                "brak w magazynie"
                                              )
                                            : getFlavorId(selectedFlavor) ===
                                                fid
                                              ? t("выбран", "wybrano")
                                              : t("выбрать", "wybierz")}
                                        </button>
                                      </div>
                                    );
                                  })
                                ) : (
                                  <div className="flavorItem disabled">
                                    <div className="flavorLeft">
                                      <span className="flavorLabel">
                                        {t(
                                          "Нет вкусов по выбранному фильтру",
                                          "Brak smaków dla wybranego filtra"
                                        )}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          className={`checkoutActionBtn ${selectedFlavor ? "active" : ""}`}
                          disabled={!selectedFlavor}
                          onClick={addSelectedFlavorToOrder}
                        >
                          {isCartridgeProduct(activeProduct)
                            ? t("ДОБАВИТЬ КАРТРИДЖ", "DODAJ KARTRIDŻ")
                            : isPodProduct(activeProduct)
                              ? t("ДОБАВИТЬ ЦВЕТ", "DODAJ KOLOR")
                              : t("ДОБАВИТЬ ВКУС", "DODAJ SMAK")}
                        </button>

                        {orderFlavors.length > 0 && (
                          <div className="addedFlavorsList">
                            {orderFlavors.map(({ flavor, qty }) => {
                              const fid = getFlavorId(flavor);
                                return (
                                  <div key={fid} className="addedFlavorRow">
                                  <div className="flavorLeft">
                                    <span
                                      className="flavorBar"
                                      style={{
                                        background: `linear-gradient(180deg, ${flavor.gradient[0]} 0%, ${flavor.gradient[1]} 100%)`,
                                      }}
                                    />
                                    <span className="flavorLabel">{getFlavorDisplayLabel(flavor)}</span>
                                  </div>

                                  <div className="addedFlavorControls">
                                    <button className="qtyBtn" onClick={() => decFlavorQty(fid)}>−</button>
                                    <span className="qtyValue">{qty}</span>
                                    <button className="qtyBtn" onClick={() => incFlavorQty(fid)}>+</button>

                                    <button className="trashBtn" onClick={() => removeFlavor(fid)}>
                                      <img src={trashIcon} alt="" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <button
                          type="button"
                          className={`checkoutActionBtn ${orderFlavors.length > 0 ? "active" : ""} ${addToCartSubmitting ? "submitting" : ""} pressableScale`}
                          disabled={orderFlavors.length === 0 || addToCartSubmitting}
                          onClick={() => {
                            haptic.light();
                            addCurrentOrderToCart();
                          }}
                        >
                          {addToCartSubmitting
                            ? t("ДОБАВЛЕНИЕ...", "DODAWANIE...")
                            : isCartridgeProduct(activeProduct)
                              ? t("ДОБАВИТЬ КАРТРИДЖ В КОРЗИНУ", "DODAJ KARTRIDŻ DO KOSZYKA")
                              : isPodProduct(activeProduct)
                                ? t("ДОБАВИТЬ ЦВЕТ В КОРЗИНУ", "DODAJ KOLOR DO KOSZYKA")
                                : t("ДОБАВИТЬ ЗАКАЗ В КОРЗИНУ", "DODAJ ZAMÓWIENIE DO KOSZYKA")}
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

                </div>

              </div>
            </>
          )}

        </div> 

      </div>

      <FlavorRestockNotifyModal
        open={Boolean(restockNotifyFlavor)}
        flavor={restockNotifyFlavor}
        flavorLabel={
          restockNotifyFlavor
            ? getFlavorDisplayLabel(restockNotifyFlavor)
            : ""
        }
        productKey={String(activeProduct?.productKey || "").trim()}
        productTitle={String(activeProduct?.title || "").trim()}
        pickupPointId={String(stockContextId || "")}
        onClose={() => setRestockNotifyFlavor(null)}
      />
    </div>
  );
};

export default MainPage;
