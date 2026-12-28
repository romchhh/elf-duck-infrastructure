export const GIVEAWAY_PRIZE_TOTAL_ZL = 4000;
export const GIVEAWAY_WINNER_COUNT = 65;

/** Дефолтні тири призів (січневий розіграш 4 000 zł). */
export const DEFAULT_GIVEAWAY_PRIZE_TIERS = [
  { fromPlace: 1, toPlace: 15, amountZl: 100 },
  { fromPlace: 16, toPlace: 65, amountZl: 50 },
];

export function getDefaultGiveawaySettings() {
  return {
    winnerCount: GIVEAWAY_WINNER_COUNT,
    prizeTiers: DEFAULT_GIVEAWAY_PRIZE_TIERS.map((row) => ({ ...row })),
    rulesRu: "",
    rulesPl: "",
    winnerMessageRu: "",
    winnerMessagePl: "",
    winnerPhotoUrl: "",
    winnerPhotoFileId: "",
    winnerPhotoUrlRu: "",
    winnerPhotoUrlPl: "",
    winnerPhotoFileIdRu: "",
    winnerPhotoFileIdPl: "",
  };
}

/**
 * Нормалізує settings місяця.
 * prizeTiers: [{ fromPlace, toPlace, amountZl }]
 */
export function normalizeGiveawaySettings(raw = {}) {
  const defaults = getDefaultGiveawaySettings();
  let winnerCount = Math.round(Number(raw?.winnerCount ?? defaults.winnerCount));
  if (!Number.isFinite(winnerCount) || winnerCount < 1) winnerCount = 1;
  winnerCount = Math.min(200, winnerCount);

  let tiers = Array.isArray(raw?.prizeTiers) ? raw.prizeTiers : null;
  if (!tiers?.length && Array.isArray(raw?.prizesByPlace) && raw.prizesByPlace.length) {
    tiers = raw.prizesByPlace.map((amount, index) => ({
      fromPlace: index + 1,
      toPlace: index + 1,
      amountZl: Number(amount || 0),
    }));
  }
  if (!tiers?.length) {
    tiers = defaults.prizeTiers.map((row) => ({ ...row }));
  }

  const prizeTiers = [];
  for (const row of tiers) {
    let fromPlace = Math.round(Number(row?.fromPlace || 0));
    let toPlace = Math.round(Number(row?.toPlace || fromPlace));
    let amountZl = Number(row?.amountZl || 0);
    if (!Number.isFinite(fromPlace) || fromPlace < 1) continue;
    if (!Number.isFinite(toPlace) || toPlace < fromPlace) toPlace = fromPlace;
    if (!Number.isFinite(amountZl) || amountZl < 0) amountZl = 0;
    fromPlace = Math.min(winnerCount, fromPlace);
    toPlace = Math.min(winnerCount, toPlace);
    prizeTiers.push({
      fromPlace,
      toPlace,
      amountZl: Number(amountZl.toFixed(2)),
    });
  }

  if (!prizeTiers.length) {
    prizeTiers.push({ fromPlace: 1, toPlace: winnerCount, amountZl: 0 });
  }

  prizeTiers.sort((a, b) => a.fromPlace - b.fromPlace);

  return {
    winnerCount,
    prizeTiers,
    rulesRu: String(raw?.rulesRu ?? "").trim(),
    rulesPl: String(raw?.rulesPl ?? "").trim(),
    winnerMessageRu: String(raw?.winnerMessageRu ?? "").trim(),
    winnerMessagePl: String(raw?.winnerMessagePl ?? "").trim(),
    winnerPhotoUrl: String(raw?.winnerPhotoUrl ?? "").trim(),
    winnerPhotoFileId: String(raw?.winnerPhotoFileId ?? "").trim(),
    winnerPhotoUrlRu: String(raw?.winnerPhotoUrlRu ?? "").trim(),
    winnerPhotoUrlPl: String(raw?.winnerPhotoUrlPl ?? "").trim(),
    winnerPhotoFileIdRu: String(raw?.winnerPhotoFileIdRu ?? "").trim(),
    winnerPhotoFileIdPl: String(raw?.winnerPhotoFileIdPl ?? "").trim(),
  };
}

/** Своє фото переможця для мови; інакше старе спільне; інакше порожньо (дефолтний банер). */
export function resolveWinnerPhotoForLanguage(settings = {}, language = "ru") {
  const cfg = normalizeGiveawaySettings(settings);
  const lang =
    String(language || "ru").trim().toLowerCase() === "pl" ? "pl" : "ru";
  const hasPerLangUrl = Boolean(
    cfg.winnerPhotoUrlRu || cfg.winnerPhotoUrlPl
  );
  const hasPerLangFile = Boolean(
    cfg.winnerPhotoFileIdRu || cfg.winnerPhotoFileIdPl
  );

  if (lang === "pl") {
    return {
      photoUrl:
        cfg.winnerPhotoUrlPl ||
        (!hasPerLangUrl ? cfg.winnerPhotoUrl : "") ||
        "",
      photoFileId:
        cfg.winnerPhotoFileIdPl ||
        (!hasPerLangFile ? cfg.winnerPhotoFileId : "") ||
        "",
    };
  }

  return {
    photoUrl:
      cfg.winnerPhotoUrlRu ||
      (!hasPerLangUrl ? cfg.winnerPhotoUrl : "") ||
      "",
    photoFileId:
      cfg.winnerPhotoFileIdRu ||
      (!hasPerLangFile ? cfg.winnerPhotoFileId : "") ||
      "",
  };
}

