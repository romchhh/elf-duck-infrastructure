import Order from "../../models/Order.js";
import PickupPoint from "../../models/PickupPoint.js";
import { getOrderStatsDayKey } from "../server/helpers/orderStatsDay.js";
import {
  applyAssortmentDelta,
  buildAssortmentFlavorSearchLabels,
} from "./assortmentGrid.js";
import { reportTabTitleForDayKey } from "./dailyReportGrid.js";
import {
  isGoogleSheetsEnabled,
  isOrderAssortmentSyncDisabledForPointKey,
  resolveSpreadsheetIdForPointKey,
} from "./config.js";
import { getAssortmentSheetModelName } from "../server/helpers/chunk09.js";
import { queueStockPullForPointKey } from "./stockPull.js";
import { logOrderAssortmentSyncSummary } from "./syncErrorsLog.js";

export function assortmentApplyAlreadyDone(sync) {
  return Boolean(sync?.appliedAt) && !sync?.reversedAt;
}

async function waitForSheetSyncIdle(orderId, field, timeoutMs = 25000) {
  const started = Date.now();
  let fresh = null;

  while (Date.now() - started < timeoutMs) {
    fresh = await Order.findById(orderId).lean();
    if (!fresh) return null;
    if (!fresh?.googleSheetSync?.[field]) return fresh;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  return Order.findById(orderId).lean();
}

export async function resolveOrderPointKey(order) {
  if (!order) return "";

  const explicitKey = String(order?.pickupPointKey || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");
  if (explicitKey) return explicitKey;

  if (order.deliveryType === "pickup" && order.pickupPointId) {
    const point = await PickupPoint.findById(order.pickupPointId).lean();
    return String(point?.key || "")
      .trim()
      .toLowerCase()
      .replace(/,+$/, "");
  }

  if (order.deliveryType === "delivery") {
    const deliveryKey =
      order.deliveryMethod === "inpost" ? "delivery-2" : "delivery";
    return deliveryKey;
  }

  return "";
}

export async function runGoogleSheetsOrderSync(order, options = {}) {
  const direction = options?.direction === "reverse" ? "reverse" : "apply";

  if (direction === "reverse") {
    return syncOrderItems(order, { direction: "reverse", dryRun: options?.dryRun });
  }

  return syncOrderItems(order, { direction: "apply", dryRun: options?.dryRun });
}

/**
 * Per-order Google Sheets: only АССОРТИМЕНТ (склад).
 * ОТЧЁТ: продажі (1шт / 2шт / 3–4шт / 5шт), БРАК (подарунки 0 zł) і СКИДКИ.
 * Формули й нулі бот не пише.
 */
function assortmentStepId(productKey, flavorKey) {
  return `${String(productKey || "").trim().toLowerCase()}|${String(flavorKey || "").trim().toLowerCase()}`;
}

/** Mongoose subdocument не копіюється через `{ ...step }` — поля зникають і retry списує повторно. */
export function plainAssortmentStep(step = {}) {
  const src =
    step && typeof step.toObject === "function" ? step.toObject() : step || {};
  return {
    productKey: String(src.productKey || ""),
    flavorKey: String(src.flavorKey || ""),
    matchedFlavorLabel: String(src.matchedFlavorLabel || ""),
    deltaQty: Number(src.deltaQty || 0),
  };
}

function listPlainAssortmentSteps(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.map((step) => plainAssortmentStep(step));
}

async function loadLeanOrderForSheetSync(order) {
  if (!order?._id) {
    return typeof order?.toObject === "function" ? order.toObject() : order;
  }
  try {
    const fresh = await Order.findById(order._id).lean();
    if (fresh) return fresh;
  } catch (error) {
    console.error(
      "[googleSheets] order reload failed:",
      error?.message || error
    );
  }
  return typeof order?.toObject === "function" ? order.toObject() : order;
}

/**
 * 1+1=3 кладе оплачений і подарунковий смак окремими рядками з тим самим flavorKey.
 * Списання в АССОРТИМЕНТ має йти сумою, інакше другий рядок відкидається як уже застосований.
 */
export function aggregateOrderItemFlavors(row = {}) {
  const byKey = new Map();

  for (const flavor of row?.flavors || []) {
    const flavorQty = Math.max(0, Number(flavor?.qty || 0));
    if (!flavorQty) continue;

    const flavorKey = String(flavor?.flavorKey || "").trim();
    const stepId = assortmentStepId(row?.productKey, flavorKey);
    const prev = byKey.get(stepId);
    if (!prev) {
      byKey.set(stepId, { ...flavor, flavorKey, qty: flavorQty });
      continue;
    }
    prev.qty += flavorQty;
  }

  return Array.from(byKey.values());
}

async function withCatalogFlavorLabel(productKey, flavor = {}) {
  if (String(flavor?.flavorLabel || flavor?.label || "").trim()) return flavor;
  const key = String(productKey || "").trim();
  const flavorKey = String(flavor?.flavorKey || "").trim();
  if (!key || !flavorKey) return flavor;

  try {
    const Product = (await import("../../models/Product.js")).default;
    const product = await Product.findOne({ productKey: key })
      .select({ flavors: 1 })
      .lean();
    const found = (product?.flavors || []).find(
      (row) => String(row?.flavorKey || "").trim() === flavorKey
    );
    const label = String(found?.label || "").trim();
    if (!label) return flavor;
    return { ...flavor, flavorLabel: label };
  } catch (error) {
    console.error(
      "[googleSheets] catalog flavor label lookup failed:",
      error?.message || error
    );
    return flavor;
  }
}

function priorAssortmentQty(priorSteps, productKey, flavorKey) {
  const stepId = assortmentStepId(productKey, flavorKey);
  let qty = 0;
  for (const step of priorSteps || []) {
    if (assortmentStepId(step?.productKey, step?.flavorKey) !== stepId) continue;
    qty += Math.abs(Number(step?.deltaQty || 0));
  }
  return qty;
}

async function syncOrderItems(order, { direction, dryRun = false }) {
  const pointKey = await resolveOrderPointKey(order);
  const spreadsheetId = resolveSpreadsheetIdForPointKey(pointKey);

  if (!spreadsheetId) {
    return { ok: false, reason: "NO_SPREADSHEET_FOR_POINT", pointKey };
  }

  const priorStepsEarly = listPlainAssortmentSteps(
    order?.googleSheetSync?.assortmentAppliedSteps
  );

  if (
    isOrderAssortmentSyncDisabledForPointKey(pointKey) &&
    !(direction === "reverse" && priorStepsEarly.length > 0)
  ) {
    return {
      ok: true,
      skipped: true,
      reason: "ASSORTMENT_SYNC_DISABLED_FOR_POINT",
      pointKey,
      spreadsheetId,
      results: [],
      newSteps: [],
    };
  }

  let pointLabel = String(pointKey || "");

  if (!order?.pickupPointKey && pointKey) {
    const point = await PickupPoint.findOne({
      key: { $in: [pointKey, `${pointKey},`] },
    }).lean();
    pointLabel = String(point?.title || pointKey || "");
  }

  const dayKey = getOrderStatsDayKey(order);
  const tabTitle = reportTabTitleForDayKey(dayKey);
  const sign = direction === "reverse" ? 1 : -1;

  const results = [];
  const newSteps = [];
  const priorSteps = listPlainAssortmentSteps(
    order?.googleSheetSync?.assortmentAppliedSteps
  );

  if (direction === "reverse" && priorSteps.length > 0) {
    for (const step of priorSteps) {
      const revQty = -Number(step.deltaQty || 0);
      if (!revQty) continue;

      const itemRow =
        (order?.items || []).find(
          (row) =>
            String(row?.productKey || "").trim().toLowerCase() ===
            String(step.productKey || "").trim().toLowerCase()
        ) || { productKey: step.productKey };

      const assortmentResult = await applyAssortmentDelta({
        spreadsheetId,
        pointLabel,
        dayKey,
        modelName: getAssortmentSheetModelName(itemRow),
        productKey: step.productKey,
        flavorLabel: step.matchedFlavorLabel,
        deltaQty: revQty,
        dryRun,
        orderNo: order?.orderNo,
        orderId: String(order?._id || ""),
      });
      results.push({
        kind: "assortment",
        productKey: step.productKey,
        flavorKey: step.flavorKey,
        assortmentResult,
      });
    }

    const failed = results.filter(
      (r) => r.assortmentResult && r.assortmentResult.ok === false
    );

    const reverseResult = {
      ok: failed.length === 0,
      pointKey,
      spreadsheetId,
      tabTitle,
      dayKey,
      results,
      newSteps: [],
      clearAssortmentSteps: failed.length === 0 && !dryRun,
      partial: failed.length > 0,
    };

    if (!dryRun && failed.length > 0) {
      await logOrderAssortmentSyncSummary(spreadsheetId, order, reverseResult);
    }

    return reverseResult;
  }

  for (const row of order?.items || []) {
    const modelName = getAssortmentSheetModelName(row);

    for (const rawFlavor of aggregateOrderItemFlavors(row)) {
      const flavor = await withCatalogFlavorLabel(row?.productKey, rawFlavor);
      const flavorQty = Math.max(0, Number(flavor?.qty || 0));
      if (!flavorQty) continue;

      const alreadyApplied =
        direction === "apply"
          ? priorAssortmentQty(priorSteps, row?.productKey, flavor?.flavorKey)
          : 0;
      const remainingQty =
        direction === "apply" ? Math.max(0, flavorQty - alreadyApplied) : flavorQty;
      if (direction === "apply" && remainingQty <= 0) {
        continue;
      }

      const flavorLabels = buildAssortmentFlavorSearchLabels(
        flavor,
        row?.productKey
      );
      const flavorLabel = flavorLabels[0] || "";
      const deltaQty = sign * remainingQty;

      const assortmentResult = await applyAssortmentDelta({
        spreadsheetId,
        pointLabel,
        dayKey,
        modelName,
        productKey: row?.productKey,
        flavorLabel,
        flavorLabelCandidates: flavorLabels.slice(1),
        deltaQty,
        dryRun,
        orderNo: order?.orderNo,
        orderId: String(order?._id || ""),
      });

      results.push({
        kind: "assortment",
        productKey: row?.productKey,
        flavorKey: flavor?.flavorKey,
        assortmentResult,
      });

      if (assortmentResult?.ok && !dryRun && direction === "apply") {
        const stepId = assortmentStepId(row?.productKey, flavor?.flavorKey);
        const existing = priorSteps.find(
          (step) => assortmentStepId(step?.productKey, step?.flavorKey) === stepId
        );
        if (existing) {
          existing.deltaQty = -Math.abs(
            Number(existing.deltaQty || 0) + deltaQty
          );
          existing.matchedFlavorLabel =
            assortmentResult.matchedFlavorLabel ||
            existing.matchedFlavorLabel ||
            flavorLabel;
        } else {
          const created = {
            productKey: String(row?.productKey || ""),
            flavorKey: String(flavor?.flavorKey || ""),
            matchedFlavorLabel:
              assortmentResult.matchedFlavorLabel || flavorLabel,
            deltaQty,
          };
          priorSteps.push(created);
          newSteps.push(created);
        }
      }
    }
  }

  const failed = results.filter(
    (r) => r.assortmentResult && r.assortmentResult.ok === false
  );

  const syncResult = {
    ok: failed.length === 0,
    partial: failed.length > 0 && priorSteps.length > 0,
    pointKey,
    spreadsheetId,
    tabTitle,
    dayKey,
    results,
    newSteps,
    assortmentAppliedSteps: priorSteps,
    mergedStepCount: priorSteps.length,
  };

  if (!dryRun && failed.length > 0) {
    await logOrderAssortmentSyncSummary(spreadsheetId, order, syncResult);
  }

  return syncResult;
}

export async function applyOrderToGoogleSheets(order, options = {}) {
  if (!isGoogleSheetsEnabled() || !order) {
    return { ok: false, reason: "DISABLED" };
  }

  if (!options?.dryRun && order?._id) {
    const idle = await waitForSheetSyncIdle(order._id, "syncInProgress");
    if (idle) order = idle;
    if (order?.googleSheetSync?.syncInProgress && !options?.force) {
      return { ok: false, reason: "SYNC_IN_PROGRESS" };
    }
  }

  if (assortmentApplyAlreadyDone(order?.googleSheetSync) && !options?.force) {
    return { ok: true, reason: "ALREADY_APPLIED" };
  }

  if (!options?.dryRun && !options?.force) {
    const claimed = await Order.findOneAndUpdate(
      {
        _id: order._id,
        $or: [
          { googleSheetSync: { $exists: false } },
          { "googleSheetSync.appliedAt": { $exists: false } },
          { "googleSheetSync.appliedAt": null },
          { "googleSheetSync.reversedAt": { $ne: null } },
        ],
        "googleSheetSync.syncInProgress": { $ne: true },
      },
      {
        $set: {
          "googleSheetSync.syncInProgress": true,
          "googleSheetSync.lastError": "",
        },
      }
    );
    if (!claimed) {
      const fresh = await Order.findById(order._id).lean();
      if (assortmentApplyAlreadyDone(fresh?.googleSheetSync)) {
        return { ok: true, reason: "ALREADY_APPLIED" };
      }
      return { ok: false, reason: "SYNC_IN_PROGRESS_OR_CLAIM_FAILED" };
    }
  }

  const syncOrder = await loadLeanOrderForSheetSync(order);
  if (
    !options?.force &&
    !options?.dryRun &&
    !orderQualifiesForAssortmentGoogleSync(syncOrder)
  ) {
    await Order.updateOne(
      { _id: order._id },
      { $set: { "googleSheetSync.syncInProgress": false } }
    );
    return { ok: true, skipped: true, reason: "ORDER_NOT_FULFILLED" };
  }
  const result = await syncOrderItems(syncOrder, {
    direction: "apply",
    dryRun: options?.dryRun,
  });

  if (!options?.dryRun && result.ok) {
    const mergedSteps = Array.isArray(result.assortmentAppliedSteps)
      ? result.assortmentAppliedSteps
      : [
          ...(Array.isArray(order?.googleSheetSync?.assortmentAppliedSteps)
            ? order.googleSheetSync.assortmentAppliedSteps
            : []),
          ...(result.newSteps || []),
        ];
    const setFields = {
      "googleSheetSync.appliedAt": new Date(),
      "googleSheetSync.reversedAt": null,
      "googleSheetSync.syncInProgress": false,
      "googleSheetSync.lastError": "",
      "googleSheetSync.assortmentAppliedSteps": mergedSteps,
    };
    if (result.skipped) {
      setFields["googleSheetSync.assortmentSyncDisabled"] = true;
    }
    await Order.updateOne(
      { _id: order._id },
      {
        $set: setFields,
      }
    );
  } else if (!options?.dryRun && !result.ok) {
    const mergedSteps = Array.isArray(result.assortmentAppliedSteps)
      ? result.assortmentAppliedSteps
      : [
          ...(Array.isArray(order?.googleSheetSync?.assortmentAppliedSteps)
            ? order.googleSheetSync.assortmentAppliedSteps
            : []),
          ...(result.newSteps || []),
        ];
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.syncInProgress": false,
          "googleSheetSync.lastError": JSON.stringify({
            ok: false,
            partial: Boolean(result.partial),
            failed: (result.results || []).filter(
              (r) => r.assortmentResult?.ok === false
            ).map((r) => ({
              productKey: r.productKey,
              flavorKey: r.flavorKey,
              reason: r.assortmentResult?.reason,
            })),
            pointKey: result.pointKey,
            orderNo: order?.orderNo,
          }).slice(0, 2000),
          ...(mergedSteps.length
            ? { "googleSheetSync.assortmentAppliedSteps": mergedSteps }
            : {}),
        },
      }
    );
  }

  return result;
}

