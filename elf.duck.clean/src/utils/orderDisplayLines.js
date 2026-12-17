import {
  NY_OFFER_111,
  NY_OFFER_POD,
  isNyOfferKey,
} from "./nyOffers.js";
import { lineChargeZl, merryGiftQtyOf } from "./merryOnePlusOne.js";
import { getCurrentLanguage } from "./i18n.js";

function productTitleOf(item) {
  const title1 = String(
    item?.productTitle1 || item?.title1 || item?.product?.title1 || ""
  ).trim();
  const title2 = String(
    item?.productTitle2 || item?.title2 || item?.product?.title2 || ""
  ).trim();
  return (
    [title1, title2].filter(Boolean).join(" ").trim() ||
    String(
      item?.productTitle ||
        item?.title ||
        item?.name ||
        item?.product?.title ||
        item?.productKey ||
        "ELF DUCK"
    ).trim()
  );
}

function flavorChargeZl(row) {
  return lineChargeZl({
    qty: row.qty,
    giftQty: row.giftQty,
    unitPrice: row.unitPrice,
    offerKey: row.offerKey,
  });
}

/** Плоскі рядки замовлення (1 flavor = 1 рядок) з тегами оферів. */
export function flattenOrderFlavorLines(orderItems) {
  const raw = Array.isArray(orderItems) ? orderItems : [];
  const out = [];

  for (const item of raw) {
    const productKey = String(
      item?.productKey || item?.product?.productKey || ""
    ).trim();
    const productTitle = productTitleOf(item);
    const flavors = Array.isArray(item?.flavors) ? item.flavors : null;

    if (flavors?.length) {
      for (const fl of flavors) {
        const qty = Math.max(1, Number(fl?.qty || fl?.quantity || 1) || 1);
        const giftQty = Math.min(
          qty,
          Math.max(0, Number(fl?.giftQty || 0))
        );
        const unitPrice = Number(fl?.unitPrice || item?.unitPrice || 0);
        const offerKey = String(fl?.offerKey || item?.offerKey || "").trim();
        const bundleGroupId = String(
          fl?.bundleGroupId || item?.bundleGroupId || ""
        ).trim();
        out.push({
          key: `${productKey}__${fl?.flavorKey || fl?.label || ""}__${offerKey}__${bundleGroupId}__${
            fl?.nyGift ? "g" : "p"
          }`,
          productKey,
          productTitle,
          flavorKey: String(fl?.flavorKey || "").trim(),
          flavorLabel: String(
            fl?.flavorLabel || fl?.label || fl?.snapshot?.flavorLabel || ""
          ).trim(),
          qty,
          giftQty,
          nyGift: Boolean(fl?.nyGift) || giftQty > 0,
          unitPrice,
          baseUnitPrice: Number(
            fl?.baseUnitPrice || item?.baseUnitPrice || unitPrice || 0
          ),
          smartDiscountTotalZl: Number(fl?.smartDiscountTotalZl || 0),
          offerKey,
          bundleGroupId,
          gradient: Array.isArray(fl?.gradient)
            ? fl.gradient.slice(0, 2)
            : Array.isArray(item?.gradient)
              ? item.gradient.slice(0, 2)
              : null,
          orderImgUrl: String(item?.orderImgUrl || "").trim(),
          cardBgUrl: String(item?.cardBgUrl || "").trim(),
          cardDuckUrl: String(item?.cardDuckUrl || "").trim(),
        });
      }
      continue;
    }

    const qty = Math.max(1, Number(item?.qty || item?.quantity || 1) || 1);
    const giftQty = Math.min(qty, Math.max(0, Number(item?.giftQty || 0)));
    const unitPrice = Number(item?.unitPrice || item?.price || 0);
    const offerKey = String(item?.offerKey || "").trim();
    const bundleGroupId = String(item?.bundleGroupId || "").trim();
    out.push({
      key: `${productKey}__${item?.flavorKey || ""}__${offerKey}__${bundleGroupId}`,
      productKey,
      productTitle,
      flavorKey: String(item?.flavorKey || "").trim(),
      flavorLabel: String(
        item?.flavorLabel ||
          item?.flavor?.label ||
          item?.snapshot?.flavorLabel ||
          ""
      ).trim(),
      qty,
      giftQty,
      nyGift: Boolean(item?.nyGift) || giftQty > 0,
      unitPrice,
      baseUnitPrice: Number(item?.baseUnitPrice || unitPrice || 0),
      smartDiscountTotalZl: Number(item?.smartDiscountTotalZl || 0),
      offerKey,
      bundleGroupId,
      gradient: Array.isArray(item?.flavor?.gradient)
        ? item.flavor.gradient.slice(0, 2)
        : Array.isArray(item?.gradient)
          ? item.gradient.slice(0, 2)
          : null,
      orderImgUrl: String(item?.orderImgUrl || "").trim(),
      cardBgUrl: String(item?.cardBgUrl || "").trim(),
      cardDuckUrl: String(item?.cardDuckUrl || "").trim(),
    });
  }

  return out;
}

