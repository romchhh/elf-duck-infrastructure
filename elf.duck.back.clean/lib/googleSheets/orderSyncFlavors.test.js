import assert from "node:assert/strict";
import { aggregateOrderItemFlavors } from "./orderSync.js";

const nyGiftSameFlavor = aggregateOrderItemFlavors({
  productKey: "elf-duck-d3-25k",
  flavors: [
    { flavorKey: "blueberry-ice", qty: 1, nyGift: false },
    { flavorKey: "watermelon-ice", qty: 1, nyGift: false },
    { flavorKey: "watermelon-ice", qty: 1, nyGift: true, giftQty: 1 },
  ],
});

assert.equal(nyGiftSameFlavor.length, 2);
assert.equal(
  nyGiftSameFlavor.find((row) => row.flavorKey === "watermelon-ice")?.qty,
  2
);
assert.equal(
  nyGiftSameFlavor.find((row) => row.flavorKey === "blueberry-ice")?.qty,
  1
);

const twoPaidSameFlavor = aggregateOrderItemFlavors({
  productKey: "elfliq-30-ml",
  flavors: [
    { flavorKey: "blueberry", qty: 1 },
    { flavorKey: "blueberry", qty: 1 },
  ],
});
assert.equal(twoPaidSameFlavor.length, 1);
assert.equal(twoPaidSameFlavor[0].qty, 2);

console.log("orderSync flavor aggregate tests ok");
