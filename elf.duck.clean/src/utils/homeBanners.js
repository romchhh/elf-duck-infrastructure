import referralBannerRu from "../assets/referralBanner.webp";
import referralBannerPl from "../assets/referralBannerPl.webp";
import merryOnePlusOneBannerRu from "../assets/merryOnePlusOneBannerRu.webp";
import merryOnePlusOneBannerPl from "../assets/merryOnePlusOneBannerPl.webp";
import nyPodBannerRu from "../assets/ny/banner-pod-ru.webp";
import nyPodBannerPl from "../assets/ny/banner-pod-pl.webp";
import nyOnePlusBannerRu from "../assets/ny/banner-111-ru.webp";
import nyOnePlusBannerPl from "../assets/ny/banner-111-pl.webp";
import { getCurrentLanguage } from "./i18n";

/** Старий Merry Mi 1+1=3 — вимкнено, поки активні новорічні банери. */
export function isMerryOnePlusOneBannerActive(_date = new Date()) {
  return false;
}

/**
 * Карусель головної після слайду розіграшу:
 * POD + liquid → 1+1=3 → рефералка.
 * WELCOME_15 / доставка — лише в пушах «спящий клиент».
 */
export function getHomeBanners(language = getCurrentLanguage()) {
  const isPl = language === "pl";
  const banners = [
    isPl ? nyPodBannerPl : nyPodBannerRu,
    isPl ? nyOnePlusBannerPl : nyOnePlusBannerRu,
  ];
  if (isMerryOnePlusOneBannerActive()) {
    banners.push(isPl ? merryOnePlusOneBannerPl : merryOnePlusOneBannerRu);
  }
  banners.push(isPl ? referralBannerPl : referralBannerRu);
  return banners;
}

/** Усі варіанти картинок каруселі (для Cache API / preload). */
export function getAllHomeBannerAssetUrls() {
  return [
    nyPodBannerRu,
    nyPodBannerPl,
    nyOnePlusBannerRu,
    nyOnePlusBannerPl,
    merryOnePlusOneBannerRu,
    merryOnePlusOneBannerPl,
    referralBannerRu,
    referralBannerPl,
  ];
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
