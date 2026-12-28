/** In-app notices (styled) — replaces Telegram showPopup / showAlert where we control UI. */

const listeners = new Set();
let current = null;

function emit() {
  listeners.forEach((fn) => {
    try {
      fn(current);
    } catch (_) {}
  });
}

function inferTone(title, message) {
  const blob = `${title || ""} ${message || ""}`;
  if (/❌|ошибк|błąd|error|не удалось|nie udało/i.test(blob)) return "error";
  if (/⚠️|максимум|maksimum|недосту|niedostę|нельзя|nie można|внимание|uwaga/i.test(blob)) {
    return "warning";
  }
  return "info";
}

/**
 * @param {{ title?: string, message?: string, tone?: 'info'|'warning'|'error', okLabel?: string }} opts
 */
export function showAppNotice(opts = {}) {
  const title = String(opts.title || "").trim();
  const message = String(opts.message || "").trim();
  if (!title && !message) return;

  current = {
    id: Date.now() + Math.random(),
    title,
    message,
    tone: opts.tone || inferTone(title, message),
    okLabel: opts.okLabel || "",
    actionLabel: String(opts.actionLabel || "").trim(),
    actionUrl: String(opts.actionUrl || "").trim(),
  };
  emit();
}

/** Single-blob alerts (cashback rules, stock hints, etc.). */
export function showAppAlert(text, opts = {}) {
  const raw = String(text || "").trim();
  if (!raw) return;

  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length <= 1) {
    showAppNotice({ title: "", message: raw, ...opts });
    return;
  }

  const title = lines[0];
  const message = lines.slice(1).join("\n");
  showAppNotice({ title, message, ...opts });
}

export function clearAppNotice() {
  current = null;
  emit();
}

export function subscribeAppNotice(fn) {
  listeners.add(fn);
  if (current) {
    try {
      fn(current);
    } catch (_) {}
  }
  return () => listeners.delete(fn);
}

export function getAppNotice() {
  return current;
}
