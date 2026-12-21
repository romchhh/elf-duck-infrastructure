import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import React, { useEffect, Suspense } from "react";
import MainPage from "./pages/MainPage";
import CartPage from "./pages/CartPage";
import OrdersPage from "./pages/OrdersPage";
import DesktopShell from "./components/DesktopShell.jsx";
import GiveawayJoinModal from "./components/GiveawayJoinModal.jsx";
import AppNoticeModal from "./components/AppNoticeModal.jsx";
import NewYearDecorRoot from "./components/NewYearDecorRoot.jsx";
import DuckEgg from "./components/duckEgg/DuckEgg.jsx";
import AppNavTransition from "./components/AppNavTransition.jsx";
import { subscribeDesktopLayout } from "./utils/desktopLayout.js";
import {
  readTelegramStartParam,
  staffClientReviewsPathFromStartParam,
} from "./utils/staffClientReviewsStart.js";
import { nyOfferPathFromStartParam } from "./utils/nyOfferStart.js";
import { resolveAppBackNavigation } from "./utils/appBackNavigation.js";
import { appPath } from "./utils/appMode.js";

const ReferralPage = React.lazy(() => import("./pages/ReferralPage"));
const ManagersPage = React.lazy(() => import("./pages/ManagersPage"));
const PromoPage = React.lazy(() => import("./pages/PromoPage"));
const ServiceReviewPage = React.lazy(() => import("./pages/ServiceReviewPage"));
const GiveawayReviewPage = React.lazy(() => import("./pages/GiveawayReviewPage"));
const StaffClientReviewsPage = React.lazy(() =>
  import("./pages/StaffClientReviewsPage.jsx")
);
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
const NyOfferPage = React.lazy(() => import("./pages/ny/NyOfferPage.jsx"));

const LAZY_ROUTE_IMPORTERS = [
  () => import("./pages/ProductPage.jsx"),
  () => import("./pages/ny/NyOfferPage.jsx"),
  () => import("./pages/ReferralPage"),
  () => import("./pages/ManagersPage"),
  () => import("./pages/PromoPage"),
  () => import("./pages/ServiceReviewPage"),
  () => import("./pages/GiveawayReviewPage"),
  () => import("./pages/checkout/PaymentCheckoutPage.jsx"),
  () => import("./pages/checkout/ArrivalCheckoutPage.jsx"),
  () => import("./pages/checkout/OrderThanksPage.jsx"),
];

function RouteFallback() {
  // Quiet fill under crossfade while a lazy chunk loads.
  return <div className="appNavSuspenseFill" aria-busy="true" />;
}

function prefetchLazyRoutes() {
  // Product first — most common hop from catalog.
  const ordered = LAZY_ROUTE_IMPORTERS;
  for (const load of ordered) {
    try {
      void load();
    } catch (_) {}
  }
}

const App = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => subscribeDesktopLayout(), []);

  // Manager deep link: t.me/bot?startapp=scr_… → reviews page (skip home banners).
  useEffect(() => {
    if (location.pathname.startsWith("/staff-client-reviews")) return;
    if (location.pathname.startsWith("/ny-offer/")) return;
    const startParam = readTelegramStartParam();
    const target =
      staffClientReviewsPathFromStartParam(startParam) ||
      nyOfferPathFromStartParam(startParam);
    if (!target) return;
    try {
      sessionStorage.setItem("elf_tg_start_param", String(startParam));
    } catch {}
    navigate(target, { replace: true });
  }, [location.pathname, navigate]);

  // Warm lazy chunks early so Suspense rarely blanks the UI.
  useEffect(() => {
    // Product page ASAP — highest-traffic transition from catalog.
    const onNyOffer = String(location.pathname || "").startsWith("/ny-offer/");
    const early = window.setTimeout(() => {
      try {
        void import("./pages/ProductPage.jsx");
        if (onNyOffer) void import("./pages/ny/NyOfferPage.jsx");
      } catch (_) {}
    }, onNyOffer ? 0 : 280);
    if (onNyOffer) {
      try {
        void import("./pages/ny/NyOfferPage.jsx");
      } catch (_) {}
    }

    const ric = window.requestIdleCallback;
    if (typeof ric === "function") {
      const id = ric(() => prefetchLazyRoutes(), { timeout: 1800 });
      return () => {
        window.clearTimeout(early);
        window.cancelIdleCallback?.(id);
      };
    }
    const t = window.setTimeout(prefetchLazyRoutes, 700);
    return () => {
      window.clearTimeout(early);
      window.clearTimeout(t);
    };
  }, [location.pathname]);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    const bb = tg?.BackButton;
    if (!bb) return;

    const path = String(location.pathname || "/").replace(/\/+$/, "") || "/";
    const isHome = path === "/" || path === "/test";

    const handleBack = () => {
      const target = resolveAppBackNavigation(location.pathname);
      if (target?.path) {
        navigate(target.path, { replace: !!target.replace });
        return;
      }
      if (window.history.length > 1) navigate(-1);
      else navigate(appPath("/"));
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

  const isStaffReviewsPage = location.pathname.startsWith(
    "/staff-client-reviews"
  );

  return (
    <DesktopShell>
      {!isStaffReviewsPage ? <NewYearDecorRoot /> : null}
      {!isStaffReviewsPage ? <GiveawayJoinModal /> : null}
      {!isStaffReviewsPage ? <DuckEgg /> : null}
      <AppNoticeModal />
      <AppNavTransition>
        {(displayLocation) => (
          <Suspense fallback={<RouteFallback />}>
            <Routes location={displayLocation}>
              <Route path="/" element={<MainPage />} />
              <Route path="/product/:productKey" element={<ProductPage />} />
              <Route path="/ny-offer/:offerKey" element={<NyOfferPage />} />
              <Route path="/referral" element={<ReferralPage />} />
              {/* One CartPage instance for /cart and /cart/delivery — avoid remount state loss */}
              <Route path="/cart/*" element={<CartPage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route
                path="/checkout/payment/:orderId"
                element={<PaymentCheckoutPage />}
              />
              <Route
                path="/checkout/arrival/:orderId"
                element={<ArrivalCheckoutPage />}
              />
              <Route
                path="/checkout/thanks/:orderId"
                element={<OrderThanksPage />}
              />
              <Route path="/favorites" element={<Navigate to="/" replace />} />
              <Route path="/managers" element={<ManagersPage />} />
              <Route path="/promo" element={<PromoPage />} />
              <Route path="/service-review" element={<ServiceReviewPage />} />
              <Route path="/giveaway-review" element={<GiveawayReviewPage />} />
              <Route
                path="/staff-client-reviews"
                element={<StaffClientReviewsPage />}
              />
            </Routes>
          </Suspense>
        )}
      </AppNavTransition>
    </DesktopShell>
  );
};

export default App;
