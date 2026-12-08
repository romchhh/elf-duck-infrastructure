import React, { useState, useEffect, useRef, useMemo } from "react";
import "../styles/FavoritePage.css";
import "../styles/sideMenuLanguage.css";
import "../styles/MainPage.css";
import "../styles/OrdersPage.css";
import { useUser } from "../UserContext";
import { useNavigate, useLocation } from "react-router-dom";
import { productPath } from "./productPaths.js";
import { haptic } from "../utils/haptics";
import { scrollBannerToIndex, useBannerAutoplay } from "../utils/useBannerAutoplay";
import { preloadImage } from "../utils/preloadImage";
import { writeProductVisualCache } from "../utils/visualCache";
import {
  fetchProductsCached,
  peekProductsCached,
} from "../utils/productsApiCache";
import {
  warmCatalogImageCache,
  warmProductHero,
} from "../utils/catalogImageCache";
import {
  isCartridgesCategory,
  isCompactCatalogDuck,
} from "../lib/productCategories.js";
import {
  orderProductsForTwoColumnGrid,
  resolveProductActionsClass,
} from "../lib/productCardLayout.js";
import {
  getProductHeroUrl,
} from "../lib/cardMedia.js";
import { isPromoOnlyCatalogCard } from "../lib/productImages.js";
import CatalogCardMedia from "../components/CatalogCardMedia.jsx";

import {

  getCurrentLanguage,

  switchAppLanguage,

  t,

} from "../utils/i18n";

import {
  isMerryMiNewBanner,
  isMerryOnePlusOneBanner,
  isReferralBanner,
  MERRY_MI_NEW_CATALOG_SEARCH,
} from "../utils/homeBanners";
import { useCachedHomeBanners } from "../hooks/useCachedHomeBanners.js";
import menuIcon from "../assets/menuIcon.webp";
import BrandLogo from "../components/BrandLogo.jsx";
import NewYearFooterDecor from "../components/NewYearFooterDecor.jsx";
import NewYearGarland from "../components/NewYearGarland.jsx";
import { isNewYearDecorActive } from "../utils/newYearDecor";
import { getChristmasCardFrame } from "../utils/christmasCardFrames.js"; 
import buyIcon from "../assets/buyIcon.webp";
import likedIcon from "../assets/likedIcon.webp";
import zlotyIcon from "../assets/zlotyIcon.webp";
import plusIcon from "../assets/plusIcon.webp";

import telegramIcon from "../assets/telegramIcon.webp";
import supportIcon from "../assets/supportIcon.webp";

import hideSideMenuIcon from "../assets/hideSideMenuIcon.webp"

import bucketDuckIMG from "../assets/bucketDuckIMG.webp";
import managerDuckIMG from "../assets/managerDuckIMG.webp";
import historyDuckIMG from "../assets/historyDuckIMG.webp";

import refferalDucksIMG from "../assets/refferalDucksIMG.webp"
import supportDuckIMG from "../assets/supportDuckIMG.webp"
import savedDuckIMG from "../assets/savedDuckIMG.webp";
import {
  getGuestFavorites,
  toggleGuestFavorite,
} from "../utils/guestLocalStore";


