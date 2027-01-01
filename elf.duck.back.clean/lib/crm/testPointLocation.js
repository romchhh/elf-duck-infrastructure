import PickupPoint from "../../models/PickupPoint.js";
import { ELFDUCK_TEST_POINT_KEY } from "../pickup/testPoint.js";

let cachedTestPointId = "";
let cachedAt = 0;
const CACHE_MS = 10 * 60_000;

export async function getElfduckTestPickupPointId() {
  if (cachedTestPointId && Date.now() - cachedAt < CACHE_MS) {
    return cachedTestPointId;
  }

  const point = await PickupPoint.findOne({
    $or: [
      { key: ELFDUCK_TEST_POINT_KEY },
      { key: `${ELFDUCK_TEST_POINT_KEY},` },
      { isTestPoint: true },
    ],
  })
    .select({ _id: 1 })
    .lean();

  cachedTestPointId = String(point?._id || "").trim();
  cachedAt = Date.now();
  return cachedTestPointId;
}

export async function shouldIncludeTestOrdersForLocation(locationId) {
  const testPointId = await getElfduckTestPickupPointId();
  if (!testPointId) return false;
  return String(locationId || "").trim() === `pickup:${testPointId}`;
}
