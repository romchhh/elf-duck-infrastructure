import express from "express";
import mongoose from "mongoose";
import {
  buildPushCampaignAnalytics,
  buildPushCampaignPromoApplications,
  getPeriodRange,
  BroadcastCampaign,
  User,
  requireCrmPushAdmin,
} from "./deps.js";
import { getWarsawDateKey, warsawLocalToUtc } from "../../lib/crm/datetime.js";
import { buildServiceReviewPushHistoryRows } from "../../lib/support/serviceReviewInvite.js";
import { extractCampaignAttributionProductKeys } from "../../lib/crm/analytics/pushAttributionProducts.js";
import { relayCampaignViaAccounts } from "../../lib/crm/relayPushViaAccounts.js";

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function campaignSource(row) {
  const explicit = String(row?.source || "").trim();
  if (
    explicit === "automation" ||
    explicit === "giveaway" ||
    explicit === "manual" ||
    explicit === "tegger"
  ) {
    return explicit;
  }
  const name = String(row?.name || "");
  if (row?.automation === true || /^Авто\s*·/.test(name)) return "automation";
  if (/^Розыгрыш\s*·/.test(name)) return "giveaway";
  return "manual";
}

function autoTitle(name) {
  const raw = String(name || "").trim();
  const match = raw.match(/^Авто\s*·\s*(.+?)(?:\s*·\s*\d{5,})?$/);
  if (!match) return raw || "Авто";
  return `Авто · ${String(match[1] || "").trim()}`;
}

const AUTOMATION_TRIGGER_LABELS = {
  first_purchase: "Авто · первая покупка",
  lead_followup: "Авто · лиды",
  cashback_expiring: "Авто · кэшбек сгорает",
  customer_sleeping: "Авто · спящий клиент",
  service_review_reward: "Авто · отзыв +15 zł",
};

function automationTriggerKey(row) {
  const explicit = String(row?.automationTrigger || "").trim();
  if (explicit && Object.prototype.hasOwnProperty.call(AUTOMATION_TRIGGER_LABELS, explicit)) {
    return explicit;
  }
  const title = autoTitle(row?.name || explicit).toLowerCase();
  if (title.includes("отзыв") || title.includes("+15")) return "service_review_reward";
  if (title.includes("кэшбек") || title.includes("кешбек")) return "cashback_expiring";
  if (title.includes("спящ")) return "customer_sleeping";
  if (title.includes("перв")) return "first_purchase";
  if (title.includes("лид")) return "lead_followup";
  return explicit || autoTitle(row?.name) || "automation";
}

function automationDisplayName(row) {
  const key = automationTriggerKey(row);
  return AUTOMATION_TRIGGER_LABELS[key] || autoTitle(row?.name) || "Авто";
}

function warsawDayRange(dayKey) {
  const [year, month, day] = String(dayKey || "")
    .split("-")
    .map((part) => Number(part));
  if (!year || !month || !day) return null;
  return {
    from: warsawLocalToUtc({ year, month, day, hour: 0, minute: 0, second: 0 }),
    to: warsawLocalToUtc({
      year,
      month,
      day: day + 1,
      hour: 0,
      minute: 0,
      second: 0,
    }),
  };
}

function automationBucket(row) {
  if (campaignSource(row) !== "automation") return "";
  const day =
    String(row?.automationDayKey || "").trim() ||
    getWarsawDateKey(row?.createdAt || row?.startedAt || new Date());
  const trigger = automationTriggerKey(row);
  return `${trigger}|${day}`;
}

async function resolveCampaignMembers(row) {
  if (!row) return [row];
  let members = [row];
  if (campaignSource(row) === "automation") {
    const dayKey =
      String(row.automationDayKey || "").trim() ||
      getWarsawDateKey(row.createdAt || row.startedAt || new Date());
    const range = warsawDayRange(dayKey);
    const title = autoTitle(row.name);
    if (range && title) {
      const found = await BroadcastCampaign.find({
        createdAt: { $gte: range.from, $lt: range.to },
        $or: [
          {
            automation: true,
            automationTrigger: String(row.automationTrigger || ""),
            automationDayKey: dayKey,
          },
          { name: { $regex: `^${escapeRegex(title)}` } },
        ],
      })
        .sort({ createdAt: -1 })
        .lean();
      if (found.length) members = found;
    }
  }
  return members;
}

function mergeDeliveryLogs(members) {
  return members
    .flatMap((item) => (Array.isArray(item.deliveryLog) ? item.deliveryLog : []))
    .sort((a, b) => new Date(b?.at || 0) - new Date(a?.at || 0));
}

function csvEscape(value) {
  const raw = String(value ?? "");
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function sendRecipientsCsv(res, filename, rows) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]+/g, "_")}"`
  );
  const header = ["telegram_id", "username"].map(csvEscape).join(",");
  const lines = rows.map(
    (row) => `${csvEscape(row.telegramId)},${csvEscape(row.username)}`
  );
  const body = [header, ...lines].join("\r\n");
  res.send(`\ufeff${body}\r\n`);
}

