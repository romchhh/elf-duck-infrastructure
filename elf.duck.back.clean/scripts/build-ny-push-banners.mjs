/**
 * Два широкі банери (1+1 + POD) в одне фото для push-розсилки.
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

const GAP = 6;
const MAX_W = 1280;
const BADGE = {
  ru: "1+1 АКЦИЯ",
  pl: "1+1 AKCJA",
};

async function buildPair(lang, outName) {
  const left = path.join(SRC, `banner-111-${lang}.png`);
  const right = path.join(SRC, `banner-pod-${lang}.png`);
  const h = 400;

  const leftBuf = await sharp(left)
    .resize({ height: h, withoutEnlargement: true })
    .png()
    .toBuffer();
  const rightBuf = await sharp(right)
    .resize({ height: h, withoutEnlargement: true })
    .png()
    .toBuffer();

  const leftMeta = await sharp(leftBuf).metadata();
  const rightMeta = await sharp(rightBuf).metadata();
  const lw = leftMeta.width || 1;
  const rw = rightMeta.width || 1;
  let totalW = lw + GAP + rw;
  let scale = 1;
  if (totalW > MAX_W) {
    scale = MAX_W / totalW;
  }
  const nh = Math.max(1, Math.round(h * scale));
  const leftR = await sharp(left)
    .resize({ height: nh, withoutEnlargement: true })
    .png()
    .toBuffer();
  const rightR = await sharp(right)
    .resize({ height: nh, withoutEnlargement: true })
    .png()
    .toBuffer();
  const l2 = await sharp(leftR).metadata();
  const r2 = await sharp(rightR).metadata();
  totalW = (l2.width || 0) + GAP + (r2.width || 0);

  const badgeSvg = (text, panelW) => {
    const fontSize = Math.round(nh * 0.09);
    const padX = Math.round(fontSize * 0.55);
    const padY = Math.round(fontSize * 0.35);
    const tw = Math.round(text.length * fontSize * 0.52) + padX * 2;
    const th = fontSize + padY * 2;
    const x = Math.round(panelW * 0.04);
    const y = Math.round(nh * 0.52);
    return Buffer.from(
      `<svg width="${totalW}" height="${nh}" xmlns="http://www.w3.org/2000/svg">
        <rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="6" fill="#E31B23"/>
        <text x="${x + padX}" y="${y + padY + fontSize * 0.85}" fill="#fff" font-family="Arial,Helvetica,sans-serif" font-size="${fontSize}" font-weight="700">${text}</text>
      </svg>`
    );
  };

  const base = await sharp({
    create: {
      width: totalW,
      height: nh,
      channels: 3,
      background: { r: 8, g: 10, b: 18 },
    },
  })
    .composite([
      { input: leftR, left: 0, top: 0 },
      { input: rightR, left: (l2.width || 0) + GAP, top: 0 },
      { input: badgeSvg(BADGE[lang], l2.width || 0), left: 0, top: 0 },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();

  const outPath = path.join(OUT, outName);
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(outPath, base);
  const st = await fs.stat(outPath);
  console.log(outName, totalW, nh, `${Math.round(st.size / 1024)}KB`);
}

await buildPair("ru", "ny-111-ru.png");
await buildPair("pl", "ny-111-pl.png");