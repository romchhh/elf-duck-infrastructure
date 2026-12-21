/**
 * Стискає зображення перед upload.
 * PNG завжди перекодовуємо; дрібні вже стиснуті JPEG/WebP лишаємо.
 */
export async function compressImageForUpload(file, options = {}) {
  const maxEdge = Number(options.maxEdge || 1280);
  const maxBytes = Number(options.maxBytes || 900 * 1024);
  const qualityStart = Number(options.quality || 0.82);

  if (!(file instanceof Blob)) {
    return file;
  }

  const bitmap = await createImageBitmap(file);
  try {
    const needsResize = Math.max(bitmap.width, bitmap.height) > maxEdge;
    const isPng = file.type === 'image/png';
    if (!needsResize && !isPng && file.size <= Math.min(maxBytes, 280 * 1024)) {
      return file;
    }

    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height, 1));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#121216';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    const mime = 'image/jpeg';
    let quality = qualityStart;
    let blob = null;

    for (let i = 0; i < 6; i += 1) {
      blob = await new Promise((resolve) => {
        canvas.toBlob(resolve, mime, quality);
      });
      if (!blob) break;
      if (blob.size <= maxBytes) break;
      quality = Math.max(0.55, quality - 0.08);
    }

    if (!blob) return file;
    if (blob.size >= file.size && !needsResize && !isPng) return file;

    const baseName = String(file.name || 'push')
      .replace(/\.[^.]+$/, '')
      .slice(0, 80);
    return new File([blob], `${baseName}.jpg`, {
      type: mime,
      lastModified: Date.now(),
    });
  } finally {
    bitmap.close?.();
  }
}
