export const DPD_COUNTRIES = [
  { code: "AT", ru: "Австрия", pl: "Austria" },
  { code: "BE", ru: "Бельгия", pl: "Belgia" },
  { code: "BG", ru: "Болгария", pl: "Bułgaria" },
  { code: "HU", ru: "Венгрия", pl: "Węgry" },
  { code: "DE", ru: "Германия", pl: "Niemcy" },
  { code: "GR", ru: "Греция", pl: "Grecja" },
  { code: "IE", ru: "Ирландия", pl: "Irlandia" },
  { code: "ES", ru: "Испания", pl: "Hiszpania" },
  { code: "IT", ru: "Италия", pl: "Włochy" },
  { code: "LV", ru: "Латвия", pl: "Łotwa" },
  { code: "LT", ru: "Литва", pl: "Litwa" },
  { code: "LU", ru: "Люксембург", pl: "Luksemburg" },
  { code: "NL", ru: "Нидерланды", pl: "Holandia" },
  { code: "PT", ru: "Португалия", pl: "Portugalia" },
  { code: "RO", ru: "Румыния", pl: "Rumunia" },
  { code: "SK", ru: "Словакия", pl: "Słowacja" },
  { code: "SI", ru: "Словения", pl: "Słowenia" },
  { code: "FR", ru: "Франция", pl: "Francja" },
  { code: "HR", ru: "Хорватия", pl: "Chorwacja" },
  { code: "CZ", ru: "Чехия", pl: "Czechy" },
  { code: "EE", ru: "Эстония", pl: "Estonia" },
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
  return lang === "pl" ? row.pl : row.ru;
}

export function countCartPieces(items = []) {
  return (Array.isArray(items) ? items : []).reduce((sum, item) => {
    const qty = Number(item?.qty ?? item?.quantity ?? 0);
    return sum + (Number.isFinite(qty) && qty > 0 ? qty : 0);
  }, 0);
}

export function resolveDpdDeliveryFeeZl(pieces) {
  const n = Math.max(0, Number(pieces) || 0);
  if (n <= 10) return 30;
  if (n <= 40) return 40;
  return 50;
}
