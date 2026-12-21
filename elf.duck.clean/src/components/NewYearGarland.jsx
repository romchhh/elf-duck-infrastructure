import { useMemo } from "react";
import { isNewYearDecorActive } from "../utils/newYearDecor";
import warmGoldenGarland from "../assets/newyear/warm-golden-garland.webp";

/** Exact Warm Golden Christmas Light Garland — above home banners. */
export default function NewYearGarland({ className = "" }) {
  const active = useMemo(() => isNewYearDecorActive(), []);
  if (!active) return null;

  return (
    <img
      className={`nyGarland${className ? ` ${className}` : ""}`}
      src={warmGoldenGarland}
      alt=""
      aria-hidden="true"
      draggable="false"
    />
  );
}
