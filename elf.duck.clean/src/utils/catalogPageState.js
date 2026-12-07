const STORAGE_KEY = "elfduck:catalog-page-restore";

/**
 * Snapshot of MainPage catalog UI + scroll, saved before opening /product/:key
 * so Back can restore the same place in the catalog.
 */
export function saveCatalogPageState(snapshot) {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        catalogView: snapshot?.catalogView || "categories",
        catalogSearchQuery: String(snapshot?.catalogSearchQuery || ""),
        activeCategoryFilter: snapshot?.activeCategoryFilter || null,
        scrollTop: Math.max(0, Number(snapshot?.scrollTop) || 0),
        ts: Date.now(),
      })
    );
  } catch {
    // ignore quota / private mode
  }
}

export function peekCatalogPageState() {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Read once and clear — use when MainPage remounts after Back. */
export function consumeCatalogPageState() {
  const parsed = peekCatalogPageState();
  clearCatalogPageState();
  return parsed;
}

export function clearCatalogPageState() {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