export function nyOfferDisplayTitle(offerKey, language) {
  const isPl =
    String(language || getCurrentLanguage() || "")
      .trim()
      .toLowerCase() === "pl";
  if (offerKey === NY_OFFER_POD) {
    return isPl ? "POD + dowolny liquid" : "POD + любая жидкость";
  }
  if (offerKey === NY_OFFER_111) {
    return isPl ? "Akcja 1+1=3" : "Акция 1+1=3";
  }
  return "";
}

/**
 * Рядки для UI: звичайні SKU + згруповані NY-офери з реальною сумою списання.
 */
export function buildOrderDisplayRows(orderItems, { language } = {}) {
  const flat = flattenOrderFlavorLines(orderItems);
  const rows = [];
  const seenBundles = new Set();

  for (const line of flat) {
    const offerKey = String(line.offerKey || "").trim();
    const bundleGroupId = String(line.bundleGroupId || "").trim();

    if (isNyOfferKey(offerKey) && bundleGroupId) {
      const bundleId = `${offerKey}@@${bundleGroupId}`;
      if (seenBundles.has(bundleId)) continue;
      seenBundles.add(bundleId);

      const lines = flat.filter(
        (row) =>
          String(row.offerKey || "") === offerKey &&
          String(row.bundleGroupId || "") === bundleGroupId
      );
      const chargeZl = Number(
        lines.reduce((sum, row) => sum + flavorChargeZl(row), 0).toFixed(2)
      );
      const baseZl = chargeZl;
      const thumbLine =
        lines.find((row) => !row.nyGift && merryGiftQtyOf(row) <= 0) ||
        lines[0];

      rows.push({
        kind: "ny",
        key: `ny@@${bundleId}`,
        offerKey,
        bundleGroupId,
        title: nyOfferDisplayTitle(offerKey, language),
        qty: 1,
        chargeZl,
        baseZl,
        smartDiscountTotalZl: 0,
        thumbLine,
        lines: lines.map((row) => ({
          ...row,
          chargeZl: flavorChargeZl(row),
        })),
      });
      continue;
    }

    if (isNyOfferKey(offerKey) && !bundleGroupId) {
      // Офер без групи — все одно рахуємо giftQty, без смарт-скидки.
      const chargeZl = flavorChargeZl(line);
      rows.push({
        kind: "sku",
        key: line.key,
        ...line,
        chargeZl,
        baseZl: chargeZl,
        smartDiscountTotalZl: 0,
        isGift: merryGiftQtyOf(line) > 0 || Boolean(line.nyGift),
      });
      continue;
    }

    const chargeZl = flavorChargeZl(line);
    const baseUnit = Number(line.baseUnitPrice || line.unitPrice || 0);
    const paidQty = Math.max(0, line.qty - merryGiftQtyOf(line));
    const baseZl = Number((baseUnit * paidQty).toFixed(2));
    rows.push({
      kind: "sku",
      key: line.key,
      ...line,
      chargeZl,
      baseZl,
      isGift: merryGiftQtyOf(line) > 0,
    });
  }

  return rows;
}
