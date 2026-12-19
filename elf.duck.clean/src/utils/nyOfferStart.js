import { readTelegramStartParam } from "./staffClientReviewsStart.js";

const NY_START_PATHS = {
  ny111: "/ny-offer/one-plus-one",
  nypod: "/ny-offer/pod-liquid",
};

export function nyOfferPathFromStartParam(raw) {
  const value = String(raw || "")
    .trim()
    .toLowerCase();
  return NY_START_PATHS[value] || null;
}

export function readNyOfferStartPath() {
  return nyOfferPathFromStartParam(readTelegramStartParam());
}
