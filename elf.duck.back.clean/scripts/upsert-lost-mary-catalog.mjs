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

const CARD_VERSION = String(process.env.PRODUCT_IMAGE_CACHE_VERSION || "19");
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
    return {
      flavorKey: fk,
      label: text,
      isActive: true,
      gradient:
        Array.isArray(prev?.gradient) && prev.gradient.length === 2
          ? prev.gradient
          : gradientForFlavorLabel(text),
      tasteTag: prev?.tasteTag || "",
      coolingTag: prev?.coolingTag || (/ice/i.test(text) ? "ice" : ""),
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
      classCardDuck: "productCardImageLeft",
      classActions: "productActionsRight",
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
