import assert from "node:assert/strict";
import {
  filterOrdersByLocation,
  getCompletedOrderMatch,
  getLocationMongoMatch,
  getSaleDateExpression,
  isCompletedSale,
  normalizeDashboardLocationId,
  resolveCrmSaleDate,
} from "./sales.js";

const shippedWithoutDate = {
  deliveryType: "delivery",
  deliveryMethod: "inpost",
  status: "shipped",
  shippedAt: null,
  inpostTrackingAddedAt: new Date("2026-06-02T10:00:00.000Z"),
  stockCommittedAt: new Date("2026-06-01T10:00:00.000Z"),
  createdAt: new Date("2026-05-30T10:00:00.000Z"),
};

assert.equal(isCompletedSale(shippedWithoutDate), true);
assert.equal(
  resolveCrmSaleDate(shippedWithoutDate).toISOString(),
  "2026-06-02T10:00:00.000Z"
);

const completedInpost = {
  deliveryType: "delivery",
  deliveryMethod: "inpost",
  status: "completed",
  completedAt: new Date("2026-08-07T10:46:25.932Z"),
};
assert.equal(isCompletedSale(completedInpost), true);

assert.equal(
  isCompletedSale({
    deliveryType: "pickup",
    status: "completed",
    completedAt: new Date("2026-12-01T10:00:00.000Z"),
    isTestOrder: true,
  }),
  false
);

assert.equal(
  isCompletedSale({
    orderNo: "ED-REFDEMO711",
    deliveryType: "pickup",
    status: "completed",
    completedAt: new Date("2026-10-18T13:18:29.162Z"),
  }),
  false
);

const match = getCompletedOrderMatch();
assert.equal(match.isTestOrder.$ne, true);
assert.ok(
  match.$or.some(
    (row) =>
      row.deliveryMethod?.$in?.includes("inpost") &&
      row.status === "shipped" &&
      !row.shippedAt
  ),
  "InPost shipped sales must not require shippedAt"
);

const saleDate = getSaleDateExpression();
assert.equal(saleDate.$cond[1].$ifNull[0], "$shippedAt");

assert.equal(normalizeDashboardLocationId("all"), "all");
assert.equal(
  normalizeDashboardLocationId("delivery:courier"),
  "delivery:courier"
);

const mokotowId = "6994b5d356e826d2d9f47859";
const locationMatch = getLocationMongoMatch(`pickup:${mokotowId}`);
assert.equal(locationMatch.deliveryType, "pickup");
assert.equal(String(locationMatch.pickupPointId), mokotowId);

const filtered = filterOrdersByLocation(
  [
    {
      deliveryType: "pickup",
      pickupPointId: mokotowId,
      totalZl: 90,
    },
    {
      deliveryType: "delivery",
      deliveryMethod: "courier",
      totalZl: 120,
    },
  ],
  `pickup:${mokotowId}`
);
assert.equal(filtered.length, 1);
assert.equal(filtered[0].totalZl, 90);

console.log("sales.dashboard.test.js ok");
