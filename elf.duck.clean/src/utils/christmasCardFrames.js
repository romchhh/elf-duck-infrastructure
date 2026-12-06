import header1 from "../assets/christmas/headers/header-1.webp";
import header2 from "../assets/christmas/headers/header-2.webp";
import header3 from "../assets/christmas/headers/header-3.webp";
import header4 from "../assets/christmas/headers/header-4.webp";
import header5 from "../assets/christmas/headers/header-5.webp";
import header6 from "../assets/christmas/headers/header-6.webp";

import footer1 from "../assets/christmas/footers/footer-1.webp";
import footer2 from "../assets/christmas/footers/footer-2.webp";
import footer3 from "../assets/christmas/footers/footer-3.webp";
import footer4 from "../assets/christmas/footers/footer-4.webp";
import footer5 from "../assets/christmas/footers/footer-5.webp";
import footer6 from "../assets/christmas/footers/footer-6.webp";

export const CHRISTMAS_CARD_HEADERS = [
  header1,
  header2,
  header3,
  header4,
  header5,
  header6,
];

export const CHRISTMAS_CARD_FOOTERS = [
  footer1,
  footer2,
  footer3,
  footer4,
  footer5,
  footer6,
];

/** Stable independent header/footer pair for a catalog card. */
export function getChristmasCardFrame(cardIndex = 0) {
  const index = Math.max(0, Number(cardIndex) || 0);
  const headerCount = CHRISTMAS_CARD_HEADERS.length;
  const footerCount = CHRISTMAS_CARD_FOOTERS.length;
  const headerIndex = index % headerCount;
  const footerIndex = (index * 5 + 2) % footerCount;
  return {
    headerSrc: CHRISTMAS_CARD_HEADERS[headerIndex],
    footerSrc: CHRISTMAS_CARD_FOOTERS[footerIndex],
    headerIndex,
    footerIndex,
  };
}
