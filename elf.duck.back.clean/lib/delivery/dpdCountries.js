/** Країни міжнародної доставки DPD (код ISO → назви). */
export const DPD_COUNTRIES = [
  { code: "AT", ru: "Австрия", pl: "Austria", en: "Austria" },
  { code: "BE", ru: "Бельгия", pl: "Belgia", en: "Belgium" },
  { code: "BG", ru: "Болгария", pl: "Bułgaria", en: "Bulgaria" },
  { code: "HU", ru: "Венгрия", pl: "Węgry", en: "Hungary" },
  { code: "DE", ru: "Германия", pl: "Niemcy", en: "Germany" },
  { code: "GR", ru: "Греция", pl: "Grecja", en: "Greece" },
  { code: "IE", ru: "Ирландия", pl: "Irlandia", en: "Ireland" },
  { code: "ES", ru: "Испания", pl: "Hiszpania", en: "Spain" },
  { code: "IT", ru: "Италия", pl: "Włochy", en: "Italy" },
  { code: "LV", ru: "Латвия", pl: "Łotwa", en: "Latvia" },
  { code: "LT", ru: "Литва", pl: "Litwa", en: "Lithuania" },
  { code: "LU", ru: "Люксембург", pl: "Luksemburg", en: "Luxembourg" },
  { code: "NL", ru: "Нидерланды", pl: "Holandia", en: "Netherlands" },
  { code: "PT", ru: "Португалия", pl: "Portugalia", en: "Portugal" },
  { code: "RO", ru: "Румыния", pl: "Rumunia", en: "Romania" },
  { code: "SK", ru: "Словакия", pl: "Słowacja", en: "Slovakia" },
  { code: "SI", ru: "Словения", pl: "Słowenia", en: "Slovenia" },
  { code: "FR", ru: "Франция", pl: "Francja", en: "France" },
  { code: "HR", ru: "Хорватия", pl: "Chorwacja", en: "Croatia" },
  { code: "CZ", ru: "Чехия", pl: "Czechy", en: "Czechia" },
  { code: "EE", ru: "Эстония", pl: "Estonia", en: "Estonia" },
];

export const DPD_COUNTRY_CODES = new Set(DPD_COUNTRIES.map((row) => row.code));

export function isDpdCountry(code) {
  return DPD_COUNTRY_CODES.has(String(code || "").trim().toUpperCase());
}

export function getDpdCountryLabel(code, lang = "ru") {
  const row = DPD_COUNTRIES.find(
    (item) => item.code === String(code || "").trim().toUpperCase()
  );
  if (!row) return String(code || "").trim();
  if (lang === "pl") return row.pl;
  return row.ru;
}

/** Сума штук у кошику (qty кожного рядка). */
export function countCartPieces(items = []) {
  return (Array.isArray(items) ? items : []).reduce((sum, item) => {
    const qty = Number(item?.qty ?? item?.quantity ?? 0);
    return sum + (Number.isFinite(qty) && qty > 0 ? qty : 0);
  }, 0);
}

/**
 * Тариф DPD за кількістю штук (завжди платний).
 * 1–10 → 30 zł, 11–40 → 40 zł, 41+ → 50 zł
 */
export function resolveDpdDeliveryFeeZl(pieces) {
  const n = Math.max(0, Number(pieces) || 0);
  if (n <= 0) return 30;
  if (n <= 10) return 30;
  if (n <= 40) return 40;
  return 50;
}

export function getDpdTrackingUrl(trackingNumber) {
  const track = String(trackingNumber || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!track) return "";
  return `https://tracktrace.dpd.com.pl/parcelDetails?typ=1&p1=${encodeURIComponent(
    track
  )}`;
}
