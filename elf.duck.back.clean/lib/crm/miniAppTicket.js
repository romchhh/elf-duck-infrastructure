import crypto from "crypto";
import CrmMiniAppTicket from "../../models/CrmMiniAppTicket.js";
import { getCrmSessionSecret } from "./session.js";

export const CRM_MINIAPP_TICKET_TTL_MS = 10 * 60 * 1000;

function encodePayload(payload) {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function signEncoded(encoded, secret) {
  return crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
}

export function signCrmMiniAppTicket(payload) {
  const secret = getCrmSessionSecret();
  if (!secret) return "";
  const encoded = encodePayload(payload);
  return `${encoded}.${signEncoded(encoded, secret)}`;
}

export function readCrmMiniAppTicket(ticket) {
  const secret = getCrmSessionSecret();
  const raw = String(ticket || "").trim();
  if (!secret || !raw) return null;

  const [encoded, signature] = raw.split(".");
  if (!encoded || !signature) return null;

  const expected = signEncoded(encoded, secret);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (payload?.purpose !== "crm-miniapp") return null;
    if (!payload?.telegramId || !payload?.nonce || !payload?.exp) return null;
    if (Number(payload.exp) <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function issueCrmMiniAppTicket(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return null;

  const nonce = crypto.randomBytes(16).toString("hex");
  const exp = Date.now() + CRM_MINIAPP_TICKET_TTL_MS;
  const ticket = signCrmMiniAppTicket({
    purpose: "crm-miniapp",
    telegramId: id,
    nonce,
    exp,
  });
  if (!ticket) return null;

  await CrmMiniAppTicket.create({
    nonce,
    telegramId: id,
    expiresAt: new Date(exp),
    usedAt: null,
  });

  return { ticket, expiresInMs: CRM_MINIAPP_TICKET_TTL_MS };
}

export async function consumeCrmMiniAppTicket(ticket) {
  const payload = readCrmMiniAppTicket(ticket);
  if (!payload) return null;

  const used = await CrmMiniAppTicket.findOneAndUpdate(
    {
      nonce: String(payload.nonce),
      telegramId: String(payload.telegramId),
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } },
    { new: true }
  );

  if (!used) return null;
  return payload;
}
