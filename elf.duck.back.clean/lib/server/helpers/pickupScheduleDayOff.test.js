import assert from "node:assert/strict";
import {
  canPickupPointAcceptOrdersToday,
  getPointOpenStateNow,
  isPickupScheduleDayOff,
  resolveScheduleByDateEntry,
} from "./chunk05.js";

assert.equal(isPickupScheduleDayOff({ isOpen: false, note: "закрыто" }), true);
assert.equal(isPickupScheduleDayOff({ isOpen: true, note: "закрыто" }), true);
assert.equal(isPickupScheduleDayOff({ isOpen: true, note: "выходной" }), true);
assert.equal(
  isPickupScheduleDayOff({
    isOpen: true,
    periods: [{ openFrom: "12:00", openTo: "20:00" }],
    note: "",
  }),
  false
);

const dateKey = "2099-06-15";
const point = {
  scheduleByDate: new Map([
    [
      dateKey,
      { isOpen: false, note: "закрыто", periods: [] },
    ],
  ]),
};
assert.ok(resolveScheduleByDateEntry(point.scheduleByDate, dateKey));

// eslint-disable-next-line no-import-assign
const orig = globalThis.getWarsawDateKey;
globalThis.getWarsawDateKey = () => dateKey;
assert.equal(getPointOpenStateNow(point).reason, "CLOSED_TODAY");
assert.equal(canPickupPointAcceptOrdersToday(point).ok, false);
globalThis.getWarsawDateKey = orig;

console.log("pickupScheduleDayOff.test.js ok");