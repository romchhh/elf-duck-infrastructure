/**
 * Новорічні офери. Окремий шар: прибрати файл і виклики — акція зникає.
 *
 * Позиції лишаються реальними SKU, позначені offerKey, тому офер не живе в каталозі Mongo.
 *
 * №1 POD + будь-яка рідина: обидві штуки в продажах, різниця каталог − комплект у «Скидки».
 * №2 1+1=3 (моделі можна мішати): оплачені штуки в продажах, третя в «Брак» через giftQty.
 */

export const NY_OFFER_POD = "ny-pod-liquid";
export const NY_OFFER_111 = "ny-111";

export const NY_POD_BUNDLES = [
  { productKey: "xros-6-mini-pod", priceZl: 125 },
  { productKey: "xros-6-pod", priceZl: 140 },
  { productKey: "xros-5-pod", priceZl: 125 },
  { productKey: "oxva-pod", priceZl: 110 },
];

/** MERRY MI 30K — одноразка, не рідина merry-mi. */
export const NY_111_PRODUCT_KEYS = [
  "elf-duck-d3-25k",
  "elf-duck-bc-45000",
  "elf-duck-gh-33000-pro",
  "elf-duck-moon-40k",
  "elf-duck-trio-40k",
  "merry-mi-blade-30k",
];

const POD_PRICE = new Map(NY_POD_BUNDLES.map((row) => [row.productKey, row.priceZl]));
const ONE_PLUS_KEYS = new Set(NY_111_PRODUCT_KEYS);

export function isNyOfferKey(value) {
  const key = String(value || "").trim();
  return key === NY_OFFER_POD || key === NY_OFFER_111;
}

export function isLiquidProduct(product) {
  return String(product?.categoryKey || "").trim().toLowerCase() === "liquids";
}

function catalogPrice(product) {
  return Number(Number(product?.price || 0).toFixed(2));
}

function clearReferral(row) {
  row.referralFirstOrderDiscountPercent = 0;
  row.referralFirstOrderDiscountPerItem = 0;
  row.referralFirstOrderDiscountTotalZl = 0;
}

function dropOffer(row) {
  row.offerKey = "";
  row.bundleGroupId = "";
}

/**
 * Залишає offerKey лише на валідних позиціях.
 * Невалідні рядки повертаються в звичайну ціну (smart) до перерахунку.
 */
export function normalizeNyOfferTags(items, products) {
  const byKey = new Map(
    (Array.isArray(products) ? products : []).map((product) => [
      String(product?.productKey || "").trim(),
      product,
    ])
  );
  const list = (Array.isArray(items) ? items : []).map((it) => ({ ...it }));

  list.forEach((it) => {
    const offerKey = String(it?.offerKey || "").trim();
    const productKey = String(it?.productKey || "").trim();
    if (offerKey === NY_OFFER_111) {
      if (!ONE_PLUS_KEYS.has(productKey)) dropOffer(it);
      return;
    }
    if (offerKey !== NY_OFFER_POD) {
      if (offerKey) dropOffer(it);
      return;
    }
    const isPod = POD_PRICE.has(productKey);
    const isLiquid = isLiquidProduct(byKey.get(productKey));
    if ((!isPod && !isLiquid) || !String(it?.bundleGroupId || "").trim()) {
      dropOffer(it);
    }
  });

  const groups = new Map();
  list.forEach((it, index) => {
    if (String(it?.offerKey || "") !== NY_OFFER_POD) return;
    const groupId = String(it?.bundleGroupId || "").trim();
    if (!groups.has(groupId)) groups.set(groupId, []);
    groups.get(groupId).push(index);
  });

  for (const indexes of groups.values()) {
    const podIndex = indexes.find((index) =>
      POD_PRICE.has(String(list[index]?.productKey || "").trim())
    );
    const liquidIndex = indexes.find((index) =>
      isLiquidProduct(byKey.get(String(list[index]?.productKey || "").trim()))
    );
    if (podIndex == null || liquidIndex == null || podIndex === liquidIndex) {
      for (const index of indexes) dropOffer(list[index]);
      continue;
    }
    for (const index of indexes) {
      if (index !== podIndex && index !== liquidIndex) dropOffer(list[index]);
    }
  }

  return list;
}

function priceBundleUnits(row, catalog, unitPay, bundles) {
  const qty = Math.max(1, Number(row?.qty || 1));
  const paired = Math.min(qty, Math.max(0, bundles));
  const extra = qty - paired;
  const charge = unitPay * paired + catalog * extra;
  row.qty = qty;
  row.unitPrice = Number((charge / qty).toFixed(2));
  row.baseUnitPrice = catalog > 0 ? catalog : row.unitPrice;
  row.giftQty = 0;
  row.offerKey = NY_OFFER_POD;
  clearReferral(row);
}

/**
 * @param {Array<object>} items
 * @param {Array<{productKey:string, price?:number, categoryKey?:string}>} products
 */
