import { appPath } from "../../utils/appMode.js";
import { orderNeedsArrivalConfirm } from "../../utils/orderArrivalConfirm.js";

export function checkoutPaymentPath(orderId) {
  const id = String(orderId || "").trim();
  return appPath(`/checkout/payment/${encodeURIComponent(id)}`);
}

export function checkoutArrivalPath(orderId) {
  const id = String(orderId || "").trim();
  return appPath(`/checkout/arrival/${encodeURIComponent(id)}`);
}

export function checkoutThanksPath(orderId) {
  const id = String(orderId || "").trim();
  return appPath(`/checkout/thanks/${encodeURIComponent(id)}`);
}

/** After payment submit — arrival if needed, otherwise thanks. */
export function checkoutNextAfterPayment(order) {
  const id = String(order?._id || "").trim();
  if (!id) return appPath("/orders");
  if (orderNeedsArrivalConfirm(order)) return checkoutArrivalPath(id);
  return checkoutThanksPath(id);
}
