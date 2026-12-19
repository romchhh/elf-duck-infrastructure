import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { UserProvider } from "./UserContext.jsx";
import { applyDesktopLayoutClass } from "./utils/desktopLayout.js";
import { detectAppBasename } from "./utils/appMode.js";
import {
  applyPlatformPerfClasses,
  subscribePlatformPerf,
} from "./utils/platformPerf.js";
import { warmShopMediaCache } from "./utils/mediaWarmCache.js";
import {
  readTelegramStartParam,
  staffClientReviewsPathFromStartParam,
} from "./utils/staffClientReviewsStart.js";
import { nyOfferPathFromStartParam } from "./utils/nyOfferStart.js";
import "./styles/androidPerf.css";
import "./styles/iosPerf.css";

applyDesktopLayoutClass();
applyPlatformPerfClasses();
subscribePlatformPerf();

/** Manager startapp=scr_… → land on reviews before home banners mount. */
(function applyStaffReviewsStartRoute() {
  try {
    const startParam = readTelegramStartParam();
    const target =
      staffClientReviewsPathFromStartParam(startParam) ||
      nyOfferPathFromStartParam(startParam);
    if (!target) return;
    const basename = detectAppBasename() || "";
    const nextPath = `${basename}${target}`;
    const here = `${window.location.pathname}${window.location.search}`;
    if (
      here.startsWith(`${basename}/staff-client-reviews`) ||
      here.startsWith(`${basename}/ny-offer/`)
    ) {
      return;
    }
    sessionStorage.setItem("elf_tg_start_param", String(startParam));
    window.history.replaceState(null, "", nextPath);
  } catch {}
})();

const isStaffReviewsBoot = (() => {
  try {
    return String(window.location.pathname || "").includes(
      "/staff-client-reviews"
    );
  } catch {
    return false;
  }
})();

/** Прогрів банерів, карток оферів і локальних PNG якомога раніше. */
if (!isStaffReviewsBoot) {
  warmShopMediaCache();
}

console.log("🚀 React загружается...");

const rootElement = document.getElementById("root");
if (!rootElement) {
  console.error("❌ Ошибка: `#root` не найден в `index.html`!");
} else {
  console.log("✅ Найден `#root` в `index.html`");
}

const routerBasename = detectAppBasename();

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <UserProvider>
      <BrowserRouter basename={routerBasename || undefined}>
        <App />
      </BrowserRouter>
    </UserProvider>
  </React.StrictMode>
);

console.log("✅ React успешно отрендерился!");


