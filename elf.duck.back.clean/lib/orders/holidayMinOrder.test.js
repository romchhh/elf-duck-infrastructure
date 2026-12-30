import assert from "node:assert/strict";
import test from "node:test";
import {
  HOLIDAY_MIN_ORDER_TOTAL_ZL,
  holidayMinOrderViolation,
  isHolidayMinOrderActive,
} from "./holidayMinOrder.js";

test("holiday min is active only on 31.12 Warsaw", () => {
  assert.equal(isHolidayMinOrderActive(new Date("2026-12-31T08:00:00+01:00")), true);
  assert.equal(isHolidayMinOrderActive(new Date("2026-12-30T23:30:00+01:00")), false);
  assert.equal(isHolidayMinOrderActive(new Date("2027-01-01T00:05:00+01:00")), false);
});

test("orders under 80 zl are blocked only on 31.12", () => {
  const blocked = holidayMinOrderViolation(79.99, new Date("2026-12-31T12:00:00+01:00"));
  assert.equal(blocked?.error, "HOLIDAY_MIN_ORDER_NOT_REACHED");
  assert.match(blocked?.message || "", /только в этот день/);
  assert.equal(
    holidayMinOrderViolation(HOLIDAY_MIN_ORDER_TOTAL_ZL, new Date("2026-12-31T12:00:00+01:00")),
    null
  );
  assert.equal(holidayMinOrderViolation(30, new Date("2026-12-30T12:00:00+01:00")), null);
  assert.equal(holidayMinOrderViolation(30, new Date("2027-01-01T12:00:00+01:00")), null);
});
