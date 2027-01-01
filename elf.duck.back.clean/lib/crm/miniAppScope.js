import {
  encodeDashboardLocationIds,
  listDashboardLocationIds,
  normalizeDashboardLocationId,
} from "./sales.js";
import { resolveManagerAnalyticsScope } from "./adminBotAnalyticsScope.js";
import { isServerSuperAdminTelegramId } from "../server/helpers/chunk13.js";
import { readCrmSessionFromRequest } from "./session.js";

function parseIdList(raw) {
  return String(raw || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function isServerAdminTelegramId(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) return false;
  return (
    isServerSuperAdminTelegramId(id) ||
    parseIdList(process.env.ADMIN_IDS).includes(id)
  );
}

export function locationIdsFromAnalyticsScope(scope) {
  if (!scope) return null;
  const ids = (Array.isArray(scope.pickupPointIds) ? scope.pickupPointIds : [])
    .map((id) => `pickup:${String(id || "").trim()}`)
    .filter((id) => id !== "pickup:");
  if (scope.includeDelivery) {
    ids.push("delivery:courier", "delivery:inpost");
  }
  return Array.from(new Set(ids));
}

export async function resolveCrmTelegramAccess(telegramId) {
  const id = String(telegramId || "").trim();
  if (!id) {
    return { allowed: false, scope: null, miniApp: true };
  }

  if (isServerSuperAdminTelegramId(id)) {
    return {
      allowed: true,
      miniApp: true,
      scope: null,
    };
  }

  const analyticsScope = await resolveManagerAnalyticsScope(id);
  if (analyticsScope) {
    return {
      allowed: true,
      miniApp: true,
      scope: {
        pickupPointIds: analyticsScope.pickupPointIds || [],
        includeDelivery: Boolean(analyticsScope.includeDelivery),
        labels: analyticsScope.labels || [],
        locationIds: locationIdsFromAnalyticsScope(analyticsScope) || [],
      },
    };
  }

  if (isServerAdminTelegramId(id)) {
    return {
      allowed: true,
      miniApp: true,
      scope: null,
    };
  }

  return { allowed: false, scope: null, miniApp: true };
}

export function getCrmRequestScope(req) {
  const payload = readCrmSessionFromRequest(req);
  if (!payload?.scope) return null;
  return payload.scope;
}

export function isCrmMiniAppSession(req) {
  const payload = readCrmSessionFromRequest(req);
  return Boolean(payload?.miniApp);
}

export function resolveScopedDashboardLocation(requestedLocation, scope) {
  const allowed = locationIdsFromAnalyticsScope(scope);
  if (!allowed) {
    return normalizeDashboardLocationId(requestedLocation || "all");
  }

  const requested = normalizeDashboardLocationId(requestedLocation || "all");
  if (requested !== "all" && allowed.includes(requested)) {
    return requested;
  }

  return encodeDashboardLocationIds(allowed);
}

export function filterLocationOptionsForScope(options, scope) {
  const allowed = locationIdsFromAnalyticsScope(scope);
  if (!allowed) return options;

  const allowedSet = new Set(allowed);
  const rows = (Array.isArray(options) ? options : []).filter((option) =>
    allowedSet.has(String(option?.id || ""))
  );

  if (allowed.length > 1) {
    return [
      {
        id: "all",
        name: scope?.labels?.length
          ? scope.labels.join(", ")
          : "Мои точки",
        type: "all",
      },
      ...rows,
    ];
  }

  return rows.length
    ? rows
    : allowed.map((id) => ({
        id,
        name: scope?.labels?.[0] || "Точка",
        type: id.startsWith("pickup:") ? "pickup" : "delivery",
      }));
}

export function filterLocationRowsForScope(rows, scope) {
  const allowed = locationIdsFromAnalyticsScope(scope);
  if (!allowed) return rows;
  const allowedSet = new Set(allowed);
  return (Array.isArray(rows) ? rows : []).filter((row) =>
    allowedSet.has(String(row?.id || row?._id || ""))
  );
}

export function orderMatchesCrmScope(order, scope) {
  const allowed = locationIdsFromAnalyticsScope(scope);
  if (!allowed) return true;
  const locationId = resolveOrderLocationId(order);
  return allowed.includes(locationId);
}

export function resolveOrderLocationId(order) {
  const pickupId = String(
    order?.pickupPointId?._id || order?.pickupPointId || ""
  ).trim();
  if (order?.deliveryType === "pickup" && pickupId) {
    return `pickup:${pickupId}`;
  }
  if (order?.deliveryType === "delivery" && order?.deliveryMethod === "courier") {
    return "delivery:courier";
  }
  if (order?.deliveryType === "delivery" && order?.deliveryMethod === "inpost") {
    return "delivery:inpost";
  }
  if (order?.deliveryType === "delivery" && order?.deliveryMethod === "dpd") {
    return "delivery:dpd";
  }
  return "other";
}

export function isAllowedScopedCrmPath(req) {
  const path = String(req.path || "");
  const method = String(req.method || "GET").toUpperCase();
  if (method !== "GET") return false;
  if (path === "/dashboard" || path === "/orders" || path === "/customers") {
    return true;
  }
  if (/^\/customers\/[^/]+$/.test(path)) return true;
  if (/^\/customers\/[^/]+\/card$/.test(path)) return true;
  return false;
}

export function sessionPublicScope(payload) {
  if (!payload) {
    return {
      miniApp: false,
      pointScoped: false,
      labels: [],
      locationIds: [],
    };
  }

  const scope = payload.scope || null;
  return {
    miniApp: Boolean(payload.miniApp),
    pointScoped: Boolean(scope),
    labels: Array.isArray(scope?.labels) ? scope.labels : [],
    locationIds: Array.isArray(scope?.locationIds)
      ? scope.locationIds
      : locationIdsFromAnalyticsScope(scope) || [],
    telegramId: String(payload.telegramId || ""),
  };
}

export { listDashboardLocationIds };
