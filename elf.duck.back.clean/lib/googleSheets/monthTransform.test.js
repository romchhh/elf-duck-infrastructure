import assert from "node:assert/strict";
import { transformReportGridToNextMonth } from "./monthTransform.js";

const grid = [
  ["01.11", "", "", "", "", "", "", "", "", "", "", "30.11"],
  ["MODEL", "БЫЛО", "СТАЛО", "ПРОДАНО", "1шт.", "2шт.", "3шт-4шт.", "5шт +", "СКИДКИ", "БРАК"],
  ["1500", "=12+5", "=B3-E3-F3-G3-H3-J3", "=E3+F3+G3+H3", "2", "", "", "", "5", ""],
  ["КАССА", "=E3*40-I4", "", "=SUM(D3:D3)", "", "", "", "", "8", ""],
  ["ЗАРПЛАТА", "=B4*0,19"],
];

const next = transformReportGridToNextMonth(grid, {
  sourceYear: 2026,
  sourceMonth: 11,
  targetYear: 2026,
  targetMonth: 12,
});

assert.equal(next[0][0], "01.12");
assert.equal(next[0][11], "30.12");
assert.equal(next[2][1], "");
assert.equal(next[2][4], "");
assert.equal(next[2][8], "");
assert.equal(next[2][2], "=B3-E3-F3-G3-H3-J3");
assert.equal(next[2][3], "=E3+F3+G3+H3");
assert.equal(next[3][1], "=E3*40-I4");
assert.equal(next[3][8], "");
assert.equal(next[4][1], "=B4*0,19");

console.log("monthTransform tests ok");
