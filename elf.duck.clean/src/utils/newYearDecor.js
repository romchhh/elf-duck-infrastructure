import { getWarsawDateKey } from "./pickupSchedule";

/** Inclusive Warsaw calendar window for Elf Duck NY decor. */
/** From deploy window through Dec 31 inclusive (Warsaw). */
export const NEW_YEAR_DECOR_START = "2026-11-30";
export const NEW_YEAR_DECOR_END = "2026-12-31";

export function isNewYearDecorActive(date = new Date()) {
  const key = getWarsawDateKey(date);
  return key >= NEW_YEAR_DECOR_START && key <= NEW_YEAR_DECOR_END;
}

export function prefersReducedMotion() {
  try {
    return Boolean(
      typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    );
  } catch {
    return false;
  }
}

/** Fewer flakes on weaker phones; still enough to read as snow. */
export function getNewYearSnowFlakeCount() {
  if (prefersReducedMotion()) return 0;

  let cores = 4;
  let memory = 4;
  try {
    cores = Number(navigator?.hardwareConcurrency || 4) || 4;
  } catch {
    cores = 4;
  }
  try {
    memory = Number(navigator?.deviceMemory || 4) || 4;
  } catch {
    memory = 4;
  }

  if (cores <= 4 || memory <= 2) return 16;
  if (cores <= 6 || memory <= 4) return 22;
  return 28;
}

/** Deterministic flake props so SSR/hydration and remounts stay stable. */
export function buildNewYearSnowFlakes(count = 22) {
  const n = Math.max(0, Math.min(40, Number(count) || 0));
  const flakes = [];
  for (let i = 0; i < n; i += 1) {
    const seed = (i * 97 + 13) % 1000;
    const left = (seed % 1000) / 10;
    const size = 2 + (seed % 5);
    const duration = 10 + (seed % 14);
    const delay = -((seed % 160) / 10);
    const drift = 8 + (seed % 18);
    const opacity = 0.28 + ((seed % 45) / 100);
    flakes.push({
      id: `ny-flake-${i}`,
      left,
      size,
      duration,
      delay,
      drift,
      opacity,
    });
  }
  return flakes;
}
