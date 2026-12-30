import assert from "node:assert/strict";
import { assortmentApplyAlreadyDone } from "./orderSync.js";

assert.equal(assortmentApplyAlreadyDone(null), false);
assert.equal(assortmentApplyAlreadyDone({}), false);
assert.equal(
  assortmentApplyAlreadyDone({ appliedAt: new Date(), reversedAt: null }),
  true
);
assert.equal(
  assortmentApplyAlreadyDone({
    appliedAt: new Date("2026-12-29T16:17:04.945Z"),
    reversedAt: new Date("2026-12-29T16:17:11.098Z"),
  }),
  false,
  "після скасування повторне виконання має знову списати асортимент"
);

assert.equal(
  assortmentApplyAlreadyDone({
    appliedAt: new Date("2026-12-29T16:17:15.468Z"),
    reversedAt: null,
  }),
  true,
  "повторне виконання після успішного списання не дублює асортимент"
);

console.log("orderSync apply gate tests ok");
