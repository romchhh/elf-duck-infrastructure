/**
 * Re-encode live catalog-media used by products/categories and point Mongo at the new files.
 *
 *   node scripts/reoptimize-live-catalog-media.mjs
 */
import path from "path";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { optimizeUploadBuffer } from "../lib/crm/cardComposite.js";

dotenv.config();
dotenv.config({ path: path.resolve("..", ".env") });

const API = String(process.env.API_URL || "https://elfduck-api.telebots.site").replace(
  /\/+$/,
  ""
);
const TOKEN = String(process.env.ADMIN_API_TOKEN || "").trim();
const DRY = process.argv.includes("--dry-run");

const PRODUCT_FIELDS = [
  ["catalogArtUrl", "card"],
  ["cardImageUrl", "card"],
  ["orderImgUrl", "order"],
  ["checkoutImgUrl", "checkout"],
  ["cardBgUrl", "layer"],
  ["cardDuckUrl", "layer"],
];
const CATEGORY_FIELDS = [
  ["cardImageUrl", "category"],
  ["cardImageUrlRu", "category"],
  ["cardImageUrlPl", "category"],
  ["cardBgUrl", "layer"],
  ["cardDuckUrl", "layer"],
];

const PURPOSE_RANK = { layer: 1, checkout: 2, order: 3, card: 4, category: 5 };

function stripQuery(url) {
  return String(url || "").trim().split("?")[0];
}

function isCatalogMediaUrl(url) {
  return /\/catalog-media\/[^/?#]+$/i.test(stripQuery(url));
}

function rewriteDedicatedPinata(url) {
  const raw = String(url || "").trim();
  if (!raw) return raw;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (
      host.endsWith(".mypinata.cloud") &&
      host !== "gateway.pinata.cloud" &&
      parsed.pathname.includes("/ipfs/")
    ) {
      return `https://gateway.pinata.cloud${parsed.pathname}${parsed.search}`;
    }
  } catch {
    /* keep */
  }
  return raw;
}

function pickPurpose(current, next) {
  if (!current) return next;
  return (PURPOSE_RANK[next] || 0) > (PURPOSE_RANK[current] || 0) ? next : current;
}

async function apiJson(pathname, { method = "GET", body } = {}) {
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-admin-token": TOKEN,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  if (!res.ok) {
    throw new Error(`${method} ${pathname} ${res.status} ${JSON.stringify(json)}`);
  }
  return json;
}

async function uploadOptimized(buffer, contentType, purpose) {
  const dataUrl = `data:${contentType};base64,${buffer.toString("base64")}`;
  const json = await apiJson("/crm/catalog/upload-media", {
    method: "POST",
    body: { dataUrl, purpose },
  });
  return String(json.url || json.photoPreviewUrl || "").trim();
}

async function main() {
  if (!TOKEN) throw new Error("ADMIN_API_TOKEN missing");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI missing");

  await mongoose.connect(process.env.MONGODB_URI);
  const products = await mongoose.connection.collection("products").find({}).toArray();
  const categories = await mongoose.connection.collection("categories").find({}).toArray();

  const jobs = new Map();
  const remember = (url, purpose) => {
    const clean = stripQuery(url);
    if (!isCatalogMediaUrl(clean)) return;
    const prev = jobs.get(clean);
    jobs.set(clean, pickPurpose(prev, purpose));
  };

  for (const product of products) {
    for (const [field, purpose] of PRODUCT_FIELDS) remember(product[field], purpose);
  }
  for (const category of categories) {
    for (const [field, purpose] of CATEGORY_FIELDS) remember(category[field], purpose);
  }

  const urlMap = new Map();
  let beforeBytes = 0;
  let afterBytes = 0;

  for (const [url, purpose] of jobs) {
    const res = await fetch(url);
    if (!res.ok) {
      console.log("skip", res.status, url);
      continue;
    }
    const source = Buffer.from(await res.arrayBuffer());
    const contentType = String(res.headers.get("content-type") || "image/webp");
    const optimized = await optimizeUploadBuffer(source, contentType, { purpose });
    beforeBytes += source.length;
    afterBytes += optimized.buffer.length;

    const savedPct = source.length
      ? (((source.length - optimized.buffer.length) / source.length) * 100).toFixed(1)
      : "0.0";
    console.log(
      `${purpose.padEnd(9)} ${(source.length / 1024).toFixed(0).padStart(5)}KB -> ${(
        optimized.buffer.length / 1024
      )
        .toFixed(0)
        .padStart(5)}KB  -${savedPct}%  ${url.split("/").pop()}`
    );

    if (DRY) continue;
    if (
      optimized.buffer.length >= source.length * 0.97 &&
      optimized.contentType === contentType &&
      !/\.png$/i.test(url)
    ) {
      urlMap.set(url, url);
      continue;
    }

    const uploaded = await uploadOptimized(
      optimized.buffer,
      optimized.contentType,
      purpose
    );
    if (!uploaded) throw new Error(`UPLOAD_FAILED ${url}`);
    urlMap.set(url, uploaded);
  }

  const remap = (value) => {
    const rewritten = rewriteDedicatedPinata(value);
    const clean = stripQuery(rewritten);
    return urlMap.get(clean) || rewritten;
  };

  let productPatches = 0;
  let categoryPatches = 0;

  for (const product of products) {
    const patch = {};
    for (const [field] of PRODUCT_FIELDS) {
      const next = remap(product[field]);
      if (String(product[field] || "") !== String(next || "")) patch[field] = next;
    }
    if (!Object.keys(patch).length) continue;
    productPatches += 1;
    if (!DRY) {
      await apiJson(`/crm/catalog/products/${product._id}`, {
        method: "PATCH",
        body: patch,
      });
    }
  }

  for (const category of categories) {
    const patch = {};
    for (const [field] of CATEGORY_FIELDS) {
      const next = remap(category[field]);
      if (String(category[field] || "") !== String(next || "")) patch[field] = next;
    }
    if (!Object.keys(patch).length) continue;
    if (category.cardImageDirect) patch.cardImageDirect = true;
    categoryPatches += 1;
    if (!DRY) {
      await apiJson(`/crm/catalog/categories/${category._id}`, {
        method: "PATCH",
        body: patch,
      });
    }
  }

  console.log(
    JSON.stringify(
      {
        dryRun: DRY,
        files: jobs.size,
        beforeKB: Math.round(beforeBytes / 1024),
        afterKB: Math.round(afterBytes / 1024),
        productPatches,
        categoryPatches,
      },
      null,
      2
    )
  );

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