/** Чи час списувати АССОРТИМЕНТ: pickup/courier — completed; InPost — shipped. */
export function orderQualifiesForAssortmentGoogleSync(order) {
  if (!order) return false;

  const status = String(order?.status || "").trim().toLowerCase();
  const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
  const deliveryMethod = String(order?.deliveryMethod || "").trim().toLowerCase();

  if (deliveryType === "delivery" && deliveryMethod === "inpost") {
    return status === "shipped" && Boolean(order?.shippedAt);
  }

  return status === "completed" || status === "done";
}

/** Після виконання / відправлення InPost: асортимент у Google Sheets, один раз на замовлення. */
export function ensureGoogleSheetAssortmentForFulfilledOrder(order) {
  if (!order?._id || !isGoogleSheetsEnabled()) return;
  if (order?.isTestOrder === true) return;
  if (!orderQualifiesForAssortmentGoogleSync(order)) return;

  setImmediate(() => {
    resolveOrderPointKey(order)
      .then((pointKey) => {
        if (isOrderAssortmentSyncDisabledForPointKey(pointKey)) {
          return queueStockPullForOrder(order);
        }

        if (assortmentApplyAlreadyDone(order?.googleSheetSync)) {
          return;
        }

        queueGoogleSheetApplyForOrder(order);
      })
      .catch((e) => {
        console.error("[googleSheets] ensureGoogleSheetAssortment point resolve error:", e);
      });
  });
}