const AUTOMATION_STATUS_RANK = {
  running: 5,
  queued: 4,
  failed: 3,
  completed: 2,
  cancelled: 1,
};

function pickAutomationStatus(current, next) {
  const left = AUTOMATION_STATUS_RANK[String(current || "")] || 0;
  const right = AUTOMATION_STATUS_RANK[String(next || "")] || 0;
  return right > left ? next : current;
}

function newerTimestamp(left, right) {
  const a = left ? new Date(left).getTime() : NaN;
  const b = right ? new Date(right).getTime() : NaN;
  if (!Number.isFinite(a)) return right || null;
  if (!Number.isFinite(b)) return left || null;
  return b >= a ? right : left;
}

function olderTimestamp(left, right) {
  const a = left ? new Date(left).getTime() : NaN;
  const b = right ? new Date(right).getTime() : NaN;
  if (!Number.isFinite(a)) return right || null;
  if (!Number.isFinite(b)) return left || null;
  return b <= a ? right : left;
}

function mergeCampaignMetrics(target, row) {
  target.recipients += Number(row.recipients || 0);
  target.sent += Number(row.sent || 0);
  target.failed += Number(row.failed || 0);
  target.blocked += Number(row.blocked || 0);
  target.processed += Number(row.processed || 0);
  target.opened += Number(row.opened || 0);
  target.promoApplications += Number(row.promoApplications || 0);
  target.purchases += Number(row.purchases || 0);
  target.buyers += Number(row.buyers || 0);
  target.revenue += Number(row.revenue || 0);
  const base = Math.max(target.sent, target.recipients, 1);
  target.conversion = Number(((target.purchases / base) * 100).toFixed(1));
  target.notDelivered = Math.max(0, target.recipients - target.sent);
  target.accountSent = Number(target.accountSent || 0) + Number(row.accountSent || 0);
  target.accountFailed = Number(target.accountFailed || 0) + Number(row.accountFailed || 0);
  target.accountRecipients =
    Number(target.accountRecipients || 0) + Number(row.accountRecipients || 0);
  if (row.accountStatus === "running" || row.accountStatus === "queued") {
    target.accountStatus = row.accountStatus;
  } else if (!target.accountStatus) {
    target.accountStatus = String(row.accountStatus || "");
  }
  if (!target.accountError && row.accountError) {
    target.accountError = row.accountError;
  }
  if (row.relayViaAccounts) target.relayViaAccounts = true;
  target.status = pickAutomationStatus(target.status, row.status);
  target.startedAt = newerTimestamp(target.startedAt, row.startedAt);
  target.finishedAt = newerTimestamp(target.finishedAt, row.finishedAt);
  target.createdAt = newerTimestamp(target.createdAt, row.createdAt);
  target.firstAt = olderTimestamp(
    target.firstAt || target.startedAt || target.createdAt,
    row.startedAt || row.createdAt
  );
  if (!target.deliveryBotUsername && row.deliveryBotUsername) {
    target.deliveryBotUsername = row.deliveryBotUsername;
  }
}

function groupHistoryRows(rows) {
  // 1) Same trigger + day → one mailing row (as before).
  const dayRows = [];
  const dayGroups = new Map();

  for (const row of rows) {
    const bucket = row.source === "automation" ? automationBucket(row) : "";
    if (!bucket) {
      dayRows.push({ ...row, memberIds: [row.id] });
      continue;
    }

    const prev = dayGroups.get(bucket);
    if (!prev) {
      const trigger = automationTriggerKey(row);
      const next = {
        ...row,
        name: automationDisplayName(row),
        automationTrigger: trigger,
        memberIds: [row.id],
        firstAt: row.startedAt || row.createdAt || null,
      };
      dayGroups.set(bucket, next);
      dayRows.push(next);
      continue;
    }

    prev.memberIds.push(row.id);
    mergeCampaignMetrics(prev, row);
  }

  // 2) All days of one trigger → one parent row with expandable children.
  const out = [];
  const triggerGroups = new Map();

  for (const row of dayRows) {
    if (row.source !== "automation") {
      out.push(row);
      continue;
    }

    const trigger = automationTriggerKey(row);
    const key = `trigger:${trigger}`;
    const child = {
      ...row,
      name: automationDisplayName(row),
      isAutomationChild: true,
      automationTrigger: trigger,
    };
    const prev = triggerGroups.get(key);
    if (!prev) {
      const parent = {
        ...row,
        id: `auto-group:${encodeURIComponent(trigger)}`,
        name: automationDisplayName(row),
        automationTrigger: trigger,
        isAutomationGroup: true,
        runCount: 1,
        memberIds: [...(row.memberIds || [row.id])],
        children: [child],
        firstAt: row.firstAt || row.startedAt || row.createdAt || null,
      };
      triggerGroups.set(key, parent);
      out.push(parent);
      continue;
    }

    prev.children.push(child);
    prev.runCount = prev.children.length;
    prev.memberIds.push(...(row.memberIds || [row.id]));
    mergeCampaignMetrics(prev, row);
  }

  for (const parent of triggerGroups.values()) {
    parent.children.sort((a, b) => {
      const left = new Date(b.startedAt || b.createdAt || 0).getTime();
      const right = new Date(a.startedAt || a.createdAt || 0).getTime();
      return left - right;
    });
  }

  return out;
}

