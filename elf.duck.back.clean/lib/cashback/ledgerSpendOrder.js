/**
 * Sort active cashback ledger rows for spend:
 * giveaway_prize first (CRM «воспользовались призом»), then earliest expiresAt.
 */
export function compareCashbackLedgerSpendOrder(a, b) {
  const aPrize = String(a?.source || "").trim() === "giveaway_prize" ? 0 : 1;
  const bPrize = String(b?.source || "").trim() === "giveaway_prize" ? 0 : 1;
  if (aPrize !== bPrize) return aPrize - bPrize;
  const aExp = new Date(a?.expiresAt || 0).getTime();
  const bExp = new Date(b?.expiresAt || 0).getTime();
  return aExp - bExp;
}

export function sortActiveCashbackRowsForSpend(rows) {
  return [...(rows || [])].sort(compareCashbackLedgerSpendOrder);
}
