import express from "express";
import {
  requireCrmPushAdmin,
} from "./deps.js";
import { readCrmSessionFromRequest } from "../../lib/crm/session.js";
import { isAllowedScopedCrmPath } from "../../lib/crm/miniAppScope.js";

export function crmAuthMiddleware(req, res, next) {
  if (req.method === "OPTIONS") {
    return next();
  }

  const openPaths = new Set([
    "/auth/login",
    "/auth/logout",
    "/auth/session",
    "/auth/telegram",
    "/push/tegger-ingest",
  ]);

  if (openPaths.has(req.path)) {
    return next();
  }

  return requireCrmPushAdmin(req, res, () => {
    const payload = readCrmSessionFromRequest(req);
    if (payload?.scope && !isAllowedScopedCrmPath(req)) {
      return res.status(403).json({
        ok: false,
        error: "CRM_POINT_SCOPE_FORBIDDEN",
      });
    }
    next();
  });
}

export default crmAuthMiddleware;
