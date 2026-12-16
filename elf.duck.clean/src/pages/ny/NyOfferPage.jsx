import { useEffect, useMemo, useRef, useState } from "react";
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
import "../../styles/NyOfferPage.css";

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

function FlavorPickList({ flavors, selectedKey, onSelect, emptyLabel, filterable }) {
  const [query, setQuery] = useState("");
  const list = Array.isArray(flavors) ? flavors : [];
  const q = query.trim().toLowerCase();
  const filtered = !q
    ? list
    : list.filter((flavor) =>
        flavorLabelOf(flavor).toLowerCase().includes(q)
      );

  if (!list.length) {
    return <p className="nyOfferEmpty">{emptyLabel}</p>;
  }

  return (
    <div className="nyFlavorBlock">
      {filterable && list.length > 8 ? (
        <input
          className="nyFlavorSearch"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("Поиск вкуса", "Szukaj smaku")}
        />
      ) : null}
      <div className="nyFlavorList">
        {filtered.length ? (
          filtered.map((flavor) => {
            const key = String(flavor?.flavorKey || "");
            const active = key === selectedKey;
            return (
              <button
                key={key}
                type="button"
                className={`nyFlavorRow${active ? " is-active" : ""}`}
                onClick={() => {
                  haptic.light();
                  onSelect(key);
                }}
              >
                <span
                  className="nyFlavorSwatch"
                  style={{ background: flavorGradient(flavor) }}
                  aria-hidden="true"
                />
                <span className="nyFlavorName">{flavorLabelOf(flavor)}</span>
                <span className="nyFlavorMark">
                  {active ? t("выбран", "wybrano") : t("выбрать", "wybierz")}
                </span>
              </button>
            );
          })
        ) : (
          <p className="nyOfferEmpty">
            {t("Ничего не найдено", "Nic nie znaleziono")}
          </p>
        )}
      </div>
    </div>
  );
}

