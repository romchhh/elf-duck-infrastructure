import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import AppPageChrome from "../../components/AppPageChrome.jsx";
import FlavorRestockNotifyModal from "../../components/FlavorRestockNotifyModal.jsx";
import { API_URL } from "../../api.js";
import { getCart, saveCart } from "../../cartApi";
import { setPendingCart } from "../../pendingCart";
import {
  fetchProductsCached,
  peekProductsCached,
} from "../../utils/productsApiCache";
import {
  PRODUCT_CARD_ASSET_VERSION,
  resolveLocalProductCardDuckUrl,
} from "../../lib/productImages.js";
import { getProductHeroUrl } from "../../lib/cardMedia.js";
import { isLiquidsCategory } from "../../lib/productCategories.js";
import { warmCatalogImageCache } from "../../utils/catalogImageCache";
import { preloadImages } from "../../utils/preloadImage";
import { haptic } from "../../utils/haptics";
import { showAppAlert } from "../../utils/appNotice";
import { getCurrentLanguage, t } from "../../utils/i18n";
import { buildApiHeaders } from "../../utils/shoppingSession";
import { getPersonalizedTelegramId } from "../../utils/telegramSession";
import { useUser } from "../../UserContext";
import {
  canAcceptOrdersToday,
  getPointScheduleUiState,
  isPickupPointKey,
  SCHEDULE_CLOSED_MARK,
  labelWithScheduleClosed,
} from "../../utils/pickupSchedule";
import {
  getAggregatedStockForFlavor,
  getFlavorAssortmentSortIndexForContext,
  getFlavorSheetLabelForContext,
  isFlavorListedOnAssortmentForContext,
} from "../../utils/stockByContext";
import categoriesIcon from "../../assets/categoriesIcon.webp";
import zlotyIcon from "../../assets/zlotyIcon.webp";
import pickupIcon from "../../assets/pickupIcon.webp";
import deliveryIcon from "../../assets/deliveryIcon.webp";
import giftSticker from "../../assets/newyear/sticker-gift.webp";
import nyPodBannerRu from "../../assets/ny/banner-pod-ru.webp";
import nyPodBannerPl from "../../assets/ny/banner-pod-pl.webp";
import nyOnePlusBannerRu from "../../assets/ny/banner-111-ru.webp";
import nyOnePlusBannerPl from "../../assets/ny/banner-111-pl.webp";
import {
  NY_111_PRODUCT_KEYS,
  NY_OFFER_111,
  NY_OFFER_POD,
  NY_POD_BUNDLES,
  applyClientNyOffers,
} from "../../utils/nyOffers.js";
import "../../styles/MainPage.css";
import "../ProductPage.css";
import "../../styles/NyOfferPage.css";

function normKey(v) {
  return String(v || "")
    .trim()
    .replace(/,+$/, "");
}

const NY_ACCENT_RGB = "132, 108, 255";

function showAlert(text) {
  showAppAlert(text);
}

function flavorLabelOf(flavor) {
  return String(flavor?.label || flavor?.flavorKey || "").trim();
}

const NY_111_FALLBACK_TITLES = {
  "elf-duck-d3-25k": "ELF DUCK D3 25K",
  "elf-duck-bc-45000": "ELF DUCK BC 45000",
  "elf-duck-gh-33000-pro": "ELF DUCK GH 33000 PRO",
  "elf-duck-moon-40k": "ELF DUCK MOON 40K",
  "elf-duck-trio-40k": "ELF DUCK TRIO 40K",
  "merry-mi-blade-30k": "MERRY MI BLADE 30K",
};

function productTitle(product) {
  const joined = [product?.title1, product?.title2].filter(Boolean).join(" ").trim();
  if (joined) return joined;
  const modal = String(product?.titleModal || "").trim();
  if (modal) return modal;
  const key = String(product?.productKey || "").trim();
  return NY_111_FALLBACK_TITLES[key] || key;
}

function flavorGradient(flavor) {
  const a = String(flavor?.gradient?.[0] || "").trim() || "#4a5568";
  const b = String(flavor?.gradient?.[1] || "").trim() || a;
  return `linear-gradient(180deg, ${a} 0%, ${b} 100%)`;
}

function cartLineKey(it) {
  return `${it.productKey}__${it.flavorKey}__${it.offerKey || ""}__${it.bundleGroupId || ""}__${
    it.nyGift ? "g" : "p"
  }`;
}

function emptyPick() {
  return { productKey: "", flavorKey: "" };
}

function catalogCardUrl(product) {
  const baked = String(
    product?.cardImageUrl || product?.catalogArtUrl || ""
  ).trim();
  if (baked) return baked;
  const key = String(product?.productKey || "").trim();
  if (!key || !NY_111_PRODUCT_KEYS.includes(key)) return "";
  return `/products/${key}-catalog.webp?v=${PRODUCT_CARD_ASSET_VERSION}`;
}

