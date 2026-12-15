/**
 * Telegram startapp payload for manager client-reviews history.
 * Allowed charset: A–Z a–z 0–9 _ - (no dots).
 * Formats:
 *   scr_tid_exp_sig
 *   scr_tid_exp_sig_oid   (leave review for order)
 */
const PREFIX_US = "scr_";
const PREFIX_DOT = "scr."; // legacy (invalid in Telegram; kept for direct web URLs)

export function parseStaffClientReviewsStartParam(raw) {
  const value = String(raw || "").trim();
  let rest = "";
  if (value.startsWith(PREFIX_US)) {
    rest = value.slice(PREFIX_US.length);
  } else if (value.startsWith(PREFIX_DOT)) {
    rest = value.slice(PREFIX_DOT.length);
  } else {
    return null;
  }

  // tid_exp_sig[_oid] — sig is hex (no underscore); oid is Mongo ObjectId hex.
  const match = rest.match(
    /^(\d+)[._](\d+)[._]([A-Fa-f0-9]{16,64})(?:[._]([A-Fa-f0-9]{24}))?$/
  );
  if (!match) return null;
  const [, tid, exp, sig, oid] = match;
  if (!tid || !exp || !sig) return null;
  return oid ? { tid, exp, sig, oid } : { tid, exp, sig };
}

export function staffClientReviewsPathFromStartParam(raw) {
  const parsed = parseStaffClientReviewsStartParam(raw);
  if (!parsed) return null;
  const q = new URLSearchParams(parsed);
  return `/staff-client-reviews?${q.toString()}`;
}

export function isStaffClientReviewsStartParam(raw) {
  return Boolean(parseStaffClientReviewsStartParam(raw));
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