/** @deprecated alias */
export function ensureGoogleSheetAssortmentForCompletedOrder(order) {
  ensureGoogleSheetAssortmentForFulfilledOrder(order);
}

export async function reverseOrderOnGoogleSheets(order, options = {}) {
  if (!isGoogleSheetsEnabled() || !order) {
    return { ok: false, reason: "DISABLED" };
  }

  let current = order;
  if (!options?.dryRun && order?._id) {
    current = (await waitForSheetSyncIdle(order._id, "syncInProgress")) || order;
  }

  if (current?.googleSheetSync?.syncInProgress && !options?.force) {
    return { ok: false, reason: "SYNC_IN_PROGRESS" };
  }

  if (!current?.googleSheetSync?.appliedAt) {
    return { ok: true, reason: "NOT_APPLIED" };
  }

  if (current?.googleSheetSync?.reversedAt && !options?.force) {
    return { ok: true, reason: "ALREADY_REVERSED" };
  }

  if (!options?.dryRun && current?._id) {
    const claimed = await Order.findOneAndUpdate(
      {
        _id: current._id,
        "googleSheetSync.appliedAt": { $ne: null },
        $or: [
          { "googleSheetSync.reversedAt": null },
          { "googleSheetSync.reversedAt": { $exists: false } },
        ],
        "googleSheetSync.syncInProgress": { $ne: true },
      },
      { $set: { "googleSheetSync.syncInProgress": true } }
    );
    if (!claimed) {
      const fresh = await Order.findById(current._id).lean();
      if (fresh?.googleSheetSync?.reversedAt) {
        return { ok: true, reason: "ALREADY_REVERSED" };
      }
      return { ok: false, reason: "SYNC_IN_PROGRESS" };
    }
  }

  const syncOrder = await loadLeanOrderForSheetSync(current);
  const result = await syncOrderItems(syncOrder, {
    direction: "reverse",
    dryRun: options?.dryRun,
  });

  if (!options?.dryRun && result.ok) {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.reversedAt": new Date(),
          "googleSheetSync.syncInProgress": false,
          "googleSheetSync.lastError": "",
          "googleSheetSync.assortmentAppliedSteps": [],
        },
      }
    );
  } else if (!options?.dryRun) {
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          "googleSheetSync.syncInProgress": false,
          ...(result.ok
            ? {}
            : {
                "googleSheetSync.lastError": JSON.stringify({
                  ok: false,
                  direction: "reverse",
                  failed: (result.results || [])
                    .filter((r) => r.assortmentResult?.ok === false)
                    .map((r) => ({
                      productKey: r.productKey,
                      flavorKey: r.flavorKey,
                      reason: r.assortmentResult?.reason,
                    })),
                  orderNo: order?.orderNo,
                }).slice(0, 2000),
              }),
        },
      }
    );
  }

  return result;
}

