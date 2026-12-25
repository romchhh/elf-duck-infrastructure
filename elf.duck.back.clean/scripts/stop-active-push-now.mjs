/**
 * Одноразова зупинка активних ЛС-розсилок на Tegger (публічний URL + сесія адміна).
 * Використовує змінні з .env: TEGGER_ADMIN_USERNAME, TEGGER_ADMIN_PASSWORD, TEGGER_PUBLIC_URL.
 */
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });
dotenv.config({ path: path.join(root, "..", ".env") });

const base = String(
  process.env.TEGGER_PUBLIC_URL || "https://tegger.telebots.site"
).replace(/\/$/, "");

async function teggerLogin() {
  const username = String(process.env.TEGGER_ADMIN_USERNAME || "").trim();
  const password = String(process.env.TEGGER_ADMIN_PASSWORD || "").trim();
  if (!username || !password) {
    throw new Error("Задай TEGGER_ADMIN_USERNAME і TEGGER_ADMIN_PASSWORD у .env");
  }
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const cookie = response.headers.getSetCookie?.() || [];
  const session = cookie.find((row) => row.startsWith("tegger_session="));
  if (!response.ok || !session) {
    const body = await response.text();
    throw new Error(`Tegger login failed ${response.status}: ${body.slice(0, 200)}`);
  }
  return session.split(";")[0];
}

async function stopViaTeggerUi(cookie) {
  const listRes = await fetch(`${base}/api/mailings?limit=50`, {
    headers: { Cookie: cookie },
  });
  const items = await listRes.json();
  if (!listRes.ok) {
    throw new Error(`List mailings failed ${listRes.status}`);
  }
  const running = (Array.isArray(items) ? items : []).filter((row) =>
    ["running", "stopping"].includes(String(row?.status || ""))
  );
  const stopped = [];
  for (const row of running) {
    const id = String(row.id || "").trim();
    if (!id) continue;
    const stopRes = await fetch(`${base}/api/mailings/${encodeURIComponent(id)}/stop`, {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const payload = await stopRes.json().catch(() => ({}));
    stopped.push({ id, status: stopRes.status, payload });
  }
  return { running: running.map((r) => ({ id: r.id, status: r.status })), stopped };
}

async function stopViaInternalToken() {
  const token = String(process.env.TEGGER_CRM_INGEST_TOKEN || "").trim();
  const internalBase = String(process.env.TEGGER_API_URL || base).replace(/\/$/, "");
  if (!token) return { skipped: true };
  const response = await fetch(`${internalBase}/api/internal/mailings/stop-active`, {
    method: "POST",
    headers: { "x-tegger-ingest-token": token },
  });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
}

async function markMongoStopped() {
  await mongoose.connect(process.env.MONGODB_URI);
  const runningBot = await mongoose.connection.collection("broadcastcampaigns").find({
    status: { $in: ["running", "queued"] },
  }).toArray();
  const runningAcc = await mongoose.connection.collection("broadcastcampaigns").find({
    accountStatus: { $in: ["running", "queued", "stopping"] },
  }).toArray();
  const now = new Date();
  const ids = [...new Set([...runningBot, ...runningAcc].map((r) => String(r._id)))];
  if (ids.length) {
    await mongoose.connection.collection("broadcastcampaigns").updateMany(
      { _id: { $in: runningBot.map((r) => r._id).concat(runningAcc.map((r) => r._id)) } },
      {
        $set: {
          accountStatus: "failed",
          accountError: "Зупинено вручну",
          cancelReason: "stopped_by_admin",
          cancelledAt: now,
        },
      }
    );
    await mongoose.connection.collection("broadcastcampaigns").updateMany(
      { status: { $in: ["running", "queued"] } },
      { $set: { status: "cancelled", finishedAt: now } }
    );
  }
  await mongoose.disconnect();
  return { mongoIds: ids, runningBot: runningBot.length, runningAcc: runningAcc.length };
}

const internal = await stopViaInternalToken();
console.log("internal", JSON.stringify(internal));

const cookie = await teggerLogin();
const ui = await stopViaTeggerUi(cookie);
console.log("tegger-ui", JSON.stringify(ui));

const mongo = await markMongoStopped();
console.log("mongo", JSON.stringify(mongo));