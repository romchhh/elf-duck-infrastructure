/** Detect BLIK payment method (InPost BLIK orders also enter the monthly giveaway). */
export function isBlikOrderPayment(order) {
  const method = String(order?.payment?.method || "")
    .trim()
    .toLowerCase();
  return method === "blik";
}
