import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, UNSAFE_LocationContext } from "react-router-dom";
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

function locKey(loc) {
  return `${loc?.pathname || ""}${loc?.search || ""}`;
}

/** Cart and delivery share one mounted screen so the step change does not fade the shell. */
export function screenKey(pathname = "/") {
  const path = String(pathname || "/").replace(/\/+$/, "") || "/";
  if (path === "/cart" || path.startsWith("/cart/")) return "/cart";
  return path;
}

function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function canCrossfade() {
  return (
    !prefersReducedMotion() &&
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function"
  );
}

function resetScrollContainers() {
  try {
    document.querySelectorAll(SCROLL_SELECTORS).forEach((el) => {
      try {
        el.scrollTop = 0;
      } catch (_) {}
    });
  } catch (_) {}
}

if (typeof document !== "undefined" && canCrossfade()) {
  document.documentElement.classList.add("app-nav-vt");
}

/**
 * Page changes crossfade.
 * Browsers with View Transitions snapshot the old screen and fade to the new one.
 * Everyone else gets the same fade from CSS when the screen key changes.
 * /cart <-> /cart/delivery updates in place.
 */
export default function AppNavTransition({ children }) {
  const location = useLocation();
  const [shown, setShown] = useState(location);

  const shownRef = useRef(shown);
  const pendingRef = useRef(location);
  const lockRef = useRef(false);
  const kickRef = useRef(() => {});

  shownRef.current = shown;
  pendingRef.current = location;

  kickRef.current = () => {
    const next = pendingRef.current;
    if (!next || locKey(next) === locKey(shownRef.current)) return;

    const sameScreen =
      screenKey(next.pathname) === screenKey(shownRef.current.pathname);

    const commit = () => {
      const latest = pendingRef.current;
      if (!latest || locKey(latest) === locKey(shownRef.current)) return;
      const screenChanged =
        screenKey(latest.pathname) !== screenKey(shownRef.current.pathname);
      flushSync(() => {
        setShown(latest);
      });
      if (screenChanged) resetScrollContainers();
    };

    if (sameScreen || !canCrossfade()) {
      commit();
      return;
    }

    if (lockRef.current) return;

    lockRef.current = true;
    try {
      const transition = document.startViewTransition(() => {
        commit();
      });
      transition.finished.finally(() => {
        lockRef.current = false;
        kickRef.current();
      });
    } catch {
      lockRef.current = false;
      commit();
    }
  };

  useLayoutEffect(() => {
    kickRef.current();
  }, [location]);

  const locationContext = useMemo(
    () => ({
      location: shown,
      navigationType: "PUSH",
    }),
    [shown]
  );

  const content = typeof children === "function" ? children(shown) : children;

  return (
    <div className="appNavRoot">
      <div key={screenKey(shown.pathname)} className="appRoutePane">
        <UNSAFE_LocationContext.Provider value={locationContext}>
          {content}
        </UNSAFE_LocationContext.Provider>
      </div>
    </div>
  );
}