const FavoritePage = () => {

    const { user, userLoading, isGuestBrowser, displayName, displayUsername } = useUser();
    const navigate = useNavigate();

    const location = useLocation();
    const debugTgid = new URLSearchParams(location.search).get("tgid");
    const telegramId = user?.telegramId || debugTgid;
    const API_URL =
      import.meta.env.VITE_API_URL ||
      "https://elfduck-api.telebots.site";

    const [avatarLoaded, setAvatarLoaded] = useState(false);
    const [mounted, setMounted] = useState(false);

    const cachedProductsBoot = peekProductsCached(API_URL, { active: "1" });
    const [products, setProducts] = useState(
      () => cachedProductsBoot?.data || []
    );
    const [productsLoading, setProductsLoading] = useState(
      () => !(cachedProductsBoot?.data?.length > 0)
    );
    const [favoriteProductKeys, setFavoriteProductKeys] = useState([]);
    const [favoritesLoading, setFavoritesLoading] = useState(false);

    const [menuVisible, setMenuVisible] = useState(false);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isMenuClosing, setIsMenuClosing] = useState(false);

        const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
    
        const [language, setLanguage] = useState(() => getCurrentLanguage());

    const openMenu = () => {
        if (menuVisible) return;

        setMenuVisible(true);          // 1️⃣ смонтировали (ещё закрыто)
        requestAnimationFrame(() => {
        setIsMenuOpen(true);         // 2️⃣ В СЛЕДУЮЩЕМ КАДРЕ → анимация
        });
    };

    const closeMenu = () => {
        if (isMenuClosing) return;

        setIsMenuClosing(true);
        setIsMenuOpen(false); // запускаем анимацию закрытия

        setTimeout(() => {
        setMenuVisible(false); // ⬅️ ВОТ ЭТОГО НЕ ХВАТАЛО
        setIsMenuClosing(false);
        }, 280); // = transition-duration
    };

        const selectLanguage = async (nextLanguage) => {
        haptic.light();
        setLanguageMenuOpen(false);
        await switchAppLanguage(nextLanguage);
    };

    useEffect(() => {
        if (menuVisible) {
        document.body.style.overflow = "hidden";
        } else {
        document.body.style.overflow = "";
        }
    }, [menuVisible]);

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && closeMenu();
        if (isMenuOpen) window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isMenuOpen]);

    useEffect(() => {
    requestAnimationFrame(() => {
        setMounted(true);
    });
    }, []);

        const getEffectiveTelegramId = () => {
        if (user?.telegramId) return String(user.telegramId);
        if (debugTgid) return String(debugTgid);
        return "";
    };

    const isFavoriteProduct = (product) => {
        const key = String(product?.productKey || "").trim();
        if (!key) return false;
        return favoriteProductKeys.includes(key);
    };

    const openAllProductsCatalog = () => {
        haptic.heavy();
        navigate("/", { state: { openCatalogView: "all" } });
    };

    const loadFavorites = async () => {
        if (isGuestBrowser && !debugTgid) {
            setFavoriteProductKeys(getGuestFavorites());
            return;
        }

        const currentTelegramId = getEffectiveTelegramId();

        if (!currentTelegramId) {
            setFavoriteProductKeys([]);
            return;
        }

        try {
            setFavoritesLoading(true);

            const r = await fetch(`${API_URL}/favorites`, {

              headers: {

                "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",

              },

            });

            const data = await r.json().catch(() => ({}));

            const list = Array.isArray(data?.favoriteProductKeys)
                ? data.favoriteProductKeys.map((x) => String(x).trim()).filter(Boolean)
                : [];

            setFavoriteProductKeys(list);
        } catch (e) {
            console.error("favorites load failed", e);
            setFavoriteProductKeys([]);
        } finally {
            setFavoritesLoading(false);
        }
    };

    const toggleFavoriteProduct = async (product) => {
        const productKey = String(product?.productKey || "").trim();
        if (!productKey) return;

        if (isGuestBrowser && !debugTgid) {
            try {
                haptic.light();
                setFavoriteProductKeys(toggleGuestFavorite(productKey));
            } catch (e) {
                console.error("toggleFavoriteProduct guest error", e);
            }
            return;
        }

        const currentTelegramId = getEffectiveTelegramId();
        if (!currentTelegramId) return;

        try {
            haptic.light();

            const r = await fetch(`${API_URL}/favorites/toggle`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
                },
                body: JSON.stringify({
                    productKey,
                }),
            });

            const data = await r.json().catch(() => ({}));

            if (!r.ok || data?.ok === false) {
                throw new Error(data?.error || "Не удалось обновить избранное");
            }

            const list = Array.isArray(data?.favoriteProductKeys)
                ? data.favoriteProductKeys.map((x) => String(x).trim()).filter(Boolean)
                : [];

            setFavoriteProductKeys(list);
        } catch (e) {
            console.error("toggleFavoriteProduct error", e);
        }
    };

    useEffect(() => {
        let alive = true;

        (async () => {
            try {
                const list = await fetchProductsCached(API_URL, { active: "1" });

                if (!alive) return;

                setProducts(list);
                writeProductVisualCache(list);
                warmCatalogImageCache(list);
            } catch (e) {
                console.error("Failed to load products:", e);
                if (alive) setProducts([]);
            } finally {
                if (alive) setProductsLoading(false);
            }
        })();

        return () => {
            alive = false;
        };
    }, [API_URL]);

    useEffect(() => {
        if (userLoading) return;
        loadFavorites();
    }, [user?.telegramId, debugTgid, userLoading, isGuestBrowser]);

    const favoriteProductsRaw = products.filter((product) =>
        favoriteProductKeys.includes(String(product?.productKey || "").trim())
    );

    const favoriteProducts = useMemo(
        () => orderProductsForTwoColumnGrid(favoriteProductsRaw, 2, 1),
        [favoriteProductsRaw]
    );

    /* ================= BANNER DOTS SECTION ================= */

    const { banners, sources: bannerSources } = useCachedHomeBanners(language);

    const [activeBannerIndex, setActiveBannerIndex] = useState(0);

    const bannerScrollRef = useRef(null);

    const rafScrollRef = useRef(0);

    const handleBannerScroll = () => {
    const container = bannerScrollRef.current;
    if (!container) return;

    if (rafScrollRef.current) return;
    rafScrollRef.current = requestAnimationFrame(() => {
        rafScrollRef.current = 0;

        const firstSlide = container.querySelector(".bannerSlide");
        if (!firstSlide) return;

        const slideWidth = firstSlide.offsetWidth;
        if (!slideWidth) return;

        // Read flex gap from CSS (fallback to 0 if not set)
        const styles = window.getComputedStyle(container);
        const gap = parseFloat(styles.columnGap || styles.gap || "0") || 0;

        const step = slideWidth + gap;
        if (!step) return;

        const raw = container.scrollLeft / step;
        if (!Number.isFinite(raw)) return;

        let idx = Math.round(raw);
        // Clamp to valid range to avoid a transient "no active dot" state
        idx = Math.max(0, Math.min(banners.length - 1, idx));

        setActiveBannerIndex((prev) => (prev === idx ? prev : idx));
    });
    };

    useBannerAutoplay(bannerScrollRef, banners.length, activeBannerIndex, {
      intervalMs: 5000,
      enabled: mounted,
    });

      const showTgAlert = (text) => {
    try {
      const tg = window?.Telegram?.WebApp;
      if (tg?.showAlert) return tg.showAlert(String(text));
    } catch (_) {}
    alert(String(text));
  };


      const showCashbackInfoAlert = () => {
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
          t("2. Кэшбек начисляется на ваш баланс после покупки", "2. Cashback jest naliczany na saldo po zakupie"),
          t("3. Срок использования — 40 дней", "3. Okres wykorzystania — 40 dni"),
          t(
            "4. Списать можно до 40% суммы заказа",
            "4. Można wykorzystać do 40% wartości zamówienia"
          ),
        ].join("\n");
    
        showTgAlert(text);
      };

    const newYearDecorActive = useMemo(() => isNewYearDecorActive(), []);

    return (
        <div className={`App reveal delay-5 ${mounted ? "visible" : ""}${newYearDecorActive ? " App--ny" : ""}`}>
        {menuVisible && (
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
                                    {displayName ||
                                        displayUsername ||
                                        "Профиль"}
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
                                    languageMenuOpen
                                        ? "is-open"
                                        : ""
                                }`}
                                aria-expanded={languageMenuOpen}
                                onClick={() => {
                                    haptic.light();

                                    setLanguageMenuOpen(
                                        (current) => !current
                                    );
                                }}
                            >
                                <span
                                    className="sideLanguageFlag"
                                    aria-hidden="true"
                                >
                                    {language === "ru"
                                        ? "RU"
                                        : "PL"}
                                </span>

                                <span
                                    className="sideLanguageChevron"
                                    aria-hidden="true"
                                >
                                    ▾
                                </span>
                            </button>

                            {languageMenuOpen ? (
                                <div className="sideLanguageDropdown">
                                    <button
                                        type="button"
                                        className={`sideLanguageOption ${
                                            language === "ru"
                                                ? "is-active"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            selectLanguage("ru")
                                        }
                                    >
                                        <span></span>
                                        <span>Русский</span>
                                    </button>

                                    <button
                                        type="button"
                                        className={`sideLanguageOption ${
                                            language === "pl"
                                                ? "is-active"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            selectLanguage("pl")
                                        }
                                    >
                                        <span></span>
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
                      <div className="sideMenuCardTitle">{t("КОРЗИНА", "KOSZYK")}</div>

                      <button
                        className="sideMenuCardAction"
                        onClick={() => {
                          haptic.light();
                          closeMenu();
                          navigate("/cart");
                        }}
                      >
                        {t("открыть", "otwórz")}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="sideSavedCard">
                  <span className="sideSavedCardAccent" />
                  <img src={savedDuckIMG} className="sideSavedCardDuck" alt="" />

                  <div className="sideSavedCardContent">
                    <div className="sideSavedCardInfo">
                      <div className="sideSavedCardTitle">{t("ИЗБРАННОЕ", "ULUBIONE")}</div>
                        <button className="sideSavedCardAction"                          
                            onClick={() => {
                            haptic.light();
                            closeMenu();
                            navigate("/favorites");
                            }}
                            >
                            {t("открыть", "otwórz")}
                        </button>
                    </div>
                  </div>
                </div>

                {/* <div className="sideRefferalCard">
                <span className="sideRefferalCardAccent" />

                    
                    <img
                    src={managerDuckIMG}
                    className="sideRefferalCardDuck"
                    alt=""
                    />

                    <div className="sideRefferalCardContent">

                        
                        <div className="sideRefferalCardInfo">
                        <div className="sideRefferalCardTitle">
                            МЕНЕДЖЕРЫ
                        </div>

                        <button
                            className="sideRefferalCardAction"
                            onClick={() => {
                            haptic.light();
                            closeMenu();
                            navigate("/managers");
                            }}
                        >
                            связаться
                        </button>
                        </div>

                    </div>
                </div> */}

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
                        {t("ИСТОРИЯ", "HISTORIA")} <br /> {t("ПОКУПОК", "ZAKUPÓW")}
                      </div>
                      <button className="sideHistoryCardAction"                            
                        onClick={() => {
                        haptic.light();
                        closeMenu();
                        navigate("/orders");
                      }}
                      >
                        {t("просмотреть", "zobacz")}</button>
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
                        {t("РЕФЕРАЛЬНАЯ ПРОГРАММА", "PROGRAM POLECEŃ")}
                      </div>

                      <button
                        className="sideRefferalCardAction"
                        onClick={() => {
                          haptic.light();
                          closeMenu();
                          navigate("/referral");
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
                      <div className="sideSupportCardTitle">{t("ПОДДЕРЖКА", "WSPARCIE")}</div>
                        <button className="sideSupportCardAction"
                            onClick={() => {
                            haptic.light();
                            closeMenu();
                            navigate("/managers");
                            }}
                        >
                            {t("связаться", "kontakt")}
                        </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </>
        )}

    <div className="Orders_Window">

    <div className="OrdersPageContainer">

        <div className={`headerContainer reveal delay-1 ${mounted ? "visible" : ""}`}>
        <div className="headerLeft">
            <img
            className="menuIcon"
            src={menuIcon}
            onClick={() => {
                haptic.heavy();
                openMenu();
            }}
            />
            <BrandLogo
              alt="ELF DUCK"
              onClick={() => {
                haptic.heavy();
                navigate("/");
              }}
            />
        </div>

            <div className="headerRight">
                <div className="bonusBlock"   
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
                  <img src={zlotyIcon} className="bonusIconLeft" />
                </div>
                <div className="avatarHeaderContainer">
                  {user?.photoUrl && (
                    <img
                      src={user.photoUrl}
                      className={`userAvatar ${avatarLoaded ? "visible" : "hidden"}`}
                      onLoad={() => setAvatarLoaded(true)}
                    />
                  )}
                </div>
            </div>
            <NewYearGarland className="nyGarland--banners" />
        </div>

        <div className="scrollContent">

            {/* <div className={`sectionTitle reveal delay-2 ${mounted ? "visible" : ""}`}>
            <span className="sectionLine" />
            <span className="sectionText">Полезная информация</span>
            <span className="sectionLine" />
            </div> */}

            <div className={`bannerSection reveal delay-2 ${mounted ? "visible" : ""}`}>
            <div className="bannerScroll" ref={bannerScrollRef} onScroll={handleBannerScroll}>
              {banners.map((src, i) => (
                <div
                  key={`${bannerSources[i] || src}-${i}`}
                  className="bannerSlide"
                  onClick={() => {
                    haptic.heavy();

                    if (isReferralBanner(bannerSources[i])) {
                        navigate("/referral");
                        return;
                    }

                    if (isMerryMiNewBanner(bannerSources[i]) || isMerryOnePlusOneBanner(bannerSources[i])) {
                      navigate("/", {
                        state: {
                          openCatalogView: "all",
                          catalogSearch: MERRY_MI_NEW_CATALOG_SEARCH,
                          scrollToCatalog: true,
                        },
                      });
                    }
                  }}
                >
                  <img
                    src={src}
                    alt={`Banner ${i + 1}`}
                    className="bannerImage"
                    loading="eager"
                    decoding="async"
                    fetchpriority={i === 0 ? "high" : "auto"}
                  />
                </div>
              ))}
            </div>

            <div className="bannerPagination" role="tablist" aria-label="Banners">
                {banners.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`dot ${i === activeBannerIndex ? "active" : ""}`}
                    aria-label={`Banner ${i + 1}`}
                    aria-current={i === activeBannerIndex ? "true" : undefined}
                    onClick={() => {
                      haptic.light();
                      scrollBannerToIndex(bannerScrollRef.current, i);
                    }}
                  />
                ))}
            </div>
            </div>

            <div className={`sectionTitle reveal delay-3 ${mounted ? "visible" : ""}`}>
                <span className="sectionLine" />
                <span className="sectionText">{t("Избранное", "Ulubione")}</span>
                <span className="sectionLine" />
            </div>

            <div className={`catalogContent fade-in reveal delay-4 ${mounted ? "visible" : ""}`}>
            {productsLoading && (
              <div className="loadingSpinner">
                <div className="loadingRing" />
              </div>
            )}
            {!productsLoading && (
            <div className="favoritesCardsGrid catalogGridAnimated enter">
                <button
                type="button"
                className="productCard favoriteAddCard"
                onClick={openAllProductsCatalog}
                >
                <div className="cardBg" />
                <div className="favoriteAddCardInner">
                  <img src={plusIcon} className="favoriteAddCardPlusIcon" alt="" />
                </div>
                </button>

                {favoriteProducts.map((product, cardIndex) => {
                  const promoOnlyCard = isPromoOnlyCatalogCard(product);
                  const christmasFrame = newYearDecorActive
                    ? getChristmasCardFrame(cardIndex)
                    : null;
                  return (
                <div
                    key={product._id}
                    className={`productCard${
                      isCompactCatalogDuck(product) ? " productCard--compactDuck" : ""
                    }${
                      isCartridgesCategory(product)
                        ? " productCard--cartridgeDuck"
                        : ""
                    }${promoOnlyCard ? " productCard--promoPhoto" : ""}${
                      newYearDecorActive ? " productCard--ny" : ""
                    }`}
                    data-product-key={String(product?.productKey || "").trim()}
                    onClick={() => {
                      haptic.heavy();
                      const hero = getProductHeroUrl(product);
                      if (hero) preloadImage(hero);
                      warmProductHero(product);
                      navigate(productPath(product?.productKey), {
                        state: { seedProduct: product },
                      });
                    }}
                  >
                    {!promoOnlyCard ? <div className="cardBg" /> : null}

                    <CatalogCardMedia item={product} />

                    {christmasFrame ? (
                      <>
                        <img
                          className="nyCardHeader"
                          src={christmasFrame.headerSrc}
                          alt=""
                          aria-hidden="true"
                          draggable="false"
                        />
                        <img
                          className="nyCardFooter"
                          src={christmasFrame.footerSrc}
                          alt=""
                          aria-hidden="true"
                          draggable="false"
                        />
                      </>
                    ) : null}

                    <div className="productTop">
                    <div className="productTitle">
                        <span className="productTitleLine">{product.title1}</span>
                        {product.title2 ? (
                          <span className="productTitleLine">{product.title2}</span>
                        ) : (
                          <span
                            className="productTitleLine productTitleLinePlaceholder"
                            aria-hidden="true"
                          >
                            &nbsp;
                          </span>
                        )}
                    </div>

                    <div className="priceBadge">
                        <span className="priceValue">{product.price}</span>
                        <img src={zlotyIcon} className="priceCoin" alt="" />
                    </div>
                    </div>

                    <div className={resolveProductActionsClass(product)}>
                    {product.newBadge ? (
                        <div className={product.classNewBadge || "actionBadge"}>
                        {product.newBadge}
                        </div>
                    ) : null}

                    <button
                      type="button"
                      className="actionButton cart pulse"
                      onPointerDown={() => {
                        const hero = getProductHeroUrl(product);
                      if (hero) preloadImage(hero);
                      }}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        haptic.heavy();
                        warmProductHero(product);
                        navigate(productPath(product?.productKey), {
                          state: { seedProduct: product },
                        });
                      }}
                      >
                        <img src={buyIcon} alt="" />
                    </button>

                    <button
                        type="button"
                        className={`actionButton fav pulse ${isFavoriteProduct(product) ? "active" : ""}`}
                        onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleFavoriteProduct(product);
                        }}
                    >
                        <img src={likedIcon} alt="" />
                    </button>
                    </div>
                </div>
                  );
                })}
            </div>
            )}
            </div>

            <div className={`favoriteCatalogCtaWrap reveal delay-5 ${mounted ? "visible" : ""}`}>
              <button
                  type="button"
                  className="favoriteCatalogCta"
                  onClick={openAllProductsCatalog}
              >
                  {t("ПЕРЕЙТИ В КАТАЛОГ", "PRZEJDŹ DO KATALOGU")}
              </button>
            </div>

        </div>

            <div className={`footerBar reveal delay-5 ${mounted ? "visible" : ""}`}>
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
                <span>ELF DUCK</span>
                <img src={telegramIcon} alt="" />
              </div>

              <div
                className="footerRight"
                onClick={() => {
                  haptic.light();
                  navigate("/managers");
                }}
              >
                <span>Поддержка 24/7</span>
                <img src={supportIcon} alt="" />
              </div>
            </div>
            <NewYearFooterDecor />
        
        </div>
        </div>
    </div>
    
    );
};

export default FavoritePage;
