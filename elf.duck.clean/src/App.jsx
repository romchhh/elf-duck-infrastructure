import { Routes, Route, useLocation, useNavigate } from "react-router-dom";
import React, { useEffect, Suspense } from "react";
import MainPage from "./pages/MainPage";
import CartPage from "./pages/CartPage";
import OrdersPage from "./pages/OrdersPage";
import DesktopShell from "./components/DesktopShell.jsx";
import GiveawayJoinModal from "./components/GiveawayJoinModal.jsx";
import NewYearDecorRoot from "./components/NewYearDecorRoot.jsx";
import DuckEgg from "./components/duckEgg/DuckEgg.jsx";
import { subscribeDesktopLayout } from "./utils/desktopLayout.js";

const ReferralPage = React.lazy(() => import("./pages/ReferralPage"));
const FavoritePage = React.lazy(() => import("./pages/FavoritePage"));
const ManagersPage = React.lazy(() => import("./pages/ManagersPage"));
const PromoPage = React.lazy(() => import("./pages/PromoPage"));
const ServiceReviewPage = React.lazy(() => import("./pages/ServiceReviewPage"));
const GiveawayReviewPage = React.lazy(() => import("./pages/GiveawayReviewPage"));
const PaymentCheckoutPage = React.lazy(() =>
  import("./pages/checkout/PaymentCheckoutPage.jsx")
);
const ArrivalCheckoutPage = React.lazy(() =>
  import("./pages/checkout/ArrivalCheckoutPage.jsx")
);
const OrderThanksPage = React.lazy(() =>
  import("./pages/checkout/OrderThanksPage.jsx")
);
const ProductPage = React.lazy(() => import("./pages/ProductPage.jsx"));

const routeFallbackStyle = {
  flex: 1,
  minHeight: 0,
  width: "100%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: "#000",
};

function RouteFallback() {
  return (
    <div style={routeFallbackStyle} aria-busy="true">
      <div
        style={{
          width: 38,
          height: 38,
          border: "3px solid rgba(255,255,255,0.08)",
          borderTopColor: "rgba(255,255,255,0.55)",
          borderRadius: "50%",
          animation: "appRouteSpin 0.8s linear infinite",
        }}
      />
    </div>
  );
}

const App = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => subscribeDesktopLayout(), []);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    const bb = tg?.BackButton;
    if (!bb) return;

    const isHome = location.pathname === "/";

    const handleBack = () => {
      // если есть куда назад — идём назад
      if (window.history.length > 1) navigate(-1);
      else navigate("/"); // fallback
    };

    if (!isHome) {
      bb.show();
      bb.onClick(handleBack);
    } else {
      bb.hide();
      bb.offClick(handleBack);
    }

    return () => {
      bb.offClick(handleBack);
    };
  }, [location.pathname, navigate]);

  return (
    <DesktopShell>
      <NewYearDecorRoot />
      <GiveawayJoinModal />
      <DuckEgg />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<MainPage />} />
          <Route path="/product/:productKey" element={<ProductPage />} />
          <Route path="/referral" element={<ReferralPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/checkout/payment/:orderId" element={<PaymentCheckoutPage />} />
          <Route path="/checkout/arrival/:orderId" element={<ArrivalCheckoutPage />} />
          <Route path="/checkout/thanks/:orderId" element={<OrderThanksPage />} />
          <Route path="/favorites" element={<FavoritePage />} />
          <Route path="/managers" element={<ManagersPage />} />
          <Route path="/promo" element={<PromoPage />} />
          <Route path="/service-review" element={<ServiceReviewPage />} />
          <Route path="/giveaway-review" element={<GiveawayReviewPage />} />
        </Routes>
      </Suspense>
    </DesktopShell>
  );
};

export default App;