const router = express.Router();

router.get(
  "/push/campaigns",
  async (req, res) => {
    try {

        const range = getPeriodRange(
            req.query?.period || "month",
            req.query?.from || "",
            req.query?.to || ""
        );

      const limit =
        Math.min(
          1000,

          Math.max(
            1,

            Number(
              req.query?.limit ||
                500
            )
          )
        );

      const rows = await BroadcastCampaign.aggregate([
        {
          $match: {
            createdAt: {
              $gte: range.from,
              $lt: range.to,
            },
          },
        },
        { $sort: { createdAt: -1 } },
        { $limit: limit },
        {
          $addFields: {
            openedCount: {
              $size: { $ifNull: ["$openedTelegramIds", []] },
            },
            deliveryLogCount: {
              $size: { $ifNull: ["$deliveryLog", []] },
            },
          },
        },
        {
          $project: {
            deliveryLog: 0,
            recipientTelegramIds: 0,
            sentTelegramIds: 0,
            processedTelegramIds: 0,
            openedTelegramIds: 0,
            accountTargetIds: 0,
            accountJobs: 0,
          },
        },
      ]);

        const promoByCampaign = await buildPushCampaignPromoApplications(rows);
        const analyticsByCampaign = new Map(
          rows.map((row) => {
            const id = String(row?._id || "");
            const promo = promoByCampaign.get(id) || {
              promoApplications: 0,
              promoCodes: [],
            };
            return [
              id,
              {
                purchases: Number(row?.purchases || 0),
                buyers: Number(row?.buyers || 0),
                revenue: Number(row?.revenue || 0),
                conversion: Number(row?.conversion || 0),
                opened: Math.max(
                  Number(row?.opened || 0),
                  Number(row?.openedCount || 0)
                ),
                promoApplications: Number(promo.promoApplications || 0),
                promoCodes: Array.isArray(promo.promoCodes) ? promo.promoCodes : [],
                attributionProductKeys: extractCampaignAttributionProductKeys(row),
              },
            ];
          })
        );

            for (const row of rows) {
            const id =
                String(
                row?._id || ""
                );

            const analytics =
                analyticsByCampaign.get(
                id
                ) || {
                purchases: 0,
                buyers: 0,
                revenue: 0,
                conversion: 0,
                opened: 0,
                promoApplications: 0,
                };

            row.purchases = Number(analytics.purchases || 0);
            row.buyers = Number(analytics.buyers || 0);
            row.revenue = Number(analytics.revenue || 0);
            row.conversion = Number(analytics.conversion || 0);

            row.opened = Math.max(
              Number(analytics.opened || 0),
              Number(row?.opened || 0),
              Number(row?.openedCount || 0)
            );

            row.promoApplications = Number(
              analytics.promoApplications || 0
            );

            row.promoCodes = Array.isArray(analytics.promoCodes)
              ? analytics.promoCodes
              : [];
            }

            setImmediate(() => {
              buildPushCampaignAnalytics(rows)
                .then((fresh) => {
                  const updates = [];
                  for (const row of rows) {
                    const analytics = fresh.get(String(row?._id || ""));
                    if (!analytics) continue;
                    const purchases = Number(analytics.purchases || 0);
                    const buyers = Number(analytics.buyers || 0);
                    const revenue = Number(analytics.revenue || 0);
                    const conversion = Number(analytics.conversion || 0);
                    if (
                      Number(row?.purchases || 0) === purchases &&
                      Number(row?.buyers || 0) === buyers &&
                      Number(row?.revenue || 0) === revenue &&
                      Number(row?.conversion || 0) === conversion
                    ) {
                      continue;
                    }
                    updates.push({
                      updateOne: {
                        filter: { _id: row._id },
                        update: {
                          $set: { purchases, buyers, revenue, conversion },
                        },
                      },
                    });
                  }
                  if (!updates.length) return null;
                  return BroadcastCampaign.bulkWrite(updates);
                })
                .catch((error) => {
                  console.error("CRM push analytics persist error:", error);
                });
            });

      const historyRows = groupHistoryRows(
          rows.map((row) => {
            const recipients = Number(row?.recipients || 0);
            const sent = Number(row?.sent || 0);
            return {
              id:
                String(
                  row?._id ||
                    ""
                ),

              name:
                String(
                  row?.name ||
                    "Рассылка"
                ),

              source: campaignSource(row),

              relayViaAccounts: Boolean(row?.relayViaAccounts),

              relayMailingId: String(row?.relayMailingId || ""),

              accountSent: Number(row?.accountSent || 0),

              accountFailed: Number(row?.accountFailed || 0),

              accountRecipients: Number(row?.accountRecipients || 0),

              accountStatus: String(row?.accountStatus || ""),

              accountError: String(row?.accountError || ""),

              automation: campaignSource(row) === "automation",

              automationTrigger: String(row?.automationTrigger || "").trim(),

              automationDayKey: String(row?.automationDayKey || "").trim(),

              audience:
                String(
                  row?.audience ||
                    "all"
                ),

              status:
                String(
                  row?.status ||
                    "queued"
                ),

              recipients,

              processed:
                Number(
                  row?.processed ||
                    0
                ),

              sent,

              failed:
                Number(
                  row?.failed ||
                    0
                ),

              blocked:
                Number(
                  row?.blocked ||
                    0
                ),

              notDelivered: Math.max(0, recipients - sent),

              opened: Number(row?.opened || 0),

              promoApplications: Number(
                row?.promoApplications || 0
              ),

              promo:
                String(row?.message?.promo || "").trim() ||
                (Array.isArray(row?.promoCodes) && row.promoCodes[0]) ||
                "",

              purchases:
                Number(
                  row?.purchases ||
                    0
                ),

              buyers:

                  Number(

                      row?.buyers || 0

                  ),

              revenue:
                Number(
                  row?.revenue ||
                    0
                ),

              conversion:
                Number(
                  row?.conversion ||
                    0
                ),

              attributionProductKeys:
                analyticsByCampaign.get(String(row?._id || ""))
                  ?.attributionProductKeys || [],

              metricHints: {
                purchases: (() => {
                  const keys =
                    analyticsByCampaign.get(String(row?._id || ""))
                      ?.attributionProductKeys || [];
                  if (keys.length > 0) {
                    return `Заказы с товарами (${keys.join(", ")}), 7 дн. после рассылки`;
                  }
                  return "Любые покупки получателей, 7 дн. (last-touch)";
                })(),
                conversion: (() => {
                  const keys =
                    analyticsByCampaign.get(String(row?._id || ""))
                      ?.attributionProductKeys || [];
                  if (keys.length > 0) {
                    return "Доля получателей с заказом по товарам рассылки";
                  }
                  return "Конверсия в любую покупку";
                })(),
              },

              startedAt:
                row?.startedAt ||
                null,

              finishedAt:
                row?.finishedAt ||
                null,

              createdAt:
                row?.createdAt ||
                null,

              deliveryBotUsername: String(row?.deliveryBotUsername || "").trim(),

              lastErrors: Array.isArray(row?.lastErrors)
                ? row.lastErrors.slice(-10)
                : [],

              deliveryLogCount: Number(row?.deliveryLogCount || 0),
            };
          })
        );

      let serviceReviewRows = [];
      try {
        serviceReviewRows = await buildServiceReviewPushHistoryRows({
          from: range.from,
          to: range.to,
        });
      } catch (reviewStatsError) {
        console.error(
          "CRM service review reward history error:",
          reviewStatsError
        );
      }

      return res.json({
        ok: true,

        period: {
          key:
            range.key,

          from:
            range.from,

          to:
            range.to,
        },

        campaigns: [...serviceReviewRows, ...historyRows],
      });
    } catch (error) {
      console.error(
        "CRM push campaigns error:",
        error
      );

      return res
        .status(500)
        .json({
          ok: false,

          error:
            error?.message ||
            "CRM_PUSH_CAMPAIGNS_FAILED",
        });
    }
  }
);

