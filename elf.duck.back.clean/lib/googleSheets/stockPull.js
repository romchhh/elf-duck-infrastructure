/**
 * Google Таблиця АССОРТИМЕНТ → MongoDB (totalQty по точках).
 *
 * Джерело правди для залишків — лист АССОРТИМЕНТ. Mongo (те, що бачить міні-додаток)
 * вирівнюється по ньому:
 *  - щодня о 08:00 (Europe/Warsaw) — усі склади;
 *  - cron ~кожні 5 хв — fingerprint по листу; Mongo лише якщо залишки змінились;
 *  - після кожного замовлення (створення, виконання, InPost-відправка, повернення) — відповідна таблиця.
 *
 * Нові рядки смаків на листі (яких ще немає в Product.flavors) автододаються в каталог
 * активного товару, потім підтягується totalQty. reservedQty не змінюється, лише
 * обрізається до totalQty.
 */
import mongoose from "mongoose";
import Product from "../../models/Product.js";
import PickupPoint from "../../models/PickupPoint.js";
import {
  findAssortmentBlockForModel,
  findAssortmentModelBlocks,
  fingerprintAssortmentStockGrid,
  listAssortmentFlavorEntriesInBlock,
  loadAssortmentGrid,
  matchCatalogFlavorInAssortmentBlock,
  parseAssortmentQty,
} from "./assortmentGrid.js";
import { compactSheetFlavor } from "./normalize.js";
import SheetAssortmentFingerprint from "../../models/SheetAssortmentFingerprint.js";
import {
  getSheetStockPullCronConfig,
  isGoogleSheetsEnabled,
  resolveSpreadsheetIdForPointKey,
  SPREADSHEET_ID_BY_POINT_KEY,
} from "./config.js";
import { getAssortmentSheetModelName } from "../server/helpers/chunk09.js";
import { cacheInvalidate } from "../server/helpers/chunk01.js";
import { getSyncedPickupPointKeysByKey } from "../server/pickupPointSync.js";
import { gradientForFlavorLabel } from "../flavorGradients.js";

export const STOCK_PULL_POINT_KEYS = [
  "praga",
  "r-dmie-cie",
  "mokot-w",
  "wola",
  "delivery-2",
  "delivery",
];

/** wola ↔ delivery-2: один pull оновлює обидві Mongo-точки (одна таблиця). */
function expandSyncedStockPullPointKeys(pointKeys = []) {
  const out = [];
  for (const raw of pointKeys) {
    const key = normKey(raw);
    if (!key) continue;
    for (const synced of getSyncedPickupPointKeysByKey(key)) {
      const k = normKey(synced);
      if (k && !out.includes(k) && resolveSpreadsheetIdForPointKey(k)) {
        out.push(k);
      }
    }
  }
  return out;
}

/** Мінімум блоків моделей на листі: менше — вважаємо, що лист порожній/зламаний і Mongo не чіпаємо. */
const MIN_SHEET_BLOCKS = 20;
const BULK_CHUNK = 400;
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function upsertSheetFingerprint(spreadsheetId, rows, { synced = false } = {}) {
  const fingerprint = fingerprintAssortmentStockGrid(rows);
  const $set = { fingerprint, checkedAt: new Date() };
  if (synced) $set.syncedAt = new Date();
  await SheetAssortmentFingerprint.findOneAndUpdate(
    { spreadsheetId },
    { $set },
    { upsert: true }
  );
}

async function touchSheetChecked(spreadsheetId) {
  await SheetAssortmentFingerprint.findOneAndUpdate(
    { spreadsheetId },
    { $set: { checkedAt: new Date() } },
    { upsert: true }
  );
}

function normKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");
}

