import assert from "node:assert/strict";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(".env") });
dotenv.config({ path: path.resolve("..", ".env") });

const { signCrmMiniAppTicket, readCrmMiniAppTicket } = await import("./miniAppTicket.js");

const ticket = signCrmMiniAppTicket({
  purpose: "crm-miniapp",
  telegramId: "7119952932",
  nonce: "abc123",
  exp: Date.now() + 60_000,
});

assert.ok(ticket);
const payload = readCrmMiniAppTicket(ticket);
assert.equal(payload.telegramId, "7119952932");
assert.equal(readCrmMiniAppTicket(`${ticket}x`), null);
assert.equal(
  readCrmMiniAppTicket(
    signCrmMiniAppTicket({
      purpose: "crm-miniapp",
      telegramId: "7119952932",
      nonce: "old",
      exp: Date.now() - 1000,
    })
  ),
  null
);

console.log("miniAppTicket.test.js ok");
