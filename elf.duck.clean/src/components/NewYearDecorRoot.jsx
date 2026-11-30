import React, { useEffect, useMemo } from "react";
import NewYearSnow from "./NewYearSnow.jsx";
import { isNewYearDecorActive } from "../utils/newYearDecor";
import stickerSantaHat from "../assets/newyear/sticker-santa-hat.webp";
import stickerSnowflake from "../assets/newyear/sticker-snowflake.webp";
import "../styles/newYearDecor.css";

/**
 * App-wide New Year layer: html class, snow, corner props.
 * Page-specific card/menu bits stay local; modals/pages pick up via CSS.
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
      <img className="nyCornerProp nyCornerProp--hat" src={stickerSantaHat} alt="" />
      <img
        className="nyCornerProp nyCornerProp--flake"
        src={stickerSnowflake}
        alt=""
      />
    </div>
  );
}
