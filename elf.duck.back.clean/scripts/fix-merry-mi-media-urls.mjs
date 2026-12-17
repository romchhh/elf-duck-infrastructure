/**
 * Merry Mi / Blade / Puffy: локальні фони + duck PNG на CDN шопа (без Pinata).
 *
 *   cd elf.duck.back.clean
 *   node scripts/fix-merry-mi-media-urls.mjs --dry-run
 *   node scripts/fix-merry-mi-media-urls.mjs
 */
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import { describeMongoUri } from "../lib/mongoTarget.js";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.join(scriptDir, "..", "..", ".env") });

const dryRun = process.argv.includes("--dry-run");
const VERSION = String(process.env.PRODUCT_IMAGE_CACHE_VERSION || "33");
const APP_URL = String(
  process.env.APP_URL ||
    process.env.WEBAPP_URL ||
    "https://elfduck.telebots.site"
).replace(/\/$/, "");

const MEDIA = {
  "merry-mi": {
    bg: "merry-mi-card-bg.png",
    duck: "merry-mi-card.png",
    order: "merry-mi-order.png",
    classCardDuck: "productCardImageRight",
  },
  "merry-mi-blade-30k": {
    bg: "merry-mi-blade-30k-card-bg.png",
    duck: "merry-mi-blade-30k-card.png",
    order: "merry-mi-blade-30k-order.png",
    classCardDuck: "productCardImageRight",
  },
  "puffy-special": {
    bg: "merry-mi-card-bg.png",
    duck: "puffy-special-card.png",
    order: "puffy-special-order.png",
    classCardDuck: "productCardImageRight",
  },
};

function shopUrl(file) {
  return `${APP_URL}/products/${file}?v=${VERSION}`;
}

async function bustApiCatalogCache() {
  const apiUrl = String(
    process.env.CATALOG_SYNC_API_URL || process.env.API_URL || ""
  ).replace(/\/+$/, "");
  const token = String(process.env.ADMIN_API_TOKEN || "").trim();
  if (!apiUrl || !token) {
    console.log("ℹ️ skip API cache bust (set API_URL + ADMIN_API_TOKEN)");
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
      const body = await res.json().catch(() => ({}));
      if (!res.ok) console.warn("⚠️ cache invalidate", prefix, res.status, body);
      else console.log("✅ cache invalidated", prefix);
    } catch (e) {
      console.warn("⚠️ cache invalidate failed", prefix, e?.message || e);
    }
  }
}

async function main() {
  const uri = String(process.env.MONGODB_URI || "").trim();
  if (!uri) {
    console.error("MONGODB_URI is required");
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log("Mongo:", describeMongoUri(uri));

  try {
    for (const [productKey, spec] of Object.entries(MEDIA)) {
      const doc = await Product.findOne({ productKey }).lean();
      if (!doc) {
        console.log("skip missing", productKey);
        continue;
      }

      const patch = {
        cardBgUrl: shopUrl(spec.bg),
        cardDuckUrl: shopUrl(spec.duck),
        orderImgUrl: shopUrl(spec.order),
        cardImageUrl: "",
        classCardBg: "",
        classCardDuck: spec.classCardDuck,
        classActions: "productActionsRight",
      };

      console.log(`${dryRun ? "[dry-run] " : ""}update ${productKey}`, {
        wasBg: doc.cardBgUrl || "",
        wasDuck: doc.cardDuckUrl || "",
        ...patch,
      });

      if (!dryRun) {
        await Product.updateOne({ productKey }, { $set: patch });
      }
    }

    if (!dryRun) {
      await bustApiCatalogCache();
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
