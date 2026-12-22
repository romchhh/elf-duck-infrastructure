import assert from "node:assert/strict";
import fs from "node:fs";
import {
  applyNewYearOffers,
  normalizeNyOfferTags,
  nyOfferSheetsDiscountZl,
  getNy111CompletenessError,
  mergeDuplicateCartOfferLines,
  orderHasNyOffer,
  NY_POD_BUNDLES,
} from "./newYearOffers.js";
import {
  applyMerryOnePlusOne,
  isMerryOnePlusOneActive,
  lineChargeZl,
} from "./merryOnePlusOne.js";
import { repriceCartItemsWithSmartPricing } from "../server/helpers/chunk05.js";
import { applyReferralFirstOrderDiscountToCartItems } from "../server/helpers/chunk06.js";
import {
  getOrderItemsSubtotalZl,
  getOrderMerryGiftDiscountZl,
  getOrderSheetsDiscountTotalZl,
} from "../server/helpers/chunk08.js";
import {
  getStatsSheetGiftQty,
  getStatsSheetPaidQty,
} from "../server/helpers/chunk09.js";

const products = [
  { productKey: "xros-6-mini-pod", price: 89, categoryKey: "pods" },
  { productKey: "xros-6-pod", price: 100, categoryKey: "pods" },
  { productKey: "xros-5-pod", price: 90, categoryKey: "pods" },
  { productKey: "oxva-pod", price: 80, categoryKey: "pods" },
  { productKey: "vozol", price: 55, categoryKey: "liquids" },
  { productKey: "dear-liquid", price: 140, categoryKey: "liquids" },
  { productKey: "elf-duck-d3-25k", price: 60, categoryKey: "disposables" },
  { productKey: "elf-duck-bc-45000", price: 65, categoryKey: "disposables" },
  { productKey: "elf-duck-gh-33000-pro", price: 70, categoryKey: "disposables" },
  { productKey: "elf-duck-moon-40k", price: 75, categoryKey: "disposables" },
  { productKey: "elf-duck-trio-40k", price: 80, categoryKey: "disposables" },
  { productKey: "merry-mi-blade-30k", price: 55, categoryKey: "disposables" },
  { productKey: "plain-disposable", price: 80, categoryKey: "disposables" },
  { productKey: "plain-liquid", price: 50, categoryKey: "liquids" },
];

function pipeline(items) {
  const tagged = normalizeNyOfferTags(items, products);
  const { repricedItems } = repriceCartItemsWithSmartPricing(tagged, products);
  return applyMerryOnePlusOne(applyNewYearOffers(repricedItems, products));
}

function charge(items) {
  return Number(items.reduce((sum, row) => sum + lineChargeZl(row), 0).toFixed(2));
}

function asOrder(items) {
  const byProduct = new Map();
  for (const row of items) {
    if (!byProduct.has(row.productKey)) {
      byProduct.set(row.productKey, {
        productKey: row.productKey,
        flavors: [],
      });
    }
    byProduct.get(row.productKey).flavors.push({
      qty: row.qty,
      giftQty: row.giftQty || 0,
      unitPrice: row.unitPrice,
      baseUnitPrice: row.baseUnitPrice,
      offerKey: row.offerKey || "",
      smartDiscountTotalZl: 0,
      salePromo: false,
    });
  }
  return {
    payment: {
      cashbackAppliedZl: 0,
      referralFirstOrderDiscountTotalZl: 0,
      promoDiscountZl: 0,
    },
    items: [...byProduct.values()],
  };
}

function podPair(podKey, liquidKey, qty = 1, group = "g") {
  const pod = products.find((row) => row.productKey === podKey);
  const liquid = products.find((row) => row.productKey === liquidKey);
  return [
    {
      productKey: podKey,
      flavorKey: "black",
      qty,
      offerKey: "ny-pod-liquid",
      bundleGroupId: group,
      unitPrice: pod.price,
      baseUnitPrice: pod.price,
    },
    {
      productKey: liquidKey,
      flavorKey: "strawberry",
      qty,
      offerKey: "ny-pod-liquid",
      bundleGroupId: group,
      unitPrice: liquid.price,
      baseUnitPrice: liquid.price,
    },
  ];
}

const expectedBundle = {
  "xros-6-mini-pod": 125,
  "xros-6-pod": 140,
  "xros-5-pod": 125,
  "oxva-pod": 110,
};

