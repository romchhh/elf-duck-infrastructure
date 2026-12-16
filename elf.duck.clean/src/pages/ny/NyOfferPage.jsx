import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import AppPageChrome from "../../components/AppPageChrome.jsx";
import { API_URL } from "../../api.js";
import { getCart, saveCart } from "../../cartApi";
import { setPendingCart } from "../../pendingCart";
import { fetchProductsCached } from "../../utils/productsApiCache";
import { getProductHeroUrl } from "../../lib/cardMedia.js";
import { isLiquidsCategory } from "../../lib/productCategories.js";
import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
import categoriesIcon from "../../assets/categoriesIcon.webp";
import zlotyIcon from "../../assets/zlotyIcon.webp";
import cardPod from "../../assets/ny/card-pod.png";
import card111 from "../../assets/ny/card-111.png";
import {
  NY_111_PRODUCT_KEYS,
  NY_OFFER_111,
  NY_OFFER_POD,
  NY_POD_BUNDLES,
  applyClientNyOffers,
} from "../../utils/nyOffers.js";
import "../ProductPage.css";
import "../../styles/NyOfferPage.css";

const NY_ACCENT_RGB = "196, 154, 60";

function showAlert(text) {
  try {
    const tg = window?.Telegram?.WebApp;
    if (tg?.showAlert) return tg.showAlert(String(text));
  } catch (_) {}
  alert(String(text));
}

function flavorLabelOf(flavor) {
  return String(flavor?.label || flavor?.flavorKey || "").trim();
}

function productTitle(product) {
  return [product?.title1, product?.title2].filter(Boolean).join(" ").trim();
}

function flavorGradient(flavor) {
  const a = String(flavor?.gradient?.[0] || "").trim() || "#4a5568";
  const b = String(flavor?.gradient?.[1] || "").trim() || a;
  return `linear-gradient(180deg, ${a} 0%, ${b} 100%)`;
}

function cartLineKey(it) {
  return `${it.productKey}__${it.flavorKey}__${it.offerKey || ""}__${it.bundleGroupId || ""}`;
}

function SelectTrigger({ open, icon, barStyle, text, onClick }) {
  return (
    <button
      type="button"
      className={`checkoutSelect ${open ? "open" : ""}`}
      onClick={onClick}
    >
      <div className="checkoutSelectLeft">
        {barStyle ? (
          <span className="checkoutSelectFlavorBar" style={barStyle} />
        ) : (
          <img className="checkoutSelectIcon" src={icon || categoriesIcon} alt="" />
        )}
        <span className="checkoutSelectText">{text}</span>
      </div>
      <span className={`checkoutSelectCaret ${open ? "up" : ""}`} />
    </button>
  );
}