function ModelThumb({ src, bg, catalog = false }) {
  const duck = String(src || "").trim();
  const plate = String(bg || "").trim();
  if (!duck && !plate) return null;
  return (
    <span
      className={`nyOfferModelThumb${
        catalog ? " nyOfferModelThumb--catalog" : ""
      }`}
    >
      {plate && !catalog ? (
        <img className="nyOfferModelThumbBg" src={plate} alt="" />
      ) : null}
      {duck ? (
        <img
          className="nyOfferModelThumbDuck"
          src={duck}
          alt=""
          loading="lazy"
          decoding="async"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : null}
    </span>
  );
}

function SelectTrigger({
  open,
  icon,
  thumb,
  thumbBg,
  catalogThumb = false,
  barStyle,
  text,
  onClick,
  disabled = false,
}) {
  const thumbUrl = String(thumb || "").trim();
  return (
    <button
      type="button"
      className={`checkoutSelect nyStepSelect ${open ? "open" : ""} ${
        disabled ? "nyStepSelectDisabled" : ""
      }${catalogThumb ? " nyStepSelect--catalog" : ""}`}
      disabled={disabled}
      onClick={() => {
        if (disabled) return;
        onClick();
      }}
    >
      <div className="checkoutSelectLeft">
        {barStyle ? (
          <span className="checkoutSelectFlavorBar" style={barStyle} />
        ) : thumbUrl || String(thumbBg || "").trim() ? (
          <ModelThumb src={thumbUrl} bg={thumbBg} catalog={catalogThumb} />
        ) : (
          <img
            className="checkoutSelectIcon"
            src={icon || categoriesIcon}
            alt=""
          />
        )}
        <span className="checkoutSelectText">{text}</span>
      </div>
      <span className={`checkoutSelectCaret ${open ? "up" : ""}`} />
    </button>
  );
}

function OptionList({
  items,
  selectedKey,
  onSelect,
  onNotifyOutOfStock,
  emptyLabel,
}) {
  if (!items.length) {
    return (
      <div className="flavorDropdown">
        <div className="flavorItem disabled">
          <div className="flavorLeft">
            <span className="flavorLabel">{emptyLabel}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flavorDropdown">
      {items.map((item) => {
        const key = String(item.key);
        const selected = key === selectedKey;
        const outOfStock = Boolean(item.outOfStock);
        return (
          <div
            key={key}
            className={`flavorItem ${selected ? "selected" : ""} ${
              outOfStock ? "flavorOptionDisabled" : ""
            }`}
            onClick={() => {
              if (outOfStock) {
                onNotifyOutOfStock?.(item);
                return;
              }
              haptic.light();
              onSelect(key);
            }}
          >
            <div className="flavorLeft">
              {item.barStyle ? (
                <span className="flavorBar" style={item.barStyle} />
              ) : String(item.thumb || "").trim() ||
                String(item.thumbBg || "").trim() ? (
                <ModelThumb src={item.thumb} bg={item.thumbBg} />
              ) : null}
              <span className="flavorLabel">{item.label}</span>
            </div>
            <button
              type="button"
              className={`flavorAction ${selected ? "selected" : ""} ${
                outOfStock ? "flavorActionNotify" : ""
              }`}
              onClick={(event) => {
                event.stopPropagation();
                if (outOfStock) {
                  onNotifyOutOfStock?.(item);
                  return;
                }
                haptic.light();
                onSelect(key);
              }}
            >
              {outOfStock
                ? t("сообщить", "powiadom")
                : selected
                  ? t("выбран", "wybrano")
                  : t("выбрать", "wybierz")}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ModelCardGrid({
  items,
  selectedKey,
  onSelect,
  emptyLabel,
}) {
  if (!items.length) {
    return (
      <div className="flavorDropdown">
        <div className="flavorItem disabled">
          <div className="flavorLeft">
            <span className="flavorLabel">{emptyLabel}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="nyOfferCatalogGrid">
      {items.map((item) => {
        const key = String(item.key);
        const selected = key === selectedKey;
        const art = String(item.catalogArt || item.thumb || "").trim();
        return (
          <button
            key={key}
            type="button"
            className={`nyOfferCatalogCard${selected ? " selected" : ""}`}
            onClick={() => {
              haptic.light();
              onSelect(key);
            }}
            aria-label={item.label || key}
            aria-pressed={selected}
          >
            {art ? (
              <img
                className="nyOfferCatalogCardImg"
                src={art}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <span className="nyOfferCatalogCardFallback">
                {item.label || key}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function StepCard({
  step,
  title,
  subtitle,
  locked,
  done,
  gift = false,
  children,
}) {
  return (
    <section
      className={`nyStepCard${locked ? " is-locked" : ""}${
        done ? " is-done" : ""
      }${gift ? " is-gift" : ""}`}
    >
      <div className="nyStepCardHead">
        <span className="nyStepNum">{step}</span>
        <div className="nyStepCopy">
          <h2 className="nyStepTitle">{title}</h2>
          <p className="nyStepSub">{subtitle}</p>
        </div>
        {locked ? <span className="nyStepLock" aria-hidden="true" /> : null}
      </div>
      {!locked ? <div className="nyStepCardBody">{children}</div> : null}
      {gift ? (
        <img className="nyStepGiftArt" src={giftSticker} alt="" aria-hidden />
      ) : null}
    </section>
  );
}

export default function NyOfferPage() {
  const { offerKey: routeKey } = useParams();
  const navigate = useNavigate();
  const { user, isGuestBrowser, telegramId } = useUser();
  const isPod = routeKey !== "one-plus-one";
  const cachedProductsBoot = peekProductsCached(API_URL, { active: "1" });
  const [products, setProducts] = useState(
    () => cachedProductsBoot?.data || []
  );
  const [loading, setLoading] = useState(
    () => !(cachedProductsBoot?.data?.length > 0)
  );
  const [saving, setSaving] = useState(false);
  const [openSelect, setOpenSelect] = useState("");
  const [restockNotify, setRestockNotify] = useState(null);

  const [podKey, setPodKey] = useState("");
  const [podFlavorKey, setPodFlavorKey] = useState("");
  const [liquidKey, setLiquidKey] = useState("");
  const [liquidFlavorKey, setLiquidFlavorKey] = useState("");

  const [slot1, setSlot1] = useState(emptyPick);
  const [slot2, setSlot2] = useState(emptyPick);
  const [slotGift, setSlotGift] = useState(emptyPick);

  const [pickupPoints, setPickupPoints] = useState([]);
  const [deliveryType, setDeliveryType] = useState("pickup");
  const [deliveryMethod, setDeliveryMethod] = useState("courier");
  const [pickupPoint, setPickupPoint] = useState(null);
  const [checkoutLocked, setCheckoutLocked] = useState(false);
  const [isPickupOpen, setIsPickupOpen] = useState(false);
  const [scheduleClock, setScheduleClock] = useState(() => Date.now());
  const scheduleNow = useMemo(() => new Date(scheduleClock), [scheduleClock]);

  const getEffectiveTelegramId = () =>
    telegramId || getPersonalizedTelegramId(user);

  useEffect(() => {
    const id = setInterval(() => setScheduleClock(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const isPointAcceptingOrders = (point) =>
    Boolean(canAcceptOrdersToday(point, scheduleNow).ok);

  useEffect(() => {
    let alive = true;
    fetchProductsCached(API_URL, { active: "1" })
      .then((list) => {
        if (!alive) return;
        const next = Array.isArray(list) ? list : [];
        setProducts(next);
        const offerKeys = new Set([
          ...NY_111_PRODUCT_KEYS,
          ...NY_POD_BUNDLES.map((row) => row.productKey),
        ]);
        warmCatalogImageCache(
          next.filter((product) =>
            offerKeys.has(String(product?.productKey || "").trim())
          ),
          { preloadFirst: 16 }
        );
      })
      .catch(() => {
        if (alive && !products.length) setProducts([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const isPl = getCurrentLanguage() === "pl";
    preloadImages([
      isPod
        ? isPl
          ? nyPodBannerPl
          : nyPodBannerRu
        : isPl
          ? nyOnePlusBannerPl
          : nyOnePlusBannerRu,
    ]);
  }, [isPod]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`${API_URL}/pickup-points`, {
          headers: buildApiHeaders(),
        });
        const data = await r.json().catch(() => ({}));
        if (!alive) return;
        const list = Array.isArray(data) ? data : data?.pickupPoints || [];
        setPickupPoints(list);
      } catch (_) {
        if (alive) setPickupPoints([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cart = await getCart().catch(() => null);
        if (!alive || !cart) return;
        const hasItems = Array.isArray(cart.items) && cart.items.length > 0;
        if (!hasItems) return;
        const lockedType =
          cart.checkoutDeliveryType ||
          (cart.checkoutPickupPointId ? "pickup" : "delivery");
        setDeliveryType(lockedType === "delivery" ? "delivery" : "pickup");
        if (lockedType === "delivery") {
          setDeliveryMethod(
            cart.checkoutDeliveryMethod === "inpost" ? "inpost" : "courier"
          );
        }
        setCheckoutLocked(true);
      } catch (_) {
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!checkoutLocked) return;
    if (deliveryType !== "pickup") return;
    if (pickupPoint || !pickupPoints.length) return;
    (async () => {
      try {
        const cart = await getCart().catch(() => null);
        const lockedId = String(cart?.checkoutPickupPointId || "").trim();
        if (!lockedId) return;
        const found = pickupPoints.find(
          (point) => String(point?._id || "") === lockedId
        );
        if (found) setPickupPoint(found);
      } catch (_) {
        /* ignore */
      }
    })();
  }, [checkoutLocked, deliveryType, pickupPoint, pickupPoints]);

  const byKey = useMemo(() => {
    const map = new Map();
    for (const product of products) {
      map.set(String(product?.productKey || "").trim(), product);
    }
    return map;
  }, [products]);

  const courierWarehouse = pickupPoints.find(
    (point) => normKey(point?.key) === "delivery"
  );
  const inpostWarehouse = pickupPoints.find(
    (point) => normKey(point?.key) === "delivery-2"
  );

  const stockContextId =
    deliveryType === "pickup"
      ? pickupPoint?._id
      : deliveryMethod === "inpost"
        ? inpostWarehouse?._id
        : courierWarehouse?._id;

  // Stock is already on each flavor; only refresh if the catalog never arrived.
  useEffect(() => {
    if (!stockContextId) return;
    if (products.length) return;
    let alive = true;
    fetchProductsCached(API_URL, { active: "1" })
      .then((list) => {
        if (!alive) return;
        setProducts(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [stockContextId, products.length]);

  const getAvailableQtyForContext = (flavor, contextId) => {
    if (!contextId) return 0;
    return getAggregatedStockForFlavor(flavor, contextId, pickupPoints)
      .available;
  };

  /** Assortment flavors for the picker: in stock first, OOS at the bottom (как ProductPage). */
  const getListedFlavorsForContext = (product) => {
    const base = (product?.flavors || []).filter(
      (flavor) => flavor?.isActive !== false
    );
    if (!stockContextId) return [];
    return base
      .filter((flavor) =>
        isFlavorListedOnAssortmentForContext(
          flavor,
          stockContextId,
          pickupPoints
        )
      )
      .slice()
      .sort((a, b) => {
        const aOut = getAvailableQtyForContext(a, stockContextId) <= 0 ? 1 : 0;
        const bOut = getAvailableQtyForContext(b, stockContextId) <= 0 ? 1 : 0;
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
        return String(a?.label || "").localeCompare(
          String(b?.label || ""),
          "uk"
        );
      });
  };

  /** Only flavors that can be added to the offer cart. */
  const getActiveFlavorsForContext = (product) =>
    getListedFlavorsForContext(product).filter(
      (flavor) => getAvailableQtyForContext(flavor, stockContextId) > 0
    );

  const productHasStockAtContext = (product) =>
    getActiveFlavorsForContext(product).length > 0;

  const openFlavorRestockNotify = (flavor, product) => {
    if (!flavor || !product) return;
    haptic.light();
    if (!stockContextId) {
      showAlert(
        t(
          "Сначала выберите точку самовывоза или способ доставки.",
          "Najpierw wybierz punkt odbioru lub sposób dostawy."
        )
      );
      return;
    }
    if (isGuestBrowser || !getEffectiveTelegramId()) {
      showAlert(
        t(
          "Уведомления доступны при входе через Telegram.",
          "Powiadomienia są dostępne po zalogowaniu przez Telegram."
        )
      );
      return;
    }
    setRestockNotify({ flavor, product });
  };

  const needPointFirstLabel =
    deliveryType === "pickup"
      ? t(
          "Сначала выберите точку самовывоза!",
          "Najpierw wybierz punkt odbioru!"
        )
      : t(
          "Сначала выберите способ доставки!",
          "Najpierw wybierz sposób dostawy!"
        );

  const availablePods = useMemo(
    () =>
      NY_POD_BUNDLES.filter((row) => {
        const product = byKey.get(row.productKey);
        if (!product) return false;
        if (!stockContextId) return true;
        return productHasStockAtContext(product);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- helpers close over stockContextId/pickupPoints
    [byKey, stockContextId, pickupPoints]
  );

  const liquids = useMemo(
    () =>
      products
        .filter((product) => isLiquidsCategory(product))
        .filter((product) =>
          stockContextId ? productHasStockAtContext(product) : true
        )
        .sort(
          (a, b) =>
            Number(a?.sortOrder || 0) - Number(b?.sortOrder || 0) ||
            productTitle(a).localeCompare(productTitle(b))
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, stockContextId, pickupPoints]
  );

  const models = useMemo(
    () =>
      NY_111_PRODUCT_KEYS.map((key) => byKey.get(key))
        .filter(Boolean)
        .filter((product) =>
          stockContextId ? productHasStockAtContext(product) : true
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [byKey, stockContextId, pickupPoints]
  );

  const podProduct = byKey.get(podKey) || null;
  const liquidProduct = byKey.get(liquidKey) || null;
  const selectedBundle =
    NY_POD_BUNDLES.find((row) => row.productKey === podKey) || null;

  // Якщо вибрана точка вже після кінця зміни — скинути (як на ProductPage).
  useEffect(() => {
    if (!pickupPoint) return;
    if (!isPointAcceptingOrders(pickupPoint)) {
      setPickupPoint(null);
      setOpenSelect("");
      setIsPickupOpen(false);
    }
  }, [scheduleClock, pickupPoint, pickupPoints]);

  useEffect(() => {
    if (!stockContextId) {
      setPodKey((prev) => (prev ? "" : prev));
      setPodFlavorKey((prev) => (prev ? "" : prev));
      setLiquidKey((prev) => (prev ? "" : prev));
      setLiquidFlavorKey((prev) => (prev ? "" : prev));
      setSlot1((prev) => (prev.productKey || prev.flavorKey ? emptyPick() : prev));
      setSlot2((prev) => (prev.productKey || prev.flavorKey ? emptyPick() : prev));
      setSlotGift((prev) =>
        prev.productKey || prev.flavorKey ? emptyPick() : prev
      );
      setOpenSelect((prev) => (prev ? "" : prev));
      return;
    }

    const podOk = availablePods.some((row) => row.productKey === podKey);
    if (podKey && !podOk) {
      setPodKey("");
      setPodFlavorKey("");
    }
    const liquidOk = liquids.some((p) => p.productKey === liquidKey);
    if (liquidKey && !liquidOk) {
      setLiquidKey("");
      setLiquidFlavorKey("");
    }
    if (
      slot1.productKey &&
      !models.some((p) => p.productKey === slot1.productKey)
    ) {
      setSlot1(emptyPick());
    }
    if (
      slot2.productKey &&
      !models.some((p) => p.productKey === slot2.productKey)
    ) {
      setSlot2(emptyPick());
    }
    if (
      slotGift.productKey &&
      !models.some((p) => p.productKey === slotGift.productKey)
    ) {
      setSlotGift(emptyPick());
    }
  }, [
    stockContextId,
    availablePods,
    liquids,
    models,
    podKey,
    liquidKey,
    slot1.productKey,
    slot2.productKey,
    slotGift.productKey,
  ]);

  useEffect(() => {
    if (!podKey || !stockContextId) return;
    const flavors = getActiveFlavorsForContext(podProduct);
    if (flavors.some((flavor) => flavor?.flavorKey === podFlavorKey)) return;
    const next = String(flavors[0]?.flavorKey || "");
    if (next !== podFlavorKey) setPodFlavorKey(next);
  }, [podProduct, podKey, podFlavorKey, stockContextId, pickupPoints]);

  useEffect(() => {
    if (!liquidKey || !stockContextId) return;
    const flavors = getActiveFlavorsForContext(liquidProduct);
    if (flavors.some((flavor) => flavor?.flavorKey === liquidFlavorKey)) return;
    const next = String(flavors[0]?.flavorKey || "");
    if (next !== liquidFlavorKey) setLiquidFlavorKey(next);
  }, [liquidProduct, liquidKey, liquidFlavorKey, stockContextId, pickupPoints]);

  useEffect(() => {
    if (!slot1.productKey || !stockContextId) return;
    const product = byKey.get(slot1.productKey);
    const flavors = getActiveFlavorsForContext(product);
    if (flavors.some((flavor) => flavor?.flavorKey === slot1.flavorKey)) return;
    const next = String(flavors[0]?.flavorKey || "");
    if (next === slot1.flavorKey) return;
    setSlot1((prev) => ({ ...prev, flavorKey: next }));
  }, [slot1.productKey, slot1.flavorKey, byKey, stockContextId, pickupPoints]);

  useEffect(() => {
    if (!slot2.productKey || !stockContextId) return;
    const product = byKey.get(slot2.productKey);
    const flavors = getActiveFlavorsForContext(product);
    if (flavors.some((flavor) => flavor?.flavorKey === slot2.flavorKey)) return;
    const next = String(flavors[0]?.flavorKey || "");
    if (next === slot2.flavorKey) return;
    setSlot2((prev) => ({ ...prev, flavorKey: next }));
  }, [slot2.productKey, slot2.flavorKey, byKey, stockContextId, pickupPoints]);

  useEffect(() => {
    if (!slotGift.productKey || !stockContextId) return;
    const product = byKey.get(slotGift.productKey);
    const flavors = getActiveFlavorsForContext(product);
    if (flavors.some((flavor) => flavor?.flavorKey === slotGift.flavorKey))
      return;
    const next = String(flavors[0]?.flavorKey || "");
    if (next === slotGift.flavorKey) return;
    setSlotGift((prev) => ({ ...prev, flavorKey: next }));
  }, [
    slotGift.productKey,
    slotGift.flavorKey,
    byKey,
    stockContextId,
    pickupPoints,
  ]);

  const selectedPodFlavor = (podProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === podFlavorKey
  );
  const selectedLiquidFlavor = (liquidProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === liquidFlavorKey
  );

  const slotProduct = (slot) => byKey.get(slot.productKey) || null;
  const slotFlavor = (slot) =>
    (slotProduct(slot)?.flavors || []).find(
      (flavor) => flavor?.flavorKey === slot.flavorKey
    ) || null;

  const visiblePickupPoints = pickupPoints.filter(
    (point) => point?.isActive !== false && isPickupPointKey(point)
  );
  const showPickupTab = visiblePickupPoints.length > 0;
  const showDeliveryTab = pickupPoints.some((point) => {
    const key = normKey(point?.key);
    return (
      (key === "delivery" || key === "delivery-2") && point?.isActive !== false
    );
  });
  const hasAvailableCourier = pickupPoints.some(
    (point) =>
      normKey(point?.key) === "delivery" &&
      point?.isActive !== false &&
      isPointAcceptingOrders(point)
  );
  const hasAvailableInpost = pickupPoints.some(
    (point) =>
      normKey(point?.key) === "delivery-2" &&
      point?.isActive !== false &&
      isPointAcceptingOrders(point)
  );
  const hasAvailablePickup = visiblePickupPoints.some((point) =>
    isPointAcceptingOrders(point)
  );
  const hasAvailableDelivery = hasAvailableCourier || hasAvailableInpost;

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
  }, [deliveryType, hasAvailableCourier, hasAvailableInpost]);

  const checkoutReady =
    deliveryType === "pickup"
      ? Boolean(pickupPoint?._id)
      : deliveryType === "delivery" &&
        (deliveryMethod === "courier" || deliveryMethod === "inpost");

  const step1Done = Boolean(podKey && podFlavorKey);
  const step2Done = Boolean(liquidKey && liquidFlavorKey);
  const canAddPod =
    step1Done && step2Done && Boolean(selectedBundle) && checkoutReady;

  const device1Done = Boolean(slot1.productKey && slot1.flavorKey);
  const device2Done = Boolean(slot2.productKey && slot2.flavorKey);
  const giftDone = Boolean(slotGift.productKey && slotGift.flavorKey);
  const canAdd111 = device1Done && device2Done && giftDone && checkoutReady;

  const price111 = 220;

  const isPl = getCurrentLanguage() === "pl";
  const heroBanner = isPod
    ? isPl
      ? nyPodBannerPl
      : nyPodBannerRu
    : isPl
      ? nyOnePlusBannerPl
      : nyOnePlusBannerRu;
  const pageTitle = isPod
    ? t("POD + ЛЮБАЯ ЖИДКОСТЬ", "POD + DOWOLNY LIQUID")
    : t("АКЦИЯ 1+1=3", "PROMOCJA 1+1=3");
  const pagePrice = isPod
    ? selectedBundle
      ? String(selectedBundle.priceZl)
      : "—"
    : String(price111);

  const toggleSelect = (key) => {
    if (!stockContextId) {
      showAlert(needPointFirstLabel);
      return;
    }
    haptic.light();
    setOpenSelect((cur) => (cur === key ? "" : key));
  };

  const modelCatalogArt = (product) => catalogCardUrl(product);

  // Same PNG ducks as the completed-order screen — never the wide order banners.
  const modelThumb = (product) => {
    const catalogArt = modelCatalogArt(product);
    if (catalogArt) return catalogArt;
    const key = String(product?.productKey || "").trim();
    const localCard = resolveLocalProductCardDuckUrl(key);
    const remoteDuck = String(product?.cardDuckUrl || "").trim();
    const orderArt = String(product?.orderImgUrl || "").trim();
    const candidate = String(localCard || remoteDuck || orderArt || "").trim();
    if (/promo-card/i.test(candidate)) {
      return String(localCard || orderArt || "").trim();
    }
    return candidate;
  };

  const modelCardBg = (product) => {
    const bg = String(product?.cardBgUrl || "").trim();
    if (!bg || /promo-card/i.test(bg)) return "";
    return bg;
  };

  const modelOptions = (list, { showPrice = true } = {}) =>
    list.map((product) => ({
      key: product.productKey,
      label: `${productTitle(product)}${
        showPrice && product.price != null
          ? ` · ${Number(product.price || 0)} zł`
          : ""
      }`,
      thumb: modelThumb(product),
      thumbBg: modelCatalogArt(product) ? "" : modelCardBg(product),
      catalogArt: modelCatalogArt(product),
    }));

  const flavorOptions = (product) => {
    if (!stockContextId || !product) return [];
    return getListedFlavorsForContext(product).map((flavor) => ({
      key: flavor.flavorKey,
      label:
        getFlavorSheetLabelForContext(flavor, stockContextId, pickupPoints) ||
        flavorLabelOf(flavor),
      barStyle: { background: flavorGradient(flavor) },
      outOfStock: getAvailableQtyForContext(flavor, stockContextId) <= 0,
      flavor,
      product,
    }));
  };

  const selectEmptyLabel = (fallback) =>
    stockContextId ? fallback : needPointFirstLabel;

  const addToCart = async (lines, snapshotsByKey = {}) => {
    if (saving) return;
    if (!checkoutReady) {
      showAlert(
        deliveryType === "pickup"
          ? t(
              "Сначала выберите точку самовывоза",
              "Najpierw wybierz punkt odbioru"
            )
          : t(
              "Сначала выберите способ доставки",
              "Najpierw wybierz sposób dostawy"
            )
      );
      return;
    }
    setSaving(true);
    try {
      const cart = await getCart().catch(() => ({ items: [] }));
      const existing = Array.isArray(cart?.items) ? cart.items : [];
      const hasExistingItems = existing.length > 0;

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
          showAlert(
            t(
              "Для этой корзины уже выбран способ получения. Измените его в корзине или завершите текущий заказ.",
              "Dla tego koszyka sposób odbioru został już wybrany. Zmień go w koszyku albo zakończ bieżące zamówienie."
            )
          );
          setSaving(false);
          return;
        }
      }

      const map = new Map(existing.map((it) => [cartLineKey(it), { ...it }]));
      const addedKeys = new Set();

      for (const line of lines) {
        const key = cartLineKey(line);
        const prev = map.get(key);
        // Two paid slots may share model+flavor. Keep both units instead of
        // overwriting the first line (that used to drop the trio to 2 pcs).
        if (prev && addedKeys.has(key)) {
          map.set(key, {
            ...prev,
            qty: Math.max(1, Number(prev.qty || 1)) + Math.max(1, Number(line.qty || 1)),
          });
        } else {
          map.set(key, { ...line });
        }
        addedKeys.add(key);
      }

      const merged = applyClientNyOffers(Array.from(map.values()));
      const withSnapshots = merged.map((item) => {
        const snap = snapshotsByKey[String(item.productKey || "")];
        return snap ? { ...item, __snapshot: snap } : item;
      });

      const cartPickupPointId = cart?.checkoutPickupPointId || null;
      const nextCheckoutDeliveryType = hasExistingItems
        ? cart?.checkoutDeliveryType ||
          (cartPickupPointId ? "pickup" : "delivery")
        : deliveryType;
      const nextCheckoutDeliveryMethod = hasExistingItems
        ? cart?.checkoutDeliveryMethod || "courier"
        : deliveryType === "delivery"
          ? deliveryMethod
          : null;
      const nextCheckoutPickupPointId =
        nextCheckoutDeliveryType === "pickup"
          ? cartPickupPointId || pickupPoint?._id || null
          : null;
      const courierAddress = cart?.courierAddress || "";
      const inpostData = cart?.inpostData || null;
      const arrivalTime = cart?.arrivalTime || "";
      const deliveryTimeWindow = cart?.deliveryTimeWindow || "";
      const forceCheckoutSelection = !hasExistingItems;

      const savePromise = saveCart(
        null,
        withSnapshots,
        nextCheckoutPickupPointId,
        nextCheckoutDeliveryType,
        nextCheckoutDeliveryMethod,
        forceCheckoutSelection,
        {
          courierAddress,
          inpostData,
          arrivalTime,
          deliveryTimeWindow,
        }
      ).catch((error) => {
        const raw = String(error?.message || "").trim();
        const networkFail = /load failed|failed to fetch|networkerror/i.test(
          raw
        );
        showAlert(
          networkFail
            ? t(
                "Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз.",
                "Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie."
              )
            : raw ||
                t(
                  "Не удалось добавить в корзину",
                  "Nie udało się dodać do koszyka"
                )
        );
        throw error;
      });

      setPendingCart({
        items: withSnapshots,
        savePromise,
        checkoutPickupPointId: nextCheckoutPickupPointId,
        checkoutDeliveryType: nextCheckoutDeliveryType,
        checkoutDeliveryMethod: nextCheckoutDeliveryMethod,
        courierAddress,
        inpostData,
        arrivalTime,
        deliveryTimeWindow,
      });

      haptic.heavy();
      navigate("/cart");
    } catch (_) {
      /* alert already shown */
    } finally {
      setSaving(false);
    }
  };

  const snapshotOf = (product) =>
    product
      ? {
          title1: String(product.title1 || ""),
          title2: String(product.title2 || ""),
          cardBgUrl: String(product.cardBgUrl || ""),
          cardDuckUrl: String(product.cardDuckUrl || ""),
          cardImageUrl: String(product.cardImageUrl || ""),
          orderImgUrl: String(product.orderImgUrl || ""),
          orderImageUrl: String(product.orderImageUrl || ""),
          classCardDuck: String(product.classCardDuck || ""),
        }
      : null;

  const lineFromSlot = (slot, { offerKey, bundleGroupId, nyGift = false }) => {
    const product = slotProduct(slot);
    const flavor = slotFlavor(slot);
    if (!product || !flavor) return null;
    const catalog = Number(product.price || 0);
    // 1+1=3: two paid at 110 zł + gift 0 → 220 zł bundle
    const unitPrice =
      offerKey === NY_OFFER_111 ? (nyGift ? 0 : 110) : catalog;
    return {
      productKey: product.productKey,
      flavorKey: flavor.flavorKey,
      qty: 1,
      unitPrice,
      baseUnitPrice: offerKey === NY_OFFER_111 ? 110 : catalog,
      offerKey,
      bundleGroupId,
      nyGift: Boolean(nyGift),
      flavorLabel: flavorLabelOf(flavor),
      gradient: Array.isArray(flavor.gradient) ? flavor.gradient.slice(0, 2) : [],
    };
  };

  const addPodBundle = () => {
    if (!canAddPod) {
      showAlert(
        t(
          "Сначала выберите под и жидкость",
          "Najpierw wybierz poda i liquid"
        )
      );
      return;
    }
    const bundleGroupId = `ny-pod-${Date.now()}`;
    addToCart(
      [
        {
          productKey: podProduct.productKey,
          flavorKey: selectedPodFlavor.flavorKey,
          qty: 1,
          unitPrice: Number(podProduct.price || selectedBundle.priceZl),
          baseUnitPrice: Number(podProduct.price || selectedBundle.priceZl),
          offerKey: NY_OFFER_POD,
          bundleGroupId,
          flavorLabel: flavorLabelOf(selectedPodFlavor),
          gradient: Array.isArray(selectedPodFlavor.gradient)
            ? selectedPodFlavor.gradient.slice(0, 2)
            : [],
        },
        {
          productKey: liquidProduct.productKey,
          flavorKey: selectedLiquidFlavor.flavorKey,
          qty: 1,
          unitPrice: Number(liquidProduct.price || 0),
          baseUnitPrice: Number(liquidProduct.price || 0),
          offerKey: NY_OFFER_POD,
          bundleGroupId,
          flavorLabel: flavorLabelOf(selectedLiquidFlavor),
          gradient: Array.isArray(selectedLiquidFlavor.gradient)
            ? selectedLiquidFlavor.gradient.slice(0, 2)
            : [],
        },
      ],
      {
        [podProduct.productKey]: snapshotOf(podProduct),
        [liquidProduct.productKey]: snapshotOf(liquidProduct),
      }
    );
  };

  const addOnePlus = () => {
    if (!canAdd111) {
      showAlert(
        t(
          "Выберите два устройства и подарок",
          "Wybierz dwa urządzenia i prezent"
        )
      );
      return;
    }
    const bundleGroupId = `ny111-${Date.now()}`;
    const line1 = lineFromSlot(slot1, {
      offerKey: NY_OFFER_111,
      bundleGroupId,
    });
    const line2 = lineFromSlot(slot2, {
      offerKey: NY_OFFER_111,
      bundleGroupId,
    });
    const lineGift = lineFromSlot(slotGift, {
      offerKey: NY_OFFER_111,
      bundleGroupId,
      nyGift: true,
    });
    if (!line1 || !line2 || !lineGift) return;
    addToCart([line1, line2, lineGift], {
      [line1.productKey]: snapshotOf(slotProduct(slot1)),
      [line2.productKey]: snapshotOf(slotProduct(slot2)),
      [lineGift.productKey]: snapshotOf(slotProduct(slotGift)),
    });
  };

  const renderDeviceStep = ({
    slot,
    setSlot,
    openModelKey,
    openFlavorKey,
    locked,
  }) => {
    const product = slotProduct(slot);
    const flavor = slotFlavor(slot);
    const gated = locked || !stockContextId;
    return (
      <>
        <SelectTrigger
          open={openSelect === openModelKey}
          disabled={gated}
          thumb={product ? modelThumb(product) : ""}
          thumbBg={product && !modelCatalogArt(product) ? modelCardBg(product) : ""}
          catalogThumb={Boolean(product && modelCatalogArt(product))}
          text={
            !stockContextId
              ? needPointFirstLabel
              : product
                ? productTitle(product)
                : t("Модель устройства", "Model urządzenia")
          }
          onClick={() => toggleSelect(openModelKey)}
        />
        {openSelect === openModelKey && !gated ? (
          <ModelCardGrid
            selectedKey={slot.productKey}
            emptyLabel={selectEmptyLabel(
              t(
                "Модели для акции сейчас недоступны",
                "Modele w promocji są teraz niedostępne"
              )
            )}
            onSelect={(key) => {
              setSlot({ productKey: key, flavorKey: "" });
              setOpenSelect(openFlavorKey);
            }}
            items={modelOptions(models, { showPrice: false })}
          />
        ) : null}

        <SelectTrigger
          open={openSelect === openFlavorKey}
          disabled={gated || !slot.productKey}
          barStyle={
            flavor ? { background: flavorGradient(flavor) } : null
          }
          text={
            !stockContextId
              ? needPointFirstLabel
              : flavor
                ? getFlavorSheetLabelForContext(
                    flavor,
                    stockContextId,
                    pickupPoints
                  ) || flavorLabelOf(flavor)
                : t("Выберите вкус", "Wybierz smak")
          }
          onClick={() => toggleSelect(openFlavorKey)}
        />
        {openSelect === openFlavorKey && !gated && slot.productKey ? (
          <OptionList
            selectedKey={slot.flavorKey}
            emptyLabel={selectEmptyLabel(
              t("Сначала выберите модель", "Najpierw wybierz model")
            )}
            onSelect={(key) => {
              setSlot((prev) => ({ ...prev, flavorKey: key }));
              setOpenSelect("");
            }}
            onNotifyOutOfStock={(item) =>
              openFlavorRestockNotify(item.flavor, item.product)
            }
            items={flavorOptions(product)}
          />
        ) : null}
      </>
    );
  };

  return (
    <AppPageChrome className="productPageApp nyOfferApp" footer={false}>
      <div
        className="productPageSheet nyOfferSheet"
        style={{ "--accent-color": NY_ACCENT_RGB }}
      >
        <div className="checkoutScrollArea productPageScroll">
          <button
            type="button"
            className="sheetBackButton"
            onClick={() => {
              haptic.light();
              navigate("/");
            }}
          >
            <span className="sheetBackIcon" aria-hidden="true" />
            <span>{t("Вернуться назад", "Wróć")}</span>
          </button>

          <div className="checkoutSectionTitle">
            <span className="checkoutSectionLine" />
            <span className="checkoutSectionText">
              {pageTitle}
            </span>
            <span className="checkoutSectionLine" />
          </div>

          <div className="checkoutContent nyOfferContent">
              <div className="checkoutCard nyOfferHeroCard">
                <div className="checkoutHero">
                  <img
                    className="checkoutHeroImg nyOfferHeroImg"
                    src={heroBanner}
                    alt=""
                    loading="eager"
                    decoding="async"
                    fetchpriority="high"
                  />
                </div>

                <div className="checkoutCardBody nyOfferHeroBody">
                  <div className="checkoutMetaRow">
                    <div className="checkoutName">{pageTitle}</div>
                    <div className="checkoutPriceBadge" aria-label="Price">
                      <span className="checkoutPriceValue">{pagePrice}</span>
                      {pagePrice !== "—" ? (
                        <img
                          className="checkoutPriceCoin"
                          src={zlotyIcon}
                          alt=""
                        />
                      ) : null}
                    </div>
                  </div>
                  <p className="nyOfferRulesText">
                    {isPod
                      ? t(
                          "Обнови свой POD и получи любую жидкость в подарок!",
                          "Odśwież swojego POD-a i zgarnij dowolny liquid w prezencie!"
                        )
                      : t(
                          "Покупай два устройства — третье забирай в подарок! Комбинируй любые модели из акции.",
                          "Kup dwa urządzenia — trzecie weź w prezencie! Łącz dowolne modele z promocji."
                        )}
                  </p>
                </div>
              </div>

          {loading ? (
            <div className="productPageLoading">
              {t("Загрузка…", "Ładowanie…")}
            </div>
          ) : (
            <>
              <div className="nyOfferCheckoutBlock">
                <div className="checkoutDeliveryButtons">
                  {showPickupTab ? (
                    <button
                      type="button"
                      className={`deliveryButton ${
                        deliveryType === "pickup" ? "primary" : ""
                      } ${!hasAvailablePickup ? "scheduleDimmed" : ""}`}
                      onClick={() => {
                        haptic.light();
                        setDeliveryType("pickup");
                        setIsPickupOpen(false);
                        setOpenSelect("");
                      }}
                    >
                      <img src={pickupIcon} alt="" />
                      <span>
                        {hasAvailablePickup
                          ? t("Самовывоз", "Odbiór osobisty")
                          : labelWithScheduleClosed(
                              t("Самовывоз", "Odbiór osobisty")
                            )}
                      </span>
                    </button>
                  ) : null}
                  {showDeliveryTab ? (
                    <button
                      type="button"
                      className={`deliveryButton ${
                        deliveryType === "delivery" ? "primary" : ""
                      } ${!hasAvailableDelivery ? "scheduleDimmed" : ""}`}
                      onClick={() => {
                        haptic.light();
                        setDeliveryType("delivery");
                        setIsPickupOpen(false);
                        setOpenSelect("");
                        setPickupPoint(null);
                      }}
                    >
                      <img src={deliveryIcon} alt="" />
                      <span>
                        {hasAvailableDelivery
                          ? t("Доставка", "Dostawa")
                          : labelWithScheduleClosed(
                              t("Доставка", "Dostawa")
                            )}
                      </span>
                    </button>
                  ) : null}
                </div>

                {deliveryType === "delivery" ? (
                  <div className="deliveryMethodButtons">
                    {pickupPoints.some(
                      (point) =>
                        normKey(point?.key) === "delivery" &&
                        point?.isActive !== false
                    ) ? (
                      <button
                        type="button"
                        className={`deliveryMethodBtn-2 ${
                          deliveryMethod === "courier" ? "active" : ""
                        } ${!hasAvailableCourier ? "scheduleDimmed" : ""}`}
                        disabled={
                          !hasAvailableCourier ||
                          (checkoutLocked && deliveryMethod !== "courier")
                        }
                        onClick={() => {
                          if (!hasAvailableCourier) return;
                          if (checkoutLocked && deliveryMethod !== "courier")
                            return;
                          haptic.light();
                          setDeliveryMethod("courier");
                        }}
                      >
                        <span className="deliveryMethodText">
                          {hasAvailableCourier
                            ? t("Курьер", "Kurier")
                            : labelWithScheduleClosed(t("Курьер", "Kurier"))}
                        </span>
                      </button>
                    ) : null}
                    {pickupPoints.some(
                      (point) =>
                        normKey(point?.key) === "delivery-2" &&
                        point?.isActive !== false
                    ) ? (
                      <button
                        type="button"
                        className={`deliveryMethodBtn-2 ${
                          deliveryMethod === "inpost" ? "active" : ""
                        } ${!hasAvailableInpost ? "scheduleDimmed" : ""}`}
                        disabled={
                          !hasAvailableInpost ||
                          (checkoutLocked && deliveryMethod !== "inpost")
                        }
                        onClick={() => {
                          if (!hasAvailableInpost) return;
                          if (checkoutLocked && deliveryMethod !== "inpost")
                            return;
                          haptic.light();
                          setDeliveryMethod("inpost");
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
                ) : null}

                {deliveryType === "pickup" ? (
                  <>
                    <button
                      type="button"
                      className={`checkoutSelect pickup ${
                        isPickupOpen ? "open" : ""
                      }`}
                      onClick={() => {
                        haptic.light();
                        setIsPickupOpen((v) => !v);
                        setOpenSelect("");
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
                            ? pickupPoint.address ||
                              t("Без адреса", "Bez adresu")
                            : t(
                                "Выбрать точку самовывоза",
                                "Wybierz punkt odbioru"
                              )}
                        </span>
                      </div>
                      <span
                        className={`checkoutSelectCaret ${
                          isPickupOpen ? "up" : ""
                        }`}
                      />
                    </button>

                    {isPickupOpen ? (
                      <div className="pickupDropdown">
                        {visiblePickupPoints.map((point) => {
                          const ui = getPointScheduleUiState(point, scheduleNow);
                          const available = ui.selectable;
                          const label =
                            point.address || t("Без адреса", "Bez adresu");
                          const isSelected =
                            pickupPoint &&
                            String(pickupPoint._id) === String(point._id);
                          const closedHint =
                            !available &&
                            (ui.closedLabelRu || ui.closedLabelPl)
                              ? t(
                                  ui.closedLabelRu || "",
                                  ui.closedLabelPl || ""
                                )
                              : "";
                          return (
                            <div
                              key={point._id}
                              className={`pickupItem ${
                                !available ? "disabled scheduleClosed" : ""
                              } ${isSelected ? "selected" : ""}`}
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
                                  <span className="pickupScheduleHint">
                                    {closedHint}
                                  </span>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                className={`pickupAction ${
                                  !available ? "disabled" : ""
                                } ${isSelected ? "selected" : ""}`}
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
                    ) : null}
                  </>
                ) : null}
              </div>

              {isPod ? (
                <>
                  <StepCard
                    step="1"
                    title={t("Выберите под", "Wybierz poda")}
                    subtitle={t(
                      "Сначала модель, затем цвет",
                      "Najpierw model, potem kolor"
                    )}
                    locked={!stockContextId}
                    done={step1Done}
                  >
                    <SelectTrigger
                      open={openSelect === "pod"}
                      disabled={!stockContextId}
                      thumb={
                        podProduct ? modelThumb(podProduct) : ""
                      }
                      thumbBg={podProduct ? modelCardBg(podProduct) : ""}
                      text={
                        !stockContextId
                          ? needPointFirstLabel
                          : selectedBundle?.title ||
                            t("Модель пода", "Model poda")
                      }
                      onClick={() => toggleSelect("pod")}
                    />
                    {openSelect === "pod" && stockContextId ? (
                      <OptionList
                        selectedKey={podKey}
                        emptyLabel={selectEmptyLabel(
                          t(
                            "Поды для акции сейчас недоступны",
                            "Pody w promocji są teraz niedostępne"
                          )
                        )}
                        onSelect={(key) => {
                          setPodKey(key);
                          setOpenSelect("podFlavor");
                        }}
                        items={availablePods.map((row) => ({
                          key: row.productKey,
                          label: `${row.title} · ${row.priceZl} zł`,
                          thumb: byKey.get(row.productKey)
                            ? modelThumb(byKey.get(row.productKey))
                            : "",
                          thumbBg: byKey.get(row.productKey)
                            ? modelCardBg(byKey.get(row.productKey))
                            : "",
                        }))}
                      />
                    ) : null}

                    <SelectTrigger
                      open={openSelect === "podFlavor"}
                      disabled={!stockContextId || !podKey}
                      barStyle={
                        selectedPodFlavor
                          ? {
                              background: flavorGradient(selectedPodFlavor),
                            }
                          : null
                      }
                      text={
                        !stockContextId
                          ? needPointFirstLabel
                          : selectedPodFlavor
                            ? getFlavorSheetLabelForContext(
                                selectedPodFlavor,
                                stockContextId,
                                pickupPoints
                              ) || flavorLabelOf(selectedPodFlavor)
                            : t("Выберите цвет", "Wybierz kolor")
                      }
                      onClick={() => toggleSelect("podFlavor")}
                    />
                    {openSelect === "podFlavor" &&
                    stockContextId &&
                    podKey ? (
                      <OptionList
                        selectedKey={podFlavorKey}
                        emptyLabel={selectEmptyLabel(
                          t(
                            "Нет доступных цветов на этой точке",
                            "Brak dostępnych kolorów w tym punkcie"
                          )
                        )}
                        onSelect={(key) => {
                          setPodFlavorKey(key);
                          setOpenSelect("");
                        }}
                        onNotifyOutOfStock={(item) =>
                          openFlavorRestockNotify(item.flavor, item.product)
                        }
                        items={flavorOptions(podProduct)}
                      />
                    ) : null}
                  </StepCard>

                  <StepCard
                    step="2"
                    title={t("Выберите жидкость", "Wybierz liquid")}
                    subtitle={t(
                      "Сначала модель, затем вкус",
                      "Najpierw model, potem smak"
                    )}
                    locked={!stockContextId || !step1Done}
                    done={step2Done}
                  >
                    <SelectTrigger
                      open={openSelect === "liquid"}
                      disabled={!stockContextId || !step1Done}
                      thumb={
                        liquidProduct ? modelThumb(liquidProduct) : ""
                      }
                      thumbBg={
                        liquidProduct ? modelCardBg(liquidProduct) : ""
                      }
                      text={
                        !stockContextId
                          ? needPointFirstLabel
                          : productTitle(liquidProduct) ||
                            t("Модель жидкости", "Model liquidu")
                      }
                      onClick={() => toggleSelect("liquid")}
                    />
                    {openSelect === "liquid" && stockContextId ? (
                      <OptionList
                        selectedKey={liquidKey}
                        emptyLabel={selectEmptyLabel(
                          t(
                            "Жидкости на этой точке недоступны",
                            "Liquidy w tym punkcie są niedostępne"
                          )
                        )}
                        onSelect={(key) => {
                          setLiquidKey(key);
                          setOpenSelect("liquidFlavor");
                        }}
                        items={modelOptions(liquids)}
                      />
                    ) : null}

                    <SelectTrigger
                      open={openSelect === "liquidFlavor"}
                      disabled={!stockContextId || !liquidKey}
                      barStyle={
                        selectedLiquidFlavor
                          ? {
                              background: flavorGradient(
                                selectedLiquidFlavor
                              ),
                            }
                          : null
                      }
                      text={
                        !stockContextId
                          ? needPointFirstLabel
                          : selectedLiquidFlavor
                            ? getFlavorSheetLabelForContext(
                                selectedLiquidFlavor,
                                stockContextId,
                                pickupPoints
                              ) || flavorLabelOf(selectedLiquidFlavor)
                            : t("Выберите вкус", "Wybierz smak")
                      }
                      onClick={() => toggleSelect("liquidFlavor")}
                    />
                    {openSelect === "liquidFlavor" &&
                    stockContextId &&
                    liquidKey ? (
                      <OptionList
                        selectedKey={liquidFlavorKey}
                        emptyLabel={selectEmptyLabel(
                          t(
                            "Нет доступных вкусов на этой точке",
                            "Brak dostępnych smaków w tym punkcie"
                          )
                        )}
                        onSelect={(key) => {
                          setLiquidFlavorKey(key);
                          setOpenSelect("");
                        }}
                        onNotifyOutOfStock={(item) =>
                          openFlavorRestockNotify(item.flavor, item.product)
                        }
                        items={flavorOptions(liquidProduct)}
                      />
                    ) : null}
                  </StepCard>
                </>
              ) : (
                <>
                  <StepCard
                    step="1"
                    title={t(
                      "Выберите первое устройство",
                      "Wybierz pierwsze urządzenie"
                    )}
                    subtitle={t(
                      "Сначала модель, затем вкус",
                      "Najpierw model, potem smak"
                    )}
                    locked={!stockContextId}
                    done={device1Done}
                  >
                    {renderDeviceStep({
                      slot: slot1,
                      setSlot: setSlot1,
                      openModelKey: "s1m",
                      openFlavorKey: "s1f",
                      locked: !stockContextId,
                    })}
                  </StepCard>

                  <StepCard
                    step="2"
                    title={t(
                      "Выберите второе устройство",
                      "Wybierz drugie urządzenie"
                    )}
                    subtitle={t(
                      "Сначала модель, затем вкус",
                      "Najpierw model, potem smak"
                    )}
                    locked={!stockContextId || !device1Done}
                    done={device2Done}
                  >
                    {renderDeviceStep({
                      slot: slot2,
                      setSlot: setSlot2,
                      openModelKey: "s2m",
                      openFlavorKey: "s2f",
                      locked: !stockContextId || !device1Done,
                    })}
                  </StepCard>

                  <StepCard
                    step="3"
                    title={t("Выберите подарок", "Wybierz prezent")}
                    subtitle={t(
                      "Устройство в подарок за покупку двух",
                      "Urządzenie w prezencie za zakup dwóch"
                    )}
                    locked={!stockContextId || !device1Done || !device2Done}
                    done={giftDone}
                    gift
                  >
                    {renderDeviceStep({
                      slot: slotGift,
                      setSlot: setSlotGift,
                      openModelKey: "sgm",
                      openFlavorKey: "sgf",
                      locked: !stockContextId || !device1Done || !device2Done,
                    })}
                  </StepCard>
                </>
              )}

              <div className="nyOfferCtaWrap">
                <button
                  type="button"
                  className={`nyOfferCta ${
                    (isPod ? canAddPod : canAdd111) && !saving ? "active" : ""
                  }`}
                  disabled={!(isPod ? canAddPod : canAdd111) || saving}
                  onClick={() => {
                    haptic.light();
                    if (isPod) addPodBundle();
                    else addOnePlus();
                  }}
                >
                  {saving
                    ? t("ДОБАВЛЕНИЕ...", "DODAWANIE...")
                    : t("ДОБАВИТЬ В КОРЗИНУ", "DODAJ DO KOSZYKA")}
                </button>
              </div>
            </>
          )}
          </div>
        </div>
      </div>

      <FlavorRestockNotifyModal
        open={Boolean(restockNotify?.flavor)}
        flavor={restockNotify?.flavor || null}
        flavorLabel={
          restockNotify?.flavor
            ? getFlavorSheetLabelForContext(
                restockNotify.flavor,
                stockContextId,
                pickupPoints
              ) || flavorLabelOf(restockNotify.flavor)
            : ""
        }
        productKey={String(restockNotify?.product?.productKey || "").trim()}
        productTitle={
          restockNotify?.product
            ? productTitle(restockNotify.product)
            : ""
        }
        productImageUrl={
          restockNotify?.product
            ? getProductHeroUrl(restockNotify.product)
            : ""
        }
        pickupPointId={String(stockContextId || "")}
        onClose={() => setRestockNotify(null)}
      />
    </AppPageChrome>
  );
}