for (const bundle of NY_POD_BUNDLES) {
  const priced = pipeline(podPair(bundle.productKey, "vozol"));
  const order = asOrder(priced);
  const pod = products.find((row) => row.productKey === bundle.productKey);
  const catalogSum = pod.price + 55;
  assert.equal(charge(priced), bundle.priceZl, `${bundle.productKey} payable`);
  assert.equal(
    nyOfferSheetsDiscountZl(order),
    catalogSum - bundle.priceZl,
    `${bundle.productKey} discount`
  );
  assert.equal(getOrderSheetsDiscountTotalZl(order), catalogSum - bundle.priceZl);
  assert.equal(priced.every((row) => row.giftQty === 0), true, "комплект не в брак");
  assert.equal(
    order.items.reduce((sum, row) => sum + getStatsSheetPaidQty(row), 0),
    2,
    "обидві штуки в продажах"
  );
  assert.equal(
    order.items.reduce((sum, row) => sum + getStatsSheetGiftQty(row), 0),
    0
  );
  assert.equal(expectedBundle[bundle.productKey], bundle.priceZl);
}

const dear = pipeline(podPair("oxva-pod", "dear-liquid"));
const dearOrder = asOrder(dear);
assert.equal(charge(dear), 110, "дорога рідина все одно за ціною комплекта");
assert.equal(nyOfferSheetsDiscountZl(dearOrder), 80 + 140 - 110);
assert.equal(dear.every((row) => (row.giftQty || 0) === 0), true);
assert.equal(
  dearOrder.items.reduce((sum, row) => sum + getStatsSheetPaidQty(row), 0),
  2,
  "навіть нульова ціна пода лишається продажем, не браком"
);

const twoSets = pipeline(podPair("xros-6-mini-pod", "vozol", 2));
assert.equal(charge(twoSets), 250, "два комплекти");
assert.equal(nyOfferSheetsDiscountZl(asOrder(twoSets)), (89 + 55 - 125) * 2);

const mismatchPriced = pipeline([
  { ...podPair("xros-6-mini-pod", "vozol", 1)[0], qty: 2 },
  podPair("xros-6-mini-pod", "vozol", 1)[1],
]);
assert.equal(charge(mismatchPriced), 125 + 89, "зайвий под за каталогом");
assert.equal(nyOfferSheetsDiscountZl(asOrder(mismatchPriced)), 89 + 55 - 125);

const broken = pipeline([
  {
    productKey: "xros-6-pod",
    flavorKey: "black",
    qty: 1,
    offerKey: "ny-pod-liquid",
    bundleGroupId: "solo",
    unitPrice: 1,
    baseUnitPrice: 1,
  },
]);
assert.equal(broken[0].offerKey, "", "під без рідини не є офером");
assert.equal(broken[0].unitPrice, 100, "повертається каталог");
assert.equal(orderHasNyOffer(broken), false);

const onePlus = (rows) =>
  pipeline(
    rows.map((row) => ({
      flavorKey: "mint",
      offerKey: "ny-111",
      unitPrice: 1,
      ...row,
    }))
  );

const pairOnly = onePlus([
  { productKey: "elf-duck-d3-25k", qty: 1 },
  { productKey: "elf-duck-moon-40k", qty: 1 },
]);
assert.equal(pairOnly.reduce((sum, row) => sum + row.giftQty, 0), 0, "2 шт. без подарунка");
assert.equal(charge(pairOnly), 220);
assert.equal(
  getNy111CompletenessError(pairOnly)?.error,
  "NY_111_NEED_GIFT",
  "2 шт. без третьої не можна оформити"
);

const mixed = onePlus([
  { productKey: "elf-duck-gh-33000-pro", qty: 1 },
  { productKey: "merry-mi-blade-30k", qty: 1 },
  { productKey: "elf-duck-trio-40k", qty: 1 },
]);
const free = mixed.find((row) => row.giftQty > 0);
assert.equal(free.giftQty, 1);
assert.equal(charge(mixed), 220, "два оплачені по 110, третя в подарунок");
assert.equal(getNy111CompletenessError(mixed), null, "3 шт. офера — повний набір");
const mixedOrder = asOrder(mixed);
assert.equal(getOrderSheetsDiscountTotalZl(mixedOrder), 0, "подарунок не в Скидки");
assert.equal(getOrderMerryGiftDiscountZl(mixedOrder), 110, "номінал подарунка рахується окремо");
assert.equal(
  mixedOrder.items.reduce((sum, row) => sum + getStatsSheetPaidQty(row), 0),
  2
);
assert.equal(
  mixedOrder.items.reduce((sum, row) => sum + getStatsSheetGiftQty(row), 0),
  1,
  "третя в брак"
);
assert.equal(getOrderItemsSubtotalZl(mixedOrder), 220);

