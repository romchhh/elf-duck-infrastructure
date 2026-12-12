import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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

const EXIT_MS = 200;
const ENTER_MS = 380;

function locKey(loc) {
  return `${loc?.pathname || ""}${loc?.search || ""}`;
}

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

/**
 * Defers the visible route until the outgoing page has faded out.
 * Fixes the main-page banner/hero flash caused by swapping DOM too early.
 *
 * children: (displayLocation) => ReactNode
 */
export default function AppNavTransition({ children }) {
  const location = useLocation();
  const [displayLocation, setDisplayLocation] = useState(location);
  /** idle | exit | enter */
  const [phase, setPhase] = useState("idle");
  const [enterActive, setEnterActive] = useState(true);

  const pendingRef = useRef(location);
  const displayRef = useRef(displayLocation);
  const phaseRef = useRef(phase);
  const timersRef = useRef([]);

  pendingRef.current = location;
  displayRef.current = displayLocation;
  phaseRef.current = phase;

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const schedule = (fn, ms) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  // Real URL changed → fade out whatever is still on screen first.
  useLayoutEffect(() => {
    if (locKey(location) === locKey(displayLocation)) return;
    const p = phaseRef.current;
    if (p === "idle" || p === "enter") {
      // idle: start exit. enter: interrupt bloom and exit current screen.
      setBusy(true);
      setPhase("exit");
      setEnterActive(false);
    }
    // phase === "exit": keep fading; pendingRef already tracks the latest URL.
  }, [location, displayLocation]);

  // Exit done → swap to the latest pending route, then fade in.
  useEffect(() => {
    if (phase !== "exit") return undefined;

    const t = schedule(() => {
      const next = pendingRef.current;
      setDisplayLocation(next);
      resetScrollContainers();
      setPhase("enter");
      setEnterActive(false);

      // Next frames: apply enter transition from the held state.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (phaseRef.current !== "enter") return;
          setEnterActive(true);
        });
      });
    }, EXIT_MS);

    return () => window.clearTimeout(t);
  }, [phase]);

  // Enter done → idle (or chain another exit if user navigated again).
  useEffect(() => {
    if (phase !== "enter") return undefined;

    const t = schedule(() => {
      const pending = pendingRef.current;
      const shown = displayRef.current;
      if (locKey(pending) !== locKey(shown)) {
        setPhase("exit");
        setEnterActive(false);
        return;
      }
      setPhase("idle");
      setBusy(false);
    }, ENTER_MS + 40);

    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    return () => {
      clearTimers();
      setBusy(false);
    };
  }, []);

  const locationContext = useMemo(
    () => ({
      location: displayLocation,
      // Keep pages thinking this is a normal navigation.
      navigationType: "PUSH",
    }),
    [displayLocation]
  );

  const paneClass = [
    "appRoutePane",
    phase === "exit" ? "appRoutePane--exit" : "",
    phase === "enter" ? "appRoutePane--enter" : "",
    phase === "enter" && enterActive ? "appRoutePane--enterActive" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const content =
    typeof children === "function" ? children(displayLocation) : children;

  return (
    <div className="appNavRoot">
      <div className={paneClass}>
        <UNSAFE_LocationContext.Provider value={locationContext}>
          {content}
        </UNSAFE_LocationContext.Provider>
      </div>
    </div>
  );
}