export function applyNewYearOffers(items, products) {
  const byKey = new Map(
    (Array.isArray(products) ? products : []).map((product) => [
      String(product?.productKey || "").trim(),
      product,
    ])
  );
  const list = normalizeNyOfferTags(items, products);

  const groups = new Map();
  list.forEach((it, index) => {
    if (String(it?.offerKey || "") !== NY_OFFER_POD) return;
    const groupId = String(it?.bundleGroupId || "").trim();
    if (!groupId) return;
    if (!groups.has(groupId)) groups.set(groupId, []);
    groups.get(groupId).push(index);
  });

  for (const indexes of groups.values()) {
    const podIndex = indexes.find((index) =>
      POD_PRICE.has(String(list[index]?.productKey || "").trim())
    );
    const liquidIndex = indexes.find((index) => {
      const product = byKey.get(String(list[index]?.productKey || "").trim());
      return isLiquidProduct(product);
    });

    if (podIndex == null || liquidIndex == null || podIndex === liquidIndex) {
      for (const index of indexes) dropOffer(list[index]);
      continue;
    }

    const pod = list[podIndex];
    const liquid = list[liquidIndex];
    const podKey = String(pod.productKey || "").trim();
    const liquidKey = String(liquid.productKey || "").trim();
    const bundlePrice = POD_PRICE.get(podKey);
    const podCatalog = catalogPrice(byKey.get(podKey));
    const liquidCatalog = catalogPrice(byKey.get(liquidKey));
    const bundles = Math.min(
      Math.max(0, Number(pod.qty || 0)),
      Math.max(0, Number(liquid.qty || 0))
    );
    const liquidPay = Math.min(liquidCatalog, bundlePrice);
    const podPay = Number((bundlePrice - liquidPay).toFixed(2));

    priceBundleUnits(pod, podCatalog, podPay, bundles);
    priceBundleUnits(liquid, liquidCatalog, liquidPay, bundles);
  }

  const handled111 = new Set();
  const trioGroups = new Map();
  list.forEach((it, index) => {
    if (String(it?.offerKey || "") !== NY_OFFER_111) return;
    const productKey = String(it?.productKey || "").trim();
    if (!ONE_PLUS_KEYS.has(productKey)) {
      dropOffer(it);
      it.nyGift = false;
      return;
    }
    // Fixed promo: 110 zł per paid unit (2+gift → 220 zł)
    it.unitPrice = 110;
    it.baseUnitPrice = 110;
    it.giftQty = 0;
    clearReferral(it);
    const groupId = String(it?.bundleGroupId || "").trim();
    if (!groupId || !it.nyGift) return;
    if (!trioGroups.has(groupId)) trioGroups.set(groupId, []);
    trioGroups.get(groupId).push(index);
  });

  for (const groupId of trioGroups.keys()) {
    const indexes = [];
    list.forEach((it, index) => {
      if (String(it?.offerKey || "") !== NY_OFFER_111) return;
      if (String(it?.bundleGroupId || "").trim() !== groupId) return;
      indexes.push(index);
    });
    const giftIndexes = indexes.filter((index) => Boolean(list[index]?.nyGift));
    const paidIndexes = indexes.filter((index) => !list[index]?.nyGift);
    const paidUnits = paidIndexes.reduce(
      (sum, index) => sum + Math.max(0, Number(list[index]?.qty || 0)),
      0
    );
    const giftUnits = giftIndexes.reduce(
      (sum, index) => sum + Math.max(0, Number(list[index]?.qty || 0)),
      0
    );
    // Явний набір зі сторінки офера: ≥2 платні + подарунок.
    if (giftIndexes.length >= 1 && paidUnits >= 2 && giftUnits >= 1) {
      let freeLeft = Math.floor((paidUnits + giftUnits) / 3);
      for (const index of giftIndexes) {
        if (freeLeft <= 0) break;
        const qty = Math.max(0, Number(list[index]?.qty || 0));
        const take = Math.min(qty, freeLeft);
        list[index].giftQty = take;
        freeLeft -= take;
      }
      if (freeLeft > 0) {
        const paidUnitsSorted = paidIndexes
          .map((index) => ({
            index,
            price: Number(list[index]?.unitPrice || 0),
          }))
          .sort((a, b) => a.price - b.price || a.index - b.index);
        for (const row of paidUnitsSorted) {
          if (freeLeft <= 0) break;
          const qty = Math.max(0, Number(list[row.index]?.qty || 0));
          const already = Number(list[row.index]?.giftQty || 0);
          const take = Math.min(qty - already, freeLeft);
          if (take > 0) {
            list[row.index].giftQty = already + take;
            freeLeft -= take;
          }
        }
      }
      for (const index of indexes) handled111.add(index);
      continue;
    }
    for (const index of indexes) {
      list[index].nyGift = false;
    }
  }

  const units = [];
  list.forEach((it, index) => {
    if (handled111.has(index)) return;
    if (String(it?.offerKey || "") !== NY_OFFER_111) return;
    const productKey = String(it?.productKey || "").trim();
    if (!ONE_PLUS_KEYS.has(productKey)) {
      dropOffer(it);
      return;
    }
    const price = 110;
    it.unitPrice = price;
    it.baseUnitPrice = price;
    it.giftQty = 0;
    it.nyGift = false;
    clearReferral(it);
    const qty = Math.max(0, Number(it?.qty || 0));
    for (let n = 0; n < qty; n += 1) units.push({ index, price });
  });

  const free = Math.floor(units.length / 3);
  units.sort((a, b) => a.price - b.price || a.index - b.index);
  const giftByIndex = new Map();
  for (let i = 0; i < free; i += 1) {
    const index = units[i].index;
    giftByIndex.set(index, (giftByIndex.get(index) || 0) + 1);
  }
  for (const [index, giftQty] of giftByIndex) {
    list[index].giftQty = giftQty;
  }

  return list;
}

