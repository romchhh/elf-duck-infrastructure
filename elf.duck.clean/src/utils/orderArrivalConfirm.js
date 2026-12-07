/** Pickup order after payment submit, still missing arrival time. */
export function orderNeedsArrivalConfirm(order) {
  if (!order) return false;

  const deliveryType = String(
    order?.checkoutDeliveryType || order?.deliveryType || ""
  )
    .trim()
    .toLowerCase();

  const methodLabel = String(order?.methodLabel || "")
    .trim()
    .toLowerCase();

  const isPickup =
    deliveryType === "pickup" ||
    methodLabel.includes("самовывоз") ||
    methodLabel.includes("odbiór") ||
    methodLabel.includes("odbior");

  if (!isPickup) return false;
  if (String(order?.arrivalTime || "").trim()) return false;

  const paymentStatus = String(order?.payment?.status || "")
    .trim()
    .toLowerCase();

  // Після вибору оплати (checking/awaiting) клієнт ще має вказати час.
  return paymentStatus === "checking" || paymentStatus === "awaiting";
}

export function getOrderPaymentStepLabel(order, t) {
  const translate =
    typeof t === "function"
      ? t
      : (ru) => ru;

  if (orderNeedsArrivalConfirm(order)) {
    return translate(
      "Указать время прибытия",
      "Podaj godzinę przybycia"
    );
  }

  const paymentStatus = String(order?.payment?.status || "")
    .trim()
    .toLowerCase();

  if (paymentStatus === "paid") {
    return translate("Оплачено", "Opłacono");
  }

  if (paymentStatus === "checking") {
    return translate(
      "Оплата на проверке",
      "Płatność w weryfikacji"
    );
  }

  if (paymentStatus === "awaiting") {
    return translate("Ожидаю вас", "Czekam na Ciebie");
  }

  return translate("Способ оплаты", "Metoda płatności");
}
