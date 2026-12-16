import { useNavigate, useLocation } from "react-router-dom";
import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
import { appPath } from "../../utils/appMode.js";
import { resolveAppBackNavigation } from "../../utils/appBackNavigation.js";
import AppPageChrome from "../../components/AppPageChrome.jsx";
import "../../components/AppPageChrome.css";
import "./CheckoutPages.css";

export default function CheckoutPageShell({
  title,
  onBack,
  showBack = true,
  children,
  footer = true,
}) {
  const navigate = useNavigate();
  const location = useLocation();

  const handleBack = () => {
    haptic.light();
    if (typeof onBack === "function") {
      onBack();
      return;
    }
    const target = resolveAppBackNavigation(location.pathname);
    if (target?.path) {
      navigate(target.path, { replace: !!target.replace });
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
          <span className="sheetBackIcon" aria-hidden="true" />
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
