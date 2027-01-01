import assert from "node:assert/strict";
import {
  findDayBlock,
  findReportModelRowInDayBlock,
  reportModelMatches,
} from "./dailyReportGrid.js";
import { getStatsSheetReportModelKey } from "../server/helpers/chunk09.js";
import { sameSheetModel } from "./shiftStockReconcile.js";
import { normalizeSheetModelName } from "./normalize.js";

const rows = [
  ["04.11"],
  ["MODEL", "", "", "", "1шт.", "2шт.", "3-4", "5+"],
  ["YAMI 5%", "0", "0", "0", "0", "0", "0", "0"],
  ["LOST MARY", "0", "0", "0", "0", "0", "0", "0"],
  ["MERRY MI 3%", "0", "0", "0", "0", "0", "0", "0"],
  ["MERRY MI 30K", "0", "0", "0", "0", "0", "0", "0"],
  ["ETHEREUM", "0", "0", "0", "0", "0", "0", "0"],
  ["SPECIAL", "0", "0", "0", "0", "0", "0", "0"],
  ["OXVA", "0", "0", "0", "0", "0", "0", "0"],
  ["VOZOL PRIME", "0", "0", "0", "0", "0", "0", "0"],
  ["КАССА", "0", "0", "0", "0", "0", "0", "0"],
];

const block = findDayBlock(rows, "04.11");
assert.ok(block, "day block");

const yamiRow = findReportModelRowInDayBlock(rows, block, "YAMI 5%");
assert.equal(yamiRow, 2);

const lostMary = findReportModelRowInDayBlock(rows, block, "LOST MARY");
assert.equal(lostMary, 3);

const lostMaryFromOldYami7 = findReportModelRowInDayBlock(rows, block, "YAMI 7%");
assert.equal(lostMaryFromOldYami7, 3, "YAMI 7% alias → LOST MARY row");

const bothLostMaryRows = [
  ["01.01"],
  ["MODEL", "", "", "", "1шт.", "2шт.", "3-4", "5+"],
  ["YAMI 7%", "0", "0", "0", "0", "0", "0", "0"],
  ["LOST MARY", "0", "0", "0", "0", "0", "0", "0"],
  ["КАССА", "0", "0", "0", "0", "0", "0", "0"],
];
const bothBlock = findDayBlock(bothLostMaryRows, "01.01");
assert.equal(
  findReportModelRowInDayBlock(bothLostMaryRows, bothBlock, "LOST MARY"),
  3,
  "prefer exact LOST MARY row when January sheet still has YAMI 7%"
);

const yamiBare = findReportModelRowInDayBlock(rows, block, "YAMI");
assert.equal(yamiBare, 2, "bare YAMI finds first 5% row for writes");

assert.equal(reportModelMatches("YAMI 5%", "LOST MARY"), false);
assert.equal(reportModelMatches("YAMI", "YAMI 5%"), true);
assert.equal(reportModelMatches("LOST MARY", "YAMI 7%"), true);
assert.equal(reportModelMatches("MERRY MI 3%", "MERRY MI 30K"), false);
assert.equal(reportModelMatches("MERRY MI 3%", "MERRY MI"), true);

assert.equal(sameSheetModel("YAMI 5%", "YAMI 30ML"), true);
assert.equal(sameSheetModel("YAMI 7%", "LIQ YAMI"), false);
assert.equal(sameSheetModel("YAMI 5%", "LOST MARY"), false);
assert.equal(sameSheetModel("YAMI 5%", "LIQ YAMI 7%"), false);
assert.equal(sameSheetModel("YAMI 7%", "LIQ YAMI 7%"), true);
assert.equal(sameSheetModel("LOST MARY", "LIQ LOST MARY"), true);
assert.equal(sameSheetModel("LIQUID LOST MARY", "LOST MARY"), true);
assert.equal(
  getStatsSheetReportModelKey({ productKey: "lost-mary" }),
  "LOST MARY"
);
assert.equal(normalizeSheetModelName("YAMI 7%"), "LOST MARY");
assert.equal(normalizeSheetModelName("LIQ LOST MARY"), "LOST MARY");
assert.equal(sameSheetModel("MERRY MI 30K", "MERRY MI"), true);
assert.equal(sameSheetModel("LIQ ETHEREUM", "ETHEREUM"), true);
assert.equal(sameSheetModel("LIQ SPECIAL", "SPECIAL"), true);
assert.equal(sameSheetModel("OXVA", "LIQ OXVA"), true);
assert.equal(normalizeSheetModelName("MERRY MI 30K"), "MERRY MI 30K");
assert.equal(
  normalizeSheetModelName("LIQUID MERRY MI 30 ML / 30 MG"),
  "MERRY MI 3%"
);
assert.equal(normalizeSheetModelName("LIQUID MERRY MI 30 ML"), "MERRY MI 3%");

const yamiFromProduct = getStatsSheetReportModelKey({
  productKey: "yami-30ml",
  productTitle1: "YAMI 30ML",
});
assert.equal(yamiFromProduct, "YAMI 5%");

const merryLiquidRow = findReportModelRowInDayBlock(rows, block, "MERRY MI 3%");
assert.equal(merryLiquidRow, 4);

const merryBladeRow = findReportModelRowInDayBlock(rows, block, "MERRY MI 30K");
assert.equal(merryBladeRow, 5);

assert.equal(
  getStatsSheetReportModelKey({ productKey: "merry-mi-blade-30k" }),
  "MERRY MI 30K"
);
assert.equal(
  getStatsSheetReportModelKey({ productKey: "merry-mi" }),
  "MERRY MI 3%"
);
assert.equal(sameSheetModel("LIQ MERRY MI 3%", "MERRY MI 3%"), true);
assert.equal(sameSheetModel("LIQ MERRY MI", "MERRY MI 3%"), true);
assert.equal(sameSheetModel("MERRY MI BLADE 30K", "MERRY MI 30K"), true);

console.log("reportModelMatch tests ok");
