import { useEffect } from "react";
import { createPortal } from "react-dom";
import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
import { openDeliveryManagerChat } from "../../utils/lateCourierDelivery";
import "../../styles/LateDeliveryAlert.css";

export default function LateDeliveryAlert({ open, onContinue }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onContinue?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onContinue]);

  if (!open || typeof document === "undefined") return null;

  const continueCheckout = () => {
    haptic.light();
    onContinue?.();
  };

  const contactManager = () => {
    haptic.light();
    openDeliveryManagerChat();
  };

  return createPortal(
    <div className="lateDeliveryOverlay" role="presentation">
      <div
        className="lateDeliveryModal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="lateDeliveryTitle"
        aria-describedby="lateDeliveryMessage"
      >
        <div className="lateDeliveryBadge" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.7" />
            <path
              d="M12 7.6v4.7l3.1 1.9"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="lateDeliveryTitle" id="lateDeliveryTitle">
          {t("Поздняя доставка", "Późna dostawa")}
        </div>

        <div className="lateDeliveryMessage" id="lateDeliveryMessage">
          <p>
            {t(
              "Курьер доставляет заказы в порядке поступления. При оформлении заказа после 20:00 доставка возможна после 22:00.",
              "Kurier dostarcza zamówienia w kolejności wpływu. Przy złożeniu zamówienia po 20:00 dostawa jest możliwa po 22:00."
            )}
          </p>
          <p>
            {t(
              "Если вам необходимо уточнить время доставки, свяжитесь с менеджером.",
              "Jeśli chcesz doprecyzować godzinę dostawy, skontaktuj się z menedżerem."
            )}
          </p>
        </div>

        <button
          type="button"
          className="lateDeliveryContinue"
          onClick={continueCheckout}
        >
          {t("Понятно, продолжить", "Rozumiem, kontynuuj")}
        </button>

        <button
          type="button"
          className="lateDeliveryManager"
          onClick={contactManager}
        >
          {t("Связаться с менеджером", "Skontaktuj się z menedżerem")}
        </button>
      </div>
    </div>,
    document.body
  );
}
