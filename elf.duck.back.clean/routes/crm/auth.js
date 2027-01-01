import express from "express";
import {
  CRM_SESSION_COOKIE,
  CRM_SESSION_TTL_MS,
  signCrmSession,
  hasValidCrmSession,
  crypto,
} from "./deps.js";
import { readCrmSessionFromRequest } from "../../lib/crm/session.js";
import { verifyTelegramWebAppInitDataWithToken } from "../../lib/server/helpers/chunk02.js";
import {
  resolveCrmTelegramAccess,
  sessionPublicScope,
} from "../../lib/crm/miniAppScope.js";
import {
  consumeCrmMiniAppTicket,
  issueCrmMiniAppTicket,
} from "../../lib/crm/miniAppTicket.js";

function readAdminApiToken(req) {
  return String(req.headers?.["x-admin-token"] || "").trim();
}

function isValidAdminApiToken(req) {
  const expected = String(process.env.ADMIN_API_TOKEN || "").trim();
  const provided = readAdminApiToken(req);
  return Boolean(expected && provided && provided === expected);
}

async function issueMiniAppSession(res, telegramId) {
  const access = await resolveCrmTelegramAccess(telegramId);
  if (!access.allowed) {
    return res.status(403).json({
      ok: false,
      error: "CRM_TELEGRAM_ACCESS_DENIED",
    });
  }

  const token = signCrmSession({
    exp: Date.now() + CRM_SESSION_TTL_MS,
    telegramId,
    miniApp: true,
    scope: access.scope,
  });

  if (!token) {
    return res.status(503).json({
      ok: false,
      error: "CRM_SESSION_SECRET_NOT_CONFIGURED",
    });
  }

  setCrmSessionCookie(res, token);

  return res.json({
    ok: true,
    sessionToken: token,
    expiresInMs: CRM_SESSION_TTL_MS,
    ...sessionPublicScope({
      miniApp: true,
      telegramId,
      scope: access.scope,
    }),
  });
}

function setCrmSessionCookie(res, token) {
  res.cookie(CRM_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    maxAge: CRM_SESSION_TTL_MS,
    path: "/crm",
  });
}

function isFreshTelegramAuthDate(initData) {
  try {
    const params = new URLSearchParams(String(initData || ""));
    const authDate = Number(params.get("auth_date") || 0);
    if (!authDate) return false;
    return Date.now() / 1000 - authDate < 24 * 60 * 60;
  } catch {
    return false;
  }
}

const router = express.Router();

router.post(
  "/auth/login",
  express.json(),
  (req, res) => {
    const expectedPassword =
      String(
        process.env
          .CRM_ADMIN_PASSWORD ||
          ""
      ).trim();

    const password =
      String(
        req.body?.password ||
          ""
      );

    if (
      !expectedPassword
    ) {
      return res
        .status(503)
        .json({
          ok: false,
          error:
            "CRM_ADMIN_PASSWORD_NOT_CONFIGURED",
        });
    }

    const left =
      Buffer.from(
        password
      );

    const right =
      Buffer.from(
        expectedPassword
      );

    const valid =
      left.length ===
        right.length &&
      crypto.timingSafeEqual(
        left,
        right
      );

    if (!valid) {
      return res
        .status(401)
        .json({
          ok: false,
          error:
            "INVALID_CRM_PASSWORD",
        });
    }

    const token =
      signCrmSession({
        exp:
          Date.now() +
          CRM_SESSION_TTL_MS,
      });

    if (!token) {
      return res
        .status(503)
        .json({
          ok: false,
          error:
            "CRM_SESSION_SECRET_NOT_CONFIGURED",
        });
    }

    setCrmSessionCookie(res, token);

    return res.json({
      ok: true,
      sessionToken: token,
      expiresInMs: CRM_SESSION_TTL_MS,
      ...sessionPublicScope({ miniApp: false }),
    });
  }
);

router.post("/auth/telegram", express.json(), async (req, res) => {
  try {
    const initData = String(req.body?.initData || "").trim();
    const botToken = String(process.env.ADMIN_BOT_TOKEN || "").trim();

    if (!botToken) {
      return res.status(503).json({
        ok: false,
        error: "ADMIN_BOT_TOKEN_NOT_CONFIGURED",
      });
    }

    if (!initData || !isFreshTelegramAuthDate(initData)) {
      return res.status(401).json({
        ok: false,
        error: "INVALID_TELEGRAM_INIT_DATA",
      });
    }

    const verified = verifyTelegramWebAppInitDataWithToken(initData, botToken);
    if (!verified?.telegramId) {
      return res.status(401).json({
        ok: false,
        error: "INVALID_TELEGRAM_INIT_DATA",
      });
    }

    return issueMiniAppSession(res, verified.telegramId);
  } catch (error) {
    console.error("POST /crm/auth/telegram error:", error);
    return res.status(500).json({
      ok: false,
      error: "CRM_TELEGRAM_LOGIN_FAILED",
    });
  }
});

router.post("/auth/miniapp-ticket", express.json(), async (req, res) => {
  try {
    if (!isValidAdminApiToken(req)) {
      return res.status(401).json({
        ok: false,
        error: "UNAUTHORIZED",
      });
    }

    const telegramId = String(req.body?.telegramId || "").trim();
    if (!telegramId) {
      return res.status(400).json({
        ok: false,
        error: "TELEGRAM_ID_REQUIRED",
      });
    }

    const access = await resolveCrmTelegramAccess(telegramId);
    if (!access.allowed) {
      return res.status(403).json({
        ok: false,
        error: "CRM_TELEGRAM_ACCESS_DENIED",
      });
    }

    const issued = await issueCrmMiniAppTicket(telegramId);
    if (!issued?.ticket) {
      return res.status(503).json({
        ok: false,
        error: "CRM_SESSION_SECRET_NOT_CONFIGURED",
      });
    }

    return res.json({
      ok: true,
      ticket: issued.ticket,
      expiresInMs: issued.expiresInMs,
    });
  } catch (error) {
    console.error("POST /crm/auth/miniapp-ticket error:", error);
    return res.status(500).json({
      ok: false,
      error: "CRM_MINIAPP_TICKET_FAILED",
    });
  }
});

router.post("/auth/miniapp-ticket/redeem", express.json(), async (req, res) => {
  try {
    const ticket = String(req.body?.ticket || "").trim();
    const payload = await consumeCrmMiniAppTicket(ticket);
    if (!payload?.telegramId) {
      return res.status(401).json({
        ok: false,
        error: "INVALID_CRM_MINIAPP_TICKET",
      });
    }

    return issueMiniAppSession(res, payload.telegramId);
  } catch (error) {
    console.error("POST /crm/auth/miniapp-ticket/redeem error:", error);
    return res.status(500).json({
      ok: false,
      error: "CRM_MINIAPP_TICKET_REDEEM_FAILED",
    });
  }
});

router.post(
  "/auth/logout",
  (req, res) => {
    res.clearCookie(
      CRM_SESSION_COOKIE,
      {
        httpOnly: true,
        secure: true,
        sameSite: "none",
        path: "/crm",
      }
    );

    return res.json({
      ok: true,
    });
  }
);

router.get("/auth/session", (req, res) => {
  const payload = readCrmSessionFromRequest(req);
  return res.json({
    ok: true,
    authenticated: Boolean(payload) || hasValidCrmSession(req),
    ...sessionPublicScope(payload),
  });
});

export default router;
