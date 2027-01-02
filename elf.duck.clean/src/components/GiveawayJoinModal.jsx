import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getCurrentLanguage, t } from "../utils/i18n";
import { haptic } from "../utils/haptics";
import { getCachedGiveawayBannerSrc } from "../utils/bannerImageCache.js";
import { showAppNotice } from "../utils/appNotice.js";
import { GiveawayJoinOrnaments } from "./GiveawayBannerSlide.jsx";
import {
  fetchGiveawayCurrent,
  getGiveawayCache,
  giveawayJoinErrorMessage,
  isGiveawayJoined,
  participateGiveaway,
  subscribeGiveaway,
} from "../utils/giveawayPublicState.js";
import "../styles/GiveawayJoinModal.css";

export const GIVEAWAY_JOIN_PROMPT_EVENT = "elfduck:giveaway-join-prompt";

const PROMPTED_SESSION_KEY = "elfduck_giveaway_join_prompted_v1";
const CLOSE_LOCK_MS = 5000;

function wasPromptedThisSession() {
  try {
    return sessionStorage.getItem(PROMPTED_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markPromptedThisSession() {
  try {
    sessionStorage.setItem(PROMPTED_SESSION_KEY, "1");
  } catch {
    // ignore
  }
}

/** Показуємо модалку, поки клієнт не натиснув «Участвовать». */
function hasTelegramInitData() {
  return Boolean(String(window?.Telegram?.WebApp?.initData || "").trim());
}

function shouldPrompt(data) {
  if (!data?.ok) return false;
  if (data.staffExcluded) return false;
  if (isGiveawayJoined(data)) return false;
  if (data.authenticated === false) return false;
  if (data.authenticated !== true && !hasTelegramInitData()) return false;
  if (data.participationOpen === false) return false;
  const phase = String(data.phase || "").trim();
  if (phase && phase !== "active" && data.participationOpen !== true) {
    return false;
  }
  return Boolean(data.participationOpen || phase === "active" || data.bannerVisible);
}

function showJoinError(data) {
  showAppNotice({
    title: t("Не удалось участвовать", "Nie udało się wziąć udziału"),
    message: giveawayJoinErrorMessage(data?.error),
    tone: "error",
  });
}

export default function GiveawayJoinModal() {
  const [state, setState] = useState(() => getGiveawayCache());
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [closeLocked, setCloseLocked] = useState(true);
  const closeLockedRef = useRef(true);
  const progressBarRef = useRef(null);
  const dismissedRef = useRef(wasPromptedThisSession());
  const entryPromptDoneRef = useRef(wasPromptedThisSession());
  const lang = getCurrentLanguage();

  const tryOpenOnceOnEntry = useCallback((data) => {
    if (entryPromptDoneRef.current || dismissedRef.current) return;
    if (!shouldPrompt(data)) return;
    entryPromptDoneRef.current = true;
    markPromptedThisSession();
    setOpen(true);
  }, []);

  useEffect(() => {
    return subscribeGiveaway((data) => {
      setState(data);
      if (!shouldPrompt(data)) {
        setOpen(false);
      }
    });
  }, [tryOpenOnceOnEntry]);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;

    const load = async () => {
      attempts += 1;
      try {
        const data = await fetchGiveawayCurrent({ force: true });
        if (cancelled || !data?.ok) {
          if (!cancelled && attempts < 3) {
            window.setTimeout(() => load(), 600 * attempts);
          }
          return;
        }
        setState(data);
        tryOpenOnceOnEntry(data);
      } catch (error) {
        console.error("giveaway join modal load", error);
        if (!cancelled && attempts < 3) {
          window.setTimeout(() => load(), 600 * attempts);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [tryOpenOnceOnEntry]);

  useEffect(() => {
    const onPrompt = (event) => {
      const force = Boolean(event?.detail?.force);
      if (!force) return;
      dismissedRef.current = false;
      const current = getGiveawayCache();
      if (shouldPrompt(current || state)) {
        markPromptedThisSession();
        entryPromptDoneRef.current = true;
        setOpen(true);
        return;
      }
      fetchGiveawayCurrent({ force: true }).then((data) => {
        if (!data?.ok) return;
        setState(data);
        if (shouldPrompt(data)) {
          markPromptedThisSession();
          entryPromptDoneRef.current = true;
          setOpen(true);
        }
      });
    };
    window.addEventListener(GIVEAWAY_JOIN_PROMPT_EVENT, onPrompt);
    return () => window.removeEventListener(GIVEAWAY_JOIN_PROMPT_EVENT, onPrompt);
  }, [state]);

  useEffect(() => {
    if (!open) return undefined;

    closeLockedRef.current = true;
    setCloseLocked(true);
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = "scaleX(0)";
    }

    const started = performance.now();
    let frame = 0;

    const tick = (now) => {
      const elapsed = now - started;
      const progress = Math.min(1, elapsed / CLOSE_LOCK_MS);
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progress})`;
      }
      if (progress >= 1) {
        closeLockedRef.current = false;
        setCloseLocked(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [open]);

  const close = useCallback(() => {
    if (closeLockedRef.current) return;
    dismissedRef.current = true;
    entryPromptDoneRef.current = true;
    markPromptedThisSession();
    haptic.light();
    setOpen(false);
  }, []);

  const participate = useCallback(async (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (loading) return;
    setLoading(true);
    try {
      const data = await participateGiveaway();
      if (data?.ok) {
        haptic.success();
        setState(data);
        dismissedRef.current = true;
        entryPromptDoneRef.current = true;
        markPromptedThisSession();
        setOpen(false);
      } else {
        haptic.error();
        showJoinError(data);
      }
    } catch (error) {
      console.error("giveaway join modal error", error);
      haptic.error();
      showJoinError({ error: "GIVEAWAY_JOIN_FAILED" });
    } finally {
      setLoading(false);
    }
  }, [loading]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="giveawayJoinBackdrop" role="presentation" onClick={close}>
      <div
        className="giveawayJoinCard"
        role="dialog"
        aria-modal="true"
        aria-label={t("Розыгрыш", "Losowanie")}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="giveawayJoinProgress" aria-hidden>
          <span
            ref={progressBarRef}
            className="giveawayJoinProgressBar"
            style={{ transform: "scaleX(0)" }}
          />
        </div>
        {!closeLocked ? (
          <button
            type="button"
            className="giveawayJoinClose"
            aria-label={t("Закрыть", "Zamknij")}
            onClick={close}
          >
            ×
          </button>
        ) : (
          <span
            className="giveawayJoinClose giveawayJoinClose--placeholder"
            aria-hidden="true"
          />
        )}
        <img
          className="giveawayJoinArt"
          src={getCachedGiveawayBannerSrc(lang)}
          alt=""
          draggable={false}
        />
        <button
          type="button"
          className="giveawayJoinCta"
          disabled={loading}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={participate}
        >
          <GiveawayJoinOrnaments />
          <span>
            {loading
              ? t("Секунду…", "Chwila…")
              : t("Участвовать", "Weź udział")}
          </span>
          <span className="giveawayJoinCtaArrow" aria-hidden>
            ›
          </span>
        </button>
      </div>
    </div>,
    document.body
  );
}
