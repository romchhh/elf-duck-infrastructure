import React, { useLayoutEffect, useEffect, useRef, useState } from "react";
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

const CROSSFADE_MS = 380;
const ENTER_EASE_MS = 420;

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

function copyScrollPositions(fromRoot, toRoot) {
  try {
    const from = fromRoot.querySelectorAll(SCROLL_SELECTORS);
    const to = toRoot.querySelectorAll(SCROLL_SELECTORS);
    from.forEach((el, i) => {
      if (to[i]) to[i].scrollTop = el.scrollTop;
    });
  } catch (_) {}
}

function urlKeyFromHref(href) {
  try {
    const u = new URL(String(href), window.location.href);
    return `${u.pathname}${u.search}`;
  } catch (_) {
    return null;
  }
}

function currentUrlKey() {
  return `${window.location.pathname}${window.location.search}`;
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
 * Soft content crossfade between routes.
 * Snapshots the outgoing page (via history hooks) so the swap is a
 * fade/blur morph instead of a hard black cut.
 */
export default function AppNavTransition({ children }) {
  const location = useLocation();
  const pathKey = `${location.pathname}${location.search}`;
  const prevKeyRef = useRef(pathKey);
  const firstRef = useRef(true);
  const genRef = useRef(0);
  const timersRef = useRef([]);

  const rootRef = useRef(null);
  const paneRef = useRef(null);
  const ghostRef = useRef(null);

  /** idle | hold | enter */
  const [phase, setPhase] = useState("idle");

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const schedule = (fn, ms) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  const removeGhost = () => {
    const g = ghostRef.current;
    ghostRef.current = null;
    if (g?.parentNode) {
      try {
        g.parentNode.removeChild(g);
      } catch (_) {}
    }
  };

  const captureGhost = () => {
    const pane = paneRef.current;
    const root = rootRef.current;
    if (!pane || !root) return;

    // Mid-flight re-nav: drop stale ghost and snapshot the current pane.
    if (ghostRef.current) removeGhost();

    try {
      const ghost = pane.cloneNode(true);
      // Only keep layout role of the pane wrapper — force visible snapshot.
      ghost.className = "appRouteGhost";
      ghost.setAttribute("aria-hidden", "true");
      copyScrollPositions(pane, ghost);
      root.appendChild(ghost);
      ghostRef.current = ghost;
    } catch (_) {}
  };

  // Snapshot outgoing DOM before React commits the next route.
  useEffect(() => {
    const wrap = (method) => {
      const original = history[method];
      history[method] = function patched(state, title, url) {
        try {
          if (url != null) {
            const nextKey = urlKeyFromHref(url);
            if (nextKey && nextKey !== currentUrlKey()) {
              captureGhost();
            }
          }
        } catch (_) {}
        return original.apply(this, arguments);
      };
      return original;
    };

    const origPush = wrap("pushState");
    const origReplace = wrap("replaceState");

    const onPopCapture = () => {
      // popstate fires before React re-renders — snapshot while old tree is still in DOM.
      captureGhost();
    };
    window.addEventListener("popstate", onPopCapture, true);

    return () => {
      history.pushState = origPush;
      history.replaceState = origReplace;
      window.removeEventListener("popstate", onPopCapture, true);
    };
    // captureGhost closes over refs — stable enough for mount-only patch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (firstRef.current) {
      firstRef.current = false;
      prevKeyRef.current = pathKey;
      return undefined;
    }
    if (prevKeyRef.current === pathKey) return undefined;
    prevKeyRef.current = pathKey;

    const gen = ++genRef.current;
    clearTimers();
    setBusy(true);
    resetScrollContainers();

    // Hold new page invisible under the ghost (or alone if no snapshot).
    setPhase("hold");

    const startEnter = () => {
      if (genRef.current !== gen) return;
      resetScrollContainers();
      setPhase("enter");

      const ghost = ghostRef.current;
      if (ghost) {
        // Force layout, then fade ghost out.
        void ghost.offsetWidth;
        ghost.classList.add("appRouteGhost--out");
      }

      schedule(() => {
        if (genRef.current !== gen) return;
        removeGhost();
        setPhase("idle");
        setBusy(false);
      }, Math.max(CROSSFADE_MS, ENTER_EASE_MS) + 40);
    };

    // Let Suspense resolve / first paint land under the ghost, then morph.
    afterFrames(2, () => {
      if (genRef.current !== gen) return;
      schedule(startEnter, 32);
    });

    return () => {
      clearTimers();
    };
  }, [pathKey]);

  // Safety: never leave a stuck ghost if something aborts mid-flight.
  useEffect(() => {
    return () => {
      clearTimers();
      removeGhost();
      setBusy(false);
    };
  }, []);

  const paneClass = [
    "appRoutePane",
    phase === "hold" ? "appRoutePane--hold" : "",
    phase === "enter" ? "appRoutePane--enter" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="appNavRoot" ref={rootRef}>
      <div className={paneClass} ref={paneRef}>
        {children}
      </div>
    </div>
  );
}
