import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import { BROADCAST_TEMPLATES_COLLECTION } from "./constants.js";
import {
  getPushMediaPublicBaseUrl,
  getPushUploadDir,
} from "./pushMediaStorage.js";

export const NY_111_TEMPLATE_SLUG = "ny-111-promo";
export const NY_111_STARTAPP = "ny111";
export const NY_POD_STARTAPP = "nypod";
export const NY_111_OFFER_PATH = "/ny-offer/one-plus-one";
export const NY_POD_OFFER_PATH = "/ny-offer/pod-liquid";
export const SHOP_BOT_USERNAME = "elfduck_store_bot";

const ASSET_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../assets/push"
);

const NY_111_BANNERS = {
  ru: "ny-111-ru.jpg",
  pl: "ny-111-pl.jpg",
};

export const NY_111_TEXT_RU_V1 = [
  "**Новогодняя акция 1+1=3**",
  "",
  "Купи две одноразки из списка — третья в подарок.",
  "Модели можно комбинировать.",
  "",
  "Открой акцию в приложении 👇",
].join("\n");

export const NY_111_TEXT_PL_V1 = [
  "**Promocja noworoczna 1+1=3**",
  "",
  "Kup dwa jednorazówki z listy — trzeci gratis.",
  "Modele można łączyć.",
  "",
  "Otwórz promocję w aplikacji 👇",
].join("\n");

/** Попередня версія (для авто-оновлення seed-шаблону в Mongo). */
export const NY_111_TEXT_RU_LEGACY = [
  "**Новогодние акции ELF DUCK**",
  "",
  "**1+1=3**",
  "Купи две одноразки из списка — третья в подарок.",
  "Модели можно комбинировать.",
  "",
  "**POD + любая жидкость**",
  "Купи POD — любая жидкость в подарок.",
  "",
  "Открой акции в приложении 👇",
].join("\n");

export const NY_111_TEXT_RU = [
  "**Новогодние акции ELF DUCK** 🎄",
  "",
  "**Акция 1+1=3**",
  "Две одноразки из списка акции — третья в подарок.",
  "Модели можно комбинировать между собой.",
  "",
  "**POD + любая жидкость**",
  "POD из списка акции — любая жидкость из списка в подарок.",
  "",
  "Забирай подарки в приложении 👇",
].join("\n");

export const NY_111_TEXT_PL_LEGACY = [
  "**Promocje noworoczne ELF DUCK**",
  "",
  "**1+1=3**",
  "Kup dwa jednorazówki z listy — trzeci gratis.",
  "Modele można łączyć.",
  "",
  "**POD + dowolny liquid**",
  "Kup POD — dowolny liquid w prezencie.",
  "",
  "Otwórz promocje w aplikacji 👇",
].join("\n");

export const NY_111_TEXT_PL = [
  "**Promocje noworoczne ELF DUCK** 🎄",
  "",
  "**Promocja 1+1=3**",
  "Dwie jednorazówki z listy promocji — trzecia gratis.",
  "Modele można ze sobą łączyć.",
  "",
  "**POD + dowolny liquid**",
  "POD z listy — dowolny liquid z listy promocji w prezencie.",
  "",
  "Odbierz prezenty w aplikacji 👇",
].join("\n");

/** Текст новорічної розсилки (бот + Tegger), не довільний CRM-чернетка. */
export function isNy111MailingTextValid(text) {
  const raw = String(text || "").trim();
  if (!raw) return false;
  return raw.includes("1+1=3") && /pod/i.test(raw);
}

export function resolveNy111MailingTexts(template = {}) {
  const fromTplRu = String(template.textRu || template.text || "").trim();
  const fromTplPl = String(template.textPl || "").trim();
  return {
    textRu: isNy111MailingTextValid(fromTplRu) ? fromTplRu : NY_111_TEXT_RU,
    textPl: isNy111MailingTextValid(fromTplPl) ? fromTplPl : NY_111_TEXT_PL,
  };
}

export const NY_111_BUTTONS_RU = [
  {
    text: "Открыть акции",
    kind: "web_app",
    path: "/",
    url: "",
  },
  {
    text: "1+1=3",
    kind: "web_app",
    path: NY_111_OFFER_PATH,
    url: "",
  },
  {
    text: "POD + жидкость",
    kind: "web_app",
    path: NY_POD_OFFER_PATH,
    url: "",
  },
];

export const NY_111_BUTTONS_PL = [
  {
    text: "Otwórz promocje",
    kind: "web_app",
    path: "/",
    url: "",
  },
  {
    text: "1+1=3",
    kind: "web_app",
    path: NY_111_OFFER_PATH,
    url: "",
  },
  {
    text: "POD + liquid",
    kind: "web_app",
    path: NY_POD_OFFER_PATH,
    url: "",
  },
];

export function nyStartParamForPath(rawPath) {
  const pathValue = String(rawPath || "")
    .trim()
    .split("?")[0]
    .replace(/\/+$/, "");
  if (pathValue === NY_111_OFFER_PATH) return NY_111_STARTAPP;
  if (pathValue === NY_POD_OFFER_PATH) return NY_POD_STARTAPP;
  return "";
}

/** Кнопка акаунтної розсилки відкриває Mini App, а не чат бота. */
export function miniAppButtonUrlForPushButton(button) {
  const start = nyStartParamForPath(button?.path);
  if (start) {
    return `https://t.me/${SHOP_BOT_USERNAME}?startapp=${start}`;
  }
  return `https://t.me/${SHOP_BOT_USERNAME}?startapp`;
}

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

export async function ensureNy111BannerUrls() {
  const [ru, pl] = await Promise.all([
    copyBannerIfNeeded(NY_111_BANNERS.ru),
    copyBannerIfNeeded(NY_111_BANNERS.pl),
  ]);
  return { ru, pl };
}

