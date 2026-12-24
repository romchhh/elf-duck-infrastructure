import assert from "node:assert/strict";
import {
  getStatsSheetOrderLiquidQty,
  getStatsSheetTierQty,
  listStatsSheetReportSlices,
} from "../server/helpers/chunk09.js";
import {
  getOrderKasaPlnZl,
  getOrderSheetsDiscountTotalZl,
} from "../server/helpers/chunk08.js";
import { buildProductAggregates } from "./dailyStatsSync.js";

const afterPromo = new Date("2026-12-23T12:00:00Z");

const merryPlusLiquids = {
  completedAt: afterPromo,
  payment: { cashbackAppliedZl: 0, promoDiscountZl: 0, referralFirstOrderDiscountTotalZl: 0 },
  totalZl: 250,
  items: [
    {
      productKey: "elfliq-30-ml",
      categoryKey: "liquids",
      flavors: [
        { flavorKey: "a", qty: 1, unitPrice: 45, baseUnitPrice: 60, smartDiscountPerItem: 15 },
        { flavorKey: "b", qty: 1, unitPrice: 45, baseUnitPrice: 60, smartDiscountPerItem: 15 },
      ],
    },
    {
      productKey: "vozol-prime-30-ml",
      categoryKey: "liquids",
      flavors: [{ flavorKey: "c", qty: 1, unitPrice: 40, baseUnitPrice: 55, smartDiscountPerItem: 15 }],
    },
    {
      productKey: "puffy-30-ml",
      categoryKey: "liquids",
      flavors: [{ flavorKey: "d", qty: 1, unitPrice: 40, baseUnitPrice: 55, smartDiscountPerItem: 15 }],
    },
    {
      productKey: "merry-mi",
      categoryKey: "liquids",
      flavors: [{ flavorKey: "e", qty: 2, unitPrice: 40, baseUnitPrice: 55, smartDiscountPerItem: 15 }],
    },
  ],
};

assert.equal(
  getStatsSheetOrderLiquidQty(merryPlusLiquids),
  6,
  "після 1+1 Merry Mi входить у кількість рідин для сходинки інших жиж"
);
assert.equal(getStatsSheetTierQty(merryPlusLiquids, merryPlusLiquids.items[0]), 6);
assert.equal(getStatsSheetTierQty(merryPlusLiquids, merryPlusLiquids.items[3]), 1);
assert.equal(getOrderSheetsDiscountTotalZl(merryPlusLiquids), 30);
assert.equal(getOrderKasaPlnZl(merryPlusLiquids), 250);

const merryAndYami = {
  completedAt: afterPromo,
  items: [
    {
      productKey: "merry-mi",
      categoryKey: "liquids",
      flavors: [{ flavorKey: "m", qty: 1, unitPrice: 50, baseUnitPrice: 55, smartDiscountPerItem: 5 }],
    },
    {
      productKey: "yami-30ml",
      categoryKey: "liquids",
      flavors: [{ flavorKey: "y", qty: 1, unitPrice: 50, baseUnitPrice: 55, smartDiscountPerItem: 5 }],
    },
  ],
};
assert.equal(getStatsSheetTierQty(merryAndYami, merryAndYami.items[1]), 2);
assert.equal(getOrderSheetsDiscountTotalZl(merryAndYami), 5);

const mixedNy = {
  completedAt: afterPromo,
  items: [
    {
      productKey: "xros-6-mini-pod",
      categoryKey: "pods",
      flavors: [
        {
          flavorKey: "pink",
          qty: 1,
          unitPrice: 65,
          baseUnitPrice: 120,
          offerKey: "ny-pod-liquid",
        },
      ],
    },
    {
      productKey: "elfliq-30-ml",
      categoryKey: "liquids",
      flavors: [
        {
          flavorKey: "mint",
          qty: 1,
          unitPrice: 60,
          baseUnitPrice: 60,
          offerKey: "ny-pod-liquid",
        },
        { flavorKey: "ice", qty: 1, unitPrice: 55, baseUnitPrice: 60, smartDiscountPerItem: 5 },
        { flavorKey: "berry", qty: 1, unitPrice: 55, baseUnitPrice: 60, smartDiscountPerItem: 5 },
      ],
    },
  ],
};

const slices = listStatsSheetReportSlices(mixedNy, mixedNy.items[1]);
assert.equal(slices.length, 2);
assert.equal(getStatsSheetTierQty(mixedNy, slices[0]), 1);
assert.equal(getStatsSheetTierQty(mixedNy, slices[1]), 2);

const agg = buildProductAggregates([mixedNy]);
const elf = agg.find((row) => row.model === "ELFLIQ");
assert.equal(elf.tier1, 1);
assert.equal(elf.tier2, 2);
assert.equal(elf.sold, 3);

console.log("sheet manual and discount tiers ok");
