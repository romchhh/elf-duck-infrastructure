/**
 * Convert heavy bot push/review PNG banners to compact JPEG.
 *   node scripts/optimize-bot-push-media.mjs
 */
import { readdir, stat, writeFile, unlink } from "fs/promises";
import { join, dirname, basename, extname } from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIRS = [
  join(ROOT, "assets/push"),
  join(ROOT, "assets/service-review"),
];

async function convertDir(dir) {
  const files = await readdir(dir);
  for (const file of files) {
    if (extname(file).toLowerCase() !== ".png") continue;
    const input = join(dir, file);
    const output = join(dir, `${basename(file, ".png")}.jpg`);
    const before = (await stat(input)).size;
    const buffer = await sharp(input)
      .rotate()
      .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
      .flatten({ background: { r: 18, g: 18, b: 22 } })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    await writeFile(output, buffer);
    await unlink(input);
    console.log(
      `${file} -> ${basename(output)}  ${(before / 1024).toFixed(0)}KB -> ${(
        buffer.length / 1024
      ).toFixed(0)}KB`
    );
  }
}

for (const dir of DIRS) await convertDir(dir);