export function queueGoogleSheetApplyForOrder(order) {
  if (!order?._id) return;

  setImmediate(() => {
    Order.findById(order._id)
      .then((fresh) => {
        if (!fresh || !orderQualifiesForAssortmentGoogleSync(fresh)) {
          return { ok: true, skipped: true, reason: "ORDER_NOT_FULFILLED" };
        }
        return applyOrderToGoogleSheets(fresh);
      })
      .catch((e) => {
        console.error("[googleSheets] applyOrder error:", e);
      })
      .then((result) => {
        if (result && result.ok === false) {
          console.error("[googleSheets] applyOrder failed:", {
            orderId: String(order._id || ""),
            orderNo: String(order?.orderNo || ""),
            result,
          });
        }
      })
      // таблиця щойно оновлена → вирівнюємо Mongo по ній
      .then(() => queueStockPullForOrder(order));
  });
}

/** Після замовлення: підтягнути залишки з таблиці його складу у Mongo (debounce). */
export function queueStockPullForOrder(order) {
  if (!order || !isGoogleSheetsEnabled()) return Promise.resolve();

  return resolveOrderPointKey(order)
    .then((pointKey) => {
      if (pointKey) queueStockPullForPointKey(pointKey);
    })
    .catch((e) => {
      console.error("[stockPull] queue for order failed:", e?.message || e);
    });
}

export function queueGoogleSheetReverseForOrder(order) {
  if (!order?._id) return;

  setImmediate(() => {
    Order.findById(order._id)
      .then((fresh) => reverseOrderOnGoogleSheets(fresh))
      .catch((e) => {
        console.error("[googleSheets] reverseOrder error:", e);
      })
      .then(() => queueStockPullForOrder(order));
  });
}
