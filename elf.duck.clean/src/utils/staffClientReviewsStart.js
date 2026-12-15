/** Telegram startapp payload for manager client-reviews history. */
const PREFIX = "scr.";

export function parseStaffClientReviewsStartParam(raw) {
  const value = String(raw || "").trim();
  if (!value.startsWith(PREFIX)) return null;
  const parts = value.slice(PREFIX.length).split(".");
  if (parts.length < 3) return null;
  const [tid, exp, sig] = parts;
  if (!tid || !exp || !sig) return null;
  return { tid, exp, sig };
}

export function staffClientReviewsPathFromStartParam(raw) {
  const parsed = parseStaffClientReviewsStartParam(raw);
  if (!parsed) return null;
  const q = new URLSearchParams(parsed);
  return `/staff-client-reviews?${q.toString()}`;
}

export function readTelegramStartParam() {
  if (typeof window === "undefined") return null;
  const tg = window.Telegram?.WebApp;
  let startParam = tg?.initDataUnsafe?.start_param || null;
  if (!startParam && tg?.initData) {
    try {
      startParam = new URLSearchParams(tg.initData).get("start_param");
    } catch {
      startParam = null;
    }
  }
  if (startParam) return String(startParam).trim();
  try {
    return String(sessionStorage.getItem("elf_tg_start_param") || "").trim() || null;
  } catch {
    return null;
  }
}
