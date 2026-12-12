/**
 * Upsert LIQUID LOST MARY (колишній YAMI 7% у таблицях) у Mongo.
 *
 *   cd elf.duck.back.clean
 *   node scripts/upsert-lost-mary-catalog.mjs --dry-run
 *   node scripts/upsert-lost-mary-catalog.mjs
 */
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import { describeMongoUri } from "../lib/mongoTarget.js";
import {
  accentColorFromGradient,
  gradientForFlavorLabel,
} from "../lib/flavorGradients.js";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.join(scriptDir, "..", "..", ".env") });

const dryRun = process.argv.includes("--dry-run");
const dbArg = process.argv.find((a) => a.startsWith("--db="));

function dbNameFromUri(uri) {
  try {
    const p = new URL(String(uri || "").replace(/^mongodb(\+srv)?:/, "https:"))
      .pathname.replace(/^\//, "")
      .split("/")[0];
    return p || "";
  } catch {
    return "";
  }
}

const CARD_VERSION = String(process.env.PRODUCT_IMAGE_CACHE_VERSION || "22");
const APP_URL = String(
  process.env.APP_URL ||
    process.env.WEBAPP_URL ||
    "https://elfduck.telebots.site"
).replace(/\/$/, "");

function cardUrl(filename) {
  return `${APP_URL}/products/${filename}?v=${CARD_VERSION}`;
}

function slugFlavor(label) {
  return String(label || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const LOST_MARY_FLAVORS = [
  "Apple Kiwi",
  "Apple Lemonade",
  "Apple Peach",
  "Blackberry Raspberry Lemon",
  "Blue Razz Lemonade",
  "Blueberry",
  "Blueberry Lime Grapefruit",
  "Blueberry Sour Raspberry",
  "Cherry",
  "Cherry blackcurrant",
  "Cola",
  "Cranberry Lemonade",
  "Elfbull Ice",
  "Grape",
  "Iced Red Currant",
  "Kiwi Passion Fruit Guava",
  "Lemon Lime",
  "Lemon Orange",
  "Mint",
  "Mixed Berry",
  "Pineapple Cranberry",
  "Pink Grapefruit",
  "Sour Apple",
  "Sour Berry Lemon",
  "Sour Pineapple",
  "Sour Wild Berry",
  "Strawberry Cherry Lemon",
  "Strawberry Ice",
  "Strawberry Kiwi",
  "Strawberry Raspberry Cherry Ice",
  "Strawberry Sour Raspberry",
  "Watermelon",
];

function normalizeFlavorText(label) {
  return String(label || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function detectIceTag(s) {
  const withoutIceCream = s
    .replace(/\bice[\s-]?cream\b/g, " ")
    .replace(/\bice[\s-]?latte\b/g, " ");
  if (/\b(ice|icy|iced|frozen|frost|menthol|mint|spearmint|mojito)\b/.test(withoutIceCream)) {
    return true;
  }
  if (/\bcool\s+(mint|menthol)\b/.test(withoutIceCream)) return true;
  return false;
}

function detectSourTag(s) {
  if (/\bsour\b/.test(s)) return true;
  if (/\b(lemonade|lemon|lime|grapefruit|citrus|sherbet|rhubarb|pomelo)\b/.test(s)) {
    return true;
  }
  if (/\bgreen apple\b|\bsour apple\b/.test(s)) return true;
  if (/\bblue\s*razz?\b|\bblue raspberry\b/.test(s)) return true;
  if (/\b(cranberry|blackcurrant|currant)\b/.test(s)) return true;
  if (/\benergy\b|\belf bull\b|\belfbull\b|\bjager\b/.test(s)) return true;
  if (/\bcitrus\b|\bfizz\b/.test(s) && !/\bcandy\b|\bgummy\b|\bbubble/.test(s)) {
    return true;
  }
  return false;
}

function detectSweetOverrideTag(s) {
  if (/\b(candy|gummy|bubblegum|bubble gum|cream|milk|cola|tobacco|coffee)\b/.test(s)) {
    if (/\bsour\b/.test(s)) return false;
    if (/\blemonade\b|\blemon\b|\blime\b|\bsour\b/.test(s)) return false;
    return true;
  }
  return false;
}

/** sweet | sour + ice | no_ice (як tag-flavors-ai). */
function classifyLostMaryFlavor(label) {
  const s = normalizeFlavorText(label);
  const ice = detectIceTag(s);
  let sour = detectSourTag(s);
  if (detectSweetOverrideTag(s)) sour = false;

  const mintOnly =
    /^(cool\s+)?(menthol|mint|spearmint|alpine mint|miami mint|mountain mint|ocean mint|sky mint|ice mint|mint ice|very menthol)$/.test(
      s
    ) || /^double mint$/.test(s);

  if (mintOnly) {
    return { tasteTag: "", coolingTag: "ice" };
  }

  return {
    tasteTag: sour ? "sour" : "sweet",
    coolingTag: ice ? "ice" : "no_ice",
  };
}

function buildFlavors(labels, existingFlavors = []) {
  const byKey = new Map(
    (Array.isArray(existingFlavors) ? existingFlavors : []).map((f) => [
      String(f.flavorKey || "").trim(),
      f,
    ])
  );
  const byLabel = new Map(
    (Array.isArray(existingFlavors) ? existingFlavors : []).map((f) => [
      String(f.label || "")
        .trim()
        .toLowerCase(),
      f,
    ])
  );

  return labels.map((label) => {
    const text = String(label).trim();
    const fk = slugFlavor(text);
    const prev = byKey.get(fk) || byLabel.get(text.toLowerCase()) || null;
    const tags = classifyLostMaryFlavor(text);
    return {
      flavorKey: fk,
      label: text,
      isActive: true,
      gradient:
        Array.isArray(prev?.gradient) && prev.gradient.length === 2
          ? prev.gradient
          : gradientForFlavorLabel(text),
      tasteTag: tags.tasteTag,
      coolingTag: tags.coolingTag,
      stockByPickupPoint: Array.isArray(prev?.stockByPickupPoint)
        ? prev.stockByPickupPoint
        : [],
    };
  });
}

async function bustApiCatalogCache() {
  const apiUrl = String(
    process.env.CATALOG_SYNC_API_URL || process.env.API_URL || ""
  ).replace(/\/+$/, "");
  const token = String(process.env.ADMIN_API_TOKEN || "").trim();
  if (!apiUrl || !token) {
    console.log(
      "ℹ️ skip API cache bust (set API_URL + ADMIN_API_TOKEN to invalidate)"
    );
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

  const dbName = String(
    dbArg?.slice("--db=".length) ||
      process.env.CATALOG_DB ||
      dbNameFromUri(uri) ||
      "test"
  ).trim();

  console.log("Mongo:", describeMongoUri(uri), "→ dbName:", dbName);
  await mongoose.connect(uri, { dbName });

  try {
    const productKey = "lost-mary";
    const existing = await Product.findOne({ productKey }).lean();
    const flavors = buildFlavors(LOST_MARY_FLAVORS, existing?.flavors || []);
    const accent =
      String(existing?.accentColor || "").trim() ||
      accentColorFromGradient(flavors[0]?.gradient) ||
      "0, 180, 216";

    const orderUrl = cardUrl("lost-mary-order.png");
    const cardUrlPath = cardUrl("lost-mary-card.png");

    const doc = {
      productKey,
      categoryKey: "liquids",
      sortOrder: Number(existing?.sortOrder ?? 10),
      isActive: true,
      title1: "LIQUID LOST MARY",
      title2: "30 ML / 50 MG",
      titleModal: "LIQUID LOST MARY 30 ML / 50 MG",
      price: Number(existing?.price > 0 ? existing.price : 55),
      listPriceZl: Number(existing?.listPriceZl || 0),
      cardBgUrl: String(
        existing?.cardBgUrl ||
          "https://blush-impressive-moth-462.mypinata.cloud/ipfs/bafybeiavqxbdav3hk2rqcokp7iobnb462rjcyaxfg3ejrg5zindszv6ws4"
      ),
      cardDuckUrl: cardUrlPath,
      orderImgUrl: orderUrl,
      orderImageUrl: orderUrl,
      cardImageUrl: "",
      classCardDuck: "productCardImageLeft productCardImageLeft--far",
      classActions: "productActionsLeft",
      newBadge: "NEW",
      classNewBadge: "actionBadge sale",
      accentColor: accent,
      flavors,
    };

    console.log(
      `${dryRun ? "[dry-run] " : ""}${existing ? "update" : "create"} ${productKey}`,
      {
        price: doc.price,
        flavors: doc.flavors.length,
        orderImageUrl: doc.orderImageUrl,
      }
    );

    if (!dryRun) {
      await Product.updateOne({ productKey }, { $set: doc }, { upsert: true });
      await bustApiCatalogCache();
    }

    console.log(
      dryRun
        ? "Dry-run done. Re-run without --dry-run to write."
        : "Done. lost-mary saved with isActive=true."
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
