/**
 * Склеїти картки 1+1 і POD для push (не чіпає banner-*.png у мініапі).
 *
 *   node scripts/build-ny-push-banners.mjs
 */
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = path.join(ROOT, "elf.duck.clean/src/assets/ny");
const OUT = path.join(ROOT, "elf.duck.back.clean/assets/push");

const GAP = 8;
const MAX_W = 1280;
const TARGET_H = 480;

async function buildPair(lang, outName) {
  const rightName = lang === "pl" ? "card-pod-pl.webp" : "card-pod-ru.webp";
  const left = path.join(SRC, "card-111.webp");
  const right = path.join(SRC, rightName);

  let leftBuf = await sharp(left)
    .resize({ height: TARGET_H, withoutEnlargement: true })
    .png()
    .toBuffer();
  let rightBuf = await sharp(right)
    .resize({ height: TARGET_H, withoutEnlargement: true })
    .png()
    .toBuffer();

  let lm = await sharp(leftBuf).metadata();
  let rm = await sharp(rightBuf).metadata();
  let totalW = (lm.width || 0) + GAP + (rm.width || 0);
  if (totalW > MAX_W) {
    const scale = MAX_W / totalW;
    const nh = Math.max(1, Math.round(TARGET_H * scale));
    leftBuf = await sharp(left).resize({ height: nh, withoutEnlargement: true }).png().toBuffer();
    rightBuf = await sharp(right).resize({ height: nh, withoutEnlargement: true }).png().toBuffer();
    lm = await sharp(leftBuf).metadata();
    rm = await sharp(rightBuf).metadata();
    totalW = (lm.width || 0) + GAP + (rm.width || 0);
  }

  const nh = lm.height || TARGET_H;
  const outBuf = await sharp({
    create: {
      width: totalW,
      height: nh,
      channels: 3,
      background: { r: 8, g: 10, b: 18 },
    },
  })
    .composite([
      { input: leftBuf, left: 0, top: 0 },
      { input: rightBuf, left: (lm.width || 0) + GAP, top: 0 },
    ])
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  const outPath = path.join(OUT, outName);
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(outPath, outBuf);
  const st = await fs.stat(outPath);
  console.log(outName, totalW, nh, `${Math.round(st.size / 1024)}KB`);
}

await buildPair("ru", "ny-111-ru.jpg");
await buildPair("pl", "ny-111-pl.jpg");