import {
  batchClearValues,
  batchUpdateValues,
  escapeSheetTitle,
  getSheetsApi,
  readSheetFormulas,
  readSheetValues,
} from "./client.js";
import {
  isCellRefFormula,
  isCopiedReportData,
  isSheetFormula,
  lastDayOfMonth,
  listReportDayBlocks,
  pad2,
  prefixReportDateText,
  reportTabTitleForMonth,
  REPORT_TAB_GRID_ROWS,
  stripReportCellText,
  transformReportGridToNextMonth,
} from "./monthTransform.js";

export { reportTabTitleForMonth } from "./monthTransform.js";

export async function getSheetIdByTitle(spreadsheetId, title) {
  const sheets = getSheetsApi();
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  });
  const found = (meta.data.sheets || []).find(
    (s) => String(s.properties?.title || "") === title
  );
  return found?.properties?.sheetId ?? null;
}

export async function findLatestReportTabTitle(spreadsheetId) {
  const sheets = getSheetsApi();
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties.title",
  });

  const titles = (meta.data.sheets || [])
    .map((s) => String(s.properties?.title || ""))
    .filter((t) => /^ОТЧЕТ 01\.\d{2}\.\d{4}$/.test(t));

  titles.sort((a, b) => {
    const pa = a.match(/ОТЧЕТ 01\.(\d{2})\.(\d{4})/);
    const pb = b.match(/ОТЧЕТ 01\.(\d{2})\.(\d{4})/);
    if (!pa || !pb) return 0;
    const ka = `${pb[2]}${pb[1]}`;
    const kb = `${pa[2]}${pa[1]}`;
    return kb.localeCompare(ka);
  });

  return titles[0] || "";
}

export async function createMonthReportTabFromPrevious({
  spreadsheetId,
  sourceYear,
  sourceMonth,
  targetYear,
  targetMonth,
  sourceTabTitle,
  targetTabTitle,
  replaceExisting = false,
}) {
  const sheets = getSheetsApi();
  if (!sheets) return { ok: false, reason: "SHEETS_DISABLED" };

  const srcTitle =
    sourceTabTitle || reportTabTitleForMonth(sourceYear, sourceMonth);
  let resolvedSourceTitle = srcTitle;
  const tgtTitle =
    targetTabTitle || reportTabTitleForMonth(targetYear, targetMonth);

  let sourceId = await getSheetIdByTitle(spreadsheetId, resolvedSourceTitle);
  if (!sourceId) {
    const fallback = await findLatestReportTabTitle(spreadsheetId);
    if (!fallback) {
      return { ok: false, reason: "SOURCE_TAB_NOT_FOUND", sourceTabTitle: resolvedSourceTitle };
    }
    sourceId = await getSheetIdByTitle(spreadsheetId, fallback);
    resolvedSourceTitle = fallback;
  }

  const existingTargetId = await getSheetIdByTitle(spreadsheetId, tgtTitle);

  if (existingTargetId && !replaceExisting) {
    return {
      ok: true,
      skipped: true,
      reason: "TARGET_ALREADY_EXISTS",
      targetTabTitle: tgtTitle,
    };
  }

  if (existingTargetId && replaceExisting) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ deleteSheet: { sheetId: existingTargetId } }],
      },
    });
  }

  const dup = await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          duplicateSheet: {
            sourceSheetId: sourceId,
            insertSheetIndex: 0,
            newSheetName: tgtTitle,
          },
        },
      ],
    },
  });

  const newSheetId =
    dup.data.replies?.[0]?.duplicateSheet?.properties?.sheetId ?? null;

  const gridRange = `${escapeSheetTitle(tgtTitle)}!A1:ZZ${REPORT_TAB_GRID_ROWS}`;
  const formulaRaw = await readSheetFormulas(spreadsheetId, gridRange);
  const formatted = await readSheetValues(spreadsheetId, gridRange);

  const seeded = (formulaRaw || []).map((row, rowIndex) => {
    const line = [...(row || [])];
    const shownRow = formatted?.[rowIndex] || [];
    const width = Math.max(line.length, shownRow.length);
    for (let col = 0; col < width; col += 1) {
      if (isSheetFormula(line[col])) continue;
      const shown = String(shownRow[col] ?? "").trim();
      if (/^\d{2}\.\d{2}(?:-\d{2}\.\d{2})?$/.test(shown)) line[col] = shown;
    }
    return line;
  });

  const parseTitle = resolvedSourceTitle.match(/ОТЧЕТ 01\.(\d{2})\.(\d{4})/);
  const sy = sourceYear || Number(parseTitle?.[2]);
  const sm = sourceMonth || Number(parseTitle?.[1]);

  const transformed = prefixReportDateText(
    transformReportGridToNextMonth(seeded, {
      sourceYear: sy,
      sourceMonth: sm,
      targetYear,
      targetMonth,
    })
  );

  const { updates, clears } = diffReportGridEdits(
    formulaRaw || [],
    transformed,
    tgtTitle
  );

  if (clears.length) await batchClearValues(spreadsheetId, clears);
  if (updates.length) await batchUpdateValues(spreadsheetId, updates);

  return {
    ok: true,
    spreadsheetId,
    sourceTabTitle: resolvedSourceTitle,
    targetTabTitle: tgtTitle,
    newSheetId,
    rows: transformed.length,
    updatedCells: updates.length,
    clearedCells: clears.length,
  };
}

