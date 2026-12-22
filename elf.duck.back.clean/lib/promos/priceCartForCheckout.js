import Product from "../../models/Product.js";
import { loadSmartPricingSettings } from "../crm/smartPricingSettings.js";
import { repriceCartItemsWithSmartPricing } from "../server/helpers/chunk05.js";
import {
  applyReferralFirstOrderDiscountToCartItems,
  getIsReferralFirstOrderDiscountEligible,
} from "../server/helpers/chunk06.js";
import { applyMerryOnePlusOne } from "./merryOnePlusOne.js";
import {
  applyNewYearOffers,
  mergeDuplicateCartOfferLines,
  normalizeNyOfferTags,
} from "./newYearOffers.js";

/**
 * Ціна на підтвердженні замовлення рахується тільки на сервері.
 * Клієнтські unitPrice і giftQty не використовуються.
 */
export async function priceCartItemsForCheckout(items, telegramId, preloadedProducts) {
  const source = mergeDuplicateCartOfferLines(Array.isArray(items) ? items : []);
  if (!source.length) return [];

  const productKeys = Array.from(
    new Set(source.map((it) => String(it?.productKey || "").trim()).filter(Boolean))
  );

  const products = Array.isArray(preloadedProducts) && preloadedProducts.length
    ? preloadedProducts
    : productKeys.length
      ? await Product.find(
          { productKey: { $in: productKeys } },
          {
            productKey: 1,
            categoryKey: 1,
            price: 1,
            listPriceZl: 1,
            title1: 1,
            title2: 1,
            newBadge: 1,
            flavors: 1,
          }
        ).lean()
      : [];

  const settings = await loadSmartPricingSettings();
  const taggedItems = normalizeNyOfferTags(source, products);
  const { repricedItems } = repriceCartItemsWithSmartPricing(
    taggedItems,
    products,
    settings
  );
  const nyItems = applyNewYearOffers(repricedItems, products);
  const merryItems = applyMerryOnePlusOne(nyItems);
  const eligibility = await getIsReferralFirstOrderDiscountEligible(
    telegramId,
    merryItems
  );

  if (!eligibility.eligible) {
    return merryItems.map((it) => ({
      ...it,
      referralFirstOrderDiscountPercent: 0,
      referralFirstOrderDiscountPerItem: 0,
      referralFirstOrderDiscountTotalZl: 0,
    }));
  }

  return applyReferralFirstOrderDiscountToCartItems(
    merryItems,
    eligibility.percent
  ).items;
}
