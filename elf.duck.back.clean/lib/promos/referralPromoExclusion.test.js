import assert from "node:assert/strict";
import { repriceCartItemsWithSmartPricing } from "../server/helpers/chunk05.js";
import { applyReferralFirstOrderDiscountToCartItems } from "../server/helpers/chunk06.js";

const products = [
  {
    productKey: "sale-liquid",
    categoryKey: "liquids",
    price: 40,
    listPriceZl: 55,
    newBadge: "SALE",
  },
  {
    productKey: "plain-liquid",
    categoryKey: "liquids",
    price: 60,
    newBadge: "",
  },
  {
    productKey: "xros-6-mini-pod",
    categoryKey: "pods",
    price: 89,
    newBadge: "",
  },
];

const { repricedItems } = repriceCartItemsWithSmartPricing(
  [
    { productKey: "sale-liquid", flavorKey: "a", qty: 1, unitPrice: 40 },
    { productKey: "plain-liquid", flavorKey: "b", qty: 1, unitPrice: 60 },
    {
      productKey: "xros-6-mini-pod",
      flavorKey: "c",
      qty: 1,
      unitPrice: 125,
      offerKey: "ny-pod-liquid",
    },
  ],
  products
);

const sale = repricedItems.find((row) => row.productKey === "sale-liquid");
const plain = repricedItems.find((row) => row.productKey === "plain-liquid");
const offer = repricedItems.find((row) => row.productKey === "xros-6-mini-pod");

assert.equal(sale.salePromo, true);
assert.equal(sale.unitPrice, 40);
assert.equal(plain.salePromo, false);
assert.equal(offer.salePromo, false);

const mixed = applyReferralFirstOrderDiscountToCartItems(repricedItems, 10);
const mixedSale = mixed.items.find((row) => row.productKey === "sale-liquid");
const mixedPlain = mixed.items.find((row) => row.productKey === "plain-liquid");
const mixedOffer = mixed.items.find((row) => row.productKey === "xros-6-mini-pod");

assert.equal(mixedSale.unitPrice, 40, "SALE лишається без реферальних 10%");
assert.equal(mixedSale.referralFirstOrderDiscountTotalZl, 0);
assert.equal(mixedPlain.unitPrice, 54, "звичайний товар отримує 10%");
assert.equal(mixedPlain.referralFirstOrderDiscountPercent, 10);
assert.equal(mixedOffer.referralFirstOrderDiscountPerItem, 0);
assert.equal(mixed.meta.applied, true);
assert.equal(mixed.meta.totalDiscountZl, 6);

const saleOnly = applyReferralFirstOrderDiscountToCartItems([sale], 10);
assert.equal(saleOnly.items[0].unitPrice, 40);
assert.equal(saleOnly.meta.applied, false);
assert.equal(saleOnly.meta.totalDiscountZl, 0);

console.log("referral promo exclusion tests ok");
