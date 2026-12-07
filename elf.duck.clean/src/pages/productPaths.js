import { appPath } from "../utils/appMode.js";

export function productPath(productKey, { flavorKey } = {}) {
  const key = String(productKey || "").trim();
  if (!key) return appPath("/");
  const base = appPath(`/product/${encodeURIComponent(key)}`);
  const fk = String(flavorKey || "").trim();
  if (!fk) return base;
  return `${base}?flavorKey=${encodeURIComponent(fk)}`;
}
