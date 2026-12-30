import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  optimizeUploadBuffer,
  resolveMediaOptimizePreset,
} from "./cardComposite.js";

test("catalog media presets keep card/order/checkout within UI sizes", () => {
  assert.equal(resolveMediaOptimizePreset("card").maxWidth, 720);
  assert.equal(resolveMediaOptimizePreset("order").maxHeight, 560);
  assert.equal(resolveMediaOptimizePreset("checkout").maxWidth, 960);
  assert.equal(resolveMediaOptimizePreset("push").format, "jpeg");
});

test("optimizeUploadBuffer shrinks oversized card art to webp", async () => {
  const source = await sharp({
    create: {
      width: 1400,
      height: 1800,
      channels: 3,
      background: { r: 40, g: 90, b: 160 },
    },
  })
    .png()
    .toBuffer();

  const optimized = await optimizeUploadBuffer(source, "image/png", {
    purpose: "card",
  });
  const meta = await sharp(optimized.buffer).metadata();

  assert.equal(optimized.contentType, "image/webp");
  assert.ok((meta.width || 0) <= 720);
  assert.ok((meta.height || 0) <= 900);
  assert.ok(optimized.buffer.length < source.length);
});
