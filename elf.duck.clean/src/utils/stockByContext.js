/**
 * Mirrors backend SYNCED_PICKUP_POINT_KEY_GROUPS (chunk04.js).
 * Linked points share one virtual warehouse for availability checks.
 */
const SYNCED_PICKUP_POINT_KEY_GROUPS = [new Set(["wola", "delivery-2"])];

export function normalizePickupPointKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");
}

export function getSyncedPickupPointKeysByKey(pointKey) {
  const safeKey = normalizePickupPointKey(pointKey);
  if (!safeKey) return [];

  for (const group of SYNCED_PICKUP_POINT_KEY_GROUPS) {
    if (group.has(safeKey)) {
      return Array.from(group.values());
    }
  }

  return [safeKey];
}

export function getLinkedPickupPointIds(pickupPoints, contextId) {
  const ctx = String(contextId || "").trim();
  if (!ctx) return [];

  const list = Array.isArray(pickupPoints) ? pickupPoints : [];
  const point = list.find((p) => String(p?._id || "") === ctx);
  if (!point) return [ctx];

  const syncedKeys = getSyncedPickupPointKeysByKey(point.key);
  const ids = list
    .filter((p) => syncedKeys.includes(normalizePickupPointKey(p?.key)))
    .map((p) => String(p?._id || "").trim())
    .filter(Boolean);

  return ids.length ? Array.from(new Set(ids)) : [ctx];
}

export function getAssortmentStockRowsForContext(flavor, contextId, pickupPoints) {
  const linkedIds = getLinkedPickupPointIds(pickupPoints, contextId);
  return (flavor?.stockByPickupPoint || []).filter((s) =>
    linkedIds.includes(String(s?.pickupPointId || ""))
  );
}

function isTestPickupContext(contextId, pickupPoints) {
  const ctx = String(contextId || "").trim();
  if (!ctx) return false;
  const list = Array.isArray(pickupPoints) ? pickupPoints : [];
  const point = list.find((p) => String(p?._id || "") === ctx);
  if (!point) return false;
  if (point?.isTestPoint === true) return true;
  return normalizePickupPointKey(point?.key) === "elfduck-test";
}

/** Чи показувати смак/характеристику для обраного складу (після sheet pull). */
export function isFlavorListedOnAssortmentForContext(flavor, contextId, pickupPoints) {
  if (isTestPickupContext(contextId, pickupPoints)) return true;
  const stockRows = getAssortmentStockRowsForContext(flavor, contextId, pickupPoints);
  // Немає рядка для точки = немає в асортименті (не «вважати listed»).
  if (!stockRows.length) return false;
  return stockRows.some((row) => row?.listedOnAssortment !== false);
}

export function getFlavorSheetLabelForContext(flavor, contextId, pickupPoints) {
  const stockRows = getAssortmentStockRowsForContext(flavor, contextId, pickupPoints);
  for (const row of stockRows) {
    const label = String(row?.sheetLabel || "").trim();
    if (label) return label;
  }
  return String(flavor?.label || "").trim();
}

export function getFlavorAssortmentSortIndexForContext(flavor, contextId, pickupPoints) {
  const stockRows = getAssortmentStockRowsForContext(flavor, contextId, pickupPoints);
  const indices = stockRows
    .map((row) => Number(row?.assortmentRowIndex))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (!indices.length) return Number.MAX_SAFE_INTEGER;
  return Math.min(...indices);
}

/** Same aggregation as API cart/orders: min(total), max(reserved) across linked rows. */
export function getAggregatedStockForFlavor(flavor, contextId, pickupPoints) {
  // Sandbox «elfduck test» — завжди в наявності (навіть до seed у Mongo).
  if (isTestPickupContext(contextId, pickupPoints)) {
    return { total: 9999, reserved: 0, available: 9999 };
  }

  const linkedIds = getLinkedPickupPointIds(pickupPoints, contextId);
  if (!linkedIds.length) {
    return { total: 0, reserved: 0, available: 0 };
  }

  const stockRows = getAssortmentStockRowsForContext(flavor, contextId, pickupPoints).filter(
    (row) => row?.listedOnAssortment !== false
  );

  if (!stockRows.length) {
    return { total: 0, reserved: 0, available: 0 };
  }

  const total = Math.min(...stockRows.map((row) => Number(row?.totalQty || 0)));
  const reserved = Math.max(...stockRows.map((row) => Number(row?.reservedQty || 0)));
  const available = Math.max(0, total - reserved);

  return { total, reserved, available };
}
