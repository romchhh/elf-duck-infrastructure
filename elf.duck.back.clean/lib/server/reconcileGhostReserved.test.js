import assert from "assert/strict";
import { orderStillHoldsReserve } from "./reconcileGhostReserved.js";

const hour = 60 * 60 * 1000;
const now = Date.now();

function order({ status, ageH, pointKey: _pk }) {
  return {
    status,
    createdAt: new Date(now - ageH * hour),
  };
}

assert.equal(
  orderStillHoldsReserve(order({ status: "created", ageH: 2 }), now, "mokot-w"),
  true,
  "fresh created still holds"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "created", ageH: 13 }), now, "mokot-w"),
  false,
  "created >12h releases"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "created", ageH: 2 }), now, "delivery"),
  true,
  "courier created uses the same 12h hold as pickup points"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "created", ageH: 13 }), now, "delivery"),
  false,
  "courier created >12h releases like other points"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "assembled", ageH: 24 }), now, "delivery"),
  true,
  "courier assembled uses the same 48h hold as pickup points"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "assembled", ageH: 24 }), now, "mokot-w"),
  true,
  "assembled <48h holds"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "assembled", ageH: 49 }), now, "mokot-w"),
  false,
  "assembled >48h releases"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "assembled", ageH: 20 }), now, "wola"),
  false,
  "wola assembled >12h releases (manual sheet)"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "created", ageH: 1 }), now, "wola"),
  true,
  "wola fresh created still holds briefly"
);
assert.equal(
  orderStillHoldsReserve(order({ status: "completed", ageH: 1 }), now, "mokot-w"),
  false,
  "completed never holds"
);
assert.equal(
  orderStillHoldsReserve(
    { status: "shipped", createdAt: new Date(now - hour), googleSheetSync: { appliedAt: new Date() } },
    now,
    "mokot-w"
  ),
  false,
  "shipped+sheet applied releases"
);

console.log("reconcileGhostReserved.test.js: ok");
