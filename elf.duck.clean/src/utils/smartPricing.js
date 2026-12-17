/** Акційні товари (SALE) — фіксована ціна з каталогу, без smart price */
export function isSalePromoProduct(product) {
  return String(product?.newBadge || "").trim().toUpperCase() === "SALE";
}

/** Чотири ступені Smart Cena в корзині: 1 → 2 → 3–4 → 5+ */
export const SMART_CENA_CART_STEPS = [
  { key: "1", minQty: 1, label: "1" },
  { key: "2", minQty: 2, label: "2" },
  { key: "3-4", minQty: 3, label: "3–4" },
  { key: "5+", minQty: 5, label: "5+" },
];

/** Accusative «штуку/штуки/штук» for Smart Cena copy (#11). */
export function smartCenaPieceWordRu(qty) {
  const n = Math.abs(Math.floor(Number(qty) || 0));
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "штуку";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "штуки";
  return "штук";
}

/** Accusative «sztukę/sztuki/sztuk» for Smart Cena copy (#11). */
export function smartCenaPieceWordPl(qty) {
  const n = Math.abs(Math.floor(Number(qty) || 0));
  if (n === 1) return "sztukę";
  if (n >= 2 && n <= 4) return "sztuki";
  return "sztuk";
}

/** Uppercase piece word for CTA buttons. */
export function smartCenaPieceWordRuUpper(qty) {
  const w = smartCenaPieceWordRu(qty);
  if (w === "штуку") return "ШТУКУ";
  if (w === "штуки") return "ШТУКИ";
  return "ШТУК";
}

export function smartCenaPieceWordPlUpper(qty) {
  const w = smartCenaPieceWordPl(qty);
  if (w === "sztukę") return "SZTUKĘ";
  if (w === "sztuki") return "SZTUKI";
  return "SZTUK";
}

const SMART_CENA_THRESHOLDS = [1, 2, 3, 5];

/**
 * Прогрес шкали й підказка за кількістю smart-товарів у пулі.
 * Заповнення рахується від поточної ступені до наступної ціни.
 */
export function getSmartCenaCartScale(qtyInput = 0) {
  const qty = Math.max(0, Math.floor(Number(qtyInput) || 0));
  let stepIndex = -1;
  for (let i = 0; i < SMART_CENA_THRESHOLDS.length; i += 1) {
    if (qty >= SMART_CENA_THRESHOLDS[i]) stepIndex = i;
  }

  const isMax = qty >= 5;
  let progress = 0;
  if (isMax) {
    progress = 100;
  } else if (stepIndex >= 0 && stepIndex < SMART_CENA_THRESHOLDS.length - 1) {
    const from = SMART_CENA_THRESHOLDS[stepIndex];
    const to = SMART_CENA_THRESHOLDS[stepIndex + 1];
    const segStart = stepIndex / (SMART_CENA_THRESHOLDS.length - 1);
    const segEnd = (stepIndex + 1) / (SMART_CENA_THRESHOLDS.length - 1);
    const t = Math.min(1, Math.max(0, (qty - from) / Math.max(1, to - from)));
    progress = (segStart + t * (segEnd - segStart)) * 100;
  }

  let nextTier = null;
  let nextMissing = 0;
  if (qty < 1) {
    nextTier = 1;
    nextMissing = 1;
  } else if (qty < 2) {
    nextTier = 2;
    nextMissing = 2 - qty;
  } else if (qty < 3) {
    nextTier = 3;
    nextMissing = 3 - qty;
  } else if (qty < 5) {
    nextTier = 5;
    nextMissing = 5 - qty;
  }

  return {
    qty,
    stepIndex: Math.max(0, stepIndex),
    progress: Number(progress.toFixed(2)),
    isMax,
    nextTier,
    nextMissing,
    steps: SMART_CENA_CART_STEPS,
  };
}

const DISPOSABLES_NO_SMART_PRICE_PRODUCT_KEYS = new Set([
  "elf-duck-1500",
  "elf-duck-1500-2",
]);