function ny111TemplateFields(banners) {
  return {
    slug: NY_111_TEMPLATE_SLUG,
    title: "Новогодние акции ELF DUCK · 1+1=3 и POD",
    text: NY_111_TEXT_RU,
    textRu: NY_111_TEXT_RU,
    textPl: NY_111_TEXT_PL,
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
  return /\/push-media\/ny-111-(ru|pl)\.(png|jpe?g)(?:\?|$)/i.test(raw);
}

/** Створює або оновлює фото NY-шаблону. Текст, який уже правили в CRM, не затирає. */
export async function ensureNyPushTemplates() {
  const banners = await ensureNy111BannerUrls();
  const fields = ny111TemplateFields(banners);
  const collection = mongoose.connection.collection(
    BROADCAST_TEMPLATES_COLLECTION
  );
  const existing = await collection.findOne({ slug: NY_111_TEMPLATE_SLUG });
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
  if (photoLooksSeeded(existing.photoUrlRu) || photoLooksSeeded(existing.photoUrl)) {
    photoPatch.photoUrl = banners.ru;
    photoPatch.photoPreviewUrl = banners.ru;
    photoPatch.photoUrlRu = banners.ru;
  }
  if (photoLooksSeeded(existing.photoUrlPl) || !String(existing.photoUrlPl || "").trim()) {
    photoPatch.photoUrlPl = banners.pl;
  }

  const seeded = existing.createdVia === "crm-default-seed";
  const textRuTrim = String(existing.textRu || existing.text || "").trim();
  const textPlTrim = String(existing.textPl || "").trim();
  const staleRu =
    !textRuTrim ||
    textRuTrim === NY_111_TEXT_RU_V1 ||
    textRuTrim === NY_111_TEXT_RU_LEGACY ||
    !isNy111MailingTextValid(textRuTrim);
  const stalePl =
    !textPlTrim ||
    textPlTrim === NY_111_TEXT_PL_V1 ||
    textPlTrim === NY_111_TEXT_PL_LEGACY ||
    !isNy111MailingTextValid(textPlTrim);
  const staleButtons = (rows) => {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return true;
    return (
      list.length === 1 &&
      String(list[0]?.path || "") === NY_111_OFFER_PATH
    );
  };

  const patch = {
    ...photoPatch,
    offerPath: NY_111_OFFER_PATH,
    startapp: NY_111_STARTAPP,
    launchChannels: ["bot", "accounts"],
    updatedAt: now,
  };

  if (staleRu || stalePl) {
    patch.title = fields.title;
    if (staleRu) {
      patch.text = fields.textRu;
      patch.textRu = fields.textRu;
    }
    if (stalePl) {
      patch.textPl = fields.textPl;
    }
  }

  if (seeded && staleButtons(existing.buttonsRu)) {
    patch.buttons = fields.buttonsRu;
    patch.buttonsRu = fields.buttonsRu;
  }
  if (seeded && staleButtons(existing.buttonsPl)) {
    patch.buttonsPl = fields.buttonsPl;
  }

  await collection.updateOne({ _id: existing._id }, { $set: patch });
  return { inserted: 0, banners };
}

/** Поля аудиторії з CRM — без тексту/фото форми (щоб не підмішувався чужий шаблон). */
export function crmPushAudienceFieldsFromBody(body = {}) {
  return {
    period: body?.period,
    from: body?.from,
    to: body?.to,
    audience: body?.audience,
    statuses: body?.statuses,
    categoryKeys: body?.categoryKeys,
    locationKeys: body?.locationKeys,
    minCheck: body?.minCheck,
    minCashback: body?.minCashback,
    favProduct: body?.favProduct,
    telegram: body?.telegram,
    cashbackExpiringSoon: body?.cashbackExpiringSoon,
    languages: body?.languages,
  };
}

export function buildNyLaunchPushBody({
  template = {},
  banners = {},
  audienceBody = {},
} = {}) {
  const message = buildNyLaunchMessage(template, banners);
  return {
    ...crmPushAudienceFieldsFromBody(audienceBody),
    name: String(template?.title || "Новогодние акции ELF DUCK · 1+1=3 и POD"),
    title: "",
    ...message,
    templateId: String(template?._id || ""),
    relayViaAccounts: true,
    audience: String(
      audienceBody?.audience || template?.suggestedAudience || "all"
    ),
    launchKind: NY_111_TEMPLATE_SLUG,
  };
}

export function buildNyLaunchMessage(template = {}, banners = {}) {
  const resolved = resolveNy111MailingTexts(template);
  const textRu = resolved.textRu;
  const textPl = resolved.textPl;
  const photoUrlRu = String(
    template.photoUrlRu || banners.ru || template.photoUrl || ""
  ).trim();
  const photoUrlPl = String(
    template.photoUrlPl || banners.pl || photoUrlRu
  ).trim();
  const buttonsRu =
    Array.isArray(template.buttonsRu) && template.buttonsRu.length
      ? template.buttonsRu
      : NY_111_BUTTONS_RU;
  const buttonsPl =
    Array.isArray(template.buttonsPl) && template.buttonsPl.length
      ? template.buttonsPl
      : NY_111_BUTTONS_PL;

  return {
    title: "",
    text: textRu || textPl,
    textRu,
    textPl,
    defaultLanguage: "ru",
    promo: "",
    photoUrl: photoUrlRu || photoUrlPl,
    photoFileId: "",
    photoUrlRu,
    photoUrlPl,
    photoFileIdRu: "",
    photoFileIdPl: "",
    buttons: buttonsRu,
    buttonsRu,
    buttonsPl,
    buttonText: "",
    buttonUrl: "",
  };
}
