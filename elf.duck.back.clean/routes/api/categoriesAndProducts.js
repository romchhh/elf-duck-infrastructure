import { bindApiGlobals } from "./bindApiGlobals.js";
import {
  clearProductsPayloadCache,
  getLastProductsPayload,
  setLastProductsPayload,
} from "../../lib/server/productsPayloadCache.js";

export function registerRoutes(app) {
  bindApiGlobals();

// ===== Public: categories =====

app.get("/categories", async (req, res) => {
  try {
    const onlyActive = String(req.query.active || "1") === "1";
    const cacheKey = `categories:${onlyActive ? "1" : "0"}`;
    const cached = cacheGet(cacheKey);
    if (cached) return res.json(cached);

    const filter = onlyActive ? { isActive: true } : {};
    const categories = await Category.find(filter).sort({ sortOrder: 1, createdAt: -1 }).lean();
    const payload = { ok: true, categories };
    cacheSet(cacheKey, payload, 60 * 1000);
    res.json(payload);
  } catch (e) {
    console.error("GET /categories error:", e);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// ===== Admin: создать категорию =====
app.post("/admin/categories", requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.title) {
      return res.status(400).json({ ok: false, error: "title is required" });
    }

    // auto key if omitted
    const rawTitle = String(b.title || "");
    const baseKey = b.key ? String(b.key) : translitRuToLat(rawTitle);
    const finalKey = await ensureUniqueCategoryKey(baseKey);

    const created = await Category.create({
      key: finalKey,
      title: String(b.title),
      isActive: b.isActive ?? true,

      cardBgUrl: b.cardBgUrl || "",
      cardDuckUrl: b.cardDuckUrl || "",
      cardImageUrl: String(b.cardImageUrlRu || b.cardImageUrl || ""),
      cardImageUrlRu: String(b.cardImageUrlRu || b.cardImageUrl || ""),
      cardImageUrlPl: String(b.cardImageUrlPl || ""),
      cardImageDirect: !!b.cardImageDirect || Boolean(String(b.cardImageUrlRu || b.cardImageUrl || "").trim()),
      classCardDuck: b.classCardDuck || "",
      titleClass: b.titleClass || "cardTitle",
      cardShowTitle: b.cardShowTitle === undefined ? true : !!b.cardShowTitle,
      showOverlay: !!b.showOverlay,
      badgeText: b.badgeText || "",
      badgeSide: (b.badgeSide === "right" ? "right" : "left"),
      sortOrder: Number(b.sortOrder || 0),
    });

    try {
      const { refreshCardImageUrl } = await import("../../lib/crm/cardComposite.js");
      await refreshCardImageUrl(created, { kind: "category" });
    } catch (bakeErr) {
      console.warn("POST /admin/categories bake card:", bakeErr?.message || bakeErr);
    }

    return res.json({ ok: true, category: created });
  } catch (e) {
    console.error("POST /admin/categories error:", e);
    // duplicate key
    if (e?.code === 11000) {
      return res.status(409).json({ ok: false, error: "Category key already exists" });
    }
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

// ===== Admin: обновить категорию =====
app.patch("/admin/categories/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const b = req.body || {};

    const update = {};
    const allow = [
      "key",
      "title",
      "isActive",
      "cardBgUrl",
      "cardDuckUrl",
      "cardImageUrl",
      "cardImageUrlRu",
      "cardImageUrlPl",
      "cardImageDirect",
      "classCardDuck",
      "titleClass",
      "cardShowTitle",
      "showOverlay",
      "badgeText",
      "badgeSide",
      "sortOrder",
    ];

    for (const k of allow) {
      if (b[k] !== undefined) update[k] = b[k];
    }

    if (update.key !== undefined) update.key = String(update.key);
    if (update.title !== undefined) update.title = String(update.title);
    if (update.sortOrder !== undefined) update.sortOrder = Number(update.sortOrder || 0);
    if (update.showOverlay !== undefined) update.showOverlay = !!update.showOverlay;
    if (update.cardImageUrl !== undefined) {
      update.cardImageUrl = String(update.cardImageUrl || "");
    }
    if (update.cardImageUrlRu !== undefined) {
      update.cardImageUrlRu = String(update.cardImageUrlRu || "");
    }
    if (update.cardImageUrlPl !== undefined) {
      update.cardImageUrlPl = String(update.cardImageUrlPl || "");
    }
    if (update.cardImageUrlRu !== undefined || update.cardImageUrl !== undefined) {
      const ru = String(
        update.cardImageUrlRu !== undefined ? update.cardImageUrlRu : update.cardImageUrl || ""
      ).trim();
      update.cardImageUrlRu = ru;
      update.cardImageUrl = ru;
    }
    if (update.cardImageDirect !== undefined) {
      update.cardImageDirect = !!update.cardImageDirect;
    }
    if (update.cardShowTitle !== undefined) {
      update.cardShowTitle = !!update.cardShowTitle;
    }
    if (update.badgeSide !== undefined) {
      update.badgeSide = (update.badgeSide === "right" ? "right" : "left");
    }

    const cat = await Category.findByIdAndUpdate(id, update, { new: true });
    if (!cat) return res.status(404).json({ ok: false, error: "Category not found" });

    if (
      update.cardBgUrl !== undefined ||
      update.cardDuckUrl !== undefined ||
      update.cardImageUrl !== undefined ||
      update.cardImageUrlRu !== undefined ||
      update.cardImageUrlPl !== undefined ||
      update.cardImageDirect !== undefined ||
      update.classCardDuck !== undefined ||
      update.showOverlay !== undefined
    ) {
      try {
        const { refreshCardImageUrl } = await import("../../lib/crm/cardComposite.js");
        await refreshCardImageUrl(cat, { kind: "category" });
      } catch (bakeErr) {
        console.warn("PATCH /admin/categories bake card:", bakeErr?.message || bakeErr);
      }
    }

    return res.json({ ok: true, category: cat });
  } catch (e) {
    console.error("PATCH /admin/categories/:id error:", e);
    if (e?.code === 11000) {
      return res.status(409).json({ ok: false, error: "Category key already exists" });
    }
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

// ===== Admin: сброс in-memory кеша (после catalog-sync) =====
app.post("/admin/cache/invalidate", requireAdmin, (req, res) => {
  const prefix = String(req.body?.prefix || "").trim();
  if (!prefix) {
    return res.status(400).json({ ok: false, error: "prefix is required" });
  }
  cacheInvalidate(prefix);
  if (prefix.startsWith("products")) {
    clearProductsPayloadCache();
  }
  return res.json({ ok: true, prefix });
});

// ===== Public: получить товары (с фильтром по categoryKey) =====

const productsRebuildInflight = new Map();

async function buildProductsPayload(onlyActive, categoryKey) {
  const filter = onlyActive ? { isActive: true } : {};
  if (categoryKey) filter.categoryKey = categoryKey;

  const products = await Product.find(filter).sort({ sortOrder: 1, createdAt: -1 }).lean();

  const withTotals = products.map((p) => {
    const map = new Map();

    for (const fl of p.flavors || []) {
      if (fl.isActive === false) continue;

      for (const s of fl.stockByPickupPoint || []) {
        const mid = String(s.pickupPointId || "");
        if (!mid) continue;
        if (s.listedOnAssortment === false) continue;

        const qty = Number(s.totalQty || 0);
        const cur = map.get(mid) || { pickupPointId: mid, totalQty: 0, availableFlavorsCount: 0 };
        cur.totalQty += qty;
        if (qty > 0) cur.availableFlavorsCount += 1;

        map.set(mid, cur);
      }
    }

    return { ...p, totalsByPickupPoint: Array.from(map.values()) };
  });

  const payload = { ok: true, products: withTotals };
  const cacheKey = `products:${onlyActive ? "1" : "0"}:${categoryKey}`;
  cacheSet(cacheKey, payload, 5 * 60 * 1000);
  setLastProductsPayload(cacheKey, payload);
  return payload;
}

function rebuildProductsPayload(onlyActive, categoryKey) {
  const cacheKey = `products:${onlyActive ? "1" : "0"}:${categoryKey}`;
  const pending = productsRebuildInflight.get(cacheKey);
  if (pending) return pending;
  const job = buildProductsPayload(onlyActive, categoryKey).finally(() => {
    productsRebuildInflight.delete(cacheKey);
  });
  productsRebuildInflight.set(cacheKey, job);
  return job;
}

app.get("/products", async (req, res) => {
  try {
    const onlyActive = String(req.query.active || "1") === "1";
    const categoryKey = req.query.categoryKey ? String(req.query.categoryKey) : "";
    const skipCache =
      String(req.query.fresh || "") === "1" ||
      String(req.query.nocache || "") === "1";
    const cacheKey = `products:${onlyActive ? "1" : "0"}:${categoryKey}`;
    if (!skipCache) {
      const cached = cacheGet(cacheKey);
      if (cached) return res.json(cached);

      const stale = getLastProductsPayload(cacheKey);
      if (stale) {
        void rebuildProductsPayload(onlyActive, categoryKey).catch((error) => {
          console.error("GET /products background rebuild:", error);
        });
        return res.json(stale);
      }
    }

    const payload = await rebuildProductsPayload(onlyActive, categoryKey);
    res.json(payload);
  } catch (e) {
    console.error("GET /products error:", e);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

setImmediate(() => {
  rebuildProductsPayload(true, "").catch((error) => {
    console.warn("products cache warmup:", error?.message || error);
  });
});

}
