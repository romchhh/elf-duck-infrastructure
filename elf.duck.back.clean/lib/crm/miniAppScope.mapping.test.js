import assert from "node:assert/strict";
import {
  buildCrmScopeFromPickupPoints,
  locationIdsFromAnalyticsScope,
} from "./miniAppScope.js";

const srod = buildCrmScopeFromPickupPoints([
  { _id: "69943f70aa2c6c9cbf0f8a8c", key: "r-dmie-cie", title: "Śródmieście" },
]);
assert.deepEqual(srod.locationIds, ["pickup:69943f70aa2c6c9cbf0f8a8c"]);

const courier = buildCrmScopeFromPickupPoints([
  { _id: "699b29828aa142f13bb90cdd", key: "delivery", title: "Курьер" },
]);
assert.deepEqual(courier.locationIds, ["delivery:courier"]);

const inpost = buildCrmScopeFromPickupPoints([
  { _id: "699b29ca8aa142f13bb90ce2", key: "delivery-2", title: "InPost" },
]);
assert.deepEqual(inpost.locationIds, ["delivery:inpost"]);

const testPoint = buildCrmScopeFromPickupPoints([
  { _id: "6b212ef69b6843ae6e1f6dcc", key: "elfduck-test", title: "elfduck test" },
]);
assert.deepEqual(testPoint.locationIds, ["pickup:6b212ef69b6843ae6e1f6dcc"]);

assert.deepEqual(locationIdsFromAnalyticsScope(inpost), ["delivery:inpost"]);
assert.equal(locationIdsFromAnalyticsScope(null), null);

console.log("miniAppScope.mapping.test.js ok");
