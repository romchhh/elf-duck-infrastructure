import React, { useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import "./AppNavTransition.css";

const SCROLL_SELECTORS = [
  ".scrollContent",
  ".scrollCartContent",
  ".scrollReferralContent",
  ".ReferralScrollContent",
  ".appPageChromeScroll",
  ".checkoutScrollArea",
  ".productPageScroll",
  "[data-app-scroll]",
].join(", ");

/** Instant cover → settle → soft fade. Spinner only if nav is slow. */
const SPINNER_DELAY_MS = 120;
const MIN_COVER_MS = 160;
const MIN_COVER_PRODUCT_MS = 220;
const MAX_COVER_MS = 800;
const FADE_OUT_MS = 260;
const SETTLE_FRAMES = 2;

function resetScrollContainers() {
  try {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.querySelectorAll(SCROLL_SELECTORS).forEach((el) => {
      try {
        el.scrollTop = 0;
      } catch (_) {}
    });
  } catch (_) {}
}

function setBusy(on) {
  try {
    document.documentElement.classList.toggle("app-nav-busy", on);
  } catch (_) {}
}

function afterFrames(count, cb) {
  let left = count;
  const tick = () => {
    left -= 1;
    if (left <= 0) cb();
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Covers route swaps so catalog ↔ product (etc.) never flash empty chrome.
 * Enter: instant opaque veil (no fade-in flash). Exit: soft fade.
 * Spinner appears only if the hop takes longer than ~120ms.
 */
export default function AppNavTransition({ children }) {
  const location = useLocation();
  const pathKey = `${location.pathname}${location.search}`;
  const prevKeyRef = useRef(pathKey);
  const firstRef = useRef(true);
  const genRef = useRef(0);
  const timersRef = useRef([]);

  const [covering, setCovering] = useState(false);
  const [fading, setFading] = useState(false);
  const [showSpinner, setShowSpinner] = useState(false);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const schedule = (fn, ms) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  useLayoutEffect(() => {
    if (firstRef.current) {
      firstRef.current = false;
      prevKeyRef.current = pathKey;
      return undefined;
    }
    if (prevKeyRef.current === pathKey) return undefined;
    prevKeyRef.current = pathKey;

    const gen = ++genRef.current;
    let done = false;
    clearTimers();
    setBusy(true);
    setFading(false);
    setShowSpinner(false);
    // Instant cover in the same layout pass — no opacity 0→1 frame flash.
    setCovering(true);
    resetScrollContainers();

    const started = performance.now();
    const minCover = location.pathname.startsWith("/product")
      ? MIN_COVER_PRODUCT_MS
      : MIN_COVER_MS;

    schedule(() => {
      if (genRef.current !== gen || done) return;
      setShowSpinner(true);
    }, SPINNER_DELAY_MS);

    const finish = () => {
      if (genRef.current !== gen || done) return;
      done = true;
      clearTimers();

      const elapsed = performance.now() - started;
      const wait = Math.max(0, minCover - elapsed);

      schedule(() => {
        if (genRef.current !== gen) return;
        resetScrollContainers();
        setShowSpinner(false);
        setFading(true);
        setCovering(false);

        schedule(() => {
          if (genRef.current !== gen) return;
          setFading(false);
          setBusy(false);
        }, FADE_OUT_MS);
      }, wait);
    };

    // Cap so a stuck Suspense never pins the veil forever.
    schedule(finish, MAX_COVER_MS);

    // Wait for commit + paint, then a macrotask (Suspense resolve often lands there).
    afterFrames(SETTLE_FRAMES, () => {
      if (genRef.current !== gen || done) return;
      schedule(() => {
        if (genRef.current !== gen || done) return;
        afterFrames(2, finish);
      }, 16);
    });

    return () => {
      clearTimers();
    };
  }, [pathKey, location.pathname]);

  const veilActive = covering || fading;

  return (
    <div className="appNavRoot">
      <div className="appRoutePane">{children}</div>
      {veilActive ? (
        <div
          className={[
            "appNavVeil",
            covering ? "appNavVeil--covering" : "",
            fading ? "appNavVeil--fading" : "",
            showSpinner ? "appNavVeil--spinner" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          aria-busy={covering}
          aria-hidden={!covering}
        >
          <div className="appNavVeilMark" aria-hidden="true">
            <div className="appNavVeilSpinner" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
