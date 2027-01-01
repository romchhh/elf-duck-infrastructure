import { Toaster } from "@/components/ui/toaster";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClientInstance } from "@/lib/query-client";
import {
  BrowserRouter as Router,
  Route,
  Routes,
  Navigate,
  useLocation,
} from "react-router-dom";
import { isAllowedMiniAppPath, isMiniAppSession, useCrmSession } from "@/lib/crmMiniApp";

import ScrollToTop from "./components/ScrollToTop";
import { PeriodProvider } from "@/lib/PeriodContext";

import AppShell from "@/components/layout/AppShell";
import CrmAuthGate from "@/components/CrmAuthGate";

import Dashboard from "@/pages/Dashboard";
import Orders from "@/pages/Orders";
import OrderDetail from "@/pages/OrderDetail";
import Customers from "@/pages/Customers";
import CustomerCard from "@/pages/CustomerCard";
import Leads from "@/pages/Leads";
import Partners from "@/pages/Partners";
import Cashback from "@/pages/Cashback";
import PromoCodes from "@/pages/PromoCodes";
import Push from "@/pages/Push";
import Products from "@/pages/Products";
import Locations from "@/pages/Locations";
import Stock from "@/pages/Stock";
import Catalog from "@/pages/Catalog";
import Giveaway from "@/pages/Giveaway";
import Reviews from "@/pages/Reviews";

function MiniAppRouteGuard({ children }) {
  const location = useLocation();
  const { data } = useCrmSession();
  if (isMiniAppSession(data) && !isAllowedMiniAppPath(location.pathname)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        element={
          <CrmAuthGate>
            <MiniAppRouteGuard>
              <AppShell />
            </MiniAppRouteGuard>
          </CrmAuthGate>
        }
      >
        <Route path="/" element={<Dashboard />} />

        <Route path="/sales/orders" element={<Orders />} />
        <Route path="/sales/orders/:orderId" element={<OrderDetail />} />
        <Route path="/sales/customers" element={<Customers />} />
        <Route
          path="/sales/customers/:telegramId"
          element={<CustomerCard />}
        />
        <Route path="/sales/leads" element={<Leads />} />
        <Route path="/sales/reviews" element={<Reviews />} />
        <Route path="/sales/stock" element={<Stock />} />
        <Route path="/catalog" element={<Catalog />} />

        <Route path="/marketing/partners" element={<Partners />} />
        <Route path="/marketing/cashback" element={<Cashback />} />
        <Route path="/marketing/promo-codes" element={<PromoCodes />} />
        <Route path="/marketing/giveaway" element={<Giveaway />} />
        <Route path="/marketing/push" element={<Push />} />

        <Route path="/analytics/products" element={<Products />} />
        <Route path="/analytics/locations" element={<Locations />} />
      </Route>

      {/* Старые страницы авторизации больше не существуют */}
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/register" element={<Navigate to="/" replace />} />
      <Route path="/forgot-password" element={<Navigate to="/" replace />} />
      <Route path="/reset-password" element={<Navigate to="/" replace />} />

      {/* Любой неизвестный адрес ведёт на дашборд */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClientInstance}>
      <Router>
        <ScrollToTop />

        <PeriodProvider>
          <AppRoutes />
        </PeriodProvider>
      </Router>

      <Toaster />
    </QueryClientProvider>
  );
}

export default App;