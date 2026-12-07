import { useState } from "react";
import { t } from "../utils/i18n";
import { haptic } from "../utils/haptics";
import { subscribeFlavorRestockAlert } from "../utils/restockAlerts.js";
import "../styles/FlavorRestockNotifyModal.css";

export default function FlavorRestockNotifyModal({
  open,
  flavor,
  flavorLabel = "",
  productKey = "",
  productTitle = "",
  productImageUrl = "",
  pickupPointId = "",
  onClose,
}) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  if (!open || !flavor) return null;

  const label = String(flavorLabel || flavor?.label || "").trim();
  const title = String(productTitle || "").trim();
  const imageUrl = String(productImageUrl || "").trim();
  const grad0 = flavor?.gradient?.[0] || "#8b6bff";
  const grad1 = flavor?.gradient?.[1] || grad0;

  const close = () => {
    if (loading) return;
    haptic.light();
    setDone(false);
    onClose?.();
  };

  const subscribe = async () => {
    if (loading || done) return;
    setLoading(true);
    try {
      await subscribeFlavorRestockAlert({
        productKey,
        flavorKey: String(flavor?.flavorKey || "").trim(),
        pickupPointId,
        productTitle: title,
        flavorLabel: label,
      });
      haptic.success();
      setDone(true);
    } catch (error) {
      console.error("restock subscribe error", error);
      haptic.error();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="flavorRestockOverlay"
      role="presentation"
      onClick={close}
    >
      <div
        className="flavorRestockModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="flavorRestockTitle"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flavorRestockModalAccent" aria-hidden="true" />

        <button
          type="button"
          className="flavorRestockClose"
          aria-label={t("Закрыть", "Zamknij")}
          disabled={loading}
          onClick={close}
        >
          ×
        </button>

        {imageUrl ? (
          <div className="flavorRestockHero">
            <img
              className="flavorRestockHeroImg"
              src={imageUrl}
              alt={title || label || ""}
              decoding="async"
              draggable="false"
            />
          </div>
        ) : null}

        <p id="flavorRestockTitle" className="flavorRestockTitle">
          {done
            ? t("Готово!", "Gotowe!")
            : t("Пока нет в наличии", "Chwilowo brak")}
        </p>

        <div className="flavorRestockFlavorRow">
          <span
            className="flavorRestockBar"
            style={{
              background: `linear-gradient(180deg, ${grad0} 0%, ${grad1} 100%)`,
            }}
            aria-hidden="true"
          />
          <div className="flavorRestockFlavorMeta">
            {title ? (
              <span className="flavorRestockProductName">{title}</span>
            ) : null}
            <span className="flavorRestockFlavorName">{label}</span>
          </div>
        </div>

        <p className="flavorRestockBody">
          {done
            ? t(
                "Мы пришлём уведомление в Telegram, когда этот вкус снова появится на выбранной точке.",
                "Wyślemy powiadomienie w Telegramie, gdy ten smak znów będzie dostępny w wybranym punkcie."
              )
            : t(
                "Этого вкуса пока нет в наличии, но он скоро появится!\n\nХотите получить уведомление, когда товар снова будет доступен?",
                "Tego smaku chwilowo nie ma w magazynie, ale wkrótce się pojawi!\n\nChcesz dostać powiadomienie, gdy produkt znów będzie dostępny?"
              )}
        </p>

        {!done ? (
          <div className="flavorRestockActions">
            <button
              type="button"
              className="flavorRestockBtn flavorRestockBtn--primary"
              disabled={loading}
              onClick={subscribe}
            >
              {loading
                ? t("Секунду…", "Chwila…")
                : t("Уведомить меня", "Powiadom mnie")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
