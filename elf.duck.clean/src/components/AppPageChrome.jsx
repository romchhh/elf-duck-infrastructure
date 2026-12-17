import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../UserContext";
import { haptic } from "../utils/haptics";
import {
  getCurrentLanguage,
  switchAppLanguage,
  t,
} from "../utils/i18n";
import { appPath } from "../utils/appMode.js";
import { isNewYearDecorActive } from "../utils/newYearDecor";
import BrandLogo from "./BrandLogo.jsx";
import NewYearFooterDecor from "./NewYearFooterDecor.jsx";
import NewYearGarland from "./NewYearGarland.jsx";
import menuIcon from "../assets/menuIcon.webp";
import zlotyIcon from "../assets/zlotyIcon.webp";
import telegramIcon from "../assets/telegramIcon.webp";
import supportIcon from "../assets/supportIcon.webp";
import hideSideMenuIcon from "../assets/hideSideMenuIcon.webp";
import bucketDuckIMG from "../assets/bucketDuckIMG.webp";
import historyDuckIMG from "../assets/historyDuckIMG.webp";
import managerDuckIMG from "../assets/managerDuckIMG.webp";
import refferalDucksIMG from "../assets/refferalDucksIMG.webp";
import { getCart } from "../cartApi";
import { sumCartItemQty } from "../utils/cartItemCount.js";
import "../styles/sideMenuLanguage.css";
import "../styles/MainPage.css";

function showCashbackInfoAlert() {
  haptic.light();
  const text = [
    t("КЭШБЕК ELF DUCK", "CASHBACK ELF DUCK"),
    "",
    t("до 100 zł — 3%", "do 100 zł — 3%"),
    t("101–300 zł — 5%", "101–300 zł — 5%"),
    t("301–500 zł — 7%", "301–500 zł — 7%"),
    t("501+ zł — 8%", "501+ zł — 8%"),
    "",
    t("ВАЖНО:", "WAŻNE:"),
    "",
    t("1. Процент зависит от суммы заказа", "1. Procent zależy od kwoty zamówienia"),
    t(
      "2. Кэшбек начисляется на ваш баланс после покупки",
      "2. Cashback jest naliczany na saldo po zakupie"
    ),
    t("3. Срок использования — 40 дней", "3. Okres wykorzystania — 40 dni"),
    t(
      "4. Списать можно до 40% суммы заказа",
      "4. Można wykorzystać do 40% wartości zamówienia"
    ),
    t(
      "5. Кэшбэк можно использовать при сумме заказа от 40 zł.",
      "5. Cashback można wykorzystać przy zamówieniu od 40 zł."
    ),
  ].join("\n");
  try {
    const tg = window?.Telegram?.WebApp;
    if (tg?.showAlert) return tg.showAlert(text);
  } catch (_) {}
  alert(text);
}

/**
 * Shared app header + side menu + footer for fullscreen pages
 * (checkout, product, etc.).
 */