function cellText(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function isBlankInput(value) {
  const text = cellText(value);
  return text === "" || text === "0" || text === "0,00 zł" || text === "0.00";
}

/** Дати й порожні поля продажів. Формули не потрапляють у запис. */
function diffReportGridEdits(originalRows, nextRows, tabTitle) {
  const updates = [];
  const clears = [];
  const rowCount = Math.max(originalRows.length, nextRows.length);

  for (let r = 0; r < rowCount; r += 1) {
    const original = originalRows[r] || [];
    const next = nextRows[r] || [];
    const width = Math.max(original.length, next.length);
    for (let c = 0; c < width; c += 1) {
      if (isCellRefFormula(original[c]) || isCellRefFormula(next[c])) continue;
      const before = cellText(original[c]);
      const after = cellText(next[c]);
      if (before === after) continue;
      const range = `${escapeSheetTitle(tabTitle)}!${colToA1(c)}${r + 1}`;
      if (isBlankInput(after)) {
        if (!isBlankInput(before)) clears.push(range);
        continue;
      }
      updates.push({ range, values: [[next[c]]] });
    }
  }

  return { updates, clears };
}

function dayBlockEndRow(rows, titleRow, blockStart) {
  for (let r = titleRow + 2; r < rows.length; r += 1) {
    const label = stripReportCellText(rows[r]?.[blockStart]);
    if (/^\d{2}\.\d{2}/.test(label)) return r;
    if (/^зарплата$/i.test(label)) return r + 1;
  }
  return rows.length;
}

/**
 * Прибирає з уже створеного листа числа, скопійовані з попереднього місяця.
 * Формули СТАЛО / ПРОДАНО / КАССА / перенос БЫЛО (=C3, =N406) лишаються.
 */
export async function clearCopiedReportInputs({ spreadsheetId, tabTitle }) {
  const gridRange = `${escapeSheetTitle(tabTitle)}!A1:U${REPORT_TAB_GRID_ROWS}`;
  const formulas = await readSheetFormulas(spreadsheetId, gridRange);
  if (!formulas) return { ok: false, reason: "SHEETS_DISABLED" };

  const clears = [];
  for (const block of listReportDayBlocks(formulas)) {
    const end = dayBlockEndRow(formulas, block.titleRow, block.blockStart);
    for (let r = block.titleRow + 2; r < end; r += 1) {
      const label = stripReportCellText(formulas[r]?.[block.blockStart]);
      const isKassa = /^касса$/i.test(label);
      const isSalary = /^зарплата$/i.test(label);
      if (!label) continue;
      const offsets = isKassa || isSalary ? [1, 8, 9] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
      for (const off of offsets) {
        const col = block.blockStart + off;
        if (!isCopiedReportData(formulas[r]?.[col])) continue;
        clears.push(`${escapeSheetTitle(tabTitle)}!${colToA1(col)}${r + 1}`);
      }
    }
  }

  if (clears.length) await batchClearValues(spreadsheetId, clears);
  return { ok: true, clearedCells: clears.length, tabTitle };
}

function kassaOffsetInBlock(rows, titleRow, blockStart) {
  for (let r = titleRow + 2; r < rows.length; r += 1) {
    const label = stripReportCellText(rows[r]?.[blockStart]);
    if (/^касса$/i.test(label)) return r - titleRow;
    if (/^\d{2}\.\d{2}/.test(label)) break;
  }
  return -1;
}

/**
 * 30-денний місяць, скопійований у 31-денний, не має останнього дня.
 * Якщо підпис 31-го стоїть поруч із 29-м, це насправді 30-й: повертаємо йому дату
 * і додаємо порожній блок останнього дня.
 */
export async function ensureLastCalendarDay({
  spreadsheetId,
  tabTitle,
  year,
  month,
}) {
  const sheets = getSheetsApi();
  if (!sheets) return { ok: false, reason: "SHEETS_DISABLED" };

  const sheetId = await getSheetIdByTitle(spreadsheetId, tabTitle);
  if (sheetId == null) return { ok: false, reason: "TAB_NOT_FOUND", tabTitle };

  const formulas = await readSheetFormulas(
    spreadsheetId,
    `${escapeSheetTitle(tabTitle)}!A1:U${REPORT_TAB_GRID_ROWS}`
  );
  if (!formulas) return { ok: false, reason: "SHEETS_DISABLED" };

  const mm = pad2(month);
  const lastDay = lastDayOfMonth(year, month);
  const lastHeader = `${pad2(lastDay)}.${mm}`;
  const prevHeader = `${pad2(lastDay - 1)}.${mm}`;
  const anchorHeader = `${pad2(lastDay - 2)}.${mm}`;

  const working = formulas.map((row) => [...(row || [])]);
  const renames = [];

  for (const block of listReportDayBlocks(working)) {
    if (block.blockStart !== 11 || block.header !== lastHeader) continue;
    const left = stripReportCellText(working[block.titleRow]?.[0]);
    if (left !== anchorHeader) continue;
    working[block.titleRow][11] = prevHeader;
    renames.push(block.titleRow + 1);
  }

  const blocks = listReportDayBlocks(working);
  if (blocks.some((block) => block.header === lastHeader)) {
    if (renames.length) {
      await batchUpdateValues(
        spreadsheetId,
        renames.map((rowNumber) => ({
          range: `${escapeSheetTitle(tabTitle)}!L${rowNumber}`,
          values: [[`'${prevHeader}`]],
        }))
      );
    }
    return { ok: true, appended: false, renamed: renames.length, tabTitle };
  }

  const leftBlocks = blocks.filter((block) => block.blockStart === 0);
  const anchor = leftBlocks.find((block) => block.header === anchorHeader);
  const prev = blocks.find(
    (block) => block.header === prevHeader && block.blockStart === 11
  );
  const stride =
    leftBlocks.length >= 2 ? leftBlocks[1].titleRow - leftBlocks[0].titleRow : 0;

  if (!anchor || !prev || stride < 28) {
    return { ok: false, reason: "DAY_LAYOUT_UNKNOWN", tabTitle, anchorHeader, prevHeader };
  }

  const insertAt = anchor.titleRow + stride;
  const monthCell = stripReportCellText(working[insertAt]?.[11]);
  if (!monthCell.startsWith(`01.${mm}`)) {
    return {
      ok: false,
      reason: "MONTH_SUMMARY_NOT_WHERE_EXPECTED",
      tabTitle,
      insertAt: insertAt + 1,
      monthCell,
    };
  }

  const kassaOffset = kassaOffsetInBlock(working, anchor.titleRow, anchor.blockStart);
  if (kassaOffset < 0) return { ok: false, reason: "KASSA_ROW_NOT_FOUND", tabTitle };

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: insertAt,
              endIndex: insertAt + stride,
            },
            inheritFromBefore: true,
          },
        },
        {
          copyPaste: {
            source: {
              sheetId,
              startRowIndex: anchor.titleRow,
              endRowIndex: anchor.titleRow + stride,
              startColumnIndex: 0,
              endColumnIndex: 10,
            },
            destination: {
              sheetId,
              startRowIndex: insertAt,
              endRowIndex: insertAt + stride,
              startColumnIndex: 0,
              endColumnIndex: 10,
            },
            pasteType: "PASTE_NORMAL",
          },
        },
      ],
    },
  });

  const updates = [
    {
      range: `${escapeSheetTitle(tabTitle)}!A${insertAt + 1}`,
      values: [[`'${lastHeader}`]],
    },
    ...renames.map((rowNumber) => ({
      range: `${escapeSheetTitle(tabTitle)}!L${rowNumber}`,
      values: [[`'${prevHeader}`]],
    })),
  ];

  const newModelRows = new Map();
  for (let r = anchor.titleRow + 2; r < anchor.titleRow + stride; r += 1) {
    const label = stripReportCellText(working[r]?.[0]);
    if (/^касса$/i.test(label)) break;
    if (!label || /^model$/i.test(label)) continue;
    const copiedRow = insertAt + (r - anchor.titleRow);
    newModelRows.set(label, copiedRow + 1);
  }

  for (let r = insertAt + 2; r < working.length; r += 1) {
    const label = stripReportCellText(working[r]?.[0]);
    if (/^касса$/i.test(label)) break;
    const staloRow = newModelRows.get(label);
    if (!staloRow) continue;
    const current = stripReportCellText(working[r]?.[1]);
    if (current && !isCellRefFormula(current) && !isCopiedReportData(current)) continue;
    updates.push({
      range: `${escapeSheetTitle(tabTitle)}!B${r + stride + 1}`,
      values: [[`=C${staloRow}`]],
    });
  }

  const itogoRow = working.findIndex((row) =>
    /^итого$/i.test(stripReportCellText(row?.[11]))
  );
  if (itogoRow >= 0) {
    const newKassaRow = insertAt + kassaOffset + 1;
    const newSalaryRow = newKassaRow + 1;
    const terms = [
      [12, `B${newKassaRow}`],
      [13, `B${newSalaryRow}`],
      [19, `I${newKassaRow}`],
      [20, `J${newKassaRow}`],
    ];
    for (const [col, leftCell] of terms) {
      let formula = String(working[itogoRow]?.[col] || "").trim();
      if (!formula.startsWith("=")) continue;
      if (!formula.includes(leftCell)) formula += `+${leftCell}`;
      updates.push({
        range: `${escapeSheetTitle(tabTitle)}!${colToA1(col)}${itogoRow + stride + 1}`,
        values: [[formula]],
      });
    }
  }

  await batchUpdateValues(spreadsheetId, updates);

  return {
    ok: true,
    appended: true,
    renamed: renames.length,
    tabTitle,
    lastHeader,
    insertedRows: stride,
  };
}

