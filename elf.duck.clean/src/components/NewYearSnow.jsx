import React, { useEffect, useMemo, useState } from "react";
import {
  buildNewYearSnowFlakes,
  getNewYearSnowFlakeCount,
  prefersReducedMotion,
} from "../utils/newYearDecor";
import flake1 from "../assets/newyear/ny-snowflake-1.webp";
import flake2 from "../assets/newyear/ny-snowflake-2.webp";
import flake3 from "../assets/newyear/ny-snowflake-3.webp";
import flake4 from "../assets/newyear/ny-snowflake-4.webp";
import flake5 from "../assets/newyear/ny-snowflake-5.webp";

const SNOWFLAKE_SRC = [flake1, flake2, flake3, flake4, flake5];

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
        <img
          key={flake.id}
          className="nySnowFlake"
          src={SNOWFLAKE_SRC[flake.variant] || flake1}
          alt=""
          draggable={false}
          style={{
            left: `${flake.left}%`,
            width: `${flake.size}px`,
            opacity: flake.opacity,
            ["--ny-duration"]: `${flake.duration}s`,
            ["--ny-delay"]: `${flake.delay}s`,
            ["--ny-drift"]: `${flake.drift}px`,
            ["--ny-spin"]: `${flake.spin}deg`,
          }}
        />
      ))}
    </div>
  );
}