export default function AppPageChrome({
  children,
  className = "",
  footer = true,
  topExtra = null,
  /** Called before in-chrome navigations (logo / side menu), not on browser Back. */
  onBeforeNavigate = null,
}) {
  const navigate = useNavigate();
  const { user, displayName, displayUsername } = useUser();
  const [avatarLoaded, setAvatarLoaded] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMenuClosing, setIsMenuClosing] = useState(false);
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [headerCartCount, setHeaderCartCount] = useState(0);
  const language = getCurrentLanguage();
  const newYearDecorActive = isNewYearDecorActive();

  const refreshHeaderCartCount = async () => {
    try {
      const cartData = await getCart().catch(() => null);
      const cartItems = Array.isArray(cartData?.items) ? cartData.items : [];
      setHeaderCartCount(sumCartItemQty(cartItems));
    } catch {
      setHeaderCartCount(0);
    }
  };

  useEffect(() => {
    refreshHeaderCartCount();
  }, [user?.telegramId]);

  useEffect(() => {
    const onCartChange = () => {
      refreshHeaderCartCount();
    };
    window.addEventListener("storage", onCartChange);
    window.addEventListener("elf-cart-updated", onCartChange);
    return () => {
      window.removeEventListener("storage", onCartChange);
      window.removeEventListener("elf-cart-updated", onCartChange);
    };
  }, [user?.telegramId]);

  const openMenu = () => {
    if (menuVisible) return;
    setIsMenuClosing(false);
    setMenuVisible(true);
    requestAnimationFrame(() => setIsMenuOpen(true));
  };

  const closeMenu = () => {
    if (isMenuClosing) return;
    setIsMenuClosing(true);
    setIsMenuOpen(false);
    setTimeout(() => {
      setMenuVisible(false);
      setIsMenuClosing(false);
      setLanguageMenuOpen(false);
    }, 280);
  };

  const go = (path) => {
    closeMenu();
    try {
      onBeforeNavigate?.();
    } catch (_) {}
    navigate(appPath(path));
  };

  const selectLanguage = async (nextLanguage) => {
    haptic.light();
    setLanguageMenuOpen(false);
    await switchAppLanguage(nextLanguage);
  };

  // Keep shell height = visible viewport (100dvh often taller than Telegram UI → can't reach end).
  useEffect(() => {
    const root = document.documentElement;
    const syncViewportHeight = () => {
      const tg = window.Telegram?.WebApp;
      const tgH = Number(tg?.viewportStableHeight || tg?.viewportHeight || 0);
      const vvH = Number(window.visualViewport?.height || 0);
      const h = Math.round(tgH || vvH || window.innerHeight || 0);
      if (h > 0) root.style.setProperty("--app-chrome-vh", `${h}px`);
    };

    syncViewportHeight();

    const tg = window.Telegram?.WebApp;
    try {
      tg?.onEvent?.("viewportChanged", syncViewportHeight);
    } catch (_) {}
    window.visualViewport?.addEventListener?.("resize", syncViewportHeight);
    window.visualViewport?.addEventListener?.("scroll", syncViewportHeight);
    window.addEventListener("resize", syncViewportHeight);

    return () => {
      try {
        tg?.offEvent?.("viewportChanged", syncViewportHeight);
      } catch (_) {}
      window.visualViewport?.removeEventListener?.("resize", syncViewportHeight);
      window.visualViewport?.removeEventListener?.("scroll", syncViewportHeight);
      window.removeEventListener("resize", syncViewportHeight);
      root.style.removeProperty("--app-chrome-vh");
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuVisible ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuVisible]);

  return (
    <div
      className={`App appPageChrome ${newYearDecorActive ? "App--ny" : ""} ${
        menuVisible ? "appPageChrome--menuOpen" : ""
      } ${className}`.trim()}
    >
      {menuVisible ? (
        <>
          <div
            className={`sideMenuBackdrop ${isMenuClosing ? "closing" : ""}`}
            onClick={closeMenu}
          />
          <aside
            className={`sideMenu ${isMenuOpen ? "open" : ""} ${
              isMenuClosing ? "closing" : ""
            }`}
          >
            <div className="sideMenuInner">
              <div className="sideMenuScroll">
                <div className="sideMenuTopRow">
                  <button
                    type="button"
                    className="sideMenuProfile sideMenuProfile--compact"
                    onClick={() => {
                      haptic.light();
                      closeMenu();
                    }}
                  >
                    <span className="sideMenuProfileAccent" />
                    <div className="sideMenuProfileLeft">
                      {user?.photoUrl ? (
                        <img
                          src={user.photoUrl}
                          className="sideMenuAvatar"
                          alt=""
                        />
                      ) : null}
                      <span className="sideMenuName">
                        {displayName || displayUsername || "Профиль"}
                      </span>
                    </div>
                    <img
                      src={hideSideMenuIcon}
                      className="sideMenuExitIcon"
                      alt=""
                    />
                  </button>

                  <div className="sideLanguagePicker">
                    <button
                      type="button"
                      className={`sideLanguageButton ${
                        languageMenuOpen ? "is-open" : ""
                      }`}
                      aria-expanded={languageMenuOpen}
                      onClick={() => {
                        haptic.light();
                        setLanguageMenuOpen((v) => !v);
                      }}
                    >
                      <span className="sideLanguageFlag" aria-hidden="true">
                        {language === "ru" ? "RU" : "PL"}
                      </span>
                      <span className="sideLanguageChevron" aria-hidden="true">
                        ▾
                      </span>
                    </button>
                    {languageMenuOpen ? (
                      <div className="sideLanguageDropdown">
                        <button
                          type="button"
                          className={`sideLanguageOption ${
                            language === "ru" ? "is-active" : ""
                          }`}
                          onClick={() => selectLanguage("ru")}
                        >
                          <span aria-hidden="true" />
                          <span>Русский</span>
                        </button>
                        <button
                          type="button"
                          className={`sideLanguageOption ${
                            language === "pl" ? "is-active" : ""
                          }`}
                          onClick={() => selectLanguage("pl")}
                        >
                          <span aria-hidden="true" />
                          <span>Polski</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="sideMenuCard">
                  <span className="sideMenuCardAccent" />
                  <img src={bucketDuckIMG} className="sideMenuCardDuck" alt="" />
                  <div className="sideMenuCardContent">
                    <div className="sideMenuCardInfo">
                      <div className="sideMenuCardTitle">
                        {t("КОРЗИНА", "KOSZYK")}
                      </div>
                      <button
                        type="button"
                        className="sideMenuCardAction"
                        onClick={() => {
                          haptic.light();
                          go("/cart");
                        }}
                      >
                        {t("открыть", "otwórz")}
                        {headerCartCount > 0 ? (
                          <span className="sideMenuCartBadge" aria-hidden>
                            {headerCartCount > 99 ? "99+" : headerCartCount}
                          </span>
                        ) : null}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="sideHistoryCard">
                  <span className="sideHistoryCardAccent" />
                  <img
                    src={historyDuckIMG}
                    className="sideHistoryCardDuck"
                    alt=""
                  />
                  <div className="sideHistoryCardContent">
                    <div className="sideHistoryCardInfo">
                      <div className="sideHistoryCardTitle">
                        {t("ИСТОРИЯ", "HISTORIA")} <br />{" "}
                        {t("ПОКУПОК", "ZAKUPÓW")}
                      </div>
                      <button
                        type="button"
                        className="sideHistoryCardAction"
                        onClick={() => {
                          haptic.light();
                          go("/orders");
                        }}
                      >
                        {t("просмотреть", "zobacz")}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="sideRefferalCard">
                  <span className="sideRefferalCardAccent" />
                  <img
                    src={refferalDucksIMG}
                    className="sideRefferalCardDuck"
                    alt=""
                  />
                  <div className="sideRefferalCardContent">
                    <div className="sideRefferalCardInfo">
                      <div className="sideRefferalCardTitle">
                        {t("РЕФЕРАЛЬНАЯ", "PROGRAM")} <br />{" "}
                        {t("ПРОГРАММА", "POLECEŃ")}
                      </div>
                      <button
                        type="button"
                        className="sideRefferalCardAction"
                        onClick={() => {
                          haptic.light();
                          go("/referral");
                        }}
                      >
                        {t("перейти", "przejdź")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="sideMenuBottom">
                <div className="sideSupportCard">
                  <span className="sideSupportCardAccent" />
                  <img
                    src={managerDuckIMG}
                    className="sideSupportCardDuck"
                    alt=""
                  />
                  <div className="sideSupportCardContent">
                    <div className="sideSupportCardInfo">
                      <div className="sideSupportCardTitle">
                        {t("ПОДДЕРЖКА", "WSPARCIE")}
                      </div>
                      <button
                        type="button"
                        className="sideSupportCardAction"
                        onClick={() => {
                          haptic.light();
                          go("/managers");
                        }}
                      >
                        {t("связаться", "skontaktuj się")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </>
      ) : null}

      {/* Same scroll shell as Main/Orders: Main_Window + scrollContent */}
      <div className="Main_Window appPageChromeWindow">
        <div className="headerContainer">
          <div className="headerLeft">
            <div className="headerMenuWrap">
              <img
                className="menuIcon"
                src={menuIcon}
                alt=""
                onClick={() => {
                  haptic.heavy();
                  openMenu();
                }}
              />
              {headerCartCount > 0 ? (
                <span className="headerCartBadge" aria-hidden>
                  {headerCartCount > 99 ? "99+" : headerCartCount}
                </span>
              ) : null}
            </div>
            <div
              className={`logoWrap${newYearDecorActive ? " logoWrap--ny" : ""}`}
              onClick={() => {
                haptic.heavy();
                try {
                  onBeforeNavigate?.();
                } catch (_) {}
                navigate(appPath("/"));
              }}
            >
              <BrandLogo />
            </div>
          </div>

          <div className="headerRight">
            <div
              className="bonusBlock"
              role="button"
              tabIndex={0}
              onClick={showCashbackInfoAlert}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  showCashbackInfoAlert();
                }
              }}
            >
              <span className="bonusText">
                {Number.isInteger(Number(user?.cashbackBalance || 0))
                  ? String(Number(user?.cashbackBalance || 0))
                  : Number(user?.cashbackBalance || 0).toFixed(1)}
              </span>
              <img src={zlotyIcon} className="bonusIconLeft" alt="" />
            </div>
            <div className="avatarHeaderContainer">
              {user?.photoUrl ? (
                <img
                  src={user.photoUrl}
                  className={`userAvatar ${avatarLoaded ? "visible" : "hidden"}`}
                  alt=""
                  onLoad={() => setAvatarLoaded(true)}
                />
              ) : null}
            </div>
          </div>
          <NewYearGarland className="nyGarland--banners" />
        </div>

        <div className="scrollContent appPageChromeScroll">
          {topExtra}
          <div className="appPageChromeScrollBody">{children}</div>
          {footer ? (
            <>
              <div className="footerBar appPageChromeFooter">
                <div
                  className="footerLeft"
                  onClick={() => {
                    haptic.light();
                    const channelUrl = "https://t.me/elfduck_channel";
                    const tg = window.Telegram?.WebApp;
                    try {
                      if (tg?.openLink) {
                        tg.openLink(channelUrl);
                        return;
                      }
                      if (tg?.openTelegramLink) {
                        tg.openTelegramLink(channelUrl);
                        return;
                      }
                    } catch (e) {
                      console.error("Failed to open Telegram channel:", e);
                    }
                    window.open(channelUrl, "_blank", "noopener,noreferrer");
                  }}
                >
                  <span>{t("ELF DUCK", "ELF DUCK")}</span>
                  <img src={telegramIcon} alt="" />
                </div>
                <div
                  className="footerRight"
                  onClick={() => {
                    haptic.light();
                    navigate(appPath("/managers"));
                  }}
                >
                  <span>{t("Поддержка 24/7", "Wsparcie 24/7")}</span>
                  <img src={supportIcon} alt="" />
                </div>
              </div>
              <NewYearFooterDecor />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
