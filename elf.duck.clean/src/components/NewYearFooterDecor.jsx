import { useMemo } from "react";
import { isNewYearDecorActive } from "../utils/newYearDecor";
import nyFooterBorder from "../assets/newyear/ny-footer-border.webp";

/** Snowy bottom border under the page footer — in page flow. */
export default function NewYearFooterDecor() {
  const active = useMemo(() => isNewYearDecorActive(), []);
  if (!active) return null;

  return (
    <div className="nyFooterDecor" aria-hidden="true">
      <img
        className="nyFooterBorder"
        src={nyFooterBorder}
        alt=""
        draggable="false"
      />
    </div>
  );
}