const MERRY_MI_NO_SMART_PRICE_PRODUCT_KEYS = new Set([
  "merry-mi",
  "merry-mi-blade-30k",
]);

function warsawDayKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Поки активна акція 1+1=3 — Merry Mi без smart price. З 17.12.2026 вимкнена. */
export function isMerryOnePlusOneActive(date = new Date()) {
  const day = warsawDayKey(date);
  return day >= "2026-11-20" && day < "2026-12-17";
}

export function isMerryMiSmartPricePaused(product, date = new Date()) {
  const productKey = String(product?.productKey || "").trim().toLowerCase();
  if (!MERRY_MI_NO_SMART_PRICE_PRODUCT_KEYS.has(productKey)) return false;
  return isMerryOnePlusOneActive(date);
}

export function isLiquidSmartPriceProduct(product) {
  const categoryKey = String(product?.categoryKey || "").trim().toLowerCase();
  if (isMerryMiSmartPricePaused(product)) return false;
  return categoryKey === "liquids";
}

export function isDisposableSmartPriceProduct(product) {
  const categoryKey = String(product?.categoryKey || "").trim().toLowerCase();
  const productKey = String(product?.productKey || "").trim().toLowerCase();
  if (isMerryMiSmartPricePaused(product)) return false;
  return (
    categoryKey === "disposables" &&
    !DISPOSABLES_NO_SMART_PRICE_PRODUCT_KEYS.has(productKey)
  );
}

export function isCartridgeSmartPriceProduct(product) {
  const categoryKey = String(product?.categoryKey || "").trim().toLowerCase();
  return categoryKey === "cartridges";
}

/** Дзеркало backend DEFAULT_SMART_PRICING (скидки / фікс. ціни за шт.). */
export const DEFAULT_SMART_PRICING = {
  liquidDiscounts: { qty1: 0, qty2: 5, qty3: 10, qty5: 15 },
  disposableDiscounts: { qty1: 0, qty2: 5, qty3: 10, qty5: 15 },
  cartridgePrices: { qty1: 30, qty2: 25, qty3: 23, qty5: 20 },
};

function discountFromTiers(unitsQty, tiers) {
  const qty = Math.max(0, Number(unitsQty || 0));
  if (qty >= 5) return Number(tiers?.qty5 || 0);
  if (qty >= 3) return Number(tiers?.qty3 || 0);
  if (qty >= 2) return Number(tiers?.qty2 || 0);
  return Number(tiers?.qty1 || 0);
}

function unitPriceFromTiers(unitsQty, tiers) {
  const qty = Math.max(0, Number(unitsQty || 0));
  if (qty >= 5) return Number(tiers?.qty5 || 0);
  if (qty >= 3) return Number(tiers?.qty3 || 0);
  if (qty >= 2) return Number(tiers?.qty2 || 0);
  return Number(tiers?.qty1 || 0);
}

export function getSmartDiscountPerItem(
  unitsQty,
  settings = DEFAULT_SMART_PRICING
) {
  return discountFromTiers(
    unitsQty,
    settings?.liquidDiscounts || DEFAULT_SMART_PRICING.liquidDiscounts
  );
}

export function getDisposableSmartDiscountPerItem(
  unitsQty,
  settings = DEFAULT_SMART_PRICING
) {
  return discountFromTiers(
    unitsQty,
    settings?.disposableDiscounts || DEFAULT_SMART_PRICING.disposableDiscounts
  );
}

export function getCartridgeSmartUnitPrice(
  unitsQty,
  settings = DEFAULT_SMART_PRICING
) {
  return unitPriceFromTiers(
    unitsQty,
    settings?.cartridgePrices || DEFAULT_SMART_PRICING.cartridgePrices
  );
}

/**
 * Локальний перерахунок unitPrice як на бекенді —
 * щоб Smart Cena в UI оновлювалась одразу при зміні qty (і для guest).
 */
function isNyOfferCartLine(it) {
  const offer = String(it?.offerKey || "").trim();
  return offer === "ny-pod-liquid" || offer === "ny-111";
}

