import { formatOrderItemSummaryLabel } from "../orderFlavorLabel.js";

export function getCrmOrderStatus(status) {
  const value = String(status || "");

  if (
    value === "canceled" ||
    value === "annulled"
  ) {
    return "cancelled";
  }

  if (
    value === "completed" ||
    value === "done" ||
    value === "shipped"
  ) {
    return "done";
  }

  return "processing";
}

export function getCrmPaymentLabel(method) {
  const value = String(
    method || ""
  )
    .trim()
    .toLowerCase();

  const labels = {
    blik: "BLIK",
    cash: "Наличные",
    crypto: "Крипто",
    ua_card: "Карта",
    card: "Карта",
    cashback: "Кэшбэк",
  };

  return (
    labels[value] ||
    method ||
    "—"
  );
}

export function getCrmDeliveryLabel(order) {
  if (
    order?.deliveryType === "pickup"
  ) {
    return "Самовывоз";
  }

  if (
    order?.deliveryMethod === "courier"
  ) {
    return "Курьер";
  }

  if (
    order?.deliveryMethod === "inpost"
  ) {
    return "InPost";
  }

  return "—";
}

function flavorPaidZl(flavor) {
  const qty = Math.max(0, Number(flavor?.qty || 0));
  const gift = Math.min(qty, Math.max(0, Number(flavor?.giftQty || 0)));
  return Number(((qty - gift) * Number(flavor?.unitPrice || 0)).toFixed(2));
}

export function getCrmItemsLabel(items = []) {
  const list = Array.isArray(items) ? items : [];
  const parts = [];
  const seenNy = new Set();

  for (const item of list) {
    const flavors = Array.isArray(item?.flavors) ? item.flavors : [];
    for (const flavor of flavors) {
      const offerKey = String(flavor?.offerKey || "").trim();
      const bundleGroupId = String(flavor?.bundleGroupId || "").trim();
      if (
        (offerKey !== "ny-pod-liquid" && offerKey !== "ny-111") ||
        !bundleGroupId
      ) {
        continue;
      }
      const bundleId = `${offerKey}@@${bundleGroupId}`;
      if (seenNy.has(bundleId)) continue;
      seenNy.add(bundleId);

      let charge = 0;
      for (const row of list) {
        for (const f of Array.isArray(row?.flavors) ? row.flavors : []) {
          if (
            String(f?.offerKey || "").trim() === offerKey &&
            String(f?.bundleGroupId || "").trim() === bundleGroupId
          ) {
            charge += flavorPaidZl(f);
          }
        }
      }
      const title =
        offerKey === "ny-pod-liquid"
          ? "POD + любая жидкость"
          : "Акция 1+1=3";
      parts.push(`${title} ${Number(charge).toFixed(0)} zł`);
    }
  }

  for (const item of list) {
    const flavors = Array.isArray(item?.flavors) ? item.flavors : [];
    const hasOnlyNy = flavors.length > 0 && flavors.every((f) => {
      const offerKey = String(f?.offerKey || "").trim();
      const bundleGroupId = String(f?.bundleGroupId || "").trim();
      return (
        (offerKey === "ny-pod-liquid" || offerKey === "ny-111") &&
        Boolean(bundleGroupId)
      );
    });
    if (hasOnlyNy) continue;

    const label = formatOrderItemSummaryLabel({
      ...item,
      flavors: flavors.filter((f) => {
        const offerKey = String(f?.offerKey || "").trim();
        const bundleGroupId = String(f?.bundleGroupId || "").trim();
        return !(
          (offerKey === "ny-pod-liquid" || offerKey === "ny-111") &&
          bundleGroupId
        );
      }),
    });
    if (label) parts.push(label);
  }

  return parts.filter(Boolean).join("; ");
}
