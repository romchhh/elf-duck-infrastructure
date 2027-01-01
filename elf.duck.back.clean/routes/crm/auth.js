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

    const access = await resolveCrmTelegramAccess(verified.telegramId);
    if (!access.allowed) {
      return res.status(403).json({
        ok: false,
        error: "CRM_TELEGRAM_ACCESS_DENIED",
      });
    }

    const token = signCrmSession({
      exp: Date.now() + CRM_SESSION_TTL_MS,
      telegramId: verified.telegramId,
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
        telegramId: verified.telegramId,
        scope: access.scope,
      }),
    });
  } catch (error) {
    console.error("POST /crm/auth/telegram error:", error);
    return res.status(500).json({
      ok: false,
      error: "CRM_TELEGRAM_LOGIN_FAILED",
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
