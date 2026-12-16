function sideFromLayoutClass(className) {
  const low = String(className || "").trim().toLowerCase();
  if (low.includes("left")) return "left";
  if (low.includes("right")) return "right";
  return "";
}

/** Єдині класи якоря PNG: left/right у назві = сторона на картці. */
export function normalizeCardDuckClass(classCardDuck) {
  const raw = String(classCardDuck || "").trim();
  if (!raw) return "";
  const side = sideFromLayoutClass(raw);
  if (side === "left") return "productCardImageLeft";
  if (side === "right") return "productCardImageRight";
  return raw;
}

/** PNG якориться на тій же стороні, що й макет картки (bg або duck з Mongo). */
export function resolveCatalogDuckClass(product) {
  const bgSide = sideFromLayoutClass(product?.classCardBg);
  const duckSide = sideFromLayoutClass(product?.classCardDuck);
  const side = bgSide || duckSide || "left";
  return side === "right"
    ? "productCardImageRight"
    : "productCardImageLeft";
}

/**
 * Мобільний каталог (2 колонки): ліва клітинка ряду — PNG зліва, права — справа.
 * @param {number} gridIndex — позиція в сітці (0-based, з урахуванням усіх карток у grid)
 * @param {number} columns — кількість колонок (на телефоні 2)
 */
export function resolveCatalogGridDuckClass(gridIndex, columns = 2) {
  const cols = Math.max(1, Number(columns) || 2);
  const col = ((Number(gridIndex) || 0) % cols + cols) % cols;
  return col === 0 ? "productCardImageLeft" : "productCardImageRight";
}

export function resolveCatalogGridActionsClass(gridIndex, columns = 2) {
  const duckClass = resolveCatalogGridDuckClass(gridIndex, columns);
  return resolveProductActionsClass({ classCardDuck: duckClass });
}

/** Яку сторону малюнок задуманий показувати (з classCardDuck у Mongo). */
export function catalogDuckDesignSide(product) {
  const side = sideFromLayoutClass(product?.classCardDuck);
  return side === "right" ? "right" : "left";
}

/** Яку сторону займає клітинка в сітці (0 = ліва колонка на мобілці). */
export function catalogGridCellSide(gridIndex, columns = 2) {
  const cols = Math.max(1, Number(columns) || 2);
  const col = ((Number(gridIndex) || 0) % cols + cols) % cols;
  return col === 0 ? "left" : "right";
}

/** Акційні Merry Mi — завжди перший ряд каталогу (ліва / права клітинка). */
export const CATALOG_PIN_TOP_PRODUCT_KEYS = [
  "ny-offer-pod-liquid",
  "ny-offer-111",
  "merry-mi",
  "merry-mi-blade-30k",
];

/**
 * Не чіпаємо classCardDuck — лише порядок товарів у списку,
 * щоб лівий макет потрапляв у ліву колонку, правий — у праву (2 колонки).
 */
export function orderProductsForTwoColumnGrid(
  products,
  columns = 2,
  leadingGridSlots = 0
) {
  const source = Array.isArray(products) ? products : [];
  const pinOrder = CATALOG_PIN_TOP_PRODUCT_KEYS;
  const pinSet = new Set(pinOrder);
  const byKey = new Map();

  for (const product of source) {
    const key = String(product?.productKey || "")
      .trim()
      .toLowerCase();
    if (pinSet.has(key) && !byKey.has(key)) byKey.set(key, product);
  }

  const pinned = pinOrder
    .map((key) => byKey.get(key))
    .filter(Boolean);

  const list = source
    .filter((product) => {
      const key = String(product?.productKey || "")
        .trim()
        .toLowerCase();
      return !pinSet.has(key);
    })
    .sort(
      (a, b) => Number(a?.sortOrder || 0) - Number(b?.sortOrder || 0)
    );

  const cellSideAt = (listIndex) =>
    catalogGridCellSide(
      listIndex + leadingGridSlots + pinned.length,
      columns
    );

  for (let i = 0; i < list.length; i++) {
    if (catalogDuckDesignSide(list[i]) === cellSideAt(i)) {
      continue;
    }

    let swapped = false;
    for (let j = i + 1; j < list.length; j++) {
      if (
        catalogDuckDesignSide(list[j]) === cellSideAt(i) &&
        catalogDuckDesignSide(list[i]) === cellSideAt(j)
      ) {
        [list[i], list[j]] = [list[j], list[i]];
        swapped = true;
        break;
      }
    }

    if (
      !swapped &&
      i + 1 < list.length &&
      catalogDuckDesignSide(list[i + 1]) === cellSideAt(i)
    ) {
      [list[i], list[i + 1]] = [list[i + 1], list[i]];
    }
  }

  return [...pinned, ...list];
}

/**
 * Кнопки (кошик / сердечко) — на протилежному боці від PNG товару.
 * productActionsRight → CSS left:14px (утка справа)
 * productActionsLeft  → CSS right:14px (утка зліва)
 */
export function resolveProductActionsClass(product) {
  const duck = String(product?.classCardDuck || "").trim().toLowerCase();
  if (duck.includes("right")) return "productActionsRight";
  if (duck.includes("left")) return "productActionsLeft";

  const saved = String(product?.classActions || "").trim();
  if (saved) return saved;

  return "productActionsLeft";
}
