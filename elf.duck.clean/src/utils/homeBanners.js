import referralBannerRu from "../assets/referralBanner.webp";
import referralBannerPl from "../assets/referralBannerPl.webp";
import merryOnePlusOneBannerRu from "../assets/merryOnePlusOneBannerRu.png";
import merryOnePlusOneBannerPl from "../assets/merryOnePlusOneBannerPl.png";
import nyPodBannerRu from "../assets/ny/banner-pod-ru.png";
import nyPodBannerPl from "../assets/ny/banner-pod-pl.png";
import nyOnePlusBannerRu from "../assets/ny/banner-111-ru.png";
import nyOnePlusBannerPl from "../assets/ny/banner-111-pl.png";
import { getCurrentLanguage } from "./i18n";
import { isTestAppMode } from "./appMode.js";

function warsawDayKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function isMerryOnePlusOneBannerActive(date = new Date()) {
  return warsawDayKey(date) >= "2026-11-20";
}

/**
 * Карусель головної після слайду розіграшу:
 * 1+1=3 Merry Mi → рефералка.
 * WELCOME_15 / доставка — лише в пушах «спящий клиент».
 */
export function getHomeBanners(language = getCurrentLanguage()) {
  const isPl = language === "pl";
  const banners = [];
  if (isTestAppMode()) {
    banners.push(isPl ? nyPodBannerPl : nyPodBannerRu);
    banners.push(isPl ? nyOnePlusBannerPl : nyOnePlusBannerRu);
  }
  if (isMerryOnePlusOneBannerActive()) {
    banners.push(isPl ? merryOnePlusOneBannerPl : merryOnePlusOneBannerRu);
  }
  banners.push(isPl ? referralBannerPl : referralBannerRu);
  return banners;
}

/** Усі варіанти картинок каруселі (для Cache API / preload). */
export function getAllHomeBannerAssetUrls() {
  const urls = [
    merryOnePlusOneBannerRu,
    merryOnePlusOneBannerPl,
    referralBannerRu,
    referralBannerPl,
  ];
  if (isTestAppMode()) {
    urls.unshift(
      nyPodBannerRu,
      nyPodBannerPl,
      nyOnePlusBannerRu,
      nyOnePlusBannerPl
    );
  }
  return urls;
}

export function nyOfferRouteFromBanner(src) {
  if (src === nyPodBannerRu || src === nyPodBannerPl) return "/ny-offer/pod-liquid";
  if (src === nyOnePlusBannerRu || src === nyOnePlusBannerPl) {
    return "/ny-offer/one-plus-one";
  }
  return "";
}

export function isMerryOnePlusOneBanner(src) {
  return src === merryOnePlusOneBannerRu || src === merryOnePlusOneBannerPl;
}

export function isReferralBanner(src) {
  return src === referralBannerRu || src === referralBannerPl;
}

export function isMerryMiNewBanner(_src) {
  return false;
}

/** productKey Merry Mi (Blade + Liquid) — для кліку по банеру 1+1=3. */
export const MERRY_MI_NEW_PRODUCT_KEYS = ["merry-mi-blade-30k", "merry-mi"];

/** Пошуковий запит, щоб у каталозі лишились лише Merry Mi. */
export const MERRY_MI_NEW_CATALOG_SEARCH = "merry mi";
