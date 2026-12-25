import BroadcastCampaign from "../../models/BroadcastCampaign.js";

async function stopTeggerMailing(mailingId) {
  const id = String(mailingId || "").trim();
  if (!id) return { ok: false, skipped: true };

  const base = String(
    process.env.TEGGER_API_URL || "http://tegger-api:8000"
  ).replace(/\/$/, "");
  const token = String(process.env.TEGGER_CRM_INGEST_TOKEN || "").trim();
  if (!token) {
    return { ok: false, error: "TEGGER_CRM_INGEST_TOKEN_MISSING" };
  }

  const response = await fetch(
    `${base}/api/internal/mailings/${encodeURIComponent(id)}/stop`,
    {
      method: "POST",
      headers: { "x-tegger-ingest-token": token },
    }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: String(payload?.detail || payload?.error || "TEGGER_STOP_FAILED"),
    };
  }
  return { ok: true, id, payload };
}

/**
 * Зупинити бот-розсилку (cancelled у Mongo) і активні ЛС-джоби Tegger.
 */
export async function stopPushCampaign(campaignId) {
  const id = String(campaignId || "").trim();
  if (!id) {
    return { ok: false, status: 400, error: "CAMPAIGN_ID_REQUIRED" };
  }

  const campaign = await BroadcastCampaign.findById(id).lean();
  if (!campaign) {
    return { ok: false, status: 404, error: "CAMPAIGN_NOT_FOUND" };
  }

  const mailingIds = new Set();
  const relayId = String(campaign.relayMailingId || "").trim();
  if (relayId) mailingIds.add(relayId);
  const jobs =
    campaign.accountJobs && typeof campaign.accountJobs === "object"
      ? campaign.accountJobs
      : {};
  for (const jobId of Object.keys(jobs)) {
    const key = String(jobId || "").trim();
    if (key) mailingIds.add(key.replace(/^mailing-/, ""));
  }

  const relayStops = [];
  for (const mailingId of mailingIds) {
    relayStops.push(await stopTeggerMailing(mailingId));
  }

  const now = new Date();
  const status = String(campaign.status || "");
  const set = {
    accountStatus: "failed",
    accountError: "Зупинено вручну",
    cancelReason: "stopped_by_admin",
    cancelledAt: now,
  };
  if (status === "running" || status === "queued") {
    set.status = "cancelled";
    set.finishedAt = now;
  }

  await BroadcastCampaign.updateOne({ _id: campaign._id }, { $set: set });

  return {
    ok: true,
    status: 200,
    id,
    botWasActive: status === "running" || status === "queued",
    relayStops,
  };
}

export async function stopAllActiveTeggerMailings() {
  const base = String(
    process.env.TEGGER_API_URL || "http://tegger-api:8000"
  ).replace(/\/$/, "");
  const token = String(process.env.TEGGER_CRM_INGEST_TOKEN || "").trim();
  if (!token) {
    return { ok: false, error: "TEGGER_CRM_INGEST_TOKEN_MISSING" };
  }
  const response = await fetch(`${base}/api/internal/mailings/stop-active`, {
    method: "POST",
    headers: { "x-tegger-ingest-token": token },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: String(payload?.detail || payload?.error || "TEGGER_STOP_ACTIVE_FAILED"),
    };
  }
  return { ok: true, payload };
}