import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import AppPageChrome from "../../components/AppPageChrome.jsx";
import { API_URL } from "../../api.js";
import { getCart, saveCart } from "../../cartApi";
import { fetchProductsCached } from "../../utils/productsApiCache";
import { haptic } from "../../utils/haptics";
import { t } from "../../utils/i18n";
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

export default function NyOfferPage() {
  const { offerKey: routeKey } = useParams();
  const navigate = useNavigate();
  const isPod = routeKey !== "one-plus-one";
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [podKey, setPodKey] = useState(NY_POD_BUNDLES[0].productKey);
  const [podFlavorKey, setPodFlavorKey] = useState("");
  const [liquidKey, setLiquidKey] = useState("");
  const [liquidFlavorKey, setLiquidFlavorKey] = useState("");
  const [modelKey, setModelKey] = useState("");
  const [modelFlavorKey, setModelFlavorKey] = useState("");
  const [modelQty, setModelQty] = useState(1);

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

  const liquids = useMemo(
    () =>
      products.filter(
        (product) =>
          String(product?.categoryKey || "").trim().toLowerCase() === "liquids"
      ),
    [products]
  );

  const models = useMemo(
    () =>
      NY_111_PRODUCT_KEYS.map((key) => byKey.get(key)).filter(Boolean),
    [byKey]
  );

  const podProduct = byKey.get(podKey) || null;
  const liquidProduct = byKey.get(liquidKey) || null;
  const modelProduct = byKey.get(modelKey) || null;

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
    const flavors = Array.isArray(liquidProduct?.flavors) ? liquidProduct.flavors : [];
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
    const flavors = Array.isArray(modelProduct?.flavors) ? modelProduct.flavors : [];
    if (!flavors.some((flavor) => flavor?.flavorKey === modelFlavorKey)) {
      setModelFlavorKey(String(flavors[0]?.flavorKey || ""));
    }
  }, [modelProduct, modelFlavorKey]);

  const addToCart = async (lines) => {
    setSaving(true);
    try {
      const cart = await getCart().catch(() => ({ items: [] }));
      const existing = Array.isArray(cart?.items) ? cart.items : [];
      const next = applyClientNyOffers([...existing, ...lines]);
      await saveCart(
        null,
        next,
        cart?.checkoutPickupPointId ?? null,
        cart?.checkoutDeliveryType ?? null,
        cart?.checkoutDeliveryMethod ?? null,
        false,
        {
          courierAddress: cart?.courierAddress || "",
          inpostData: cart?.inpostData || null,
          arrivalTime: cart?.arrivalTime || "",
          deliveryTimeWindow: cart?.deliveryTimeWindow || "",
        }
      );
      haptic.heavy();
      navigate("/cart");
    } catch (error) {
      showAlert(
        error?.message ||
          t("Не удалось добавить в корзину", "Nie udało się dodać do koszyka")
      );
    } finally {
      setSaving(false);
    }
  };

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
        t(
          "Выберите под и вкус жидкости",
          "Wybierz poda i smak liquidu"
        )
      );
      return;
    }
    const bundleGroupId = `ny-${Date.now()}`;
    addToCart([
      {
        productKey: podProduct.productKey,
        flavorKey: podFlavor.flavorKey,
        qty: 1,
        unitPrice: Number(podProduct.price || bundle.priceZl),
        baseUnitPrice: Number(podProduct.price || bundle.priceZl),
        offerKey: NY_OFFER_POD,
        bundleGroupId,
        flavorLabel: flavorLabelOf(podFlavor),
        gradient: Array.isArray(podFlavor.gradient) ? podFlavor.gradient.slice(0, 2) : [],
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
    ]);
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
    addToCart([
      {
        productKey: modelProduct.productKey,
        flavorKey: flavor.flavorKey,
        qty,
        unitPrice: Number(modelProduct.price || 0),
        baseUnitPrice: Number(modelProduct.price || 0),
        offerKey: NY_OFFER_111,
        flavorLabel: flavorLabelOf(flavor),
        gradient: Array.isArray(flavor.gradient) ? flavor.gradient.slice(0, 2) : [],
      },
    ]);
  };

  return (
    <AppPageChrome className="nyOfferChrome">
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

        <img
          className="nyOfferHero"
          src={isPod ? cardPod : card111}
          alt=""
        />

        <p className="nyOfferRules">
          {t(
            "Кэшбэк и промокоды на этот заказ не применяются. Обычные товары в каталоге остаются со своими ценами.",
            "Cashback i kody promocyjne nie działają przy tej ofercie. Zwykłe produkty w katalogu zostają w swoich cenach."
          )}
        </p>

        {loading ? (
          <p className="nyOfferRules">{t("Загружаем каталог…", "Ładujemy katalog…")}</p>
        ) : isPod ? (
          <>
            <h1 className="nyOfferTitle">
              {t("POD + любая жидкость", "POD + dowolny liquid")}
            </h1>
            <div className="nyOfferOptions">
              {NY_POD_BUNDLES.map((row) => {
                const exists = Boolean(byKey.get(row.productKey));
                return (
                  <button
                    key={row.productKey}
                    type="button"
                    className={`nyOfferOption${podKey === row.productKey ? " is-active" : ""}`}
                    disabled={!exists}
                    onClick={() => {
                      haptic.light();
                      setPodKey(row.productKey);
                    }}
                  >
                    <span>{row.title}</span>
                    <b>{row.priceZl} zł</b>
                  </button>
                );
              })}
            </div>

            <label className="nyOfferField">
              <span>{t("Цвет пода", "Kolor poda")}</span>
              <select
                value={podFlavorKey}
                onChange={(event) => setPodFlavorKey(event.target.value)}
              >
                {(podProduct?.flavors || []).map((flavor) => (
                  <option key={flavor.flavorKey} value={flavor.flavorKey}>
                    {flavorLabelOf(flavor)}
                  </option>
                ))}
              </select>
            </label>

            <label className="nyOfferField">
              <span>{t("Жидкость", "Liquid")}</span>
              <select
                value={liquidKey}
                onChange={(event) => setLiquidKey(event.target.value)}
              >
                {liquids.map((product) => (
                  <option key={product.productKey} value={product.productKey}>
                    {[product.title1, product.title2].filter(Boolean).join(" ")}
                  </option>
                ))}
              </select>
            </label>

            <label className="nyOfferField">
              <span>{t("Вкус жидкости", "Smak liquidu")}</span>
              <select
                value={liquidFlavorKey}
                onChange={(event) => setLiquidFlavorKey(event.target.value)}
              >
                {(liquidProduct?.flavors || []).map((flavor) => (
                  <option key={flavor.flavorKey} value={flavor.flavorKey}>
                    {flavorLabelOf(flavor)}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className="nyOfferAdd"
              disabled={saving || !podProduct || !liquidProduct}
              onClick={addPodBundle}
            >
              {t("Добавить комплект", "Dodaj zestaw")}
            </button>
          </>
        ) : (
          <>
            <h1 className="nyOfferTitle">1+1=3</h1>
            <p className="nyOfferRules">
              {t(
                "Модели можно комбинировать. На каждые 3 штуки самая дешёвая идёт в подарок.",
                "Modele można łączyć. Na każde 3 sztuki najtańsza jest gratis."
              )}
            </p>
            <div className="nyOfferOptions">
              {models.map((product) => (
                <button
                  key={product.productKey}
                  type="button"
                  className={`nyOfferOption${modelKey === product.productKey ? " is-active" : ""}`}
                  onClick={() => {
                    haptic.light();
                    setModelKey(product.productKey);
                  }}
                >
                  <span>
                    {[product.title1, product.title2].filter(Boolean).join(" ")}
                  </span>
                  <b>{Number(product.price || 0)} zł</b>
                </button>
              ))}
            </div>

            <label className="nyOfferField">
              <span>{t("Вкус", "Smak")}</span>
              <select
                value={modelFlavorKey}
                onChange={(event) => setModelFlavorKey(event.target.value)}
              >
                {(modelProduct?.flavors || []).map((flavor) => (
                  <option key={flavor.flavorKey} value={flavor.flavorKey}>
                    {flavorLabelOf(flavor)}
                  </option>
                ))}
              </select>
            </label>

            <div className="nyOfferQty">
              <button
                type="button"
                onClick={() => setModelQty((qty) => Math.max(1, qty - 1))}
              >
                −
              </button>
              <span>{modelQty}</span>
              <button
                type="button"
                onClick={() => setModelQty((qty) => Math.min(20, qty + 1))}
              >
                +
              </button>
            </div>

            <button
              type="button"
              className="nyOfferAdd"
              disabled={saving || !modelProduct}
              onClick={addOnePlus}
            >
              {t("Добавить в корзину", "Dodaj do koszyka")}
            </button>
          </>
        )}
      </div>
    </AppPageChrome>
  );
}
