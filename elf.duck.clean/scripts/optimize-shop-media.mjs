/**
 * Downscale/re-encode Mini App product and banner media.
 *   node scripts/optimize-shop-media.mjs
 */
import { readdir, stat, writeFile } from "fs/promises";
import { join, extname, dirname } from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TARGETS = [
  join(ROOT, "public/products"),
  join(ROOT, "src/assets"),
  join(ROOT, "../elfduck.crm/public/products"),
];

function presetFor(filePath) {
  const name = filePath.toLowerCase();
  if (name.includes("/products/") && name.includes("-checkout.")) {
    return { maxWidth: 960, maxHeight: 400, quality: 78 };
  }
  if (name.includes("/products/") && name.includes("-order.")) {
    return { maxWidth: 960, maxHeight: 560, quality: 78 };
  }
  if (
    name.includes("/products/") &&
    (name.includes("-card.") || name.includes("-catalog.") || name.includes("-duck."))
  ) {
    return { maxWidth: 720, maxHeight: 900, quality: 78 };
  }
  return { maxWidth: 1200, maxHeight: 1200, quality: 78 };
}

async function walk(dir, out = []) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (/\.(webp|png|jpe?g)$/i.test(entry.name) && !entry.name.endsWith(".bak")) {
      out.push(full);
    }
  }
  return out;
}

async function optimizeFile(filePath) {
  const before = (await stat(filePath)).size;
  const preset = presetFor(filePath);
  const image = sharp(filePath).rotate();
  const meta = await image.metadata();
  const width = Number(meta.width || 0);
  const height = Number(meta.height || 0);
  const needsResize = width > preset.maxWidth || height > preset.maxHeight;
  const ext = extname(filePath).toLowerCase();

  let pipeline = sharp(filePath).rotate();
  if (needsResize) {
    pipeline = pipeline.resize({
      width: preset.maxWidth,
      height: preset.maxHeight,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  const buffer =
    ext === ".png"
      ? await pipeline.png({ compressionLevel: 9, palette: false }).toBuffer()
      : ext === ".jpg" || ext === ".jpeg"
        ? await pipeline.jpeg({ quality: preset.quality, mozjpeg: true }).toBuffer()
        : await pipeline.webp({ quality: preset.quality, effort: 5 }).toBuffer();

  if (!needsResize && buffer.length >= before * 0.97) {
    return { filePath, before, after: before, skipped: true };
  }

  await writeFile(filePath, buffer);
  return {
    filePath,
    before,
    after: buffer.length,
    skipped: false,
  };
}

const files = [];
for (const dir of TARGETS) await walk(dir, files);

let saved = 0;
for (const file of files) {
  const result = await optimizeFile(file);
  saved += result.before - result.after;
  if (!result.skipped) {
    console.log(
      `${result.filePath.replace(ROOT + "/../", "")}  ${(result.before / 1024).toFixed(0)}KB -> ${(
        result.after / 1024
      ).toFixed(0)}KB`
    );
  }
}

console.log(`saved ${(saved / 1024).toFixed(0)}KB across ${files.length} files`);
