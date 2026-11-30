import { getDpdCountryLabel } from "./dpdCountries.js";

function esc(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function joinName(data = {}) {
  const first = String(data.firstName || "").trim();
  const last = String(data.lastName || "").trim();
  const combined = [first, last].filter(Boolean).join(" ").trim();
  if (combined) return combined;
  return String(data.fullName || "").trim();
}

function formatStreetLine(data = {}) {
  const street = String(data.street || "").trim();
  const house = String(data.houseNumber || "").trim();
  const apt = String(data.apartment || "").trim();
  if (!street && !house) return "";
  let line = street;
  if (house) line = line ? `${line} ${house}` : house;
  if (apt) line = `${line}/${apt}`;
  return line;
}

/**
 * Рядки доставки для картки менеджера / повідомлення про оплату.
 * HTML вже escaped.
 */
export function buildDeliveryDetailLines(order) {
  const deliveryType = String(order?.deliveryType || "").trim().toLowerCase();
  const method = String(order?.deliveryMethod || "").trim().toLowerCase();
  const service = String(order?.inpostService || "").trim().toLowerCase();
  const data = order?.inpostData || {};
  const lines = [];

  if (deliveryType === "pickup") {
    if (order?.arrivalTime) {
      lines.push(`🚚 <b>Клиент будет в ${esc(order.arrivalTime)}</b>`);
    }
    return lines;
  }

  if (deliveryType !== "delivery") return lines;

  if (method === "courier") {
    if (order?.courierAddress) {
      lines.push(`📍 <b>Адрес доставки:</b> ${esc(order.courierAddress)}`);
    }
    if (order?.courierContactPhone) {
      lines.push(`📞 <b>Телефон:</b> ${esc(order.courierContactPhone)}`);
    }
    if (order?.courierDistrict) {
      lines.push(`🌍 <b>Район:</b> ${esc(order.courierDistrict)}`);
    }
    if (Number(order?.deliveryFeeZl || 0) > 0) {
      lines.push(
        `🚚 <b>Стоимость доставки:</b> ${Number(order.deliveryFeeZl || 0).toFixed(2)} PLN`
      );
    }
    if (order?.deliveryTimeWindow) {
      lines.push(
        `🕒 <b>Временной промежуток:</b> ${esc(order.deliveryTimeWindow)}`
      );
    }
    return lines;
  }

  const name = joinName(data);
  const countryCode = String(
    data.country || order?.deliveryCountry || "PL"
  )
    .trim()
    .toUpperCase();
  const countryLabel = getDpdCountryLabel(countryCode, "ru") || countryCode;
  const isLocker = method === "inpost" && service !== "courier";
  const isAddress =
    (method === "inpost" && service === "courier") || method === "dpd";

  if (isLocker) {
    if (name) lines.push(`👤 <b>Имя:</b> ${esc(name)}`);
    if (data.phone) lines.push(`📞 <b>Телефон:</b> ${esc(data.phone)}`);
    if (data.email) lines.push(`✉️ <b>Email:</b> ${esc(data.email)}`);
    lines.push(`🌍 <b>Страна:</b> ${esc(countryLabel)}`);
    if (data.lockerAddress) {
      lines.push(`📦 <b>Пачкомат:</b> ${esc(data.lockerAddress)}`);
    }
  } else if (isAddress) {
    if (name) lines.push(`👤 <b>Имя:</b> ${esc(name)}`);
    if (data.phone) lines.push(`📞 <b>Телефон:</b> ${esc(data.phone)}`);
    if (data.email) lines.push(`✉️ <b>Email:</b> ${esc(data.email)}`);
    lines.push(`🌍 <b>Страна:</b> ${esc(countryLabel)}`);
    if (data.city) lines.push(`🏙 <b>Город:</b> ${esc(data.city)}`);
    if (data.postalCode) {
      lines.push(`📫 <b>Индекс:</b> ${esc(data.postalCode)}`);
    }
    const streetLine = formatStreetLine(data);
    if (streetLine) lines.push(`📍 <b>Адрес:</b> ${esc(streetLine)}`);
  }

  if (method === "inpost" && Number(order?.inpostDeliveryFeeZl || 0) > 0) {
    lines.push(
      `🚚 <b>Стоимость доставки InPost:</b> ${Number(
        order.inpostDeliveryFeeZl || 0
      ).toFixed(2)} PLN`
    );
  }
  if (method === "dpd" && Number(order?.dpdDeliveryFeeZl || 0) > 0) {
    lines.push(
      `🚚 <b>Стоимость доставки DPD:</b> ${Number(
        order.dpdDeliveryFeeZl || 0
      ).toFixed(2)} PLN`
    );
  }
  if (method === "inpost" && Number(order?.inpostPackageUnits || 0) > 0) {
    lines.push(
      `📦 <b>Условные единицы:</b> ${Number(order.inpostPackageUnits || 0).toFixed(
        2
      )}`
    );
  }

  return lines;
}

/** Plain-text блок для повідомлення клієнту після підтвердження оплати. */
export function buildDeliveryDetailsClientText(order, lang = "ru") {
  const method = String(order?.deliveryMethod || "").trim().toLowerCase();
  const service = String(order?.inpostService || "").trim().toLowerCase();
  const data = order?.inpostData || {};
  if (!["inpost", "dpd"].includes(method)) return "";

  const name = joinName(data);
  const countryCode = String(data.country || order?.deliveryCountry || "PL")
    .trim()
    .toUpperCase();
  const countryLabel =
    getDpdCountryLabel(countryCode, lang === "pl" ? "pl" : "ru") || countryCode;
  const lines = [];

  if (lang === "pl") {
    lines.push("<b>Dane dostawy:</b>");
  } else {
    lines.push("<b>Данные доставки:</b>");
  }

  if (name) lines.push(`${lang === "pl" ? "Imię" : "Имя"}: <b>${esc(name)}</b>`);
  if (data.phone) {
    lines.push(`${lang === "pl" ? "Telefon" : "Телефон"}: <b>${esc(data.phone)}</b>`);
  }
  if (data.email) lines.push(`Email: <b>${esc(data.email)}</b>`);
  lines.push(
    `${lang === "pl" ? "Kraj" : "Страна"}: <b>${esc(countryLabel)}</b>`
  );

  if (method === "inpost" && service !== "courier") {
    if (data.lockerAddress) {
      lines.push(
        `${lang === "pl" ? "Paczkomat" : "Пачкомат"}: <b>${esc(
          data.lockerAddress
        )}</b>`
      );
    }
  } else {
    if (data.city) {
      lines.push(`${lang === "pl" ? "Miasto" : "Город"}: <b>${esc(data.city)}</b>`);
    }
    if (data.postalCode) {
      lines.push(
        `${lang === "pl" ? "Kod pocztowy" : "Индекс"}: <b>${esc(
          data.postalCode
        )}</b>`
      );
    }
    const streetLine = formatStreetLine(data);
    if (streetLine) {
      lines.push(
        `${lang === "pl" ? "Adres" : "Адрес"}: <b>${esc(streetLine)}</b>`
      );
    }
  }

  return lines.join("\n");
}
