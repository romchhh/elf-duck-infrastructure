import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getCurrentLanguage } from "../utils/i18n";
import { haptic } from "../utils/haptics";
import {
  clearAppNotice,
  subscribeAppNotice,
} from "../utils/appNotice";
import "../styles/AppNoticeModal.css";

function t(ru, pl) {
  return getCurrentLanguage() === "pl" ? pl : ru;
}

function toneIcon(tone) {
  if (tone === "error") return "✕";
  if (tone === "warning") return "!";
  return "i";
}

function cleanTitle(title) {
  return String(title || "")
    .replace(/^[⚠️❌❗ℹ️]+\s*/u, "")
    .trim();
}

export default function AppNoticeModal() {
  const [notice, setNotice] = useState(null);

  useEffect(() => subscribeAppNotice(setNotice), []);

  useEffect(() => {
    if (!notice) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") clearAppNotice();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notice]);

  if (!notice || typeof document === "undefined") return null;

  const tone = notice.tone || "info";
  const title = cleanTitle(notice.title);
  const message = String(notice.message || "").trim();
  const okLabel =
    notice.okLabel ||
    t("Понятно", "Rozumiem");

  const close = () => {
    haptic.light();
    clearAppNotice();
  };

  return createPortal(
    <div
      className="appNoticeOverlay"
      role="presentation"
      onClick={close}
    >
      <div
        className={`appNoticeModal is-${tone}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={title ? "appNoticeTitle" : undefined}
        aria-describedby={message ? "appNoticeMessage" : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="appNoticeBadge" aria-hidden="true">
          {toneIcon(tone)}
        </div>

        {title ? (
          <div className="appNoticeTitle" id="appNoticeTitle">
            {title}
          </div>
        ) : null}

        {message ? (
          <div className="appNoticeMessage" id="appNoticeMessage">
            {message}
          </div>
        ) : null}

        <button type="button" className="appNoticeOk" onClick={close}>
          {okLabel}
        </button>
      </div>
    </div>,
    document.body
  );
}
