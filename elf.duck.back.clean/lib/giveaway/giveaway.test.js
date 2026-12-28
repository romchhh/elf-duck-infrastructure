import assert from "node:assert/strict";
import {
  prizeAmountForPlace,
  GIVEAWAY_WINNER_COUNT,
  sumPrizePoolZl,
  getDefaultGiveawaySettings,
} from "./config.js";
import {
  isGiveawayReminderDay,
  shouldSendGiveawayReminderNow,
} from "./reminderMailing.js";
import {
  getActiveGiveawayMonthKey,
  isGiveawayParticipationWindow,
  previousGiveawayMonthKeys,
  nextGiveawayMonthKey,
  resolveGiveawayUiPhase,
  msUntilNextGiveawayMonth,
} from "./schedule.js";
import { buildWindows, prizeFromLedger } from "./winnerImpact.js";
import { isBlikOrderPayment } from "./payment.js";

assert.equal(prizeAmountForPlace(1), 100);
assert.equal(prizeAmountForPlace(15), 100);
assert.equal(prizeAmountForPlace(16), 50);
assert.equal(prizeAmountForPlace(65), 50);
assert.equal(prizeAmountForPlace(66), 0);
assert.equal(GIVEAWAY_WINNER_COUNT, 65);
assert.equal(sumPrizePoolZl(getDefaultGiveawaySettings()), 4000);
assert.equal(isGiveawayReminderDay(new Date("2027-01-01T12:00:00+01:00")), true);
assert.equal(isGiveawayReminderDay(new Date("2027-01-08T12:00:00+01:00")), true);
assert.equal(isGiveawayReminderDay(new Date("2027-01-15T12:00:00+01:00")), true);
assert.equal(isGiveawayReminderDay(new Date("2027-01-22T12:00:00+01:00")), true);
assert.equal(isGiveawayReminderDay(new Date("2027-01-02T12:00:00+01:00")), false);
assert.equal(
  shouldSendGiveawayReminderNow(new Date("2027-01-01T11:00:00+01:00")),
  false
);
assert.equal(
  shouldSendGiveawayReminderNow(new Date("2027-01-01T12:00:00+01:00")),
  true
);

assert.equal(isBlikOrderPayment({ payment: { method: "blik" } }), true);
assert.equal(isBlikOrderPayment({ payment: { method: "cash" } }), false);
assert.equal(isBlikOrderPayment({ payment: { method: "BLIK" } }), true);

const openMonth = { status: "open" };
assert.equal(
  resolveGiveawayUiPhase(openMonth, new Date("2026-03-10T12:00:00Z")),
  "active"
);

const drawnMonth = { status: "drawn" };
assert.equal(
  resolveGiveawayUiPhase(drawnMonth, new Date("2026-03-10T12:00:00Z")),
  "results"
);

assert.ok(msUntilNextGiveawayMonth(new Date()) > 0);
assert.match(getActiveGiveawayMonthKey(), /^\d{4}-\d{2}$/);

assert.equal(
  isGiveawayParticipationWindow(new Date("2026-11-25T20:00:00Z")),
  true
);
assert.equal(
  isGiveawayParticipationWindow(new Date("2026-11-25T21:00:00Z")),
  false
);
assert.equal(
  isGiveawayParticipationWindow(new Date("2026-11-26T12:00:00Z")),
  false
);

const drawnAt = new Date("2026-11-25T21:00:00Z");
assert.equal(
  resolveGiveawayUiPhase(
    { status: "drawn", drawnAt },
    new Date(drawnAt.getTime() + 23 * 60 * 60 * 1000)
  ),
  "results"
);
assert.equal(
  resolveGiveawayUiPhase(
    { status: "drawn", drawnAt },
    new Date(drawnAt.getTime() + 25 * 60 * 60 * 1000)
  ),
  "waiting_next"
);

assert.deepEqual(previousGiveawayMonthKeys("2026-12", 2), ["2026-11", "2026-10"]);
assert.deepEqual(previousGiveawayMonthKeys("2026-01", 2), ["2025-12", "2025-11"]);
assert.deepEqual(previousGiveawayMonthKeys("2026-02", 2), ["2026-01", "2025-12"]);
assert.equal(nextGiveawayMonthKey("2026-12"), "2027-01");
assert.equal(nextGiveawayMonthKey("2027-01"), "2027-02");

const mid = buildWindows(drawnAt, new Date(drawnAt.getTime() + 10.5 * 24 * 60 * 60 * 1000));
assert.equal(mid.preliminary, true);
assert.equal(mid.final, false);
assert.equal(
  mid.beforeTo.getTime() - mid.beforeFrom.getTime(),
  mid.afterTo.getTime() - mid.afterFrom.getTime()
);
const done = buildWindows(drawnAt, new Date(drawnAt.getTime() + 80 * 24 * 60 * 60 * 1000));
assert.equal(done.final, true);
assert.equal(done.preliminary, false);
assert.equal(done.days, 60);
assert.equal(done.afterTo.getTime() - done.afterFrom.getTime(), 60 * 24 * 60 * 60 * 1000);

const missingLedger = prizeFromLedger(null, "2026-11", 150);
assert.equal(missingLedger.creditedZl, 150);
assert.equal(missingLedger.remainingZl, 0);
assert.equal(missingLedger.spentZl, 0);
assert.equal(missingLedger.missingLedger, true);

const partial = prizeFromLedger(
  {
    cashbackLedger: [
      {
        source: "giveaway_prize",
        giveawayMonthKey: "2026-11",
        amountZl: 150,
        remainingZl: 90,
      },
    ],
  },
  "2026-11",
  150
);
assert.equal(partial.spentZl, 60);
assert.equal(partial.remainingZl, 90);

// Legacy credits without giveawayMonthKey must still resolve.
const legacyEmptyKey = prizeFromLedger(
  {
    cashbackLedger: [
      {
        source: "giveaway_prize",
        giveawayMonthKey: "",
        amountZl: 100,
        remainingZl: 40,
      },
    ],
  },
  "2026-11",
  100
);
assert.equal(legacyEmptyKey.spentZl, 60);
assert.equal(legacyEmptyKey.remainingZl, 40);

const legacyMissingKey = prizeFromLedger(
  {
    cashbackLedger: [
      {
        source: "giveaway_prize",
        amountZl: 50,
        remainingZl: 0.35,
      },
    ],
  },
  "2026-11",
  50
);
assert.equal(legacyMissingKey.spentZl, 49.65);
assert.equal(legacyMissingKey.remainingZl, 0.35);

// Stale nested remaining (balance already reduced) → reconcile prize spend.
const staleReconciled = prizeFromLedger(
  {
    cashbackBalance: 20,
    cashbackLedger: [
      {
        source: "giveaway_prize",
        giveawayMonthKey: "2026-11",
        amountZl: 100,
        remainingZl: 100, // not persisted after spend
      },
    ],
  },
  "2026-11",
  100
);
assert.equal(staleReconciled.spentZl, 80);
assert.equal(staleReconciled.remainingZl, 20);
assert.equal(staleReconciled.reconciledFromBalance, true);

const notStale = prizeFromLedger(
  {
    cashbackBalance: 100,
    cashbackLedger: [
      {
        source: "giveaway_prize",
        giveawayMonthKey: "2026-11",
        amountZl: 100,
        remainingZl: 100,
      },
    ],
  },
  "2026-11",
  100
);
assert.equal(notStale.spentZl, 0);
assert.equal(notStale.remainingZl, 100);
assert.equal(Boolean(notStale.reconciledFromBalance), false);

console.log("giveaway tests ok");
