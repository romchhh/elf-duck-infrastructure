import PickupPoint from "../../models/PickupPoint.js";
import {
  filterLocationOptionsForScope,
  locationIdsFromAnalyticsScope,
} from "./miniAppScope.js";

export async function loadCrmLocationOptions(scope = null) {
  const points = await PickupPoint.find({})
    .select({ title: 1, key: 1, address: 1 })
    .lean();

  const options = [{ id: "all", name: "Все точки", type: "all" }];
  const allowedLocationIds = new Set(locationIdsFromAnalyticsScope(scope) || []);

  for (const point of points) {
    const title = String(point?.title || point?.address || point?.key || "").trim();
    const key = String(point?.key || "").trim().toLowerCase();
    const lowered = title.toLowerCase();
    const locationId = `pickup:${String(point._id)}`;
    const isDeliveryPoint =
      lowered === "курьер" ||
      lowered === "courier" ||
      lowered === "inpost" ||
      key === "delivery" ||
      key === "delivery-2";
    const isTestPoint = key === "elfduck-test" || lowered.includes("test");
    if (isDeliveryPoint) continue;
    if (isTestPoint && !allowedLocationIds.has(locationId)) continue;

    options.push({
      id: locationId,
      name: title || "Точка самовывоза",
      type: "pickup",
    });
  }

  options.push(
    { id: "delivery:courier", name: "Доставка — Варшава", type: "courier" },
    { id: "delivery:inpost", name: "InPost / Польша", type: "inpost" }
  );

  return filterLocationOptionsForScope(options, scope);
}
