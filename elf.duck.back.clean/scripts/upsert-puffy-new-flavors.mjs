/**
 * Додає нові смаки PUFFY 5% / 7% з АССОРТИМЕНТ у Mongo (без заміни існуючих).
 *
 *   node scripts/upsert-puffy-new-flavors.mjs --dry-run
 *   node scripts/upsert-puffy-new-flavors.mjs
 *   node scripts/upsert-puffy-new-flavors.mjs --pull
 */
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import { describeMongoUri } from "../lib/mongoTarget.js";
import { gradientForFlavorLabel } from "../lib/flavorGradients.js";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.join(scriptDir, "..", "..", ".env") });

const dryRun = process.argv.includes("--dry-run");
const doPull = process.argv.includes("--pull");

const NEW_LABELS = [
  "Peach blueberry ice",
  "Grape",
  "Apple grape blueberry",
  "Turbo mint",
  "Rose milk",
  "Lemon mint",
  "Sweet orange grapefruit",
  "Sour strawberry",
  "Cola orange",
  "Blueberry pomegranate",
];

function slugFlavor(label) {
  return String(label || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleCaseLabel(label) {
  const raw = String(label || "").trim();
  if (!raw) return raw;
  // Зберігаємо стиль як у таблицях (перша літера слова велика там, де так писали адміни).
  return raw;
}

function ensureFlavor(existingFlavors, label, { prefix70 = false } = {}) {
  const text = titleCaseLabel(label);
  const baseKey = slugFlavor(text);
  const flavorKey = prefix70
    ? baseKey.startsWith("70mg-")
      ? baseKey
      : `70mg-${baseKey}`
    : baseKey;

  const list = Array.isArray(existingFlavors) ? existingFlavors : [];
  const byKey = new Map(
    list.map((f) => [String(f.flavorKey || "").trim(), f])
  );
  const byLabel = new Map(
    list.map((f) => [
      String(f.label || "")
        .trim()
        .toLowerCase(),
      f,
    ])
  );

  const prev =
    byKey.get(flavorKey) ||
    byKey.get(baseKey) ||
    byLabel.get(text.toLowerCase()) ||
    null;

  if (prev) {
    const nextKey = String(prev.flavorKey || "").trim();
    if (prefix70 && nextKey && !nextKey.startsWith("70mg-")) {
      return {
        changed: true,
        flavor: {
          ...(typeof prev.toObject === "function" ? prev.toObject() : prev),
          flavorKey,
          label: prev.label || text,
          isActive: true,
        },
      };
    }
    if (prev.isActive === false) {
      return {
        changed: true,
        flavor: {
          ...(typeof prev.toObject === "function" ? prev.toObject() : prev),
          isActive: true,
          label: prev.label || text,
        },
      };
    }
    return { changed: false, flavor: prev };
  }

  return {
    changed: true,
    flavor: {
      flavorKey,
      label: text,
      isActive: true,
      gradient: gradientForFlavorLabel(text),
      stockByPickupPoint: [],
    },
  };
}

async function upsertProductFlavors(productKey, { prefix70 = false } = {}) {
  const product = await Product.findOne({ productKey });
  if (!product) {
    throw new Error(`Product not found: ${productKey}`);
  }

  const next = Array.isArray(product.flavors) ? [...product.flavors] : [];
  let added = 0;
  let updated = 0;

  for (const label of NEW_LABELS) {
    const { changed, flavor } = ensureFlavor(next, label, { prefix70 });
    if (!changed && byHasKey(next, flavor.flavorKey)) continue;

    const idx = next.findIndex(
      (f) =>
        String(f.flavorKey || "").trim() === String(flavor.flavorKey || "").trim() ||
        String(f.label || "").trim().toLowerCase() ===
          String(flavor.label || "").trim().toLowerCase()
    );

    if (idx >= 0) {
      if (changed) {
        next[idx] = flavor;
        updated += 1;
      }
    } else {
      next.push(flavor);
      added += 1;
    }
  }

  console.log(
    `${dryRun ? "[dry-run] " : ""}${productKey}: +${added} ~${updated} (total ${next.length})`
  );

  if (!dryRun && (added || updated)) {
    product.flavors = next;
    product.markModified("flavors");
    await product.save();
  }

  return { productKey, added, updated, total: next.length };
}

function byHasKey(list, key) {
  return list.some((f) => String(f.flavorKey || "").trim() === String(key || "").trim());
}

async function bustApiCatalogCache() {
  const apiUrl = String(
    process.env.CATALOG_SYNC_API_URL || process.env.API_URL || ""
  ).replace(/\/+$/, "");
  const token = String(process.env.ADMIN_API_TOKEN || "").trim();
  if (!apiUrl || !token) {
    console.log("ℹ️ skip API cache bust");
    return;
  }
  for (const prefix of ["products:", "categories:"]) {
    try {
      const res = await fetch(`${apiUrl}/admin/cache/invalidate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": token,
        },
        body: JSON.stringify({ prefix }),
      });
      console.log("cache", prefix, res.status);
    } catch (e) {
      console.warn("cache bust failed", prefix, e?.message || e);
    }
  }
}

async function main() {
  const uri = String(process.env.MONGODB_URI || "").trim();
  if (!uri) {
    console.error("MONGODB_URI is required");
    process.exit(1);
  }

  console.log("Mongo:", describeMongoUri(uri));
  await mongoose.connect(uri);

  try {
    await upsertProductFlavors("puffy-30-ml", { prefix70: false });
    await upsertProductFlavors("puffy-30-ml-70-mg", { prefix70: true });

    if (!dryRun) {
      await bustApiCatalogCache();
    }

    if (doPull && !dryRun) {
      const { pullStockFromSheets } = await import(
        "../lib/googleSheets/stockPull.js"
      );
      const result = await pullStockFromSheets({
        pointKeys: ["praga", "r-dmie-cie", "mokot-w", "wola", "delivery", "delivery-2"],
      });
      console.log("stockPull:", JSON.stringify(result?.summary || result || {}, null, 2).slice(0, 2000));
    }

    console.log(dryRun ? "Dry-run done." : "Done.");
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
