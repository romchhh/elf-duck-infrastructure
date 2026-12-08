import React, { useEffect, useMemo } from "react";
import NewYearSnow from "./NewYearSnow.jsx";
import { isNewYearDecorActive } from "../utils/newYearDecor";
import "../styles/newYearDecor.css";

/**
 * App-wide New Year layer: html class, snow.
 * Fixed spruce corners temporarily off — restore via NewYearFixedGreens.
 * Footer garland + bottom banner live in page flow via NewYearFooterDecor.
 */
export default function NewYearDecorRoot() {
  const active = useMemo(() => isNewYearDecorActive(), []);

  if (active && typeof document !== "undefined") {
    document.documentElement.classList.add("ny-season");
  }

  useEffect(() => {
    const root = document.documentElement;
    if (active) root.classList.add("ny-season");
    else root.classList.remove("ny-season");
    return () => root.classList.remove("ny-season");
  }, [active]);

  if (!active) return null;

  return (
    <div className="nyDecorRoot" aria-hidden="true">
      <NewYearSnow />
    </div>
  );
}
