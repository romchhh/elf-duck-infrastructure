import assert from "node:assert/strict";
import test from "node:test";
import { normalizeInpostContact, resolveInpostFullName } from "./inpostContact.js";

test("keeps fullName when first and last are empty", () => {
  assert.equal(resolveInpostFullName({ fullName: "Jan Kowalski" }), "Jan Kowalski");
  const normalized = normalizeInpostContact({ fullName: "Jan Kowalski" });
  assert.equal(normalized.fullName, "Jan Kowalski");
  assert.equal(normalized.firstName, "Jan");
  assert.equal(normalized.lastName, "Kowalski");
});

test("builds fullName from first and last when needed", () => {
  assert.equal(
    resolveInpostFullName({ firstName: "Jan", lastName: "Kowalski" }),
    "Jan Kowalski"
  );
});