/**
 * Раніше затирав формули всього листа. Формули лишаються в таблиці менеджерів.
 */
export async function rewriteMonthReportTabAsPlainValues() {
  return {
    ok: false,
    skipped: true,
    reason: "FORMULAS_OWNED_BY_SHEET",
  };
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

/**
 * Повертає на лист місяця формули СТАЛО / ПРОДАНО / КАССА з шаблону.
 * Числа, які менеджер уже вписав (БЫЛО, 1шт…), не чіпає.
 */
export async function copyMissingCellRefFormulas({
  templateSpreadsheetId,
  templateTabTitle,
  targetSpreadsheetId,
  targetTabTitle,
}) {
  const template = await readSheetFormulas(
    templateSpreadsheetId,
    `${escapeSheetTitle(templateTabTitle)}!A1:ZZ${REPORT_TAB_GRID_ROWS}`
  );
  const target = await readSheetFormulas(
    targetSpreadsheetId,
    `${escapeSheetTitle(targetTabTitle)}!A1:ZZ${REPORT_TAB_GRID_ROWS}`
  );
  if (!template || !target) return { ok: false, reason: "SHEETS_DISABLED" };

  const data = [];
  for (let r = 0; r < template.length; r += 1) {
    const row = template[r] || [];
    for (let c = 0; c < row.length; c += 1) {
      const src = String(row[c] ?? "").trim();
      if (!isCellRefFormula(src)) continue;
      const dst = String(target[r]?.[c] ?? "").trim();
      if (dst === src) continue;
      data.push({
        range: `${escapeSheetTitle(targetTabTitle)}!${colToA1(c)}${r + 1}`,
        values: [[src]],
      });
    }
  }

  const chunkSize = 800;
  for (let i = 0; i < data.length; i += chunkSize) {
    await batchUpdateValues(targetSpreadsheetId, data.slice(i, i + chunkSize));
  }

  return { ok: true, updated: data.length, targetTabTitle };
}

/** @deprecated use createMonthReportTabFromPrevious */
export async function createMonthReportTabFromOctober(opts) {
  return createMonthReportTabFromPrevious({
    spreadsheetId: opts.spreadsheetId,
    sourceYear: 2026,
    sourceMonth: 10,
    targetYear: 2026,
    targetMonth: 11,
    sourceTabTitle: opts.sourceTabTitle,
    targetTabTitle: opts.targetTabTitle,
    replaceExisting: opts.replaceExisting,
  });
}

export const REPORT_SPREADSHEET_IDS = [
  { key: "praga", id: "1iNQFLX0I3VKFcBW2SZwtLz2YkPMVNtrCMoTSq6oStSQ" },
  { key: "r-dmie-cie", id: "1_NriybCDyUR2Aj-VeNj739pTZgK097cmLN_IuYfdPtY" },
  { key: "mokot-w", id: "1iidmQHEUX20sfOxrDzFJfRevhNQYosWyK3J__GlKpKk" },
  { key: "wola", id: "1-LYkb8zbdJcIblnZskVndyhc2PdgtG_JxHcoy2kJj_w" },
  { key: "delivery", id: "1LM_5g43L8unMbW-oN5DFmUf8FvgwHuCzf2m5nxWGeQ0" },
];

export async function createNovember2026ReportTabsAll({ replace = false } = {}) {
  const results = [];

  for (const { key, id } of REPORT_SPREADSHEET_IDS) {
    try {
      const res = await createMonthReportTabFromPrevious({
        spreadsheetId: id,
        sourceYear: 2026,
        sourceMonth: 10,
        targetYear: 2026,
        targetMonth: 11,
        replaceExisting: replace,
      });
      results.push({ key, ...res });
    } catch (e) {
      results.push({
        key,
        ok: false,
        error: String(e?.message || e),
      });
    }
  }

  return results;
}