const six = onePlus([
  { productKey: "elf-duck-d3-25k", qty: 2 },
  { productKey: "elf-duck-bc-45000", qty: 2 },
  { productKey: "elf-duck-moon-40k", qty: 2 },
]);
assert.equal(six.reduce((sum, row) => sum + row.giftQty, 0), 2, "на 6 шт. два подарунки");
assert.equal(
  six.find((row) => row.productKey === "elf-duck-d3-25k").giftQty,
  2,
  "обидва подарунки з найдешевшої моделі"
);
assert.equal(charge(six), 440);

const four = onePlus([
  { productKey: "elf-duck-d3-25k", qty: 1 },
  { productKey: "elf-duck-bc-45000", qty: 1 },
  { productKey: "elf-duck-gh-33000-pro", qty: 1 },
  { productKey: "elf-duck-moon-40k", qty: 1 },
]);
assert.equal(four.reduce((sum, row) => sum + row.giftQty, 0), 1, "4 шт. = один подарунок");

const foreign = pipeline([
  {
    productKey: "plain-disposable",
    flavorKey: "a",
    qty: 3,
    offerKey: "ny-111",
    unitPrice: 1,
  },
]);
assert.equal(foreign[0].offerKey, "", "модель поза списком не в акції");
assert.equal(foreign[0].unitPrice, 70, "smart 3 шт. = −10, не каталог і не подарунок");
assert.equal(foreign[0].giftQty, 0);

const splitPools = pipeline([
  {
    productKey: "merry-mi-blade-30k",
    flavorKey: "a",
    qty: 2,
    offerKey: "ny-111",
    unitPrice: 55,
    baseUnitPrice: 55,
  },
  {
    productKey: "merry-mi-blade-30k",
    flavorKey: "b",
    qty: 1,
    unitPrice: 55,
    baseUnitPrice: 55,
  },
]);
assert.equal(
  splitPools.reduce((sum, row) => sum + (row.giftQty || 0), 0),
  0,
  "звичайна покупка не добирає трійку офера"
);

const offerTrio = pipeline([
  {
    productKey: "merry-mi-blade-30k",
    flavorKey: "offer",
    qty: 3,
    offerKey: "ny-111",
    unitPrice: 1,
    baseUnitPrice: 55,
  },
  {
    productKey: "merry-mi-blade-30k",
    flavorKey: "shop",
    qty: 3,
    unitPrice: 55,
    baseUnitPrice: 55,
  },
]);
assert.equal(offerTrio[0].giftQty, 1, "офер 1+1=3");
assert.equal(
  offerTrio[1].giftQty,
  isMerryOnePlusOneActive() ? 1 : 0,
  "стара акція Merry лишається на звичайній покупці, поки вона активна"
);
assert.equal(offerTrio[0].offerKey, "ny-111");
assert.equal(offerTrio[1].offerKey || "", "");

const withSmart = pipeline([
  {
    productKey: "plain-disposable",
    flavorKey: "a",
    qty: 1,
    unitPrice: 80,
  },
  {
    productKey: "elf-duck-d3-25k",
    flavorKey: "b",
    qty: 5,
    offerKey: "ny-111",
    unitPrice: 1,
  },
]);
const plain = withSmart.find((row) => row.productKey === "plain-disposable");
const offerD3 = withSmart.find((row) => row.productKey === "elf-duck-d3-25k");
assert.equal(plain.unitPrice, 80, "офер не збільшує smart-знижку сусідніх товарів");
assert.equal(offerD3.unitPrice, 110, "офер без smart, фікс 110");
assert.equal(offerD3.giftQty, 1);

