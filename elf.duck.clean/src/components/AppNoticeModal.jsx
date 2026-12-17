import React, { useEffect, useRef, useState } from "react";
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

export default function AppNoticeModal() {
  const [notice, setNotice] = useState(null);
  const okRef = useRef(null);
  const prevOverflowRef = useRef("");

  useEffect(() => subscribeAppNotice(setNotice), []);

  useEffect(() => {
    if (!notice) return undefined;

    if (notice.tone === "error") haptic.error();
    else if (notice.tone === "warning") haptic.warning();
    else haptic.light();

    prevOverflowRef.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      okRef.current?.focus?.();
    }, 30);

    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        clearAppNotice();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflowRef.current || "";
    };
  }, [notice]);

  if (!notice || typeof document === "undefined") return null;

  const tone = notice.tone || "info";
  const title = String(notice.title || "").trim();
  const message = String(notice.message || "").trim();
  const okLabel = notice.okLabel || t("Понятно", "Rozumiem");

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
        <div className={`appNoticeBadge is-${tone}`} aria-hidden="true">
          <span className="appNoticeBadgeMark">{toneIcon(tone)}</span>
        </div>

        {title ? (
          <div className="appNoticeTitle" id="appNoticeTitle">
            {title}
          </div>
        ) : null}

        {message ? (
          <div
            className={`appNoticeMessage${title ? " hasTitle" : " solo"}`}
            id="appNoticeMessage"
          >
            {message}
          </div>
        ) : null}

        <button
          ref={okRef}
          type="button"
          className="appNoticeOk"
          onClick={close}
        >
          {okLabel}
        </button>
      </div>
    </div>,
    document.body
  );
}
