import {
  batchUpdateValues,
  clearSheetValues,
  escapeSheetTitle,
  readSheetFormulas,
  readSheetValues,
} from "./client.js";
import {
  computeBotSheetDelta,
  dayKassaSnapshotKey,
  dayModelTierSnapshotKey,
  adjustBotSheetSnapshot,
  setBotSheetSnapshotTotal,
} from "./dayReportBotSnapshot.js";
import { normalizeSheetModelName, toReportModelLabel } from "./normalize.js";

/** Right monthly / day block: MODEL + sales columns + СКИДКИ + БРАК */
export const MONTH_RIGHT_COL = {
  model: 0,
  sold: 3,
  tier1: 4,
  tier2: 5,
  tier34: 6,
  tier5: 7,
  discounts: 8,
  brak: 9,
};

/** Денний блок: колонка БРАК (після СКИДКИ). */
export const DAY_BRAK_COL_OFFSET = 9;

/** Left month snapshot (last day): stock columns only */
export const MONTH_LEFT_COL = {
  model: 0,
  bylo: 1,
  stalo: 2,
};

function isFormulaText(value) {
  return String(value ?? "").trim().startsWith("=");
}

async function readEnteredCell(spreadsheetId, rangeA1) {
  const rows = await readSheetFormulas(spreadsheetId, rangeA1);
  return rows?.[0]?.[0] ?? "";
}

/**
 * Пише лише число продажу або знижки.
 * Формулу не чіпає. Нуль не записує: порожня клітинка лишається порожньою, а вже вписаний 0 стирається.
 */
async function writeSalesOrDiscountCell(spreadsheetId, rangeA1, nextNumber) {
  const entered = await readEnteredCell(spreadsheetId, rangeA1);
  if (isFormulaText(entered)) {
    return { ok: true, skipped: true, reason: "FORMULA" };
  }

  const next = Number(nextNumber);
  if (!Number.isFinite(next) || next === 0) {
    if (String(entered ?? "").trim() === "") {
      return { ok: true, skipped: true, reason: "EMPTY" };
    }
    await clearSheetValues(spreadsheetId, rangeA1);
    return { ok: true, cleared: true };
  }

  await batchUpdateValues(spreadsheetId, [
    { range: rangeA1, values: [[next]] },
  ]);
  return { ok: true, wrote: next };
}

