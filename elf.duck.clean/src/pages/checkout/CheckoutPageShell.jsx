import { useNavigate } from "react-router-dom";
import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
import { appPath } from "../../utils/appMode.js";
import AppPageChrome from "../../components/AppPageChrome.jsx";
import "../../components/AppPageChrome.css";
import backIcon from "../../assets/backIcon.webp";
import "./CheckoutPages.css";

export default function CheckoutPageShell({
  title,
  onBack,
  showBack = true,
  children,
  footer = true,
}) {
  const navigate = useNavigate();

  const handleBack = () => {
    haptic.light();
    if (typeof onBack === "function") {
      onBack();
      return;
    }
    if (window.history.length > 1) navigate(-1);
    else navigate(appPath("/orders"));
  };

  const topExtra = (
    <div className="checkoutPageTop">
      {showBack ? (
        <button
          type="button"
          className="checkoutPageBack"
          onClick={handleBack}
        >
          <img src={backIcon} alt="" />
          <span>{t("Вернуться назад", "Wróć")}</span>
        </button>
      ) : null}

      {title ? (
        <div className="checkoutSectionTitle-pay paymentSectionTitle checkoutPageTitle">
          <span className="checkoutSectionLine" />
          <span className="checkoutSectionText">{title}</span>
          <span className="checkoutSectionLine" />
        </div>
      ) : null}
    </div>
  );

  return (
    <AppPageChrome
      className="checkoutApp"
      footer={footer}
      topExtra={topExtra}
    >
      <div className="checkoutPageScrollInner">{children}</div>
    </AppPageChrome>
  );
}