const referred = applyReferralFirstOrderDiscountToCartItems(
  pipeline([
    ...podPair("xros-6-mini-pod", "vozol"),
    { productKey: "plain-disposable", flavorKey: "a", qty: 1, unitPrice: 80 },
  ]),
  10
).items;
const referredPod = referred.find((row) => row.productKey === "xros-6-mini-pod");
const referredPlain = referred.find((row) => row.productKey === "plain-disposable");
assert.equal(referredPod.referralFirstOrderDiscountPerItem, 0);
assert.equal(charge(referred.filter((row) => row.offerKey === "ny-pod-liquid")), 125);
assert.equal(referredPlain.unitPrice, 72, "10% лише на звичайний товар");

assert.equal(orderHasNyOffer(asOrder(pipeline(podPair("oxva-pod", "vozol")))), true);
assert.equal(orderHasNyOffer(asOrder(foreign)), false);

const chosenGift = onePlus([
  {
    productKey: "elf-duck-d3-25k",
    qty: 1,
    bundleGroupId: "trio-1",
    nyGift: false,
  },
  {
    productKey: "merry-mi-blade-30k",
    qty: 1,
    bundleGroupId: "trio-1",
    nyGift: false,
  },
  {
    productKey: "elf-duck-trio-40k",
    qty: 1,
    bundleGroupId: "trio-1",
    nyGift: true,
  },
]);
const chosenFree = chosenGift.find((row) => row.giftQty > 0);
assert.equal(
  chosenFree.productKey,
  "elf-duck-trio-40k",
  "подарунок — обрана модель, не найдешевша"
);
assert.equal(charge(chosenGift), 220, "платять два обрані пристрої");
assert.equal(getNy111CompletenessError(chosenGift), null, "повний набір 1+1=3 валідний");

const pairBundle = onePlus([
  {
    productKey: "elf-duck-bc-45000",
    qty: 1,
    bundleGroupId: "pair-only",
    nyGift: false,
  },
  {
    productKey: "elf-duck-bc-45000",
    qty: 1,
    flavorKey: "pomegranate",
    bundleGroupId: "pair-only",
    nyGift: false,
  },
]);
assert.equal(
  getNy111CompletenessError(pairBundle)?.error,
  "NY_111_NEED_GIFT",
  "набір з двох BC 45000 без подарунка блокується"
);

const sameFlavorTrio = mergeDuplicateCartOfferLines([
  {
    productKey: "elf-duck-bc-45000",
    flavorKey: "blue-razz",
    qty: 1,
    offerKey: "ny-111",
    bundleGroupId: "same-flavor",
    nyGift: false,
  },
  {
    productKey: "elf-duck-bc-45000",
    flavorKey: "blue-razz",
    qty: 1,
    offerKey: "ny-111",
    bundleGroupId: "same-flavor",
    nyGift: false,
  },
  {
    productKey: "elf-duck-bc-45000",
    flavorKey: "blue-razz",
    qty: 1,
    offerKey: "ny-111",
    bundleGroupId: "same-flavor",
    nyGift: true,
  },
]);
assert.equal(sameFlavorTrio.length, 2, "однакові платні смаки зливаються в qty");
assert.equal(
  sameFlavorTrio.find((row) => !row.nyGift).qty,
  2,
  "два однакові платні смаки = 2 шт."
);
const pricedSameFlavor = pipeline(sameFlavorTrio);
assert.equal(
  getNy111CompletenessError(pricedSameFlavor),
  null,
  "два однакові смаки + подарунок лишаються повним 1+1=3"
);
assert.equal(charge(pricedSameFlavor), 220);

const cartSource = fs.readFileSync(new URL("../../routes/api/cart.js", import.meta.url), "utf8");
const ordersSource = fs.readFileSync(new URL("../../routes/api/orders.js", import.meta.url), "utf8");
const checkoutSource = fs.readFileSync(
  new URL("./priceCartForCheckout.js", import.meta.url),
  "utf8"
);
assert.match(cartSource, /normalizeNyOfferTags\(mergedItemsBase/);
assert.match(cartSource, /applyNewYearOffers/);
assert.match(cartSource, /getNy111CompletenessError/);
assert.match(cartSource, /mergeDuplicateCartOfferLines/);
assert.match(checkoutSource, /applyNewYearOffers/);
assert.match(ordersSource, /NY_OFFER_NO_CASHBACK/);
assert.match(ordersSource, /NY_OFFER_NO_PROMO/);
assert.match(ordersSource, /getNy111CompletenessError/);

console.log("new year offers: ok");