function teggerIngestTokenOk(req) {
  const expected = String(process.env.TEGGER_CRM_INGEST_TOKEN || "").trim();
  const got = String(req.headers["x-tegger-ingest-token"] || "").trim();
  return Boolean(expected) && got === expected;
}

function teggerStatus(raw) {
  const status = String(raw || "").trim().toLowerCase();
  if (status === "running" || status === "queued") return status;
  if (status === "error" || status === "stopped") return "failed";
  if (status === "completed" || status === "done") return "completed";
  return "completed";
}

/** Усі запуски розіграшу Tegger зводяться в один рядок історії CRM. */
const TEGGER_RAZDAET_AGGREGATE_JOB_ID = "tegger-aggregated-elfduck-razdaet";

function isTeggerRazdaetName(name) {
  const text = String(name || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  return (
    /razda|rozdaje|разда|розда/.test(text) ||
    (/elfduck/.test(text) && /2\s*000|2000|4\s*000|4000/.test(text))
  );
}

function resolveTeggerJobId(name, jobId) {
  if (isTeggerRazdaetName(name)) return TEGGER_RAZDAET_AGGREGATE_JOB_ID;
  return String(jobId || "").trim();
}

function normalizeTeggerUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .replace(/^https?:\/\/t\.me\//i, "")
    .split(/[/?#]/)[0]
    .trim();
}

router.post("/push/tegger-ingest", async (req, res) => {
  try {
    if (!teggerIngestTokenOk(req)) {
      return res.status(401).json({ ok: false, error: "TEGGER_INGEST_FORBIDDEN" });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const rawJobId = String(body.jobId || "").trim();
    if (!rawJobId) {
      return res.status(400).json({ ok: false, error: "TEGGER_JOB_ID_REQUIRED" });
    }

    const nameRaw = String(body.name || "").trim().slice(0, 140) || "Тегер";
    const jobId = resolveTeggerJobId(nameRaw, rawJobId);
    const isAggregate = jobId === TEGGER_RAZDAET_AGGREGATE_JOB_ID;
    const name = isAggregate ? "ELFDUCK РАЗДАЁТ ДЕНЬГИ 💸" : nameRaw;

    const mentioned = [
      ...new Set(
        (Array.isArray(body.mentioned) ? body.mentioned : [])
          .map((value) => normalizeTeggerUsername(value))
          .filter(Boolean)
      ),
    ];
    const crmCampaignId = String(body.crmCampaignId || "").trim();

    const failedRows = (Array.isArray(body.failed) ? body.failed : [])
      .map((row) => {
        if (typeof row === "string") {
          const text = String(row || "").trim();
          const match = text.match(/^@?([A-Za-z0-9_]{3,64})\s*:\s*(.+)$/);
          if (match) {
            return {
              username: match[1],
              error: String(match[2] || "ошибка").trim().slice(0, 180),
            };
          }
          return {
            username: normalizeTeggerUsername(text),
            error: "ошибка",
          };
        }
        return {
          username: normalizeTeggerUsername(row?.username || ""),
          error: String(row?.error || "ошибка").trim().slice(0, 180),
        };
      })
      .filter((row) => row.username);

    if (mongoose.Types.ObjectId.isValid(crmCampaignId)) {
      const parent = await BroadcastCampaign.findById(crmCampaignId)
        .select({ source: 1, relayMailingId: 1, accountJobs: 1 })
        .lean();
      if (parent && String(parent.source || "") !== "tegger") {
        const jobSent = mentioned.length;
        const jobFailed = failedRows.length;
        const jobRecipients = Math.max(
          Number(body.total || 0) || 0,
          jobSent + jobFailed
        );
        const jobStatus = teggerStatus(body.status);
        const jobs =
          parent.accountJobs && typeof parent.accountJobs === "object"
            ? { ...parent.accountJobs }
            : {};
        jobs[rawJobId] = {
          sent: jobSent,
          failed: jobFailed,
          recipients: jobRecipients,
          status: jobStatus,
        };
        const totals = Object.values(jobs).reduce(
          (sum, job) => {
            sum.sent += Number(job?.sent || 0);
            sum.failed += Number(job?.failed || 0);
            sum.recipients += Number(job?.recipients || 0);
            if (job?.status === "running" || job?.status === "queued") sum.live += 1;
            if (job?.status === "failed") sum.broken += 1;
            return sum;
          },
          { sent: 0, failed: 0, recipients: 0, live: 0, broken: 0 }
        );
        const accountStatus = totals.live
          ? "running"
          : totals.broken && totals.broken === Object.keys(jobs).length
            ? "failed"
            : "completed";
        const accountSent = totals.sent;
        const accountFailed = totals.failed;
        const accountRecipients = totals.recipients;
        await BroadcastCampaign.updateOne(
          { _id: crmCampaignId },
          {
            $set: {
              relayViaAccounts: true,
              relayMailingId:
                String(parent.relayMailingId || "").trim() ||
                rawJobId.replace(/^mailing-/, ""),
              accountJobs: jobs,
              accountSent,
              accountFailed,
              accountRecipients,
              accountStatus,
              accountError:
                accountStatus === "failed"
                  ? String(failedRows[0]?.error || body.error || "").slice(0, 240)
                  : "",
            },
          }
        );
        return res.json({
          ok: true,
          attached: true,
          id: crmCampaignId,
          jobId: rawJobId,
          sent: accountSent,
          failed: accountFailed,
          recipients: accountRecipients,
        });
      }
    }

    const existing = await BroadcastCampaign.findOne({ teggerJobId: jobId }).lean();
    const prevOk = new Map();
    const prevFail = new Map();
    for (const entry of existing?.deliveryLog || []) {
      const username = normalizeTeggerUsername(entry?.username || entry?.telegramId || "");
      if (!username) continue;
      if (entry?.ok) prevOk.set(username.toLowerCase(), username);
      else prevFail.set(username.toLowerCase(), {
        username,
        error: String(entry?.error || "ошибка").slice(0, 180),
      });
    }
    for (const username of existing?.sentTelegramIds || []) {
      const safe = normalizeTeggerUsername(username);
      if (safe) prevOk.set(safe.toLowerCase(), safe);
    }

    for (const username of mentioned) {
      const key = username.toLowerCase();
      prevOk.set(key, username);
      prevFail.delete(key);
    }
    for (const row of failedRows) {
      const key = row.username.toLowerCase();
      if (prevOk.has(key)) continue;
      prevFail.set(key, row);
    }

    const mergedMentioned = [...prevOk.values()];
    const mergedFailed = [...prevFail.values()];
    const lockedSent = isAggregate
      ? Math.max(1897, Number(existing?.sent || 0), mergedMentioned.length)
      : mergedMentioned.length;
    const audience = Math.max(
      Number(body.total || 0) || 0,
      Number(existing?.recipients || 0),
      lockedSent,
      mergedMentioned.length + mergedFailed.length
    );
    const now = new Date();
    const startedAt = body.startedAt ? new Date(body.startedAt) : null;
    const finishedAt = body.finishedAt ? new Date(body.finishedAt) : null;
    const sender =
      String(body.sender || existing?.deliveryBotUsername || "")
        .trim()
        .replace(/^@/, "") || "tegger";

    const deliveryLog = [
      ...mergedMentioned.map((username) => ({
        telegramId: username,
        username,
        botUsername: sender,
        ok: true,
        error: "",
        at: finishedAt || now,
      })),
      ...mergedFailed.map((row) => ({
        telegramId: row.username,
        username: row.username,
        botUsername: sender,
        ok: false,
        error: row.error,
        at: finishedAt || now,
      })),
    ];

    const prevStarted = existing?.startedAt ? new Date(existing.startedAt) : null;
    const nextStarted =
      startedAt && Number.isFinite(startedAt.getTime())
        ? prevStarted && Number.isFinite(prevStarted.getTime())
          ? new Date(Math.min(prevStarted.getTime(), startedAt.getTime()))
          : startedAt
        : prevStarted || now;

    const update = {
      name,
      source: "tegger",
      teggerJobId: jobId,
      audience: "usernames",
      automation: false,
      status: isAggregate ? "done" : teggerStatus(body.status),
      recipients: audience,
      processed: Math.max(audience, lockedSent + mergedFailed.length),
      sent: lockedSent,
      failed: Math.max(0, audience - lockedSent),
      blocked: 0,
      deliveryBotUsername: sender,
      recipientTelegramIds: deliveryLog.map((row) => row.telegramId),
      sentTelegramIds: mergedMentioned,
      deliveryLog,
      lastErrors: mergedFailed
        .slice(0, 20)
        .map((row) => `@${row.username}: ${row.error}`),
      startedAt: nextStarted,
      finishedAt:
        finishedAt && Number.isFinite(finishedAt.getTime())
          ? finishedAt
          : existing?.finishedAt || now,
    };

    const saved = await BroadcastCampaign.findOneAndUpdate(
      { teggerJobId: jobId },
      { $set: update },
      { upsert: true, new: true, setDefaultsOnInsert: true, timestamps: true }
    ).lean();

    if (isAggregate) {
      await BroadcastCampaign.deleteMany({
        source: "tegger",
        teggerJobId: { $ne: TEGGER_RAZDAET_AGGREGATE_JOB_ID },
        $or: [
          { name: { $regex: /разда|розда|rozdaje|razda|2\s*000|2000|4\s*000|4000/i } },
          { teggerJobId: { $regex: /^tegger-backfill-razdaet/i } },
        ],
      });
    }

    return res.json({
      ok: true,
      id: String(saved?._id || ""),
      jobId,
      sent: lockedSent,
      failed: Math.max(0, audience - lockedSent),
      recipients: audience,
    });
  } catch (error) {
    console.error("POST /crm/push/tegger-ingest error:", error);
    return res.status(500).json({ ok: false, error: "TEGGER_INGEST_FAILED" });
  }
});

router.get("/push/campaigns/active", async (_req, res) => {
  try {
    const rows = await BroadcastCampaign.find({
      $or: [
        { status: { $in: ["queued", "running"] } },
        { accountStatus: { $in: ["queued", "running"] } },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .select({
        name: 1,
        status: 1,
        source: 1,
        audience: 1,
        automation: 1,
        recipients: 1,
        processed: 1,
        sent: 1,
        failed: 1,
        blocked: 1,
        relayViaAccounts: 1,
        accountStatus: 1,
        accountSent: 1,
        accountFailed: 1,
        accountRecipients: 1,
        startedAt: 1,
        createdAt: 1,
      })
      .lean();

    return res.json({
      ok: true,
      campaigns: rows.map((row) => ({
        id: String(row?._id || ""),
        name: String(row?.name || "Рассылка"),
        source: campaignSource(row),
        audience: String(row?.audience || "all"),
        automation: campaignSource(row) === "automation",
        status: String(row?.status || "queued"),
        recipients: Number(row?.recipients || 0),
        processed: Number(row?.processed || 0),
        sent: Number(row?.sent || 0),
        failed: Number(row?.failed || 0),
        blocked: Number(row?.blocked || 0),
        relayViaAccounts: Boolean(row?.relayViaAccounts),
        accountStatus: String(row?.accountStatus || ""),
        accountSent: Number(row?.accountSent || 0),
        accountFailed: Number(row?.accountFailed || 0),
        accountRecipients: Number(row?.accountRecipients || 0),
        startedAt: row?.startedAt || null,
        createdAt: row?.createdAt || null,
      })),
    });
  } catch (error) {
    console.error("CRM push active campaigns error:", error);
    return res.status(500).json({
      ok: false,
      error: error?.message || "CRM_PUSH_ACTIVE_FAILED",
    });
  }
});

router.get(
  "/push/campaigns/:id",
  requireCrmPushAdmin,
  async (req, res) => {
    try {
      const id = String(req.params?.id || "").trim();
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          ok: false,
          error: "CAMPAIGN_ID_REQUIRED",
        });
      }

      const row = await BroadcastCampaign.findById(id).lean();
      if (!row) {
        return res.status(404).json({
          ok: false,
          error: "CAMPAIGN_NOT_FOUND",
        });
      }

      const members = await resolveCampaignMembers(row);
      const fullDeliveryLog = mergeDeliveryLogs(members);
      const deliveryLog = fullDeliveryLog.slice(0, 500);
      const sum = (field) =>
        members.reduce((total, item) => total + Number(item?.[field] || 0), 0);

      const recipientTelegramIds = [
        ...new Set(
          members
            .flatMap((item) => item.recipientTelegramIds || [])
            .map((value) => String(value || "").trim())
            .filter(Boolean)
        ),
      ];
      const sentTelegramIds = new Set(
        members
          .flatMap((item) => item.sentTelegramIds || [])
          .map((value) => String(value || "").trim())
          .filter(Boolean)
      );
      const recipientsTotal = sum("recipients");
      const sentTotal = sum("sent");
      const notDeliveredCount = Math.max(0, recipientsTotal - sentTotal);

      return res.json({
        ok: true,
        campaign: {
          id: String(row._id),
          name: autoTitle(row.name) || String(row.name || "Рассылка"),
          source: campaignSource(row),
          status: String(row.status || "queued"),
          audience: String(row.audience || "all"),
          filters: row.filters || {},
          message: row.message || {},
          recipients: recipientsTotal,
          processed: sum("processed"),
          sent: sentTotal,
          failed: sum("failed"),
          blocked: sum("blocked"),
          notDelivered: notDeliveredCount,
          deliveryLogTruncated: fullDeliveryLog.length > 500,
          deliveryBotUsername: String(
            members.find((item) => item.deliveryBotUsername)?.deliveryBotUsername || ""
          ).trim(),
          recipientTelegramIds,
          sentTelegramIds: [...sentTelegramIds],
          lastErrors: members
            .flatMap((item) => item.lastErrors || [])
            .slice(-20),
          deliveryLog,
          startedAt: row.startedAt || null,
          finishedAt: row.finishedAt || null,
          createdAt: row.createdAt || null,
        },
      });
    } catch (error) {
      console.error("GET /crm/push/campaigns/:id error:", error);
      return res.status(500).json({
        ok: false,
        error: "CRM_PUSH_CAMPAIGN_LOAD_FAILED",
      });
    }
  }
);

router.get(
  "/push/campaigns/:id/export",
  requireCrmPushAdmin,
  async (req, res) => {
    try {
      const id = String(req.params?.id || "").trim();
      const kind = String(req.query?.kind || "ok").trim().toLowerCase();
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          ok: false,
          error: "CAMPAIGN_ID_REQUIRED",
        });
      }
      if (kind !== "ok" && kind !== "failed") {
        return res.status(400).json({
          ok: false,
          error: "EXPORT_KIND_INVALID",
        });
      }

      const row = await BroadcastCampaign.findById(id).lean();
      if (!row) {
        return res.status(404).json({
          ok: false,
          error: "CAMPAIGN_NOT_FOUND",
        });
      }

      const members = await resolveCampaignMembers(row);
      const fullDeliveryLog = mergeDeliveryLogs(members);

      const recipientTelegramIds = [
        ...new Set(
          members
            .flatMap((item) => item.recipientTelegramIds || [])
            .map((value) => String(value || "").trim())
            .filter(Boolean)
        ),
      ];
      const sentTelegramIds = new Set(
        members
          .flatMap((item) => item.sentTelegramIds || [])
          .map((value) => String(value || "").trim())
          .filter(Boolean)
      );

      let targetIds = [];
      if (kind === "ok") {
        targetIds = [...sentTelegramIds];
      } else {
        const failed = new Set();
        for (const rid of recipientTelegramIds) {
          if (!sentTelegramIds.has(rid)) {
            failed.add(rid);
          }
        }
        if (!failed.size && fullDeliveryLog.length) {
          for (const entry of fullDeliveryLog) {
            if (entry && entry.ok === false) {
              const tid = String(entry.telegramId || "").trim();
              if (tid) failed.add(tid);
            }
          }
        }
        targetIds = [...failed];
      }

      const usernameById = new Map();
      if (targetIds.length > 0) {
        const profiles = await User.find({
          telegramId: { $in: targetIds },
        })
          .select({ telegramId: 1, username: 1 })
          .lean();
        for (const profile of profiles) {
          const tid = String(profile?.telegramId || "").trim();
          if (!tid) continue;
          usernameById.set(
            tid,
            String(profile?.username || "").trim()
          );
        }
      }

      const logUsernameById = new Map();
      for (const entry of fullDeliveryLog) {
        const tid = String(entry?.telegramId || "").trim();
        const uname = String(entry?.username || "").trim();
        if (tid && uname) logUsernameById.set(tid, uname);
      }

      const rows = targetIds.map((telegramId) => {
        const fromUser = usernameById.get(telegramId) || "";
        const fromLog = logUsernameById.get(telegramId) || "";
        const username =
          fromUser ||
          fromLog ||
          (campaignSource(row) === "tegger" ? telegramId : "");
        return { telegramId, username };
      });

      const safeName =
        String(row?.name || "campaign")
          .replace(/[^\w\-\u0400-\u04FF]+/g, "_")
          .slice(0, 60) || "campaign";
      const filename =
        kind === "ok"
          ? `push_${safeName}_${id}_ok.csv`
          : `push_${safeName}_${id}_not_delivered.csv`;

      return sendRecipientsCsv(res, filename, rows);
    } catch (error) {
      console.error("GET /crm/push/campaigns/:id/export error:", error);
      return res.status(500).json({
        ok: false,
        error: "CRM_PUSH_CAMPAIGN_EXPORT_FAILED",
      });
    }
  }
);

router.post(
  "/push/campaigns/:id/stop",
  requireCrmPushAdmin,
  async (req, res) => {
    try {
      const { stopPushCampaign, stopAllActiveTeggerMailings } = await import(
        "../../lib/crm/stopPushCampaign.js"
      );
      const stopAll = String(req.body?.allTegger || "").trim() === "1";
      let teggerSweep = null;
      if (stopAll) {
        teggerSweep = await stopAllActiveTeggerMailings();
      }
      const result = await stopPushCampaign(req.params?.id);
      if (!result.ok) {
        return res.status(result.status || 500).json({
          ok: false,
          error: result.error || "CAMPAIGN_STOP_FAILED",
        });
      }
      return res.json({ ...result, teggerSweep });
    } catch (error) {
      console.error("POST /push/campaigns/:id/stop error:", error);
      return res.status(500).json({ ok: false, error: "CAMPAIGN_STOP_FAILED" });
    }
  }
);

router.post(
  "/push/campaigns/:id/relay-accounts",
  requireCrmPushAdmin,
  async (req, res) => {
    try {
      const result = await relayCampaignViaAccounts(req.params?.id);
      if (!result.ok) {
        return res.status(result.status || 500).json({
          ok: false,
          error: result.error || "RELAY_ACCOUNTS_FAILED",
        });
      }
      return res.json(result);
    } catch (error) {
      console.error("POST relay-accounts error:", error);
      return res.status(500).json({ ok: false, error: "RELAY_ACCOUNTS_FAILED" });
    }
  }
);

router.delete(
  "/push/campaigns/:id",
  requireCrmPushAdmin,
  async (req, res) => {
    try {
      const id = String(req.params?.id || "").trim();
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({
          ok: false,
          error: "CAMPAIGN_ID_REQUIRED",
        });
      }

      const campaign = await BroadcastCampaign.findById(id)
        .select({ status: 1 })
        .lean();

      if (!campaign) {
        return res.status(404).json({
          ok: false,
          error: "CAMPAIGN_NOT_FOUND",
        });
      }

      if (campaign.status === "running" || campaign.status === "queued") {
        return res.status(409).json({
          ok: false,
          error: "CAMPAIGN_STILL_RUNNING",
        });
      }

      await BroadcastCampaign.deleteOne({ _id: campaign._id });

      return res.json({ ok: true, id });
    } catch (error) {
      console.error("DELETE /crm/push/campaigns/:id error:", error);
      return res.status(500).json({
        ok: false,
        error: "CRM_PUSH_CAMPAIGN_DELETE_FAILED",
      });
    }
  }
);

router.delete(
  "/push/campaigns",
  requireCrmPushAdmin,
  async (req, res) => {
    try {
      const range = getPeriodRange(
        req.query?.period || "all",
        req.query?.from || "",
        req.query?.to || ""
      );

      const filter =
        range.key === "all"
          ? {}
          : {
              createdAt: {
                $gte: range.from,
                $lt: range.to,
              },
            };

      const result = await BroadcastCampaign.deleteMany(filter);

      return res.json({
        ok: true,
        deletedCount: Number(result?.deletedCount || 0),
      });
    } catch (error) {
      console.error("DELETE /crm/push/campaigns error:", error);
      return res.status(500).json({
        ok: false,
        error: "CRM_PUSH_CAMPAIGNS_CLEAR_FAILED",
      });
    }
  }
);

export default router;