function colToA1(colIndex) {
  let n = colIndex + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function a1ColToIndex(colA1) {
  const letters = String(colA1 || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  let n = 0;
  for (let i = 0; i < letters.length; i += 1) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, n - 1);
}

export function warsawDayKeyToReportHeader(dayKey) {
  const m = String(dayKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  return `${m[3]}.${m[2]}`;
}

export function reportTabTitleForDayKey(dayKey) {
  const m = String(dayKey || "").match(/^(\d{4})-(\d{2})-/);
  if (!m) return "";
  return `ОТЧЕТ 01.${m[2]}.${m[1]}`;
}

function parseNumberCell(cell) {
  const raw = String(cell || "")
    .replace(/\s/g, "")
    .replace(",", ".")
    .replace(/[^\d.-]/g, "");
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function findDayBlockStartCol(rows, dayHeader) {
  const block = findDayBlock(rows, dayHeader);
  return block?.blockStart ?? -1;
}

function headerRowHasStalo(rows, titleRow, blockStart) {
  const header = rows[titleRow + 1] || [];
  for (let offset = 0; offset < 11; offset += 1) {
    const label = String(header[blockStart + offset] || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");
    if (label === "СТАЛО") return true;
  }
  return false;
}

/**
 * One daily mini-table: title row with DD.MM, header, models, КАССА row.
 * requireStalo skips a bare date in a calendar strip (25.10 26.10 27.10).
 */
export function findDayBlock(rows, dayHeader, { requireStalo = false } = {}) {
  const wanted = String(dayHeader || "").trim();
  if (!wanted) return null;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];

    for (let c = 0; c < row.length; c++) {
      if (String(row[c] || "").trim() !== wanted) continue;
      if (requireStalo && !headerRowHasStalo(rows, r, c)) continue;

      let endRow = rows.length;
      for (let r2 = r + 2; r2 < rows.length; r2++) {
        const next = String(rows[r2]?.[c] || "").trim();
        if (/^\d{2}\.\d{2}$/.test(next)) {
          endRow = r2;
          break;
        }
      }

      return {
        blockStart: c,
        titleRow: r,
        headerRow: r + 1,
        endRow,
      };
    }
  }

  return null;
}

export function findKassaRowInDayBlock(rows, block) {
  if (!block) return -1;

  const { blockStart, headerRow, endRow } = block;

  for (let r = headerRow + 1; r < endRow; r++) {
    const cell = String(rows[r]?.[blockStart] || "").trim();
    if (/^касса$/i.test(cell)) return r;
  }

  return -1;
}

/** Усі рядки моделей у денному блоці (до «КАССА»). */
export function listDayBlockModelRowIndexes(rows, block) {
  if (!block) return [];

  const { blockStart, headerRow, endRow } = block;
  const kassaRow = findKassaRowInDayBlock(rows, block);
  const stop = kassaRow >= 0 ? kassaRow : endRow;
  const out = [];

  for (let r = headerRow + 1; r < stop; r++) {
    const cell = String(rows[r]?.[blockStart] || "").trim();
    if (!cell) continue;
    if (/^касса$/i.test(cell)) break;
    out.push(r);
  }

  return out;
}

export function monthRangeLabelForDayKey(dayKey) {
  const m = String(dayKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";

  const year = Number(m[1]);
  const month = Number(m[2]);
  const lastDay = new Date(year, month, 0).getDate();
  const mm = m[2];

  return `01.${mm}-${String(lastDay).padStart(2, "0")}.${mm}`;
}

export function findMonthSummarySection(rows, dayKey) {
  const label = monthRangeLabelForDayKey(dayKey);
  if (!label) return null;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];

    for (let c = 0; c < row.length; c++) {
      if (String(row[c] || "").trim() !== label) continue;

      const leftStartCol = c >= 11 ? 0 : c;
      const rightStartCol = c;

      return {
        titleRow: r,
        headerRow: r + 1,
        leftStartCol,
        rightStartCol,
        monthRangeLabel: label,
      };
    }
  }

  return null;
}

export function reportModelMatches(cell, reportModelLabel) {
  const wanted = normalizeSheetModelName(reportModelLabel);
  const alt = normalizeSheetModelName(toReportModelLabel(wanted));
  const norm = normalizeSheetModelName(cell);

  if (!norm) return false;
  if (norm === wanted || norm === alt) return true;
  if (toReportModelLabel(norm) === toReportModelLabel(wanted)) return true;

  // Bare «YAMI» ↔ «YAMI 5%» (7% у таблицях = LOST MARY).
  if (wanted === "YAMI" && (norm === "YAMI" || norm === "YAMI 5%")) return true;
  if (wanted === "YAMI 5%" && norm === "YAMI") return true;
  if (wanted === "LOST MARY" && (norm === "LOST MARY" || norm === "YAMI 7%")) {
    return true;
  }
  if (wanted === "YAMI 7%" && norm === "LOST MARY") return true;

  // Жижа Merry Mi: «MERRY MI» ↔ «MERRY MI 3%» (не плутати з 30K).
  if (wanted === "MERRY MI 3%" && norm === "MERRY MI 3%") return true;
  if (wanted === "MERRY MI 3%" && norm === "MERRY MI") return true;
  if (norm === "MERRY MI 3%" && wanted === "MERRY MI") return true;

  return false;
}

function isExactLostMaryCell(cell) {
  const raw = String(cell || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  return (
    raw === "LOST MARY" ||
    raw === "LIQ LOST MARY" ||
    raw === "LIQUID LOST MARY"
  );
}

function isYami7AliasCell(cell) {
  return /\bYAMI\s*7\s*%/.test(
    String(cell || "")
      .trim()
      .toUpperCase()
  );
}

function preferExactReportModelRow(candidates, reportModelLabel) {
  if (!candidates.length) return -1;

  const wanted = normalizeSheetModelName(reportModelLabel);
  if (wanted === "LOST MARY" || wanted === "YAMI 7%") {
    const exact = candidates.find((row) => isExactLostMaryCell(row.cell));
    if (exact) return exact.r;
    const alias = candidates.find((row) => isYami7AliasCell(row.cell));
    if (alias) return alias.r;
  }

  return candidates[0].r;
}

export function findMonthSummaryModelRow(rows, section, reportModelLabel) {
  if (!section) return -1;

  const { headerRow, leftStartCol, rightStartCol } = section;
  const candidates = [];

  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const leftModel = String(row[leftStartCol] || "").trim();
    const rightModel = String(row[rightStartCol] || "").trim();

    if (/^касса$/i.test(leftModel)) break;
    if (/^итого$/i.test(rightModel)) break;
    if (!leftModel && !rightModel) continue;

    if (reportModelMatches(leftModel, reportModelLabel)) {
      candidates.push({ r, cell: leftModel });
    } else if (reportModelMatches(rightModel, reportModelLabel)) {
      candidates.push({ r, cell: rightModel });
    }
  }

  return preferExactReportModelRow(candidates, reportModelLabel);
}

export function findMonthItogoRow(rows, section) {
  if (!section) return -1;

  const { headerRow, rightStartCol } = section;

  for (let r = headerRow + 1; r < rows.length; r++) {
    const cell = String(rows[r]?.[rightStartCol] || "")
      .trim()
      .toUpperCase();

    if (cell === "ИТОГО") return r;
    if (cell === "MODEL" && String(rows[r]?.[rightStartCol + 1] || "").includes("ПРОДАЖ")) {
      break;
    }
  }

  return -1;
}

/** @deprecated use findReportModelRowInDayBlock */
export function findReportModelRow(rows, blockStartCol, reportModelLabel, dayHeader) {
  const block = dayHeader ? findDayBlock(rows, dayHeader) : null;
  if (block && block.blockStart === blockStartCol) {
    return findReportModelRowInDayBlock(rows, block, reportModelLabel);
  }

  for (let r = 2; r < rows.length; r++) {
    const modelCell = String(rows[r]?.[blockStartCol] || "").trim();
    if (!modelCell) continue;
    if (/^касса$/i.test(modelCell)) break;
    if (/^\d{2}\.\d{2}$/.test(modelCell)) break;
    if (reportModelMatches(modelCell, reportModelLabel)) return r;
  }

  return -1;
}

export function findReportModelRowInDayBlock(rows, block, reportModelLabel) {
  if (!block) return -1;

  const { blockStart, headerRow, endRow } = block;
  const candidates = [];

  for (let r = headerRow + 1; r < endRow; r++) {
    const modelCell = String(rows[r]?.[blockStart] || "").trim();
    if (!modelCell) continue;
    if (/^касса$/i.test(modelCell)) break;

    if (reportModelMatches(modelCell, reportModelLabel)) {
      candidates.push({ r, cell: modelCell });
    }
  }

  return preferExactReportModelRow(candidates, reportModelLabel);
}

const TIER_COL_OFFSET = {
  tier1: 4,
  tier2: 5,
  tier34: 6,
  tier5: 7,
};

export async function loadMonthlyReport(spreadsheetId, tabTitle) {
  const range = `${escapeSheetTitle(tabTitle)}!A1:ZZ650`;
  return readSheetValues(spreadsheetId, range);
}

/** Місячний блок моделі: лише tier (1/2/3-4/5 шт). БЫЛО/СТАЛО/ПРОДАНО — формули в таблиці. */
/**
 * Місячний підсумок (MODEL / КАССА / ЗАРПЛАТА / ПРОДАНО / tiers / СКИДКИ / ІТОГО)
 * у таблиці заповнюється формулами — бот туди більше не пише.
 */
export async function applyMonthSummaryTiersFromProductRows() {
  return { ok: true, updates: 0, skipped: true, reason: "MONTH_SUMMARY_FORMULAS" };
}

/**
 * Рядок ІТОГО місячного блоку — формули в Google Sheets, бот не пише.
 */
export async function applyMonthItogoDelta() {
  return { ok: true, updates: 0, skipped: true, reason: "MONTH_ITOGO_FORMULAS" };
}

/**
 * Денний рядок КАССА: лише СКИДКИ.
 * ПРОДАНО, 1шт… і КАССА zł — формули таблиці, бот їх не пише.
 */
export async function applyDayBlockTotalsDelta({
  spreadsheetId,
  tabTitle,
  dayKey,
  kasaDeltaZl = 0,
  discountsDeltaZl = 0,
  soldUnitsDelta = 0,
  tierDeltas = {},
  dryRun = false,
}) {
  void kasaDeltaZl;
  void soldUnitsDelta;
  void tierDeltas;

  const dayHeader = warsawDayKeyToReportHeader(dayKey);
  const rows = await loadMonthlyReport(spreadsheetId, tabTitle);
  if (!rows) return { ok: false, reason: "SHEETS_DISABLED" };

  const block = findDayBlock(rows, dayHeader);
  if (!block) return { ok: false, reason: "DAY_BLOCK_NOT_FOUND", dayHeader };

  const kassaRow = findKassaRowInDayBlock(rows, block);
  if (kassaRow < 0) return { ok: false, reason: "DAY_KASSA_ROW_NOT_FOUND" };

  const discAdd = Number(discountsDeltaZl || 0);
  if (discAdd === 0) {
    return { ok: true, skipped: true, kassaRow: kassaRow + 1, reason: "NO_DISCOUNT" };
  }

  const prevDisc = parseNumberCell(rows[kassaRow]?.[block.blockStart + 8]);
  const nextDisc = Math.max(0, Number((prevDisc + discAdd).toFixed(2)));
  const range = `${escapeSheetTitle(tabTitle)}!${colToA1(block.blockStart + 8)}${kassaRow + 1}`;

  if (dryRun) {
    return { ok: true, dryRun: true, kassaRow: kassaRow + 1, updates: nextDisc === 0 ? 0 : 1 };
  }

  const written = await writeSalesOrDiscountCell(spreadsheetId, range, nextDisc);
  if (written?.ok !== false && !written?.skipped) {
    await adjustBotSheetSnapshot({
      spreadsheetId,
      dayKey,
      snapshotKey: dayKassaSnapshotKey("discounts"),
      deltaQty: discAdd,
    });
  }
  return { ok: true, kassaRow: kassaRow + 1, updates: written.wrote ? 1 : 0, ...written };
}

/** Денна модель: лише колонка tier (1/2/3-4/5 шт). БЫЛО/СТАЛО/ПРОДАНО — формули. */
export async function applyReportModelDelta({
  spreadsheetId,
  tabTitle,
  dayKey,
  reportModelLabel,
  soldQty,
  tierKey,
  discountsDelta = 0,
  dryRun = false,
}) {
  void discountsDelta;

  const dayHeader = warsawDayKeyToReportHeader(dayKey);
  const rows = await loadMonthlyReport(spreadsheetId, tabTitle);
  if (!rows) return { ok: false, reason: "SHEETS_DISABLED" };

  const block = findDayBlock(rows, dayHeader);
  if (!block) {
    return { ok: false, reason: "DAY_BLOCK_NOT_FOUND", dayHeader };
  }

  const blockStart = block.blockStart;
  const modelRow = findReportModelRowInDayBlock(rows, block, reportModelLabel);
  if (modelRow < 0) {
    return { ok: false, reason: "REPORT_MODEL_ROW_NOT_FOUND", reportModelLabel };
  }

  if (!soldQty) {
    return {
      ok: true,
      skipped: true,
      reason: "NO_PAID_QTY",
      dayHeader,
      reportModelLabel,
      tierKey,
    };
  }

  const tierCol = blockStart + (TIER_COL_OFFSET[tierKey] ?? 4);
  const prevTier = parseNumberCell(rows[modelRow]?.[tierCol]);
  const nextTier = Math.max(0, prevTier + soldQty);
  const range = `${escapeSheetTitle(tabTitle)}!${colToA1(tierCol)}${modelRow + 1}`;

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      dayHeader,
      reportModelLabel,
      prevTier,
      nextTier,
      tierKey,
      monthUpdates: 0,
    };
  }

  await writeSalesOrDiscountCell(spreadsheetId, range, nextTier);

  if (!dryRun) {
    await adjustBotSheetSnapshot({
      spreadsheetId,
      dayKey,
      snapshotKey: dayModelTierSnapshotKey(reportModelLabel, tierKey),
      deltaQty: soldQty,
    });
  }

  return {
    ok: true,
    dayHeader,
    reportModelLabel,
    nextTier,
    tierKey,
  };
}

