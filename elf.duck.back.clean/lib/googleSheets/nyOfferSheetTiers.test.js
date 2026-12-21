import assert from "node:assert/strict";
import {
  getStatsSheetGiftQty,
  getStatsSheetPaidQty,
  getStatsSheetTierQty,
} from "../server/helpers/chunk09.js";

const ny111 = {
  completedAt: new Date("2026-12-21T12:00:00Z"),
  items: [
    {
      productKey: "elf-duck-bc-45000",
      categoryKey: "disposables",
      productTitle1: "ELF DUCK BC 45000",
      flavors: [
        { flavorKey: "a", qty: 1, unitPrice: 110, baseUnitPrice: 110, offerKey: "ny-111", giftQty: 0 },
        { flavorKey: "b", qty: 1, unitPrice: 110, baseUnitPrice: 110, offerKey: "ny-111", giftQty: 0 },
        { flavorKey: "c", qty: 1, unitPrice: 110, baseUnitPrice: 110, offerKey: "ny-111", giftQty: 1, nyGift: true },
      ],
    },
  ],
};
assert.equal(getStatsSheetPaidQty(ny111.items[0]), 2);
assert.equal(getStatsSheetGiftQty(ny111.items[0]), 1);
assert.equal(
  getStatsSheetTierQty(ny111, ny111.items[0]),
  1,
  "ny-111 paid units stay in 1шт column"
);

const nyPodMixed = {
  completedAt: new Date("2026-12-21T12:00:00Z"),
  items: [
    {
      productKey: "xros-6-mini-pod",
      categoryKey: "pods",
      productTitle1: "XROS 6 MINI POD",
      flavors: [
        {
          flavorKey: "pink",
          qty: 1,
          unitPrice: 65,
          baseUnitPrice: 120,
          offerKey: "ny-pod-liquid",
          giftQty: 0,
        },
      ],
    },
    {
      productKey: "elfliq-30-ml",
      categoryKey: "liquids",
      productTitle1: "ELFLIQ",
      flavors: [
        {
          flavorKey: "mint",
          qty: 1,
          unitPrice: 60,
          baseUnitPrice: 60,
          offerKey: "ny-pod-liquid",
          giftQty: 0,
        },
      ],
    },
    {
      productKey: "puffy-30-ml",
      categoryKey: "liquids",
      productTitle1: "PUFFY",
      flavors: [{ flavorKey: "cola", qty: 1, unitPrice: 55, baseUnitPrice: 55, giftQty: 0 }],
    },
  ],
};
assert.equal(getStatsSheetTierQty(nyPodMixed, nyPodMixed.items[0]), 1);
assert.equal(getStatsSheetTierQty(nyPodMixed, nyPodMixed.items[1]), 1);
assert.equal(getStatsSheetTierQty(nyPodMixed, nyPodMixed.items[2]), 1);

console.log("ny offer sheet tiers ok");