/** Різниця каталогу і комплекта POD+рідина. У колонку «Скидки», не в смарт-сходинку. */
export function nyOfferSheetsDiscountZl(order) {
  let sum = 0;
  for (const item of order?.items || []) {
    const flavors = Array.isArray(item?.flavors) ? item.flavors : [];
    for (const flavor of flavors) {
      if (String(flavor?.offerKey || "") !== NY_OFFER_POD) continue;
      const qty = Math.max(0, Number(flavor?.qty || 0));
      const gift = Math.min(qty, Math.max(0, Number(flavor?.giftQty || 0)));
      const paid = Math.max(0, qty - gift);
      const base = Number(flavor?.baseUnitPrice || 0);
      const unit = Number(flavor?.unitPrice || 0);
      if (base > unit) sum += (base - unit) * paid;
    }
  }
  return Number(sum.toFixed(2));
}

function ny111Qty(row) {
  return Math.max(0, Number(row?.qty || 0));
}

function ny111GiftUnits(row) {
  const qty = ny111Qty(row);
  return Math.min(qty, Math.max(0, Number(row?.giftQty || 0)));
}

function ny111GroupIsComplete(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const units = list.reduce((sum, row) => sum + ny111Qty(row), 0);
  const gifts = list.reduce((sum, row) => sum + ny111GiftUnits(row), 0);
  if (units < 3) return false;
  if (gifts < 1) return false;
  return gifts === Math.floor(units / 3);
}

function cartOfferLineKey(row) {
  return [
    String(row?.productKey || "").trim(),
    String(row?.flavorKey || "").trim(),
    String(row?.offerKey || "").trim(),
    String(row?.bundleGroupId || "").trim(),
    row?.nyGift ? "g" : "p",
  ].join("@@");
}

/** Два однакові смаки в трійці мають лишатися двома штуками, не одним рядком. */
export function mergeDuplicateCartOfferLines(items) {
  const map = new Map();
  for (const row of Array.isArray(items) ? items : []) {
    const key = cartOfferLineKey(row);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...row });
      continue;
    }
    map.set(key, {
      ...prev,
      qty: Math.max(1, Number(prev.qty || 1)) + Math.max(1, Number(row.qty || 1)),
      giftQty:
        Math.max(0, Number(prev.giftQty || 0)) + Math.max(0, Number(row.giftQty || 0)),
    });
  }
  return [...map.values()];
}

/**
 * 1+1=3 можна оформити лише повним набором: мінімум 2 оплачені + подарунок.
 * 2 шт. без третьої качки — невалідний офер.
 */
export function getNy111CompletenessError(items) {
  const rows = (Array.isArray(items) ? items : []).filter(
    (it) => String(it?.offerKey || "").trim() === NY_OFFER_111
  );
  if (!rows.length) return null;

  const groups = new Map();
  const ungrouped = [];
  for (const row of rows) {
    const groupId = String(row?.bundleGroupId || "").trim();
    if (!groupId) {
      ungrouped.push(row);
      continue;
    }
    if (!groups.has(groupId)) groups.set(groupId, []);
    groups.get(groupId).push(row);
  }

  for (const groupRows of groups.values()) {
    if (!ny111GroupIsComplete(groupRows)) {
      return {
        error: "NY_111_NEED_GIFT",
        message:
          "В акции 1+1=3 нужно выбрать третье устройство в подарок.",
      };
    }
  }

  if (ungrouped.length && !ny111GroupIsComplete(ungrouped)) {
    return {
      error: "NY_111_NEED_GIFT",
      message: "В акции 1+1=3 нужно выбрать третье устройство в подарок.",
    };
  }

  return null;
}

export function orderHasNyOffer(orderOrItems) {
  if (orderOrItems && !Array.isArray(orderOrItems) && orderOrItems.nyOffer) {
    return true;
  }
  const items = Array.isArray(orderOrItems)
    ? orderOrItems
    : orderOrItems?.items || [];
  for (const item of items) {
    if (isNyOfferKey(item?.offerKey)) return true;
    const flavors = Array.isArray(item?.flavors) ? item.flavors : [];
    for (const flavor of flavors) {
      if (isNyOfferKey(flavor?.offerKey)) return true;
    }
  }
  return false;
}