export function repriceCartItemsWithSmartPricing(
  items,
  products,
  smartPricingSettings = DEFAULT_SMART_PRICING
) {
  const settings = smartPricingSettings || DEFAULT_SMART_PRICING;
  const prodByKey = new Map(
    (products || []).map((p) => [String(p?.productKey || "").trim(), p])
  );

  const liquidUnitsQty = (items || []).reduce((sum, it) => {
    if (isNyOfferCartLine(it)) return sum;
    const product = prodByKey.get(String(it?.productKey || "").trim());
    if (!isLiquidSmartPriceProduct(product)) return sum;
    if (isSalePromoProduct(product)) return sum;
    return sum + Math.max(1, Number(it?.qty || 1));
  }, 0);

  const disposableUnitsQty = (items || []).reduce((sum, it) => {
    if (isNyOfferCartLine(it)) return sum;
    const product = prodByKey.get(String(it?.productKey || "").trim());
    if (!isDisposableSmartPriceProduct(product)) return sum;
    if (isSalePromoProduct(product)) return sum;
    return sum + Math.max(1, Number(it?.qty || 1));
  }, 0);

  const cartridgeUnitsQty = (items || []).reduce((sum, it) => {
    if (isNyOfferCartLine(it)) return sum;
    const product = prodByKey.get(String(it?.productKey || "").trim());
    if (!isCartridgeSmartPriceProduct(product)) return sum;
    if (isSalePromoProduct(product)) return sum;
    return sum + Math.max(1, Number(it?.qty || 1));
  }, 0);

  const liquidDiscountPerItem = getSmartDiscountPerItem(liquidUnitsQty, settings);
  const disposableDiscountPerItem = getDisposableSmartDiscountPerItem(
    disposableUnitsQty,
    settings
  );
  const cartridgeUnitPrice = getCartridgeSmartUnitPrice(
    cartridgeUnitsQty,
    settings
  );

  const repricedItems = (items || []).map((it) => {
    // NY offer lines keep offer pricing (applyClientNyOffers); skip Smart Cena
    if (isNyOfferCartLine(it)) return { ...it };

    const pk = String(it?.productKey || "").trim();
    const product = prodByKey.get(pk) || {
      productKey: pk,
      categoryKey: String(it?.categoryKey || "").trim().toLowerCase(),
      price: Number(it?.baseUnitPrice || it?.unitPrice || 0),
      newBadge: String(it?.newBadge || ""),
    };
    const fallbackBasePrice = Number(
      product?.price || it?.baseUnitPrice || it?.unitPrice || 0
    );

    if (isSalePromoProduct(product)) {
      const salePrice = Number(fallbackBasePrice.toFixed(2));
      return {
        ...it,
        baseUnitPrice: salePrice,
        unitPrice: salePrice,
      };
    }

    if (isLiquidSmartPriceProduct(product)) {
      return {
        ...it,
        baseUnitPrice: Number(fallbackBasePrice.toFixed(2)),
        unitPrice: Number(
          Math.max(0, fallbackBasePrice - liquidDiscountPerItem).toFixed(2)
        ),
      };
    }

    if (isDisposableSmartPriceProduct(product)) {
      return {
        ...it,
        baseUnitPrice: Number(fallbackBasePrice.toFixed(2)),
        unitPrice: Number(
          Math.max(0, fallbackBasePrice - disposableDiscountPerItem).toFixed(2)
        ),
      };
    }

    if (isCartridgeSmartPriceProduct(product)) {
      return {
        ...it,
        baseUnitPrice: Number(fallbackBasePrice.toFixed(2)),
        unitPrice: Number(cartridgeUnitPrice.toFixed(2)),
      };
    }

    return {
      ...it,
      baseUnitPrice: Number(fallbackBasePrice.toFixed(2)),
      unitPrice: Number(fallbackBasePrice.toFixed(2)),
    };
  });

  return {
    repricedItems,
    smartPricingMeta: {
      liquidUnitsQty,
      liquidDiscountPerItem,
      disposableUnitsQty,
      disposableDiscountPerItem,
      cartridgeUnitsQty,
      cartridgeUnitPrice,
    },
  };
}