function slugFlavorKey(label = "") {
  return String(label || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Чи можна автододати рядок з листа як новий смак у каталог. */
export function isAutoCreatableSheetFlavorLabel(sheetLabel = "") {
  const label = String(sheetLabel || "").trim();
  if (!label) return false;
  if (/^(кол-?во|qty|quantity|total|sum|итог|разом)(\s|$)/i.test(label)) {
    return false;
  }
  if (
    /^(liq|puffy|vozol|elf|chaser|merry|xros|oxva|pod|cartridge)(\s|$)/i.test(
      label
    ) &&
    /(\d+\s*%|\d+\s*mg|prime|blade|30k|bc|\bml\b)/i.test(label)
  ) {
    // Заголовок моделі, що випадково потрапив у колонку смаків.
    return false;
  }
  const compact = compactSheetFlavor(label);
  if (!compact || compact.length < 3) return false;
  if (/^\d+([.,]\d+)?$/.test(label.trim())) return false;
  return true;
}

export function buildAutoFlavorKey(productKey = "", sheetLabel = "") {
  const pk = String(productKey || "").trim().toLowerCase();
  let key = slugFlavorKey(sheetLabel);
  if (!key) return "";
  if (pk === "puffy-30-ml-70-mg" && !key.startsWith("70mg-")) {
    key = `70mg-${key}`;
  }
  return key;
}

function inferCoolingTag(label = "") {
  return /\b(ice|icy|mint|menthol|cool|frost|frozen)\b/i.test(String(label || ""))
    ? "ice"
    : "no_ice";
}

function findCatalogFlavorForSheetLabel(product, sheetLabel) {
  const flavors = Array.isArray(product?.flavors) ? product.flavors : [];
  const wantedKey = buildAutoFlavorKey(product?.productKey, sheetLabel);
  const wantedCompact = compactSheetFlavor(sheetLabel);

  for (const flavor of flavors) {
    const fk = String(flavor?.flavorKey || "").trim().toLowerCase();
    if (wantedKey && fk === wantedKey) return flavor;
    if (
      wantedCompact &&
      compactSheetFlavor(flavor?.label || "") === wantedCompact
    ) {
      return flavor;
    }
  }
  return null;
}

/**
 * Рядки АССОРТИМЕНТ, яких ще немає в Mongo → нові flavors у каталозі.
 * Після $push перечитує flavors, щоб були _id для stock ops.
 */
async function ensureCatalogFlavorsFromAssortmentBlock({
  product,
  rows,
  block,
  dryRun,
  result,
}) {
  if (!product || product.isActive === false || !block) return [];

  const entries = listAssortmentFlavorEntriesInBlock(rows, block);
  if (!entries.length) return [];

  const matchedRows = new Set();
  for (const flavor of product.flavors || []) {
    const match = matchCatalogFlavorInAssortmentBlock(
      rows,
      block,
      flavor,
      product.productKey
    );
    if (match?.ok && Number.isFinite(match.rowIndex) && match.rowIndex >= 0) {
      matchedRows.add(match.rowIndex);
    }
  }

  const existingKeys = new Set(
    (product.flavors || [])
      .map((f) => String(f.flavorKey || "").trim().toLowerCase())
      .filter(Boolean)
  );
  const pendingByKey = new Map();

  for (const { row, cell } of entries) {
    if (matchedRows.has(row)) continue;
    if (!isAutoCreatableSheetFlavorLabel(cell)) continue;
    if (findCatalogFlavorForSheetLabel(product, cell)) continue;

    const flavorKey = buildAutoFlavorKey(product.productKey, cell);
    if (!flavorKey || existingKeys.has(flavorKey) || pendingByKey.has(flavorKey)) {
      continue;
    }

    pendingByKey.set(flavorKey, {
      flavorKey,
      label: String(cell).trim(),
      isActive: true,
      gradient: gradientForFlavorLabel(cell),
      coolingTag: inferCoolingTag(cell),
      tasteTag: "",
      stockByPickupPoint: [],
    });
  }

  const toCreate = [...pendingByKey.values()];
  if (!toCreate.length) return [];

  result.flavorsCreated = Number(result.flavorsCreated || 0) + toCreate.length;
  if ((result.createdFlavors || []).length < 100) {
    result.createdFlavors = [
      ...(result.createdFlavors || []),
      ...toCreate.slice(0, 100 - (result.createdFlavors || []).length).map((f) => ({
        productKey: product.productKey,
        flavorKey: f.flavorKey,
        label: f.label,
        block: block.header,
      })),
    ];
  }

  if (dryRun) {
    product.flavors = [...(product.flavors || []), ...toCreate];
    return toCreate;
  }

  await Product.updateOne(
    { _id: product._id },
    { $push: { flavors: { $each: toCreate } } }
  );
  const fresh = await Product.findById(product._id).select({ flavors: 1 }).lean();
  product.flavors = Array.isArray(fresh?.flavors) ? fresh.flavors : product.flavors;
  return toCreate;
}

/** pointKey → { spreadsheetId, pointKeys[] } (wola + delivery-2 — одна таблиця). */
function groupPointKeysBySpreadsheet(pointKeys) {
  const groups = new Map();
  for (const raw of pointKeys) {
    const key = normKey(raw);
    if (!key) continue;
    const spreadsheetId = resolveSpreadsheetIdForPointKey(key);
    if (!spreadsheetId) continue;
    const g = groups.get(spreadsheetId) || { spreadsheetId, pointKeys: [] };
    if (!g.pointKeys.includes(key)) g.pointKeys.push(key);
    groups.set(spreadsheetId, g);
  }
  return [...groups.values()];
}

async function pickupPointIdsByKey() {
  const points = await PickupPoint.find({}, { _id: 1, key: 1 }).lean();
  const map = new Map();
  for (const p of points) {
    const key = normKey(p.key);
    if (key) map.set(key, String(p._id));
  }
  return map;
}

async function flushBulk(ops) {
  let modified = 0;
  for (let i = 0; i < ops.length; i += BULK_CHUNK) {
    const chunk = ops.slice(i, i + BULK_CHUNK);
    const res = await Product.bulkWrite(chunk, { ordered: false });
    modified += Number(res?.modifiedCount || 0);
  }
  return modified;
}

function stockRowNeedsAssortmentMetaUpdate(existing, meta) {
  if (!existing) return true;
  if (existing.listedOnAssortment !== meta.listedOnAssortment) return true;
  if (String(existing.sheetLabel || "") !== String(meta.sheetLabel || "")) return true;
  if (Number(existing.assortmentRowIndex ?? -1) !== Number(meta.assortmentRowIndex ?? -1)) {
    return true;
  }
  return false;
}

function queueAssortmentStockOp(
  ops,
  result,
  { product, flavor, pointId, pointKeysLabel, existing, sheetQty, meta }
) {
  const total = Math.max(0, Number(existing?.totalQty ?? sheetQty ?? 0));
  const reserved = Math.max(0, Number(existing?.reservedQty || 0));
  const nextTotal = meta.listedOnAssortment === false ? total : sheetQty;
  // Бронь замовлень лишаємо, але ghost reserved (> total) обрізаємо до totalQty.
  const nextReserved = Math.min(reserved, Math.max(0, Number(nextTotal || 0)));

  const qtyUnchanged =
    existing &&
    total === nextTotal &&
    reserved === nextReserved &&
    !stockRowNeedsAssortmentMetaUpdate(existing, meta);

  if (qtyUnchanged) {
    result.unchanged += 1;
    return;
  }

  if (existing) {
    result.updated += 1;
    if (result.changes.length < 200 && meta.listedOnAssortment !== false) {
      result.changes.push({
        productKey: product.productKey,
        flavorKey: flavor.flavorKey,
        pickupPointId: String(pointId),
        point: pointKeysLabel,
        from: total,
        to: nextTotal,
        ...(reserved !== nextReserved
          ? { reservedFrom: reserved, reservedTo: nextReserved }
          : {}),
      });
    }

    ops.push({
      updateOne: {
        filter: { _id: product._id },
        update: {
          $set: {
            "flavors.$[f].stockByPickupPoint.$[s].totalQty": nextTotal,
            "flavors.$[f].stockByPickupPoint.$[s].reservedQty": nextReserved,
            "flavors.$[f].stockByPickupPoint.$[s].listedOnAssortment":
              meta.listedOnAssortment,
            "flavors.$[f].stockByPickupPoint.$[s].sheetLabel": meta.sheetLabel,
            "flavors.$[f].stockByPickupPoint.$[s].assortmentRowIndex":
              meta.assortmentRowIndex,
            "flavors.$[f].stockByPickupPoint.$[s].updatedAt": new Date(),
            "flavors.$[f].stockByPickupPoint.$[s].updatedByTelegramId":
              "google-sheet-sync",
          },
        },
        arrayFilters: [{ "f._id": flavor._id }, { "s.pickupPointId": pointId }],
      },
    });
    return;
  }

  result.created += 1;
  if (result.changes.length < 200 && meta.listedOnAssortment !== false && nextTotal > 0) {
    result.changes.push({
      productKey: product.productKey,
      flavorKey: flavor.flavorKey,
      pickupPointId: String(pointId),
      point: pointKeysLabel,
      from: 0,
      to: nextTotal,
    });
  }
  ops.push({
    updateOne: {
      filter: { _id: product._id },
      update: {
        $push: {
          "flavors.$[f].stockByPickupPoint": {
            pickupPointId: pointId,
            totalQty: nextTotal,
            reservedQty: nextReserved,
            listedOnAssortment: meta.listedOnAssortment,
            sheetLabel: meta.sheetLabel,
            assortmentRowIndex: meta.assortmentRowIndex,
            updatedAt: new Date(),
            updatedByTelegramId: "google-sheet-sync",
          },
        },
      },
      arrayFilters: [{ "f._id": flavor._id }],
    },
  });
}

async function pullOneSpreadsheet(
  { spreadsheetId, pointKeys },
  products,
  pointIdByKey,
  dryRun,
  prefetchedRows = null
) {
  const result = {
    spreadsheetId,
    pointKeys,
    ok: false,
    flavorsChecked: 0,
    updated: 0,
    created: 0,
    unchanged: 0,
    flavorsCreated: 0,
    createdFlavors: [],
    missingRows: [],
    changes: [],
  };

  const pointIds = pointKeys
    .map((k) => pointIdByKey.get(k))
    .filter(Boolean)
    .map((id) => new mongoose.Types.ObjectId(id));

  if (!pointIds.length) {
    result.error = "NO_PICKUP_POINT_IN_DB";
    return result;
  }

  const rows = prefetchedRows ?? (await loadAssortmentGrid(spreadsheetId));
  if (!rows) {
    result.error = "SHEETS_DISABLED";
    return result;
  }
  const blockCount = findAssortmentModelBlocks(rows).length;
  if (blockCount < MIN_SHEET_BLOCKS) {
    result.error = `SHEET_TOO_SMALL (blocks=${blockCount})`;
    return result;
  }

  const blockCache = new Map();
  const ops = [];

  for (const product of products) {
    const modelName = getAssortmentSheetModelName({
      productKey: product.productKey,
      productTitle1: product.title1,
      productTitle2: product.title2,
    });
    const cacheKey = `${product.productKey}::${modelName}`;
    let block = blockCache.get(cacheKey);
    if (block === undefined) {
      block = findAssortmentBlockForModel(rows, modelName, product.productKey);
      blockCache.set(cacheKey, block);
    }

    const activeProduct = product.isActive !== false;

    if (!block) {
      if (activeProduct && (product.flavors || []).length) {
        result.missingRows.push({
          kind: "NO_BLOCK",
          productKey: product.productKey,
          modelName,
        });
      }
      // Немає блоку на листі — знімаємо listedOnAssortment, щоб не світити
      // чужі залишки (напр. liquid Merry Mi раніше тягнув сток дудки «MERRY MI»).
      const meta = {
        listedOnAssortment: false,
        sheetLabel: "",
        assortmentRowIndex: -1,
      };
      const pointKeysLabel = pointKeys.join("+");
      for (const flavor of product.flavors || []) {
        for (const pointId of pointIds) {
          const existing = (flavor.stockByPickupPoint || []).find(
            (s) => String(s.pickupPointId) === String(pointId)
          );
          if (!existing) continue;
          queueAssortmentStockOp(ops, result, {
            product,
            flavor,
            pointId,
            pointKeysLabel,
            existing,
            sheetQty: 0,
            meta,
          });
        }
      }
      continue;
    }

    const pointKeysLabel = pointKeys.join("+");

    // Нові рядки на листі → нові flavors у каталозі (раніше pull їх ігнорував).
    if (activeProduct) {
      await ensureCatalogFlavorsFromAssortmentBlock({
        product,
        rows,
        block,
        dryRun,
        result,
      });
    }

    const listedFlavorIds = new Set();

    for (const flavor of product.flavors || []) {
      result.flavorsChecked += 1;

      const match = matchCatalogFlavorInAssortmentBlock(
        rows,
        block,
        flavor,
        product.productKey
      );

      if (!match.ok) {
        continue;
      }

      listedFlavorIds.add(String(flavor._id || flavor.flavorKey));

      // На листі від’ємне значення = «продано більше, ніж було» → у Mongo 0.
      const sheetQty = Math.max(
        0,
        parseAssortmentQty(rows[match.rowIndex]?.[block.qtyCol])
      );
      const meta = {
        listedOnAssortment: true,
        sheetLabel: match.sheetLabel || "",
        assortmentRowIndex: Number(match.rowIndex),
      };

      for (const pointId of pointIds) {
        const existing = (flavor.stockByPickupPoint || []).find(
          (s) => String(s.pickupPointId) === String(pointId)
        );
        queueAssortmentStockOp(ops, result, {
          product,
          flavor,
          pointId,
          pointKeysLabel,
          existing,
          sheetQty,
          meta,
        });
      }
    }

    // Рядки листа без звичайного match → прив’язка по flavorKey/label (нові або alias-gap).
    const claimedRows = new Set();
    for (const flavor of product.flavors || []) {
      const match = matchCatalogFlavorInAssortmentBlock(
        rows,
        block,
        flavor,
        product.productKey
      );
      if (match?.ok) claimedRows.add(match.rowIndex);
    }

    for (const { row, cell } of listAssortmentFlavorEntriesInBlock(rows, block)) {
      if (claimedRows.has(row)) continue;
      if (!isAutoCreatableSheetFlavorLabel(cell)) continue;

      const flavor = findCatalogFlavorForSheetLabel(product, cell);
      if (!flavor?._id && !flavor?.flavorKey) continue;
      if (listedFlavorIds.has(String(flavor._id || flavor.flavorKey))) continue;

      listedFlavorIds.add(String(flavor._id || flavor.flavorKey));
      claimedRows.add(row);

      const sheetQty = Math.max(0, parseAssortmentQty(rows[row]?.[block.qtyCol]));
      const meta = {
        listedOnAssortment: true,
        sheetLabel: cell,
        assortmentRowIndex: row,
      };
      for (const pointId of pointIds) {
        const existing = (flavor.stockByPickupPoint || []).find(
          (s) => String(s.pickupPointId) === String(pointId)
        );
        queueAssortmentStockOp(ops, result, {
          product,
          flavor,
          pointId,
          pointKeysLabel,
          existing,
          sheetQty,
          meta,
        });
      }
    }

    for (const flavor of product.flavors || []) {
      if (listedFlavorIds.has(String(flavor._id || flavor.flavorKey))) continue;

      if (activeProduct && flavor.isActive !== false) {
        result.missingRows.push({
          kind: "NO_ROW",
          productKey: product.productKey,
          flavorKey: flavor.flavorKey,
          label: flavor.label,
          block: block.header,
        });
      }

      const meta = {
        listedOnAssortment: false,
        sheetLabel: "",
        assortmentRowIndex: -1,
      };
      for (const pointId of pointIds) {
        const existing = (flavor.stockByPickupPoint || []).find(
          (s) => String(s.pickupPointId) === String(pointId)
        );
        queueAssortmentStockOp(ops, result, {
          product,
          flavor,
          pointId,
          pointKeysLabel,
          existing,
          sheetQty: 0,
          meta,
        });
      }
    }
  }

  if (!dryRun && ops.length) {
    await flushBulk(ops);
  }

  result.ok = true;
  return result;
}

async function processSpreadsheetGroup(
  group,
  products,
  pointIdByKey,
  { dryRun, force }
) {
  const { spreadsheetId, pointKeys } = group;
  let rows = null;
  try {
    rows = await loadAssortmentGrid(spreadsheetId);
  } catch (e) {
    return {
      spreadsheetId,
      pointKeys,
      ok: false,
      error: String(e?.message || e).slice(0, 300),
      missingRows: [],
      changes: [],
    };
  }

  if (!rows) {
    return {
      spreadsheetId,
      pointKeys,
      ok: false,
      error: "SHEETS_DISABLED",
      missingRows: [],
      changes: [],
    };
  }

  if (!force && !dryRun) {
    const fp = fingerprintAssortmentStockGrid(rows);
    const prev = await SheetAssortmentFingerprint.findOne({ spreadsheetId })
      .select("fingerprint")
      .lean();
    if (prev?.fingerprint && prev.fingerprint === fp) {
      await touchSheetChecked(spreadsheetId);
      return {
        spreadsheetId,
        pointKeys,
        ok: true,
        skipped: true,
        flavorsChecked: 0,
        updated: 0,
        created: 0,
        unchanged: 0,
        missingRows: [],
        changes: [],
      };
    }
  }

  const sheetResult = await pullOneSpreadsheet(
    group,
    products,
    pointIdByKey,
    dryRun,
    rows
  );

  if (!dryRun && sheetResult.ok) {
    await upsertSheetFingerprint(spreadsheetId, rows, { synced: true });
  }

  return sheetResult;
}

/**
 * @param {{ pointKeys?: string[], dryRun?: boolean, reason?: string, force?: boolean }} opts
 */
async function syncStockPull(opts = {}) {
  const startedAt = Date.now();
  const dryRun = Boolean(opts.dryRun);
  const reason = String(opts.reason || "manual");
  const force = opts.force !== false;

  if (!isGoogleSheetsEnabled()) {
    return { ok: false, reason: "DISABLED" };
  }

  const requestedRaw =
    Array.isArray(opts.pointKeys) && opts.pointKeys.length
      ? opts.pointKeys
      : STOCK_PULL_POINT_KEYS.filter((k) => SPREADSHEET_ID_BY_POINT_KEY[k]);
  const requested = expandSyncedStockPullPointKeys(requestedRaw);

  const groups = groupPointKeysBySpreadsheet(requested);
  if (!groups.length) {
    return { ok: false, reason: "NO_SPREADSHEETS" };
  }

  const [products, pointIdByKey] = await Promise.all([
    Product.find({}).lean(),
    pickupPointIdsByKey(),
  ]);

  const { staggerMs } = getSheetStockPullCronConfig();
  const sheets = [];
  for (let i = 0; i < groups.length; i++) {
    if (i > 0 && staggerMs > 0) await sleep(staggerMs);
    const group = groups[i];
    try {
      sheets.push(
        await processSpreadsheetGroup(group, products, pointIdByKey, {
          dryRun,
          force,
        })
      );
    } catch (e) {
      sheets.push({
        spreadsheetId: group.spreadsheetId,
        pointKeys: group.pointKeys,
        ok: false,
        error: String(e?.message || e).slice(0, 300),
        missingRows: [],
        changes: [],
      });
    }
  }

  const wroteMongo = sheets.some(
    (s) =>
      s.ok &&
      !s.skipped &&
      (Number(s.updated) > 0 ||
        Number(s.created) > 0 ||
        Number(s.flavorsCreated) > 0)
  );
  if (!dryRun && wroteMongo) {
    try {
      cacheInvalidate("products:");
    } catch (_) {}
    try {
      const allChanges = sheets.flatMap((sheet) => sheet.changes || []);
      const { processStockPullRestockChanges } = await import(
        "../flavorRestockAlerts.js"
      );
      await processStockPullRestockChanges(allChanges);
    } catch (restockErr) {
      console.error("stock pull restock alerts error:", restockErr);
    }
  }

  const totals = sheets.reduce(
    (acc, s) => {
      acc.updated += Number(s.updated || 0);
      acc.created += Number(s.created || 0);
      acc.unchanged += Number(s.unchanged || 0);
      acc.flavorsCreated += Number(s.flavorsCreated || 0);
      acc.skipped += s.skipped ? 1 : 0;
      acc.missing += (s.missingRows || []).length;
      if (!s.ok) acc.failedSheets += 1;
      return acc;
    },
    {
      updated: 0,
      created: 0,
      unchanged: 0,
      flavorsCreated: 0,
      skipped: 0,
      missing: 0,
      failedSheets: 0,
    }
  );

  const summary = {
    ok: totals.failedSheets === 0,
    reason,
    dryRun,
    durationMs: Date.now() - startedAt,
    totals,
    sheets,
  };

  console.log(
    `[stockPull] ${reason}${dryRun ? " (dry-run)" : ""}:`,
    JSON.stringify({ ...totals, durationMs: summary.durationMs })
  );
  for (const s of sheets) {
    if (!s.ok) {
      console.error("[stockPull] sheet failed:", s.pointKeys.join("+"), s.error);
    } else if ((s.missingRows || []).length) {
      console.warn(
        `[stockPull] ${s.pointKeys.join("+")}: немає рядка на листі для ${s.missingRows.length} позицій (у Mongo: listedOnAssortment=false, залишок не обнуляється)`
      );
    }
    if (Number(s.flavorsCreated || 0) > 0) {
      console.log(
        `[stockPull] ${s.pointKeys.join("+")}: автододано смаків у каталог: ${s.flavorsCreated}`,
        (s.createdFlavors || [])
          .slice(0, 12)
          .map((f) => `${f.productKey}/${f.flavorKey}`)
          .join(", ")
      );
    }
  }

  return summary;
}

/** Повний pull (оновлює fingerprint) — daily, onEdit, після замовлення, CLI. */
export async function pullStockFromSheets(opts = {}) {
  return syncStockPull({ ...opts, force: true });
}

/**
 * Cron: один read на таблицю; bulkWrite у Mongo лише якщо fingerprint змінився.
 */
export async function pullStockFromSheetsIfChanged(opts = {}) {
  return syncStockPull({ ...opts, force: false });
}

/* ---------------- черга після замовлень (debounce + один запуск за раз) ---------------- */

const DEBOUNCE_MS = Number(process.env.STOCK_PULL_DEBOUNCE_MS || 5000);
const pendingPointKeys = new Set();
let debounceTimer = null;
let running = false;
let rerunRequested = false;

async function runQueued() {
  if (running) {
    rerunRequested = true;
    return;
  }
  running = true;
  try {
    do {
      rerunRequested = false;
      const keys = [...pendingPointKeys];
      pendingPointKeys.clear();
      if (!keys.length) break;
      try {
        await pullStockFromSheets({ pointKeys: keys, reason: "after-order" });
      } catch (e) {
        console.error("[stockPull] after-order failed:", e?.message || e);
      }
    } while (rerunRequested || pendingPointKeys.size);
  } finally {
    running = false;
  }
}

/** Заплановано оновити Mongo з таблиці точки (кілька викликів поспіль зливаються в один). */
/** pointKey / spreadsheetId з Apps Script onEdit або webhook. */
export function resolvePointKeysFromSheetWebhook(body = {}) {
  const explicit = String(
    body.pointKey || body.pickupPointKey || body.warehouseKey || body.point || ""
  )
    .trim()
    .toLowerCase()
    .replace(/,+$/, "");

  if (explicit) {
    if (!resolveSpreadsheetIdForPointKey(explicit)) return [];
    return expandSyncedStockPullPointKeys([explicit]);
  }

  const sid = String(body.spreadsheetId || body.spreadsheet_id || "").trim();
  if (!sid) return [];

  const keys = [];
  for (const key of STOCK_PULL_POINT_KEYS) {
    if (SPREADSHEET_ID_BY_POINT_KEY[key] === sid) keys.push(key);
  }
  return expandSyncedStockPullPointKeys([...new Set(keys)]);
}

/**
 * Таблиця → Mongo (для onEdit / webhook). Повертає зрозумілий результат для Apps Script.
 */
export async function syncMongoStockFromSheetWebhook(body = {}) {
  const pointKeys = resolvePointKeysFromSheetWebhook(body);
  if (!pointKeys.length) {
    return {
      ok: false,
      error: "UNKNOWN_POINT_OR_SPREADSHEET",
      message: "Не вказано pointKey або spreadsheetId таблиці складу",
    };
  }

  if (!isGoogleSheetsEnabled()) {
    return {
      ok: false,
      error: "SHEETS_DISABLED",
      message: "Google Sheets вимкнено на сервері (config/googleSheets.json)",
    };
  }

  const summary = await pullStockFromSheets({
    pointKeys,
    reason: String(body.source || "sheet-onedit"),
  });

  return {
    ok: summary.ok,
    pointKeys,
    totals: summary.totals,
    durationMs: summary.durationMs,
    message: summary.ok
      ? `БД оновлено з АССОРТИМЕНТ (${pointKeys.join(", ")}): змінено ${summary.totals.updated}, без змін ${summary.totals.unchanged}`
      : `Не вдалося прочитати таблицю (перевірте доступ service account)`,
    summary,
  };
}

export function queueStockPullForPointKey(pointKey) {
  if (!isGoogleSheetsEnabled()) return;
  const key = normKey(pointKey);
  if (!key || !resolveSpreadsheetIdForPointKey(key)) return;

  for (const synced of expandSyncedStockPullPointKeys([key])) {
    pendingPointKeys.add(synced);
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    runQueued().catch((e) =>
      console.error("[stockPull] queue error:", e?.message || e)
    );
  }, DEBOUNCE_MS);
}
