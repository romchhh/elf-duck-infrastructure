import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { BROADCAST_TEMPLATES_COLLECTION } from "./constants.js";
import {
  getPushMediaPublicBaseUrl,
  getPushUploadDir,
} from "./pushMediaStorage.js";
import {
  NY_111_BUTTONS_PL,
  NY_111_BUTTONS_RU,
  NY_111_OFFER_PATH,
  NY_111_STARTAPP,
} from "./nyPushMailings.js";

export const HOLIDAY_HOURS_TEMPLATE_SLUG = "holiday-hours-promo";

const ASSET_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../assets/push"
);

const HOLIDAY_HOURS_BANNERS = {
  ru: "holiday-hours-ru.jpg",
  pl: "holiday-hours-pl.jpg",
};

export const HOLIDAY_HOURS_TEXT_RU = [
  "**Пока все отдыхают — мы работаем!** 🎅",
  "",
  "Мы на связи даже в праздничные дни.",
  "🚚 Есть самовывоз и **доставка** — оформляй заказ, как тебе удобно.",
  "",
  "🎁 **Праздничные акции**",
  "**1+1=3** — две одноразки из списка акции, третья в подарок. Модели можно комбинировать.",
  "**POD + любая жидкость** — жидкость из списка в подарок к POD из акции.",
  "",
  "Успей воспользоваться, пока акции идут 👇",
].join("\n");

export const HOLIDAY_HOURS_TEXT_PL = [
  "**Gdy wszyscy odpoczywają — my pracujemy!** 🎅",
  "",
  "Jesteśmy dostępni nawet w święta.",
  "🚚 Odbiór osobisty i **dostawa** — zamów tak, jak Ci wygodnie.",
  "",
  "🎁 **Świąteczne promocje**",
  "**1+1=3** — dwie jednorazówki z listy promocji, trzecia gratis. Modele można ze sobą łączyć.",
  "**POD + dowolny liquid** — liquid z listy w prezencie do POD z promocji.",
  "",
  "Skorzystaj, póki promocje trwają 👇",
].join("\n");

async function copyBannerIfNeeded(fileName) {
  const src = path.join(ASSET_DIR, fileName);
  const dest = path.join(getPushUploadDir(), fileName);
  await fs.mkdir(getPushUploadDir(), { recursive: true });

  let needsCopy = true;
  try {
    const [srcStat, destStat] = await Promise.all([fs.stat(src), fs.stat(dest)]);
    needsCopy =
      destStat.size !== srcStat.size || destStat.mtimeMs < srcStat.mtimeMs;
  } catch {
    needsCopy = true;
  }
  if (needsCopy) {
    await fs.copyFile(src, dest);
  }
  const srcStat = await fs.stat(src);
  const v = Math.floor(srcStat.mtimeMs / 1000);
  return `${getPushMediaPublicBaseUrl()}/push-media/${fileName}?v=${v}`;
}

export async function ensureHolidayHoursBannerUrls() {
  const [ru, pl] = await Promise.all([
    copyBannerIfNeeded(HOLIDAY_HOURS_BANNERS.ru),
    copyBannerIfNeeded(HOLIDAY_HOURS_BANNERS.pl),
  ]);
  return { ru, pl };
}

function holidayHoursTemplateFields(banners) {
  return {
    slug: HOLIDAY_HOURS_TEMPLATE_SLUG,
    title: "Праздники · работаем, доставка и акции",
    text: HOLIDAY_HOURS_TEXT_RU,
    textRu: HOLIDAY_HOURS_TEXT_RU,
    textPl: HOLIDAY_HOURS_TEXT_PL,
    language: "ru",
    suggestedAudience: "all",
    photoUrl: banners.ru,
    photoPreviewUrl: banners.ru,
    photoUrlRu: banners.ru,
    photoUrlPl: banners.pl,
    photoFileId: "",
    photoFileIdRu: "",
    photoFileIdPl: "",
    buttonText: "",
    buttonUrl: "",
    buttons: NY_111_BUTTONS_RU,
    buttonsRu: NY_111_BUTTONS_RU,
    buttonsPl: NY_111_BUTTONS_PL,
    offerPath: NY_111_OFFER_PATH,
    startapp: NY_111_STARTAPP,
    launchChannels: ["bot", "accounts"],
    isDefault: true,
  };
}

function photoLooksSeeded(value) {
  const raw = String(value || "").trim();
  if (!raw) return true;
  return /\/push-media\/holiday-hours-(ru|pl)\.(png|jpe?g)(?:\?|$)/i.test(raw);
}

/** Створює святковий шаблон. Текст, який уже правили в CRM, не затирає. */
export async function ensureHolidayHoursPushTemplate() {
  const banners = await ensureHolidayHoursBannerUrls();
  const fields = holidayHoursTemplateFields(banners);
  const collection = mongoose.connection.collection(
    BROADCAST_TEMPLATES_COLLECTION
  );
  const existing = await collection.findOne({
    slug: HOLIDAY_HOURS_TEMPLATE_SLUG,
  });
  const now = new Date();

  if (!existing) {
    await collection.insertOne({
      ...fields,
      used: 0,
      conversion: 0,
      lastUsed: null,
      createdAt: now,
      updatedAt: now,
      createdVia: "crm-default-seed",
    });
    return { inserted: 1, banners };
  }

  const photoPatch = {};
  if (
    photoLooksSeeded(existing.photoUrlRu) ||
    photoLooksSeeded(existing.photoUrl)
  ) {
    photoPatch.photoUrl = banners.ru;
    photoPatch.photoPreviewUrl = banners.ru;
    photoPatch.photoUrlRu = banners.ru;
  }
  if (
    photoLooksSeeded(existing.photoUrlPl) ||
    !String(existing.photoUrlPl || "").trim()
  ) {
    photoPatch.photoUrlPl = banners.pl;
  }

  const patch = {
    ...photoPatch,
    suggestedAudience: "all",
    offerPath: NY_111_OFFER_PATH,
    startapp: NY_111_STARTAPP,
    launchChannels: ["bot", "accounts"],
    updatedAt: now,
  };

  if (!String(existing.textRu || existing.text || "").trim()) {
    patch.text = fields.textRu;
    patch.textRu = fields.textRu;
  }
  if (!String(existing.textPl || "").trim()) {
    patch.textPl = fields.textPl;
  }

  await collection.updateOne({ _id: existing._id }, { $set: patch });
  return { inserted: 0, banners };
}