function OptionList({ items, selectedKey, onSelect, emptyLabel }) {
  if (!items.length) {
    return (
      <div className="flavorDropdown">
        <div className="flavorItem disabled">
          <div className="flavorLeft">
            <span className="flavorLabel">{emptyLabel}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flavorDropdown">
      {items.map((item) => {
        const key = String(item.key);
        const selected = key === selectedKey;
        return (
          <div
            key={key}
            className={`flavorItem ${selected ? "selected" : ""}`}
            onClick={() => {
              haptic.light();
              onSelect(key);
            }}
          >
            <div className="flavorLeft">
              {item.barStyle ? (
                <span className="flavorBar" style={item.barStyle} />
              ) : item.thumb ? (
                <img className="nyOfferOptionThumb" src={item.thumb} alt="" />
              ) : null}
              <span className="flavorLabel">{item.label}</span>
            </div>
            <button
              type="button"
              className={`flavorAction ${selected ? "selected" : ""}`}
              onClick={(event) => {
                event.stopPropagation();
                haptic.light();
                onSelect(key);
              }}
            >
              {selected ? t("выбран", "wybrano") : t("выбрать", "wybierz")}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default function NyOfferPage() {
  const { offerKey: routeKey } = useParams();
  const navigate = useNavigate();
  const isPod = routeKey !== "one-plus-one";
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openSelect, setOpenSelect] = useState("");
  const [podKey, setPodKey] = useState("");
  const [podFlavorKey, setPodFlavorKey] = useState("");
  const [liquidKey, setLiquidKey] = useState("");
  const [liquidFlavorKey, setLiquidFlavorKey] = useState("");
  const [modelKey, setModelKey] = useState("");
  const [modelFlavorKey, setModelFlavorKey] = useState("");
  const [modelQty, setModelQty] = useState(3);

  useEffect(() => {
    let alive = true;
    fetchProductsCached(API_URL, { active: "1" })
      .then((list) => {
        if (!alive) return;
        setProducts(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (alive) setProducts([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const byKey = useMemo(() => {
    const map = new Map();
    for (const product of products) {
      map.set(String(product?.productKey || "").trim(), product);
    }
    return map;
  }, [products]);

  const availablePods = useMemo(
    () => NY_POD_BUNDLES.filter((row) => byKey.has(row.productKey)),
    [byKey]
  );

  const liquids = useMemo(
    () =>
      products
        .filter((product) => isLiquidsCategory(product))
        .sort(
          (a, b) =>
            Number(a?.sortOrder || 0) - Number(b?.sortOrder || 0) ||
            productTitle(a).localeCompare(productTitle(b))
        ),
    [products]
  );

  const models = useMemo(
    () => NY_111_PRODUCT_KEYS.map((key) => byKey.get(key)).filter(Boolean),
    [byKey]
  );

  useEffect(() => {
    if (!availablePods.length) return;
    if (!availablePods.some((row) => row.productKey === podKey)) {
      setPodKey(availablePods[0].productKey);
    }
  }, [availablePods, podKey]);

  const podProduct = byKey.get(podKey) || null;
  const liquidProduct = byKey.get(liquidKey) || null;
  const modelProduct = byKey.get(modelKey) || null;
  const selectedBundle =
    NY_POD_BUNDLES.find((row) => row.productKey === podKey) || null;

  useEffect(() => {
    const flavors = Array.isArray(podProduct?.flavors) ? podProduct.flavors : [];
    if (!flavors.some((flavor) => flavor?.flavorKey === podFlavorKey)) {
      setPodFlavorKey(String(flavors[0]?.flavorKey || ""));
    }
  }, [podProduct, podFlavorKey]);

  useEffect(() => {
    if (!liquidKey && liquids[0]?.productKey) {
      setLiquidKey(String(liquids[0].productKey));
    }
  }, [liquids, liquidKey]);

  useEffect(() => {
    const flavors = Array.isArray(liquidProduct?.flavors)
      ? liquidProduct.flavors
      : [];
    if (!flavors.some((flavor) => flavor?.flavorKey === liquidFlavorKey)) {
      setLiquidFlavorKey(String(flavors[0]?.flavorKey || ""));
    }
  }, [liquidProduct, liquidFlavorKey]);

  useEffect(() => {
    if (!modelKey && models[0]?.productKey) {
      setModelKey(String(models[0].productKey));
    }
  }, [models, modelKey]);

  useEffect(() => {
    const flavors = Array.isArray(modelProduct?.flavors)
      ? modelProduct.flavors
      : [];
    if (!flavors.some((flavor) => flavor?.flavorKey === modelFlavorKey)) {
      setModelFlavorKey(String(flavors[0]?.flavorKey || ""));
    }
  }, [modelProduct, modelFlavorKey]);

  const selectedPodFlavor = (podProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === podFlavorKey
  );
  const selectedLiquidFlavor = (liquidProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === liquidFlavorKey
  );
  const selectedModelFlavor = (modelProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === modelFlavorKey
  );

  const giftPreview = Math.floor(Math.max(0, modelQty) / 3);
  const paidPreview = Math.max(0, modelQty - giftPreview);
  const canAddPod = Boolean(
    selectedBundle &&
      podProduct &&
      podFlavorKey &&
      liquidProduct &&
      liquidFlavorKey
  );
  const canAdd111 = Boolean(modelProduct && modelFlavorKey && modelQty >= 1);

  const toggleSelect = (key) => {
    haptic.light();
    setOpenSelect((cur) => (cur === key ? "" : key));
  };

  const addToCart = async (lines, snapshotsByKey = {}) => {
    if (saving) return;
    setSaving(true);
    try {
      const cart = await getCart().catch(() => ({ items: [] }));
      const existing = Array.isArray(cart?.items) ? cart.items : [];
      const map = new Map(existing.map((it) => [cartLineKey(it), { ...it }]));

      for (const line of lines) {
        const key = cartLineKey(line);
        const prev = map.get(key);
        if (!prev || line.offerKey === NY_OFFER_POD) {
          map.set(key, { ...line });
        } else {
          map.set(key, {
            ...prev,
            qty: Number(prev.qty || 0) + Number(line.qty || 0),
          });
        }
      }

      const merged = applyClientNyOffers(Array.from(map.values()));
      const withSnapshots = merged.map((item) => {
        const snap = snapshotsByKey[String(item.productKey || "")];
        return snap ? { ...item, __snapshot: snap } : item;
      });

      const checkoutPickupPointId = cart?.checkoutPickupPointId ?? null;
      const checkoutDeliveryType = cart?.checkoutDeliveryType ?? null;
      const checkoutDeliveryMethod = cart?.checkoutDeliveryMethod ?? null;
      const courierAddress = cart?.courierAddress || "";
      const inpostData = cart?.inpostData || null;
      const arrivalTime = cart?.arrivalTime || "";
      const deliveryTimeWindow = cart?.deliveryTimeWindow || "";
      const forceCheckoutSelection = existing.length === 0;

      const savePromise = saveCart(
        null,
        withSnapshots,
        checkoutPickupPointId,
        checkoutDeliveryType,
        checkoutDeliveryMethod,
        forceCheckoutSelection,
        {
          courierAddress,
          inpostData,
          arrivalTime,
          deliveryTimeWindow,
        }
      ).catch((error) => {
        const raw = String(error?.message || "").trim();
        const networkFail = /load failed|failed to fetch|networkerror/i.test(
          raw
        );
        showAlert(
          networkFail
            ? t(
                "Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз.",
                "Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie."
              )
            : raw ||
                t(
                  "Не удалось добавить в корзину",
                  "Nie udało się dodać do koszyka"
                )
        );
        throw error;
      });

      setPendingCart({
        items: withSnapshots,
        savePromise,
        checkoutPickupPointId,
        checkoutDeliveryType,
        checkoutDeliveryMethod,
        courierAddress,
        inpostData,
        arrivalTime,
        deliveryTimeWindow,
      });

      haptic.heavy();
      navigate("/cart");
    } catch (_) {
      /* alert already shown */
    } finally {
      setSaving(false);
    }
  };

  const snapshotOf = (product) =>
    product
      ? {
          title1: String(product.title1 || ""),
          title2: String(product.title2 || ""),
          cardBgUrl: String(product.cardBgUrl || ""),
          cardDuckUrl: String(product.cardDuckUrl || ""),
          cardImageUrl: String(product.cardImageUrl || ""),
          orderImgUrl: String(product.orderImgUrl || ""),
          orderImageUrl: String(product.orderImageUrl || ""),
          classCardDuck: String(product.classCardDuck || ""),
        }
      : null;

  const addPodBundle = () => {
    const bundle = NY_POD_BUNDLES.find((row) => row.productKey === podKey);
    const podFlavor = (podProduct?.flavors || []).find(
      (flavor) => flavor?.flavorKey === podFlavorKey
    );
    const liquidFlavor = (liquidProduct?.flavors || []).find(
      (flavor) => flavor?.flavorKey === liquidFlavorKey
    );
    if (!bundle || !podProduct || !podFlavor || !liquidProduct || !liquidFlavor) {
      showAlert(
        t("Выберите под и вкус жидкости", "Wybierz poda i smak liquidu")
      );
      return;
    }
    const bundleGroupId = `ny-${Date.now()}`;
    addToCart(
      [
        {
          productKey: podProduct.productKey,
          flavorKey: podFlavor.flavorKey,
          qty: 1,
          unitPrice: Number(podProduct.price || bundle.priceZl),
          baseUnitPrice: Number(podProduct.price || bundle.priceZl),
          offerKey: NY_OFFER_POD,
          bundleGroupId,
          flavorLabel: flavorLabelOf(podFlavor),
          gradient: Array.isArray(podFlavor.gradient)
            ? podFlavor.gradient.slice(0, 2)
            : [],
        },
        {
          productKey: liquidProduct.productKey,
          flavorKey: liquidFlavor.flavorKey,
          qty: 1,
          unitPrice: Number(liquidProduct.price || 0),
          baseUnitPrice: Number(liquidProduct.price || 0),
          offerKey: NY_OFFER_POD,
          bundleGroupId,
          flavorLabel: flavorLabelOf(liquidFlavor),
          gradient: Array.isArray(liquidFlavor.gradient)
            ? liquidFlavor.gradient.slice(0, 2)
            : [],
        },
      ],
      {
        [podProduct.productKey]: snapshotOf(podProduct),
        [liquidProduct.productKey]: snapshotOf(liquidProduct),
      }
    );
  };

  const addOnePlus = () => {
    const flavor = (modelProduct?.flavors || []).find(
      (row) => row?.flavorKey === modelFlavorKey
    );
    const qty = Math.max(1, Math.min(20, Number(modelQty || 1)));
    if (!modelProduct || !flavor) {
      showAlert(t("Выберите модель и вкус", "Wybierz model i smak"));
      return;
    }
    addToCart(
      [
        {
          productKey: modelProduct.productKey,
          flavorKey: flavor.flavorKey,
          qty,
          unitPrice: Number(modelProduct.price || 0),
          baseUnitPrice: Number(modelProduct.price || 0),
          offerKey: NY_OFFER_111,
          flavorLabel: flavorLabelOf(flavor),
          gradient: Array.isArray(flavor.gradient)
            ? flavor.gradient.slice(0, 2)
            : [],
        },
      ],
      {
        [modelProduct.productKey]: snapshotOf(modelProduct),
      }
    );
  };

  const pageTitle = isPod
    ? t("POD + любая жидкость", "POD + dowolny liquid")
    : "1+1=3";
  const pagePrice = isPod
    ? selectedBundle
      ? String(selectedBundle.priceZl)
      : "110"
    : giftPreview > 0
      ? t(`×${paidPreview}`, `×${paidPreview}`)
      : `×${modelQty}`;

  return (
    <AppPageChrome className="productPageApp nyOfferApp" footer={false}>
      <div
        className="productPageSheet nyOfferSheet"
        style={{ "--accent-color": NY_ACCENT_RGB }}
      >
        <div className="checkoutScrollArea productPageScroll">
          <button
            type="button"
            className="sheetBackButton"
            onClick={() => {
              haptic.light();
              navigate("/");
            }}
          >
            <span className="sheetBackIcon" aria-hidden="true" />
            <span>{t("Вернуться назад", "Wróć")}</span>
          </button>

          <div className="checkoutSectionTitle">
            <span className="checkoutSectionLine" />
            <span className="checkoutSectionText">
              {t("Акция", "Oferta")}
            </span>
            <span className="checkoutSectionLine" />
          </div>

          {loading ? (
            <div className="productPageLoading">
              {t("Загрузка…", "Ładowanie…")}
            </div>
          ) : (
            <div className="checkoutContent">
              <div className="checkoutCard">
                <div className="checkoutHero">
                  <img
                    className="checkoutHeroImg nyOfferHeroImg"
                    src={isPod ? cardPod : card111}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                </div>

                <div className="checkoutCardBody">
                  <div className="checkoutMetaRow">
                    <div className="checkoutName">{pageTitle}</div>
                    <div className="checkoutPriceBadge" aria-label="Price">
                      <span className="checkoutPriceValue">{pagePrice}</span>
                      {isPod ? (
                        <img
                          className="checkoutPriceCoin"
                          src={zlotyIcon}
                          alt=""
                        />
                      ) : null}
                    </div>
                  </div>

                  <p className="nyOfferRulesText">
                    {isPod
                      ? t(
                          "Выбери под и любую жидкость — комплект по фиксированной цене. Кэшбэк и промокоды недоступны.",
                          "Wybierz poda i dowolny liquid — zestaw w stałej cenie. Cashback i kody promocyjne niedostępne."
                        )
                      : t(
                          "На каждые 3 штуки самая дешёвая — в подарок. Кэшбэк и промокоды недоступны.",
                          "Na każde 3 sztuki najtańsza jest gratis. Cashback i kody promocyjne niedostępne."
                        )}
                  </p>

                  {isPod ? (
                    <>
                      <SelectTrigger
                        open={openSelect === "pod"}
                        text={
                          selectedBundle?.title ||
                          t("Выберите POD", "Wybierz POD")
                        }
                        onClick={() => toggleSelect("pod")}
                      />
                      {openSelect === "pod" ? (
                        <OptionList
                          selectedKey={podKey}
                          emptyLabel={t(
                            "Поды для акции сейчас недоступны",
                            "Pody w promocji są teraz niedostępne"
                          )}
                          onSelect={(key) => {
                            setPodKey(key);
                            setOpenSelect("");
                          }}
                          items={availablePods.map((row) => ({
                            key: row.productKey,
                            label: `${row.title} · ${row.priceZl} zł`,
                            thumb: byKey.get(row.productKey)
                              ? getProductHeroUrl(byKey.get(row.productKey))
                              : "",
                          }))}
                        />
                      ) : null}

                      <SelectTrigger
                        open={openSelect === "podFlavor"}
                        barStyle={
                          selectedPodFlavor
                            ? { background: flavorGradient(selectedPodFlavor) }
                            : null
                        }
                        text={
                          selectedPodFlavor
                            ? flavorLabelOf(selectedPodFlavor)
                            : t("Выберите цвет", "Wybierz kolor")
                        }
                        onClick={() => toggleSelect("podFlavor")}
                      />
                      {openSelect === "podFlavor" ? (
                        <OptionList
                          selectedKey={podFlavorKey}
                          emptyLabel={t(
                            "Сначала выберите POD",
                            "Najpierw wybierz POD"
                          )}
                          onSelect={(key) => {
                            setPodFlavorKey(key);
                            setOpenSelect("");
                          }}
                          items={(podProduct?.flavors || []).map((flavor) => ({
                            key: flavor.flavorKey,
                            label: flavorLabelOf(flavor),
                            barStyle: { background: flavorGradient(flavor) },
                          }))}
                        />
                      ) : null}

                      <SelectTrigger
                        open={openSelect === "liquid"}
                        text={
                          productTitle(liquidProduct) ||
                          t("Выберите жидкость", "Wybierz liquid")
                        }
                        onClick={() => toggleSelect("liquid")}
                      />
                      {openSelect === "liquid" ? (
                        <OptionList
                          selectedKey={liquidKey}
                          emptyLabel={t(
                            "Жидкости сейчас недоступны",
                            "Liquidy są teraz niedostępne"
                          )}
                          onSelect={(key) => {
                            setLiquidKey(key);
                            setOpenSelect("");
                          }}
                          items={liquids.map((product) => ({
                            key: product.productKey,
                            label: productTitle(product),
                            thumb: getProductHeroUrl(product),
                          }))}
                        />
                      ) : null}

                      <SelectTrigger
                        open={openSelect === "liquidFlavor"}
                        barStyle={
                          selectedLiquidFlavor
                            ? {
                                background: flavorGradient(selectedLiquidFlavor),
                              }
                            : null
                        }
                        text={
                          selectedLiquidFlavor
                            ? flavorLabelOf(selectedLiquidFlavor)
                            : t("Выберите вкус", "Wybierz smak")
                        }
                        onClick={() => toggleSelect("liquidFlavor")}
                      />
                      {openSelect === "liquidFlavor" ? (
                        <OptionList
                          selectedKey={liquidFlavorKey}
                          emptyLabel={t(
                            "Сначала выберите жидкость",
                            "Najpierw wybierz liquid"
                          )}
                          onSelect={(key) => {
                            setLiquidFlavorKey(key);
                            setOpenSelect("");
                          }}
                          items={(liquidProduct?.flavors || []).map(
                            (flavor) => ({
                              key: flavor.flavorKey,
                              label: flavorLabelOf(flavor),
                              barStyle: {
                                background: flavorGradient(flavor),
                              },
                            })
                          )}
                        />
                      ) : null}

                      <button
                        type="button"
                        className={`checkoutActionBtn ${
                          canAddPod && !saving ? "active" : ""
                        } ${saving ? "submitting" : ""} pressableScale`}
                        disabled={!canAddPod || saving}
                        onClick={() => {
                          haptic.light();
                          addPodBundle();
                        }}
                      >
                        {saving
                          ? t("ДОБАВЛЕНИЕ...", "DODAWANIE...")
                          : t("ДОБАВИТЬ КОМПЛЕКТ", "DODAJ ZESTAW")}
                      </button>
                    </>
                  ) : (
                    <>
                      <SelectTrigger
                        open={openSelect === "model"}
                        text={
                          productTitle(modelProduct) ||
                          t("Выберите модель", "Wybierz model")
                        }
                        onClick={() => toggleSelect("model")}
                      />
                      {openSelect === "model" ? (
                        <OptionList
                          selectedKey={modelKey}
                          emptyLabel={t(
                            "Модели для акции сейчас недоступны",
                            "Modele w promocji są teraz niedostępne"
                          )}
                          onSelect={(key) => {
                            setModelKey(key);
                            setOpenSelect("");
                          }}
                          items={models.map((product) => ({
                            key: product.productKey,
                            label: `${productTitle(product)} · ${Number(
                              product.price || 0
                            )} zł`,
                            thumb: getProductHeroUrl(product),
                          }))}
                        />
                      ) : null}

                      <SelectTrigger
                        open={openSelect === "modelFlavor"}
                        barStyle={
                          selectedModelFlavor
                            ? {
                                background: flavorGradient(selectedModelFlavor),
                              }
                            : null
                        }
                        text={
                          selectedModelFlavor
                            ? flavorLabelOf(selectedModelFlavor)
                            : t("Выберите вкус", "Wybierz smak")
                        }
                        onClick={() => toggleSelect("modelFlavor")}
                      />
                      {openSelect === "modelFlavor" ? (
                        <OptionList
                          selectedKey={modelFlavorKey}
                          emptyLabel={t(
                            "Сначала выберите модель",
                            "Najpierw wybierz model"
                          )}
                          onSelect={(key) => {
                            setModelFlavorKey(key);
                            setOpenSelect("");
                          }}
                          items={(modelProduct?.flavors || []).map(
                            (flavor) => ({
                              key: flavor.flavorKey,
                              label: flavorLabelOf(flavor),
                              barStyle: {
                                background: flavorGradient(flavor),
                              },
                            })
                          )}
                        />
                      ) : null}

                      <div className="addedFlavorsList">
                        <div className="addedFlavorRow">
                          <div className="flavorLeft">
                            <span className="flavorLabel">
                              {t("Количество", "Ilość")}
                            </span>
                          </div>
                          <div className="addedFlavorControls">
                            <button
                              type="button"
                              className="qtyBtn"
                              onClick={() => {
                                haptic.light();
                                setModelQty((qty) => Math.max(1, qty - 1));
                              }}
                            >
                              −
                            </button>
                            <span className="qtyValue">{modelQty}</span>
                            <button
                              type="button"
                              className="qtyBtn"
                              onClick={() => {
                                haptic.light();
                                setModelQty((qty) => Math.min(20, qty + 1));
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      <p className="nyOfferRulesText">
                        {giftPreview > 0
                          ? t(
                              `К оплате ${paidPreview} шт., в подарок ${giftPreview} шт.`,
                              `Do zapłaty ${paidPreview} szt., gratis ${giftPreview} szt.`
                            )
                          : t(
                              "Добавь ещё, чтобы получить подарок: на каждые 3 штуки одна бесплатная.",
                              "Dodaj więcej, aby dostać prezent: na każde 3 sztuki jedna gratis."
                            )}
                      </p>

                      <button
                        type="button"
                        className={`checkoutActionBtn ${
                          canAdd111 && !saving ? "active" : ""
                        } ${saving ? "submitting" : ""} pressableScale`}
                        disabled={!canAdd111 || saving}
                        onClick={() => {
                          haptic.light();
                          addOnePlus();
                        }}
                      >
                        {saving
                          ? t("ДОБАВЛЕНИЕ...", "DODAWANIE...")
                          : t("ДОБАВИТЬ В КОРЗИНУ", "DODAJ DO KOSZYKA")}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppPageChrome>
  );
}
