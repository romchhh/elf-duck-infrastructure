/**
 * Лист нового місяця має лишити структуру й формули, без чисел попереднього місяця.
 *
 * node scripts/clear-copied-month-report.mjs --year 2026 --month 12
 */
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendRoot, ".env") });
dotenv.config({ path: path.resolve(backendRoot, "../.env") });

import {
  REPORT_SPREADSHEET_IDS,
  clearCopiedReportInputs,
  createMonthReportTabFromPrevious,
  ensureLastCalendarDay,
  getSheetIdByTitle,
} from "../lib/googleSheets/createMonthReportTab.js";
import { reportTabTitleForMonth } from "../lib/googleSheets/monthTransform.js";

function readArg(name) {
  const idx = process.argv.indexOf(name);
  if (idx < 0) return "";
  return String(process.argv[idx + 1] || "").trim();
}

const year = Number(readArg("--year"));
const month = Number(readArg("--month"));
const pointFilter = readArg("--point");

if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
  console.error("Usage: --year YYYY --month MM [--point praga|wola|...]");
  process.exit(1);
}

const sourceMonth = month === 1 ? 12 : month - 1;
const sourceYear = month === 1 ? year - 1 : year;
const tabTitle = reportTabTitleForMonth(year, month);
const targets = REPORT_SPREADSHEET_IDS.filter(
  (row) => !pointFilter || row.key === pointFilter
);

if (!targets.length) {
  console.error("No spreadsheets matched", { pointFilter });
  process.exit(1);
}

let failed = 0;

for (const { key, id } of targets) {
  try {
    const existing = await getSheetIdByTitle(id, tabTitle);
    if (existing == null) {
      const created = await createMonthReportTabFromPrevious({
        spreadsheetId: id,
        sourceYear,
        sourceMonth,
        targetYear: year,
        targetMonth: month,
      });
      console.log(`[CREATE] ${key}`, created);
      if (!created.ok) {
        failed += 1;
        continue;
      }
    }

    const cleared = await clearCopiedReportInputs({ spreadsheetId: id, tabTitle });
    console.log(`[CLEAR] ${key}`, cleared);
    if (!cleared.ok) {
      failed += 1;
      continue;
    }

    const day = await ensureLastCalendarDay({
      spreadsheetId: id,
      tabTitle,
      year,
      month,
    });
    console.log(`[DAY] ${key}`, day);
    if (!day.ok) failed += 1;
  } catch (error) {
    failed += 1;
    console.error(`[FAIL] ${key}:`, error?.message || error);
  }
}

process.exit(failed ? 1 : 0);
