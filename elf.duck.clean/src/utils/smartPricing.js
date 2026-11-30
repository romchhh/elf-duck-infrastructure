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

/** Поки активна акція 1+1=3 — Merry Mi без smart price. */
export function isMerryOnePlusOneActive(date = new Date()) {
  return warsawDayKey(date) >= "2026-11-20";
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