export default function NyOfferPage() {
  const { offerKey: routeKey } = useParams();
  const navigate = useNavigate();
  const isPod = routeKey !== "one-plus-one";
  const liquidTrackRef = useRef(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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

  useEffect(() => {
    if (!liquidKey || !liquidTrackRef.current) return;
    const nodes = liquidTrackRef.current.querySelectorAll("[data-liquid-key]");
    const active = Array.from(nodes).find(
      (node) => node.getAttribute("data-liquid-key") === liquidKey
    );
    active?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [liquidKey]);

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

  const selectedPodFlavor = (podProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === podFlavorKey
  );
  const selectedLiquidFlavor = (liquidProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === liquidFlavorKey
  );
  const selectedModelFlavor = (modelProduct?.flavors || []).find(
    (flavor) => flavor?.flavorKey === modelFlavorKey
  );

  return (
    <AppPageChrome className="nyOfferChrome" footer={false}>
      <div className="nyOfferPage">
        <button
          type="button"
          className="sheetBackButton"
          onClick={() => {
            haptic.light();
            navigate("/");
          }}
        >
          {t("Вернуться назад", "Wróć")}
        </button>

        <div className="nyOfferHeroWrap">
          <img className="nyOfferHero" src={isPod ? cardPod : card111} alt="" />
        </div>

        <div className="nyOfferIntro">
          <h1 className="nyOfferTitle">
            {isPod
              ? t("POD + любая жидкость", "POD + dowolny liquid")
              : "1+1=3"}
          </h1>
          <p className="nyOfferRules">
            {isPod
              ? t(
                  "Выбери под и любую жидкость — комплект по фиксированной цене. Кэшбэк и промокоды на этот заказ недоступны.",
                  "Wybierz poda i dowolny liquid — zestaw w stałej cenie. Cashback i kody promocyjne są niedostępne."
                )
              : t(
                  "Комбинируй модели из списка. На каждые 3 штуки самая дешёвая — в подарок. Кэшбэк и промокоды недоступны.",
                  "Łącz modele z listy. Na każde 3 sztuki najtańsza jest gratis. Cashback i kody promocyjne niedostępne."
                )}
          </p>
        </div>

        {loading ? (
          <div className="nyOfferLoading">
            {t("Загружаем каталог…", "Ładujemy katalog…")}
          </div>
        ) : isPod ? (
          <>
            <section className="nyOfferSection">
              <div className="nyOfferSectionHead">
                <span className="nyStep">1</span>
                <h2 className="nyOfferSectionTitle">
                  {t("Выбери POD", "Wybierz POD")}
                </h2>
              </div>
              {availablePods.length ? (
                <div className="nyPodGrid">
                  {availablePods.map((row) => {
                    const product = byKey.get(row.productKey);
                    const photo = product ? getProductHeroUrl(product) : "";
                    const active = podKey === row.productKey;
                    return (
                      <button
                        key={row.productKey}
                        type="button"
                        className={`nyPodCard${active ? " is-active" : ""}`}
                        onClick={() => {
                          haptic.light();
                          setPodKey(row.productKey);
                        }}
                      >
                        <span className="nyPodCardMedia">
                          {photo ? (
                            <img src={photo} alt="" loading="lazy" />
                          ) : (
                            <span className="nyPodCardFallback">
                              {row.title}
                            </span>
                          )}
                        </span>
                        <span className="nyPodCardMeta">
                          <span className="nyPodCardName">{row.title}</span>
                          <span className="nyPodCardPrice">
                            {row.priceZl}
                            <img src={zlotyIcon} alt="" />
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="nyOfferEmpty">
                  {t(
                    "Поды для акции сейчас недоступны",
                    "Pody w promocji są teraz niedostępne"
                  )}
                </p>
              )}
            </section>

            <section className="nyOfferSection">
              <div className="nyOfferSectionHead">
                <span className="nyStep">2</span>
                <h2 className="nyOfferSectionTitle">
                  {t("Цвет пода", "Kolor poda")}
                </h2>
              </div>
              <div className="nyColorRow">
                {(podProduct?.flavors || []).map((flavor) => {
                  const key = String(flavor?.flavorKey || "");
                  const active = key === podFlavorKey;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`nyColorChip${active ? " is-active" : ""}`}
                      onClick={() => {
                        haptic.light();
                        setPodFlavorKey(key);
                      }}
                    >
                      <span
                        className="nyColorDot"
                        style={{ background: flavorGradient(flavor) }}
                        aria-hidden="true"
                      />
                      <span>{flavorLabelOf(flavor)}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="nyOfferSection">
              <div className="nyOfferSectionHead">
                <span className="nyStep">3</span>
                <h2 className="nyOfferSectionTitle">
                  {t("Жидкость", "Liquid")}
                </h2>
              </div>
              <div className="nyLiquidTrack" ref={liquidTrackRef}>
                {liquids.map((product) => {
                  const key = String(product.productKey || "");
                  const active = key === liquidKey;
                  const photo = getProductHeroUrl(product);
                  return (
                    <button
                      key={key}
                      type="button"
                      data-liquid-key={key}
                      className={`nyLiquidCard${active ? " is-active" : ""}`}
                      onClick={() => {
                        haptic.light();
                        setLiquidKey(key);
                      }}
                    >
                      <span className="nyLiquidCardMedia">
                        {photo ? (
                          <img src={photo} alt="" loading="lazy" />
                        ) : null}
                      </span>
                      <span className="nyLiquidCardName">
                        {product.title1}
                        {product.title2 ? (
                          <>
                            <br />
                            {product.title2}
                          </>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="nyOfferSection">
              <div className="nyOfferSectionHead">
                <span className="nyStep">4</span>
                <h2 className="nyOfferSectionTitle">
                  {t("Вкус жидкости", "Smak liquidu")}
                </h2>
              </div>
              <FlavorPickList
                flavors={liquidProduct?.flavors}
                selectedKey={liquidFlavorKey}
                onSelect={setLiquidFlavorKey}
                filterable
                emptyLabel={t(
                  "Сначала выбери жидкость",
                  "Najpierw wybierz liquid"
                )}
              />
            </section>

            <div className="nyOfferDock">
              {selectedBundle ? (
                <div className="nyOfferSummary">
                  <div className="nyOfferSummaryMedia">
                    {podProduct ? (
                      <img src={getProductHeroUrl(podProduct)} alt="" />
                    ) : null}
                    {liquidProduct ? (
                      <img src={getProductHeroUrl(liquidProduct)} alt="" />
                    ) : null}
                  </div>
                  <div className="nyOfferSummaryCopy">
                    <strong>
                      {selectedBundle.title}
                      {selectedPodFlavor
                        ? ` · ${flavorLabelOf(selectedPodFlavor)}`
                        : ""}
                    </strong>
                    <span>
                      {productTitle(liquidProduct) || t("жидкость", "liquid")}
                      {selectedLiquidFlavor
                        ? ` · ${flavorLabelOf(selectedLiquidFlavor)}`
                        : ""}
                    </span>
                  </div>
                  <b>
                    {selectedBundle.priceZl}
                    <img src={zlotyIcon} alt="" />
                  </b>
                </div>
              ) : null}

              <button
                type="button"
                className="nyOfferAdd"
                disabled={saving || !canAddPod}
                onClick={addPodBundle}
              >
                {saving
                  ? t("Добавляем…", "Dodajemy…")
                  : t("Добавить комплект", "Dodaj zestaw")}
              </button>
            </div>
          </>
        ) : (
          <>
            <section className="nyOfferSection">
              <div className="nyOfferSectionHead">
                <span className="nyStep">1</span>
                <h2 className="nyOfferSectionTitle">
                  {t("Модель", "Model")}
                </h2>
              </div>
              {models.length ? (
                <div className="nyModelTrack">
                  {models.map((product) => {
                    const key = String(product.productKey || "");
                    const active = key === modelKey;
                    const photo = getProductHeroUrl(product);
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`nyModelCard${active ? " is-active" : ""}`}
                        onClick={() => {
                          haptic.light();
                          setModelKey(key);
                        }}
                      >
                        <span className="nyModelCardMedia">
                          {photo ? (
                            <img src={photo} alt="" loading="lazy" />
                          ) : null}
                        </span>
                        <span className="nyModelCardMeta">
                          <span className="nyModelCardName">
                            {productTitle(product)}
                          </span>
                          <span className="nyModelCardPrice">
                            {Number(product.price || 0)}
                            <img src={zlotyIcon} alt="" />
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="nyOfferEmpty">
                  {t(
                    "Модели для акции сейчас недоступны",
                    "Modele w promocji są teraz niedostępne"
                  )}
                </p>
              )}
            </section>

            <section className="nyOfferSection">
              <div className="nyOfferSectionHead">
                <span className="nyStep">2</span>
                <h2 className="nyOfferSectionTitle">{t("Вкус", "Smak")}</h2>
              </div>
              <FlavorPickList
                flavors={modelProduct?.flavors}
                selectedKey={modelFlavorKey}
                onSelect={setModelFlavorKey}
                filterable
                emptyLabel={t(
                  "Сначала выбери модель",
                  "Najpierw wybierz model"
                )}
              />
            </section>

            <section className="nyOfferSection">
              <div className="nyOfferSectionHead">
                <span className="nyStep">3</span>
                <h2 className="nyOfferSectionTitle">
                  {t("Количество", "Ilość")}
                </h2>
              </div>
              <div className="nyOfferQty">
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    setModelQty((qty) => Math.max(1, qty - 1));
                  }}
                >
                  −
                </button>
                <span>{modelQty}</span>
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    setModelQty((qty) => Math.min(20, qty + 1));
                  }}
                >
                  +
                </button>
              </div>
              <p className="nyGiftHint">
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
            </section>

            <div className="nyOfferDock">
              <div className="nyOfferSummary">
                <div className="nyOfferSummaryMedia">
                  {modelProduct ? (
                    <img src={getProductHeroUrl(modelProduct)} alt="" />
                  ) : null}
                </div>
                <div className="nyOfferSummaryCopy">
                  <strong>{productTitle(modelProduct)}</strong>
                  <span>
                    {selectedModelFlavor
                      ? flavorLabelOf(selectedModelFlavor)
                      : t("вкус", "smak")}
                    {` · ×${modelQty}`}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="nyOfferAdd"
                disabled={saving || !canAdd111}
                onClick={addOnePlus}
              >
                {saving
                  ? t("Добавляем…", "Dodajemy…")
                  : t("Добавить в корзину", "Dodaj do koszyka")}
              </button>
            </div>
          </>
        )}
      </div>
    </AppPageChrome>
  );
}