export function resolveGiveawaySettings(monthOrSettings) {
  const raw =
    monthOrSettings?.settings && typeof monthOrSettings.settings === "object"
      ? monthOrSettings.settings
      : monthOrSettings;
  return normalizeGiveawaySettings(raw || {});
}

export function prizeAmountForPlace(place, settings = null) {
  const p = Number(place || 0);
  if (!(p >= 1)) return 0;

  if (settings) {
    const cfg = resolveGiveawaySettings(settings);
    for (const tier of cfg.prizeTiers) {
      if (p >= tier.fromPlace && p <= tier.toPlace) {
        return Number(tier.amountZl || 0);
      }
    }
    return 0;
  }

  if (p >= 1 && p <= 15) return 100;
  if (p >= 16 && p <= 65) return 50;
  return 0;
}

export function sumPrizePoolZl(settings = null) {
  const cfg = resolveGiveawaySettings(settings || getDefaultGiveawaySettings());
  let total = 0;
  for (let place = 1; place <= cfg.winnerCount; place += 1) {
    total += prizeAmountForPlace(place, cfg);
  }
  return Number(total.toFixed(2));
}

export function formatGiveawayPrizePoolLabel(amountZl) {
  const n = Math.round(Number(amountZl || 0));
  if (!Number.isFinite(n)) return "0";
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function formatPrizeTiersLine(prizeTiers, lang) {
  const isPl = lang === "pl";
  const parts = (prizeTiers || []).map((tier) => {
    const from = Number(tier.fromPlace || 0);
    const to = Number(tier.toPlace || from);
    const amount = Number(tier.amountZl || 0);
    if (from === to) {
      return isPl
        ? `miejsce ${from} — ${amount} zł`
        : `${from}-е место — ${amount} zł`;
    }
    return isPl
      ? `miejsca ${from}–${to} — po ${amount} zł`
      : `${from}–${to}-е места — по ${amount} zł`;
  });
  if (!parts.length) {
    return isPl ? "Nagrody według zasad miesiąca." : "Призы по правилам месяца.";
  }
  return `${isPl ? "Nagrody" : "Призы"}: ${parts.join(isPl ? ", " : ", ")}.`;
}

/** Правила місяця з його призів, якщо в CRM не зберегли свій текст. */
export function defaultGiveawayRulesForSettings(settings = null, language = "ru") {
  const cfg = resolveGiveawaySettings(settings || getDefaultGiveawaySettings());
  const lang = String(language || "ru").trim().toLowerCase() === "pl" ? "pl" : "ru";
  const pool = formatGiveawayPrizePoolLabel(sumPrizePoolZl(cfg));
  const winners = cfg.winnerCount;
  const prizes = formatPrizeTiersLine(cfg.prizeTiers, lang);

  if (lang === "pl") {
    return `Co miesiąc ELF DUCK rozdaje ${pool} zł wśród ${winners} zwycięzców.

• Okres udziału — od 1. do 25. dnia każdego miesiąca.
• 25. dnia losujemy ${winners} zwycięzców.
• Jedno opłacone zamówienie = jedna szansa na wygraną. Kwota zamówienia nie ma znaczenia.
• Menedżerowie sklepu nie biorą udziału w konkursie.
• ${prizes}
• Wygrana jest automatycznie dodawana do Twojego salda.`;
  }

  return `Каждый месяц ELF DUCK раздаёт ${pool} zł среди ${winners} победителей.

• Период участия — с 1-го по 25-е число каждого месяца.
• 25-го числа случайным образом определяем ${winners} победителей.
• Один оплаченный заказ = один шанс на победу. Сумма заказа не важна.
• Менеджеры магазина в розыгрыше не участвуют.
• ${prizes}
• Выигрыш автоматически начисляется на ваш баланс.`;
}

export function resolveGiveawayRulesText(settings = null, language = "ru") {
  const cfg = resolveGiveawaySettings(settings || {});
  const lang = String(language || "ru").trim().toLowerCase() === "pl" ? "pl" : "ru";
  const custom = lang === "pl" ? cfg.rulesPl : cfg.rulesRu;
  return custom || defaultGiveawayRulesForSettings(cfg, lang);
}

export const GIVEAWAY_RULES_RU = defaultGiveawayRulesForSettings(
  getDefaultGiveawaySettings(),
  "ru"
);

export const GIVEAWAY_RULES_PL = defaultGiveawayRulesForSettings(
  getDefaultGiveawaySettings(),
  "pl"
);

export const GIVEAWAY_WINNER_MESSAGE_RU =
  "Поздравляем! Вы победили в нашей новой рубрике „ElfDuck раздаёт 4 000 zł“. Ваш выигрыш в размере {amount} zł уже начислен на баланс.";

export const GIVEAWAY_WINNER_MESSAGE_PL =
  "Gratulacje! Wygrałeś w rubryce „ElfDuck rozdaje 4 000 zł”. Twoja wygrana {amount} zł została już dodana do salda cashbacku.";
