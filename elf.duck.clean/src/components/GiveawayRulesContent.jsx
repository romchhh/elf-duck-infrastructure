import zlotyIcon from "../assets/zlotyIcon.webp";
import CartInfoIcon from "../assets/CartInfoIcon.webp";
import doneIcon from "../assets/doneIcon.webp";
import buyIcon from "../assets/buyIcon.webp";
import cashbackCoinsIcon from "../assets/cashbackCoinsIcon.svg";
import promoTicketIcon from "../assets/promoTicketIcon.svg";
import { t } from "../utils/i18n";

function RuleRow({ icon, iconClassName = "", children }) {
  return (
    <li className="giveawayRulesRow">
      <span className={`giveawayRulesIconWrap ${iconClassName}`.trim()}>
        <img src={icon} className="giveawayRulesIcon" alt="" />
      </span>
      <span className="giveawayRulesRowText">{children}</span>
    </li>
  );
}

function formatPool(amountZl) {
  const n = Math.round(Number(amountZl || 0));
  if (!Number.isFinite(n) || n <= 0) return "4 000";
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const CURRENT_GIVEAWAY_TIERS = [
  { fromPlace: 1, toPlace: 15, amountZl: 100 },
  { fromPlace: 16, toPlace: 65, amountZl: 50 },
];

function isLegacyGiveawayCopy(settings, rulesText) {
  const pool = Number(settings?.prizePoolZl || 0);
  const winners = Number(settings?.winnerCount || 0);
  const text = String(rulesText || "");
  return (
    pool === 2000 ||
    winners === 25 ||
    /2\s*000\s*zł/i.test(text) ||
    /25\s*победител/i.test(text) ||
    /25\s*zwycięzc/i.test(text)
  );
}

function prizeLineFromTiers(prizeTiers, winnerCount) {
  const tiers = Array.isArray(prizeTiers) ? prizeTiers : [];
  if (!tiers.length) {
    return t(
      "Призы: 1–15-е места — по 100 zł, 16–65-е — по 50 zł.",
      "Nagrody: miejsca 1–15 — po 100 zł, 16–65 — po 50 zł."
    );
  }
  const ru = tiers
    .map((tier) => {
      const from = Number(tier.fromPlace || 0);
      const to = Number(tier.toPlace || from);
      const amount = Number(tier.amountZl || 0);
      if (from === to) return `${from}-е место — ${amount} zł`;
      return `${from}–${to}-е места — по ${amount} zł`;
    })
    .join(", ");
  const pl = tiers
    .map((tier) => {
      const from = Number(tier.fromPlace || 0);
      const to = Number(tier.toPlace || from);
      const amount = Number(tier.amountZl || 0);
      if (from === to) return `miejsce ${from} — ${amount} zł`;
      return `miejsca ${from}–${to} — po ${amount} zł`;
    })
    .join(", ");
  return t(`Призы: ${ru}.`, `Nagrody: ${pl}.`);
}

/** Структуровані правила (як у CRM); кастомний текст — plain fallback. */
export default function GiveawayRulesContent({ rulesText = "", settings = null }) {
  const custom = String(rulesText || "").trim();
  const looksLikeDefault =
    !custom ||
    /2\s*000\s*zł/i.test(custom) ||
    /4\s*000\s*zł/i.test(custom) ||
    /Elf\s*Duck|ELF\s*DUCK/i.test(custom);

  if (!looksLikeDefault) {
    return <pre className="giveawayRulesText giveawayRulesText--plain">{custom}</pre>;
  }

  const legacy = isLegacyGiveawayCopy(settings, custom);
  const winnerCount = Math.max(
    1,
    Number((legacy ? 65 : settings?.winnerCount) || 65)
  );
  const prizePool = formatPool(legacy ? 4000 : settings?.prizePoolZl || 4000);
  const prizeTiers = legacy
    ? CURRENT_GIVEAWAY_TIERS
    : settings?.prizeTiers;

  return (
    <div className="giveawayRulesStructured">
      <div className="giveawayRulesHero">
        <span className="giveawayRulesHeroIconWrap">
          <img src={zlotyIcon} className="giveawayRulesIcon" alt="" />
        </span>
        <div className="giveawayRulesHeroText">
          <p className="giveawayRulesHeroTitle">
            {t(
              `Каждый месяц ELF DUCK раздаёт ${prizePool} zł среди ${winnerCount} победителей.`,
              `Co miesiąc ELF DUCK rozdaje ${prizePool} zł wśród ${winnerCount} zwycięzców.`
            )}
          </p>
        </div>
      </div>

      <ul className="giveawayRulesList">
        <RuleRow icon={CartInfoIcon}>
          {t(
            "Период участия — с 1-го по 25-е число каждого месяца.",
            "Okres udziału — od 1. do 25. dnia każdego miesiąca."
          )}
        </RuleRow>
        <RuleRow icon={doneIcon}>
          {t(
            `25-го числа случайным образом определяем ${winnerCount} победителей.`,
            `25. dnia losujemy ${winnerCount} zwycięzców.`
          )}
        </RuleRow>
        <RuleRow icon={buyIcon}>
          {t(
            "Один оплаченный заказ = один шанс на победу. Сумма заказа не важна.",
            "Jedno opłacone zamówienie = jedna szansa na wygraną. Kwota zamówienia nie ma znaczenia."
          )}
        </RuleRow>
        <RuleRow icon={promoTicketIcon} iconClassName="giveawayRulesIconWrap--ticket">
          {prizeLineFromTiers(prizeTiers, winnerCount)}
        </RuleRow>
        <RuleRow icon={cashbackCoinsIcon} iconClassName="giveawayRulesIconWrap--coins">
          {t(
            "Выигрыш автоматически начисляется на ваш баланс.",
            "Wygrana jest automatycznie dodawana do Twojego salda."
          )}
        </RuleRow>
      </ul>
    </div>
  );
}
