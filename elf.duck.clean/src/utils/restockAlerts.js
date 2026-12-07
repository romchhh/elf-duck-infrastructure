import { apiFetch } from "./apiFetch.js";
import { getCurrentLanguage } from "./i18n";

export async function subscribeFlavorRestockAlert({
  productKey,
  flavorKey,
  pickupPointId,
  productTitle = "",
  flavorLabel = "",
}) {
  return apiFetch("/restock-alerts/subscribe", {
    method: "POST",
    body: JSON.stringify({
      productKey,
      flavorKey,
      pickupPointId,
      productTitle,
      flavorLabel,
      language: getCurrentLanguage(),
    }),
  });
}