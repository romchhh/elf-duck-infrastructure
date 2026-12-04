/** Основний магазин — без пасхалки, поки окремо не ввімкнемо. */
const PROD_HOSTS = new Set(["elfduck.telebots.site", "www.elfduck.telebots.site"]);

/**
 * off — не показувати
 * always — кожен захід (тест / localhost / інший хост)
 * random — рідкісна поява (для основної, коли скажуть)
 */
export function duckEggMode() {
  const flag = String(import.meta.env.VITE_DUCK_EGG || "")
    .trim()
    .toLowerCase();
  if (flag === "off" || flag === "0" || flag === "false") return "off";
  if (flag === "always" || flag === "1" || flag === "true") return "always";
  if (flag === "random") return "random";

  const host =
    typeof window !== "undefined" ? String(window.location.hostname || "") : "";
  if (PROD_HOSTS.has(host)) return "off";
  return "always";
}
