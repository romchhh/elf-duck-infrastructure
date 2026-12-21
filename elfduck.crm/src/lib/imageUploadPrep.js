const MAX_OUTPUT_BYTES = 1.2 * 1024 * 1024;
const MAX_EDGE_PX = 1200;
const SKIP_BYTES = 180 * 1024;

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('IMAGE_LOAD_FAILED'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('ENCODE_FAILED'));
        else resolve(blob);
      },
      type,
      quality
    );
  });
}

/**
 * Стискає каталожні фото перед upload: WebP, до 1200px, ціль ~1.2 МБ.
 */
export async function prepareCatalogImageFile(file) {
  if (!file || !String(file.type || '').startsWith('image/')) {
    throw new Error('INVALID_FILE');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const alreadySmall =
    file.size <= SKIP_BYTES &&
    Math.max(srcW, srcH) <= MAX_EDGE_PX &&
    /image\/webp/i.test(file.type);
  if (alreadySmall) return file;

  const scale = Math.min(1, MAX_EDGE_PX / Math.max(srcW, srcH, 1));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, width, height);

  const preferWebp = typeof canvas.toBlob === 'function';
  const type = preferWebp ? 'image/webp' : 'image/jpeg';
  const qualities = preferWebp ? [0.82, 0.74, 0.66, 0.58] : [0.84, 0.76, 0.68];

  let best = null;
  for (const q of qualities) {
    const blob = await canvasToBlob(canvas, type, q);
    if (!best || blob.size < best.size) best = blob;
    if (blob.size <= MAX_OUTPUT_BYTES) {
      best = blob;
      break;
    }
  }

  if (!best) throw new Error('FILE_TOO_LARGE');
  if (best.size > 9 * 1024 * 1024) throw new Error('FILE_TOO_LARGE');

  const ext = type === 'image/webp' ? 'webp' : 'jpg';
  const baseName = String(file.name || 'image').replace(/\.[^.]+$/, '');
  return new File([best], `${baseName}.${ext}`, { type });
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
