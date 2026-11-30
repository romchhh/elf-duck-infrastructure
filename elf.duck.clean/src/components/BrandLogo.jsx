import React, { useMemo } from "react";
import logo from "../assets/logo3.webp";
import nyLogo from "../assets/newyear/ny-logo.webp";
import { isNewYearDecorActive } from "../utils/newYearDecor";

/** Header / brand mark — swaps to festive duck logo while the season is active. */
export default function BrandLogo({ className = "logo", alt = "ELF DUCK", ...rest }) {
  const ny = useMemo(() => isNewYearDecorActive(), []);
  return (
    <img
      className={`${className}${ny ? " logo--ny" : ""}`}
      src={ny ? nyLogo : logo}
      alt={alt}
      {...rest}
    />
  );
}
