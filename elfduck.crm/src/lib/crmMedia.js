import { CRM_API_URL } from '@/lib/crmFetch';
import { resolveCrmMediaUrl } from '@/lib/catalogPresets';
import { resolveProductImage } from '@/lib/productImages';

export function resolveCrmAssetUrl(url, productKey = '') {
  const raw = resolveCrmMediaUrl(url) || resolveProductImage(productKey, '');
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('data:') || raw.startsWith('blob:')) {
    return raw;
  }
  if (raw.startsWith('/catalog-media') || raw.startsWith('/uploads')) {
    return `${CRM_API_URL}${raw}`;
  }
  return raw;
}

export function resolveTelegramPhotoUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('//')) return `https:${raw}`;
  return raw;
}
