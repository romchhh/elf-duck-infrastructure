import { appPath } from "./appMode.js";

const CHECKOUT_RETURN_KEY = "elfduck_checkout_return_v1";

/** Normalize location.pathname (basename already stripped by RR). */
export function normalizeAppPathname(pathname = "/") {
  const raw = String(pathname || "/").trim() || "/";
  return raw.replace(/\/+$/, "") || "/";
}

export function peekCheckoutReturnPath() {
  try {
    return String(sessionStorage.getItem(CHECKOUT_RETURN_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function setCheckoutReturnPath(path) {
  try {
    const next = String(path || "").trim();
    if (!next) sessionStorage.removeItem(CHECKOUT_RETURN_KEY);
    else sessionStorage.setItem(CHECKOUT_RETURN_KEY, next);
  } catch {
    /* ignore */
  }
}

export function clearCheckoutReturnPath() {
  setCheckoutReturnPath("");
}

/** Open cart — or resume delivery form after «В КАТАЛОГ» from checkout. */
export function resolveCartOpenPath() {
  if (peekCheckoutReturnPath() === "/cart/delivery") {
    return appPath("/cart/delivery");
  }
  return appPath("/cart");
}

/**
 * Explicit back targets — Telegram WebView history.length/-1 is unreliable.
 * Returns { path, replace } or null to fall back to history.
 */
export function resolveAppBackNavigation(pathname = "/") {
  const path = normalizeAppPathname(pathname);

  if (path === "/" || path === "") return null;

  // Delivery form → cart (replace so Back from cart doesn't reopen delivery)
  if (/\/cart\/delivery$/.test(path)) {
    return { path: appPath("/cart"), replace: true };
  }

  if (path === "/cart" || /\/cart$/.test(path)) {
    return { path: appPath("/"), replace: false };
  }

  if (/\/checkout\/(payment|arrival)\//.test(path)) {
    return { path: appPath("/orders"), replace: true };
  }

  if (/\/checkout\/thanks\//.test(path)) {
    return { path: appPath("/"), replace: true };
  }

  if (/\/product\//.test(path)) {
    return { path: appPath("/"), replace: false };
  }

  if (
    path === "/orders" ||
    path === "/referral" ||
    path === "/managers" ||
    path === "/promo" ||
    path === "/service-review" ||
    path === "/giveaway-review"
  ) {
    return { path: appPath("/"), replace: false };
  }

  return null;
}