/**
 * Денна модель: колонка БРАК — подарункові / 0 zł шт. (1+1=3).
 * Не пишеться в 1шт/2шт/… (покупки).
 */
export async function applyReportBrakDelta({
  spreadsheetId,
  tabTitle,
  dayKey,
  reportModelLabel,
  brakQty,
  dryRun = false,
}) {
  const qty = Number(brakQty || 0);
  if (!qty) {
    return { ok: true, skipped: true, reason: "NO_BRAK_QTY" };
  }

  const dayHeader = warsawDayKeyToReportHeader(dayKey);
  const rows = await loadMonthlyReport(spreadsheetId, tabTitle);
  if (!rows) return { ok: false, reason: "SHEETS_DISABLED" };

  const block = findDayBlock(rows, dayHeader);
  if (!block) {
    return { ok: false, reason: "DAY_BLOCK_NOT_FOUND", dayHeader };
  }

  const blockStart = block.blockStart;
  const modelRow = findReportModelRowInDayBlock(rows, block, reportModelLabel);
  if (modelRow < 0) {
    return { ok: false, reason: "REPORT_MODEL_ROW_NOT_FOUND", reportModelLabel };
  }

  const brakCol = blockStart + DAY_BRAK_COL_OFFSET;
  const prevBrak = parseNumberCell(rows[modelRow]?.[brakCol]);
  const nextBrak = Math.max(0, prevBrak + qty);
  const range = `${escapeSheetTitle(tabTitle)}!${colToA1(brakCol)}${modelRow + 1}`;

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      dayHeader,
      reportModelLabel,
      prevBrak,
      nextBrak,
    };
  }

  await writeSalesOrDiscountCell(spreadsheetId, range, nextBrak);

  await adjustBotSheetSnapshot({
    spreadsheetId,
    dayKey,
    snapshotKey: dayModelTierSnapshotKey(reportModelLabel, "brak"),
    deltaQty: qty,
  });

  return {
    ok: true,
    dayHeader,
    reportModelLabel,
    nextBrak,
  };
}

