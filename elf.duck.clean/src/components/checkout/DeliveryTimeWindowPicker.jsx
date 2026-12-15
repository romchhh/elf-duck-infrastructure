import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
import "../../styles/checkoutTimePickers.css";

function parseWindow(value) {
  const raw = String(value || "").trim();
  const parts = raw.split(/\s*[-–—]\s*/);
  if (parts.length >= 2) {
    return { from: parts[0].trim(), to: parts[1].trim() };
  }
  return { from: raw, to: "" };
}

export default function DeliveryTimeWindowPicker({
  options = [],
  value = "",
  onChange,
  scheduleTo = "",
  compact = false,
}) {
  const selected = parseWindow(value);

  return (
    <div className={`deliveryTimeBlock${compact ? " deliveryTimeBlock--compact" : ""}`}>
      {compact ? (
        <div className="deliveryFieldLabel deliveryTimeCompactLabel">
          <span className="deliveryFieldLabelLine" />
          <span className="deliveryFieldLabelText">
            {t("Время доставки", "Czas dostawy")}
          </span>
          <span className="deliveryFieldLabelLine" />
        </div>
      ) : (
        <div className="deliveryTimeBlockHead">
          <span className="deliveryTimeBlockIcon" aria-hidden>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
              <path
                d="M12 7v5l3.2 2"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <div className="deliveryTimeBlockHeadCopy">
            <div className="deliveryTimeBlockTitle">
              {t("Когда доставить заказ", "Kiedy dostarczyć zamówienie")}
            </div>
            <div className="deliveryTimeBlockSub">
              {t(
                "Курьер привезёт в выбранный интервал (не раньше чем через 10 минут).",
                "Kurier dostarczy w wybranym przedziale (nie wcześniej niż za 10 minut)."
              )}
            </div>
          </div>
        </div>
      )}

      {options.length > 0 ? (
        <div
          className="deliveryTimeChipGrid"
          role="listbox"
          aria-label={t("Интервал доставки", "Przedział dostawy")}
        >
          {options.map((opt) => {
            const active = value === opt.value;
            const from = opt.from || parseWindow(opt.value).from;
            const to = opt.to || parseWindow(opt.value).to;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                className={`deliveryTimeChip ${active ? "is-active" : ""}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  haptic.light();
                  onChange?.(opt.value);
                }}
              >
                {compact ? (
                  <span className="deliveryTimeChipRange">
                    {from}–{to}
                  </span>
                ) : (
                  <>
                    <span className="deliveryTimeChipFrom">{from}</span>
                    <span className="deliveryTimeChipTo">
                      {t("до", "do")} {to}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="deliveryTimeEmpty">
          {t(
            "Сейчас нет доступных интервалов до конца смены курьера.",
            "Brak dostępnych przedziałów do końca zmiany kuriera."
          )}
          {scheduleTo
            ? ` ${t(`Смена до ${scheduleTo}.`, `Zmiana do ${scheduleTo}.`)}`
            : ""}
          {selected.from
            ? ` ${t(`Выбрано: ${value}`, `Wybrano: ${value}`)}`
            : ""}
        </p>
      )}
    </div>
  );
}
