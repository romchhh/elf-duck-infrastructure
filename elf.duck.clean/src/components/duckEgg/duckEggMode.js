import { isTestAppMode } from "../../utils/appMode.js";

/**
 * off — звичайний магазин (/start)
 * always — тестова мініапп /test, качка на кожному заході
 * random — рідкісна поява (коли скажуть увімкнути на основній)
 */
export function duckEggMode() {
  const flag = String(import.meta.env.VITE_DUCK_EGG || "")
    .trim()
    .toLowerCase();
  if (flag === "off" || flag === "0" || flag === "false") return "off";
  if (flag === "always" || flag === "1" || flag === "true") return "always";
  if (flag === "random") return "random";
  // Тест і прод: утка з бонусами вимкнена, поки не ввімкнуть через VITE_DUCK_EGG.
  if (isTestAppMode()) return "off";
  return "off";
}