/**
 * Вечірній sync дня: колонки продажів (1шт / 2шт / 3–4шт / 5шт),
 * БРАК (подарунки 0 zł) і СКИДКИ в рядку КАССА.
 * ПРОДАНО, БЫЛО, СТАЛО, КАССА zł — формули.
 */
export async function writeDayBlockFromAggregates({
  spreadsheetId,
  tabTitle,
  dayKey,
  productRows,
  discounts = 0,
  kasaTotalZl = 0,
  soldUnitsTotal = 0,
  tierTotals = {},
  dryRun = false,
  forceAbsolute = false,
}) {
  void kasaTotalZl;
  void soldUnitsTotal;
  void tierTotals;

  const dayHeader = warsawDayKeyToReportHeader(dayKey);
  const rows = await loadMonthlyReport(spreadsheetId, tabTitle);
  if (!rows) return { ok: false, reason: "SHEETS_DISABLED" };

  const block = findDayBlock(rows, dayHeader);
  if (!block) {
    return { ok: false, reason: "DAY_BLOCK_NOT_FOUND", dayHeader };
  }

  const blockStart = block.blockStart;
  const data = [];

  if (forceAbsolute) {
    const tierEntries = [
      ["tier1", 4, "tier1"],
      ["tier2", 5, "tier2"],
      ["tier34", 6, "tier34"],
      ["tier5", 7, "tier5"],
    ];

    const modelRows = listDayBlockModelRowIndexes(rows, block);
    const kassaRow = findKassaRowInDayBlock(rows, block);
    const rowIndexes = [
      ...modelRows,
      ...(kassaRow >= 0 ? [kassaRow] : []),
    ];

    /** One FORMULA read for the day block (tiers → discounts → brak) — avoids N×60/min 429. */
    let formulaGrid = [];
    let formulaMinRow = 0;
    let formulaStartCol = blockStart + 4;
    if (!dryRun && rowIndexes.length) {
      formulaMinRow = Math.min(...rowIndexes);
      const formulaMaxRow = Math.max(...rowIndexes);
      const formulaEndCol = blockStart + DAY_BRAK_COL_OFFSET;
      const formulaRange = `${escapeSheetTitle(tabTitle)}!${colToA1(
        formulaStartCol
      )}${formulaMinRow + 1}:${colToA1(formulaEndCol)}${formulaMaxRow + 1}`;
      formulaGrid = (await readSheetFormulas(spreadsheetId, formulaRange)) || [];
    }

    const enteredAt = (rowIndex, colIndex) => {
      const r = rowIndex - formulaMinRow;
      const c = colIndex - formulaStartCol;
      return formulaGrid[r]?.[c] ?? "";
    };

    /** @type {Array<{ range: string, values: any[][] }>} */
    const writes = [];
    let updates = 0;

    const planCell = (rowIndex, colIndex, mongoTotal) => {
      const range = `${escapeSheetTitle(tabTitle)}!${colToA1(colIndex)}${
        rowIndex + 1
      }`;
      const next = Math.max(0, Number(mongoTotal || 0));

      if (dryRun) {
        if (next > 0) updates += 1;
        return;
      }

      const entered = enteredAt(rowIndex, colIndex);
      if (isFormulaText(entered)) return;

      const current = parseNumberCell(entered);
      // Навіть --absolute не зменшує і не чистить клітинку: ручні продажі менеджера лишаються.
      if (current > next) return;
      if (!Number.isFinite(next) || next === 0) return;
      if (current === next) return;

      writes.push({ range, values: [[next]] });
      updates += 1;
    };

    for (const modelRow of modelRows) {
      const cellLabel = String(rows[modelRow]?.[blockStart] || "").trim();
      const product = (productRows || []).find((row) => {
        const label = toReportModelLabel(String(row.model || ""));
        return findReportModelRowInDayBlock(rows, block, label) === modelRow;
      });

      for (const [, colOff, field] of tierEntries) {
        planCell(
          modelRow,
          blockStart + colOff,
          Number(product?.[field] || 0)
        );
      }

      planCell(
        modelRow,
        blockStart + DAY_BRAK_COL_OFFSET,
        Number(product?.brak || 0)
      );
    }

    if (kassaRow >= 0) {
      planCell(kassaRow, blockStart + 8, Number(discounts || 0));
    }

    if (dryRun) {
      return { ok: true, updates, forceAbsolute: true, dryRun: true };
    }

    if (writes.length) {
      await batchUpdateValues(spreadsheetId, writes);
    }

    for (const modelRow of modelRows) {
      const cellLabel = String(rows[modelRow]?.[blockStart] || "").trim();
      const product = (productRows || []).find((row) => {
        const label = toReportModelLabel(String(row.model || ""));
        return findReportModelRowInDayBlock(rows, block, label) === modelRow;
      });

      for (const [tierKey, , field] of tierEntries) {
        const mongoTotal = Math.max(0, Number(product?.[field] || 0));
        await setBotSheetSnapshotTotal({
          spreadsheetId,
          dayKey,
          snapshotKey: dayModelTierSnapshotKey(
            toReportModelLabel(cellLabel) || cellLabel,
            tierKey
          ),
          totalQty: mongoTotal,
        });
      }

      await setBotSheetSnapshotTotal({
        spreadsheetId,
        dayKey,
        snapshotKey: dayModelTierSnapshotKey(
          toReportModelLabel(cellLabel) || cellLabel,
          "brak"
        ),
        totalQty: Math.max(0, Number(product?.brak || 0)),
      });
    }

    if (kassaRow >= 0) {
      await setBotSheetSnapshotTotal({
        spreadsheetId,
        dayKey,
        snapshotKey: dayKassaSnapshotKey("discounts"),
        totalQty: Math.max(0, Number(discounts || 0)),
      });
    }

    return {
      ok: true,
      updates,
      forceAbsolute: true,
    };
  }

  for (const product of productRows || []) {
    const label = toReportModelLabel(product.model);
    const modelRow = findReportModelRowInDayBlock(rows, block, label);
    if (modelRow < 0) {
      if (process.env.GOOGLE_SHEETS_LOG_SKIPPED_MODELS === "1") {
        console.warn("[googleSheets] skip model (row not found):", label);
      }
      continue;
    }

    const tierEntries = [
      ["tier1", 4, Number(product.tier1 || 0)],
      ["tier2", 5, Number(product.tier2 || 0)],
      ["tier34", 6, Number(product.tier34 || 0)],
      ["tier5", 7, Number(product.tier5 || 0)],
    ];

    for (const [tierKey, colOff, mongoTotal] of tierEntries) {
      if (mongoTotal <= 0) continue;

      const prev = parseNumberCell(rows[modelRow]?.[blockStart + colOff]);

      const { delta } = await computeBotSheetDelta({
        spreadsheetId,
        dayKey,
        snapshotKey: dayModelTierSnapshotKey(label, tierKey),
        mongoTotalQty: mongoTotal,
        prevCellQty: prev,
        persist: !dryRun,
      });

      if (delta <= 0) continue;
      data.push({
        range: `${escapeSheetTitle(tabTitle)}!${colToA1(blockStart + colOff)}${modelRow + 1}`,
        values: [[prev + delta]],
      });
    }

    const brakTotal = Math.max(0, Number(product.brak || 0));
    if (brakTotal > 0) {
      const prevBrak = parseNumberCell(
        rows[modelRow]?.[blockStart + DAY_BRAK_COL_OFFSET]
      );
      const { delta: brakDelta } = await computeBotSheetDelta({
        spreadsheetId,
        dayKey,
        snapshotKey: dayModelTierSnapshotKey(label, "brak"),
        mongoTotalQty: brakTotal,
        prevCellQty: prevBrak,
        persist: !dryRun,
      });
      if (brakDelta > 0) {
        data.push({
          range: `${escapeSheetTitle(tabTitle)}!${colToA1(
            blockStart + DAY_BRAK_COL_OFFSET
          )}${modelRow + 1}`,
          values: [[prevBrak + brakDelta]],
        });
      }
    }
  }

  const kassaRow = findKassaRowInDayBlock(rows, block);
  if (kassaRow >= 0) {
    const mongoDisc = Number(discounts || 0);
    if (mongoDisc > 0) {
      const prevDisc = parseNumberCell(rows[kassaRow]?.[blockStart + 8]);

      const { delta: discDelta } = await computeBotSheetDelta({
        spreadsheetId,
        dayKey,
        snapshotKey: dayKassaSnapshotKey("discounts"),
        mongoTotalQty: mongoDisc,
        prevCellQty: prevDisc,
        persist: !dryRun,
      });

      if (discDelta > 0) {
        const nextDisc = Number((prevDisc + discDelta).toFixed(2));
        if (nextDisc > 0) {
          data.push({
            range: `${escapeSheetTitle(tabTitle)}!${colToA1(blockStart + 8)}${kassaRow + 1}`,
            values: [[nextDisc]],
          });
        }
      }
    }
  }

  if (!data.length) {
    return { ok: true, updates: 0, skipped: true, reason: "NOTHING_TO_WRITE" };
  }

  if (dryRun) {
    const preview = data.filter((item) => {
      const next = Number(item.values?.[0]?.[0]);
      return Number.isFinite(next) && next !== 0;
    });
    return { ok: true, dryRun: true, updates: preview.length };
  }

  /** One formula pass over candidate cells instead of N reads. */
  const formulaByRange = new Map();
  if (data.length) {
    const rowCols = [];
    for (const item of data) {
      const m = String(item.range || "").match(/!([A-Z]+)(\d+)$/i);
      if (!m) continue;
      rowCols.push({
        range: item.range,
        colA1: m[1].toUpperCase(),
        row1: Number(m[2]),
      });
    }
    if (rowCols.length) {
      const minRow = Math.min(...rowCols.map((x) => x.row1));
      const maxRow = Math.max(...rowCols.map((x) => x.row1));
      const minCol = Math.min(
        ...rowCols.map((x) => a1ColToIndex(x.colA1))
      );
      const maxCol = Math.max(
        ...rowCols.map((x) => a1ColToIndex(x.colA1))
      );
      const formulaRange = `${escapeSheetTitle(tabTitle)}!${colToA1(
        minCol
      )}${minRow}:${colToA1(maxCol)}${maxRow}`;
      const formulaGrid =
        (await readSheetFormulas(spreadsheetId, formulaRange)) || [];
      for (const item of rowCols) {
        const r = item.row1 - minRow;
        const c = a1ColToIndex(item.colA1) - minCol;
        formulaByRange.set(item.range, formulaGrid[r]?.[c] ?? "");
      }
    }
  }

  const safe = [];
  for (const item of data) {
    const next = Number(item.values?.[0]?.[0]);
    if (!Number.isFinite(next) || next === 0) continue;
    if (isFormulaText(formulaByRange.get(item.range))) continue;
    safe.push(item);
  }

  if (!safe.length) {
    return { ok: true, updates: 0, skipped: true, reason: "NOTHING_TO_WRITE" };
  }

  await batchUpdateValues(spreadsheetId, safe);

  return { ok: true, updates: safe.length, discounts };
}
