import cardPod from "../assets/ny/card-pod.png";
import card111 from "../assets/ny/card-111.png";
import { isTestAppMode } from "./appMode.js";
import { getCurrentLanguage } from "./i18n.js";

/** Окремі офери. Прибрати цей модуль і виклики — акція зникає з тестового бота. */
export const NY_OFFER_POD = "ny-pod-liquid";
export const NY_OFFER_111 = "ny-111";

export const NY_CARD_POD = "ny-offer-pod-liquid";
export const NY_CARD_111 = "ny-offer-111";

export const NY_POD_BUNDLES = [
  { productKey: "xros-6-mini-pod", title: "XROS 6 MINI", priceZl: 125 },
  { productKey: "xros-6-pod", title: "XROS 6", priceZl: 140 },
  { productKey: "xros-5-pod", title: "XROS 5", priceZl: 125 },
  { productKey: "oxva-pod", title: "OXVA POD", priceZl: 110 },
];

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

export function isNyOfferCardKey(productKey) {
  const key = String(productKey || "").trim();
  return key === NY_CARD_POD || key === NY_CARD_111;
}

export function nyOfferPath(cardOrOfferKey) {
  const key = String(cardOrOfferKey || "").trim();
  if (key === NY_CARD_POD || key === NY_OFFER_POD || key === "pod-liquid") {
    return "/ny-offer/pod-liquid";
  }
  if (key === NY_CARD_111 || key === NY_OFFER_111 || key === "one-plus-one") {
    return "/ny-offer/one-plus-one";
  }
  return "";
}

export function orderHasNyOffer(orderOrItems) {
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

export function buildNyOfferCatalogCards() {
  if (!isTestAppMode()) return [];
  const isPl = getCurrentLanguage() === "pl";
  return [
    {
      productKey: NY_CARD_POD,
      title1: isPl ? "POD + LIQUID" : "POD + ЖИДКОСТЬ",
      title2: isPl ? "OFERTA ŚWIĄTECZNA" : "НОВОГОДНЯЯ АКЦИЯ",
      titleModal: isPl ? "POD + dowolny liquid" : "POD + любая жидкость",
      price: 110,
      priceLabel: isPl ? "od 110" : "от 110",
      cardBgUrl: cardPod,
      cardDuckUrl: "",
      flavors: [],
      sortOrder: -200,
      nyOffer: true,
      nyOfferKind: "pod",
      active: true,
    },
    {
      productKey: NY_CARD_111,
      title1: "1+1=3",
      title2: isPl
        ? "2 urządzenia + prezent"
        : "2 устройства + подарок",
      titleModal: isPl
        ? "Kup 2 — trzecie w prezencie"
        : "Купи 2 — третье в подарок",
      price: 0,
      priceLabel: "1+1=3",
      cardBgUrl: card111,
      cardDuckUrl: "",
      flavors: [],
      sortOrder: -190,
      nyOffer: true,
      nyOfferKind: "111",
      active: true,
    },
  ];
}

export function prependNyOfferCards(products) {
  const cards = buildNyOfferCatalogCards();
  if (!cards.length) return Array.isArray(products) ? products : [];
  const rest = (Array.isArray(products) ? products : []).filter(
    (product) => !isNyOfferCardKey(product?.productKey)
  );
  return [...cards, ...rest];
}

function clearReferral(row) {
  row.referralFirstOrderDiscountPercent = 0;
  row.referralFirstOrderDiscountPerItem = 0;
  row.referralFirstOrderDiscountTotalZl = 0;
}

/** Локальний перерахунок для миттєвого кошика. Сервер рахує ще раз з каталогу. */
export function applyClientNyOffers(items) {
  const list = (Array.isArray(items) ? items : []).map((it) => ({ ...it }));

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
    const liquidIndex = indexes.find(
      (index) =>
        !POD_PRICE.has(String(list[index]?.productKey || "").trim())
    );
    if (podIndex == null || liquidIndex == null) continue;
    const pod = list[podIndex];
    const liquid = list[liquidIndex];
    const price = POD_PRICE.get(String(pod.productKey || "").trim());
    const podCatalog = Number(pod.baseUnitPrice || 0);
    const liquidCatalog = Number(liquid.baseUnitPrice || 0);
    const bundles = Math.min(
      Math.max(0, Number(pod.qty || 0)),
      Math.max(0, Number(liquid.qty || 0))
    );
    const liquidPay = Math.min(liquidCatalog, price);
    const podPay = Number((price - liquidPay).toFixed(2));
    const priceUnits = (row, catalog, unitPay) => {
      const qty = Math.max(1, Number(row.qty || 1));
      const paired = Math.min(qty, bundles);
      const extra = qty - paired;
      const charge = unitPay * paired + catalog * extra;
      row.unitPrice = Number((charge / qty).toFixed(2));
      row.giftQty = 0;
      clearReferral(row);
    };
    priceUnits(pod, podCatalog, podPay);
    priceUnits(liquid, liquidCatalog, liquidPay);
  }

  const handled111 = new Set();
  const trioGroupIds = new Set();
  list.forEach((it) => {
    if (String(it?.offerKey || "") !== NY_OFFER_111) return;
    if (!it?.nyGift) return;
    const groupId = String(it?.bundleGroupId || "").trim();
    if (groupId) trioGroupIds.add(groupId);
  });

  for (const groupId of trioGroupIds) {
    const indexes = [];
    list.forEach((it, index) => {
      if (String(it?.offerKey || "") !== NY_OFFER_111) return;
      if (String(it?.bundleGroupId || "").trim() !== groupId) return;
      indexes.push(index);
    });
    for (const index of indexes) {
      const it = list[index];
      if (!ONE_PLUS_KEYS.has(String(it?.productKey || "").trim())) continue;
      const price = Number(it?.baseUnitPrice || it?.unitPrice || 0);
      it.unitPrice = price;
      it.baseUnitPrice = price;
      it.giftQty = 0;
      clearReferral(it);
    }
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
    if (giftIndexes.length >= 1 && paidUnits >= 2 && giftUnits >= 1) {
      let freeLeft = Math.floor((paidUnits + giftUnits) / 3);
      for (const index of giftIndexes) {
        if (freeLeft <= 0) break;
        const qty = Math.max(0, Number(list[index]?.qty || 0));
        const take = Math.min(qty, freeLeft);
        list[index].giftQty = take;
        freeLeft -= take;
      }
      for (const index of indexes) handled111.add(index);
      continue;
    }
    for (const index of indexes) list[index].nyGift = false;
  }

  const units = [];
  list.forEach((it, index) => {
    if (handled111.has(index)) return;
    if (String(it?.offerKey || "") !== NY_OFFER_111) return;
    if (!ONE_PLUS_KEYS.has(String(it?.productKey || "").trim())) return;
    const price = Number(it?.baseUnitPrice || it?.unitPrice || 0);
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
