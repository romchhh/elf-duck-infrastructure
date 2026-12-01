/**
 * AI-розмітка смаків: tasteTag (sweet|sour) + coolingTag (ice|no_ice).
 *
 * Пропускає pods/cartridges (там «смаки» = кольори/картриджі).
 *
 * Usage:
 *   node scripts/tag-flavors-ai.mjs            # dry-run
 *   node scripts/tag-flavors-ai.mjs --apply    # записати в Mongo
 *   node scripts/tag-flavors-ai.mjs --apply --overwrite
 */
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import Product from "../models/Product.js";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendRoot, ".env") });
if (!process.env.MONGODB_URI) {
  dotenv.config({ path: path.join(backendRoot, "..", ".env") });
}

const APPLY = process.argv.includes("--apply");
const OVERWRITE = process.argv.includes("--overwrite");

const SKIP_CATEGORY = new Set(["pods", "cartridges"]);

function normalize(label) {
  return String(label || "")
    .toLowerCase()
    .replace(/[ʼ'`´’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Не смак — колір девайса / технічний рядок */
function isNonFlavorLabel(raw) {
  const s = normalize(raw);
  if (!s) return true;
  if (/^cartridge\b/.test(s)) return true;
  if (/\b\d+(\.\d+)?\s*ml\b/.test(s) && /\b0\.\d+\b/.test(s)) return true;

  const colorOnly = [
    /^black$/,
    /^brown$/,
    /^purple$/,
    /^grey silk$/,
    /^gray silk$/,
    /^silk (brown|gray|grey|green)$/,
    /^titanium (black|silver)$/,
    /^carbon (black|fiber gray|stripe)$/,
    /^metal (blue|silver)$/,
    /^flowing (blue|green|pink)$/,
    /^plume (blue|pink|white)$/,
    /^coral red$/,
    /^cosmic black$/,
    /^jade green$/,
    /^lavender purple$/,
    /^light brown shadow$/,
    /^pastel crystal$/,
    /^pearl white$/,
    /^opal (pink|white)$/,
    /^rose red$/,
    /^sky blue$/,
    /^slate black$/,
    /^violet silk$/,
    /^aurora blue$/,
    /^abyssal blue$/,
    /^dreamy pink$/,
    /^green ripple$/,
    /^pink ripple$/,
    /^blue ripple$/,
    /^blue silk$/,
    /^scorching cloud$/,
    /^lavafire$/,
    /^pb cloud$/,
    /^carbon black$/,
  ];
  return colorOnly.some((re) => re.test(s));
}

/** JS \b не працює з кирилицею — межа слова для латиниці+кирилиці */
const WB = "(?:^|[^a-z0-9а-яіїєґ'])";
const WE = "(?:$|[^a-z0-9а-яіїєґ'])";

function detectIce(s) {
  // «ice cream» — десерт, не холодок
  const withoutIceCream = s
    .replace(/\bice[\s-]?cream\b/g, " ")
    .replace(/\bice[\s-]?latte\b/g, " ");

  if (
    /\b(ice|icy|iced|frozen|frost|menthol|mint|spearmint|mojito)\b/.test(
      withoutIceCream
    )
  ) {
    return true;
  }
  if (
    new RegExp(
      `${WB}(ментол|м'ята|мята|мʼята|м’ята|холодок|холодн)${WE}`
    ).test(withoutIceCream)
  ) {
    return true;
  }
  if (/\bcool\s+(mint|menthol)\b/.test(withoutIceCream)) return true;
  return false;
}

function detectSour(s) {
  if (/\bsour\b/.test(s) || new RegExp(`${WB}кисл`).test(s)) return true;
  if (
    /\b(lemonade|lemon|lime|grapefruit|citrus|sherbet|rhubarb|pomelo)\b/.test(s)
  ) {
    return true;
  }
  if (
    new RegExp(`${WB}(лимон|лайм|грейпфрут|цитрус)${WE}`).test(s)
  ) {
    return true;
  }
  if (/\bgreen apple\b|\bsour apple\b|\btriple sour apple\b/.test(s)) {
    return true;
  }
  // blue razz / blue raspberry — sour candy профіль
  if (
    /\bblue\s*razz?\b|\bblue raspberry\b/.test(s) ||
    /блакитна малина/.test(s)
  ) {
    return true;
  }
  // cranberry / currant / blackcurrant / порічка / смородина — кислуваті
  if (/\b(cranberry|blackcurrant|currant)\b/.test(s)) return true;
  if (new RegExp(`${WB}(порічка|смородина)${WE}`).test(s)) return true;
  // energy drink / energy ice — кисло-солодкий енергетик → sour
  if (/\benergy\b|\belf bull\b|\bjager\b/.test(s)) return true;
  if (/^ківі$|^kiwi$|^лимон$|^грейпфрут$/.test(s)) return true;
  if (/\bcitrus\b|\bfizz\b/.test(s) && !/\bcandy\b|\bgummy\b|\bbubble/.test(s)) {
    return true;
  }
  return false;
}

function detectSweetOverride(s) {
  // явні солодкі маркери сильніші за «lemon» у комбо на кшталт cherry vanilla cream
  if (/\b(candy|gummy|bubblegum|bubble gum|cream|milk|cola|tobacco|coffee)\b/.test(s)) {
    // але sour candy лишається sour
    if (/\bsour\b/.test(s)) return false;
    // lemonade сильніше за candy? lemonade вже sour — не override
    if (/\blemonade\b|\blemon\b|\blime\b|\bsour\b/.test(s)) return false;
    return true;
  }
  if (/\b(ice cream|vanilla|pistachio|caramel|skittles|gummies)\b/.test(s)) {
    if (/\bsour\b/.test(s)) return false;
    return true;
  }
  return false;
}

/**
 * @returns {{ tasteTag: ""|"sweet"|"sour", coolingTag: ""|"ice"|"no_ice", skip: boolean, reason: string }}
 */
function classifyFlavorLabel(label) {
  if (isNonFlavorLabel(label)) {
    return {
      tasteTag: "",
      coolingTag: "",
      skip: true,
      reason: "non-flavor",
    };
  }

  const s = normalize(label);
  const ice = detectIce(s);
  let sour = detectSour(s);
  if (detectSweetOverride(s)) sour = false;

  // Чистий ментол/мʼята без фрукта — без taste, лише ice
  const mintOnly =
    /^(cool\s+)?(menthol|mint|spearmint|alpine mint|miami mint|mountain mint|ocean mint|sky mint|ice mint|mint ice|very menthol|м'ята|мята|мʼята)$/.test(
      s
    ) || /^double mint$/.test(s);

  if (mintOnly) {
    return {
      tasteTag: "",
      coolingTag: "ice",
      skip: false,
      reason: "mint-only",
    };
  }

  return {
    tasteTag: sour ? "sour" : "sweet",
    coolingTag: ice ? "ice" : "no_ice",
    skip: false,
    reason: sour ? (ice ? "sour+ice" : "sour") : ice ? "sweet+ice" : "sweet",
  };
}

if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI missing");
  process.exit(1);
}

await mongoose.connect(process.env.MONGODB_URI);

const products = await Product.find({}).exec();
const stats = {
  products: 0,
  flavorsSeen: 0,
  skippedCategory: 0,
  skippedNonFlavor: 0,
  alreadyTagged: 0,
  wouldUpdate: 0,
  updated: 0,
  byTaste: { sweet: 0, sour: 0, empty: 0 },
  byCooling: { ice: 0, no_ice: 0, empty: 0 },
};
const samples = { sour: [], ice: [], skipped: [], mintOnly: [] };

for (const product of products) {
  const cat = String(product.categoryKey || "").trim().toLowerCase();
  if (SKIP_CATEGORY.has(cat)) {
    stats.skippedCategory += (product.flavors || []).length;
    continue;
  }
  stats.products += 1;
  let dirty = false;

  for (const flavor of product.flavors || []) {
    stats.flavorsSeen += 1;
    const label = String(flavor.label || flavor.flavorKey || "");
    const classified = classifyFlavorLabel(label);

    if (classified.skip) {
      stats.skippedNonFlavor += 1;
      if (samples.skipped.length < 12) samples.skipped.push(label);
      continue;
    }

    const hasTaste = Boolean(String(flavor.tasteTag || "").trim());
    const hasCooling = Boolean(String(flavor.coolingTag || "").trim());
    if ((hasTaste || hasCooling) && !OVERWRITE) {
      stats.alreadyTagged += 1;
      continue;
    }

    stats.wouldUpdate += 1;
    stats.byTaste[classified.tasteTag || "empty"] =
      (stats.byTaste[classified.tasteTag || "empty"] || 0) + 1;
    stats.byCooling[classified.coolingTag || "empty"] =
      (stats.byCooling[classified.coolingTag || "empty"] || 0) + 1;

    if (classified.tasteTag === "sour" && samples.sour.length < 25) {
      samples.sour.push(label);
    }
    if (classified.coolingTag === "ice" && samples.ice.length < 25) {
      samples.ice.push(label);
    }
    if (classified.reason === "mint-only" && samples.mintOnly.length < 12) {
      samples.mintOnly.push(label);
    }

    if (APPLY) {
      flavor.tasteTag = classified.tasteTag;
      flavor.coolingTag = classified.coolingTag;
      dirty = true;
      stats.updated += 1;
    }
  }

  if (APPLY && dirty) {
    product.markModified("flavors");
    await product.save();
  }
}

console.log(
  JSON.stringify(
    {
      mode: APPLY ? (OVERWRITE ? "apply+overwrite" : "apply") : "dry-run",
      stats,
      samples,
    },
    null,
    2
  )
);

await mongoose.disconnect();
