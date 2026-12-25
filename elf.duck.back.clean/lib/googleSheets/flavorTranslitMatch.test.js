import assert from "node:assert/strict";
import { compactSheetFlavor, flavorMatchTier } from "./normalize.js";
import {
  buildAssortmentFlavorSearchLabels,
  resolveAssortmentFlavorRow,
} from "./assortmentGrid.js";

assert.equal(compactSheetFlavor("Жовта Малина"), "ZHOVTAMALINA");
assert.equal(compactSheetFlavor("zhovta-malina"), "ZHOVTAMALINA");
assert.equal(
  flavorMatchTier("Жовта Малина", compactSheetFlavor("zhovta-malina")),
  1
);
assert.equal(compactSheetFlavor("Виноград"), compactSheetFlavor("vinograd"));
assert.equal(compactSheetFlavor("Ягоди"), compactSheetFlavor("yagodi"));
assert.notEqual(compactSheetFlavor("Жовта Малина"), compactSheetFlavor("Блакитна малина"));

const rows = [
  ["FOR PODS", "КОЛ-ВО"],
  ["Жовта Малина", "2"],
  ["Блакитна малина", "0"],
  ["Ківі", "0"],
  ["Порічка", "1"],
];
const block = { header: "FOR PODS", headerRow: 0, flavorCol: 0, qtyCol: 1 };

const zhovta = resolveAssortmentFlavorRow(
  rows,
  block,
  buildAssortmentFlavorSearchLabels(
    { flavorKey: "zhovta-malina" },
    "chaser-for-pods-30-ml"
  )
);
assert.equal(zhovta.row, 1);
assert.equal(zhovta.ambiguous, false);

const kiwi = resolveAssortmentFlavorRow(
  rows,
  block,
  buildAssortmentFlavorSearchLabels({ flavorKey: "k-v" }, "chaser-for-pods-30-ml")
);
assert.equal(kiwi.row, 3);

const porchka = resolveAssortmentFlavorRow(
  rows,
  block,
  buildAssortmentFlavorSearchLabels(
    { flavorKey: "por-chka" },
    "chaser-for-pods-30-ml"
  )
);
assert.equal(porchka.row, 4);

const { listStatsSheetReportSlices, getStatsSheetReportModelKey } = await import(
  "../server/helpers/chunk09.js"
);
const mongooseLikeRow = {
  flavors: [
    { flavorKey: "strawberry-kiwi", qty: 1, offerKey: "ny-pod-liquid" },
    { flavorKey: "strawberry-kiwi", qty: 1, offerKey: "" },
  ],
  toObject() {
    return {
      productKey: "elfliq-30-ml",
      productTitle1: "ELFLIQ 30 ML",
      flavors: this.flavors,
    };
  },
};
const nySlices = listStatsSheetReportSlices({}, mongooseLikeRow);
assert.equal(nySlices.length, 2);
assert.equal(getStatsSheetReportModelKey(nySlices[0]), "ELFLIQ");
assert.equal(getStatsSheetReportModelKey(nySlices[1]), "ELFLIQ");

const { plainAssortmentStep } = await import("./orderSync.js");
const mongooseLikeStep = {
  toObject() {
    return {
      productKey: "xros-6-pod",
      flavorKey: "silk-green",
      matchedFlavorLabel: "Silk Green",
      deltaQty: -1,
    };
  },
};
assert.deepEqual(plainAssortmentStep(mongooseLikeStep), {
  productKey: "xros-6-pod",
  flavorKey: "silk-green",
  matchedFlavorLabel: "Silk Green",
  deltaQty: -1,
});
assert.equal(plainAssortmentStep({ deltaQty: -1 }).productKey, "");

console.log("flavorTranslitMatch.test.js ok");
