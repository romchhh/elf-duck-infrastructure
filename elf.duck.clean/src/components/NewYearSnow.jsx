import React, { useEffect, useMemo, useState } from "react";
import {
  buildNewYearSnowFlakes,
  getNewYearSnowFlakeCount,
  prefersReducedMotion,
} from "../utils/newYearDecor";

/**
 * Lightweight falling snow overlay. Pointer-events none; pauses when tab hidden
 * or when the user prefers reduced motion.
 */
export default function NewYearSnow() {
  const [paused, setPaused] = useState(false);
  const [enabled, setEnabled] = useState(() => !prefersReducedMotion());

  const flakes = useMemo(
    () => buildNewYearSnowFlakes(getNewYearSnowFlakeCount()),
    []
  );

  useEffect(() => {
    const syncMotion = () => setEnabled(!prefersReducedMotion());
    let mq = null;
    try {
      mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
      mq?.addEventListener?.("change", syncMotion);
      mq?.addListener?.(syncMotion);
    } catch {
      /* ignore */
    }

    const onVisibility = () => {
      setPaused(document.visibilityState === "hidden");
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      try {
        mq?.removeEventListener?.("change", syncMotion);
        mq?.removeListener?.(syncMotion);
      } catch {
        /* ignore */
      }
    };
  }, []);

  if (!enabled || !flakes.length) return null;

  return (
    <div
      className={`nySnowLayer${paused ? " is-paused" : ""}`}
      aria-hidden="true"
    >
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="nySnowFlake"
          style={{
            left: `${flake.left}%`,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            opacity: flake.opacity,
            ["--ny-duration"]: `${flake.duration}s`,
            ["--ny-delay"]: `${flake.delay}s`,
            ["--ny-drift"]: `${flake.drift}px`,
          }}
        />
      ))}
    </div>
  );
}
