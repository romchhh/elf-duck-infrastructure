export const PRODUCT_LAYOUTS = [
  {
    id: 1,
    label: 'Утка справа / кнопки справа',
    value: {
      classCardDuck: 'productCardImageRight',
      classActions: 'productActionsRight',
    },
  },
  {
    id: 2,
    label: 'Утка слева / кнопки слева',
    value: {
      classCardDuck: 'productCardImageLeft',
      classActions: 'productActionsLeft',
    },
  },
];

export const CATEGORY_VARIANTS = [
  {
    id: 1,
    label: 'Вариант 1',
    value: {
      classCardDuck: 'cardImageLeft',
      titleClass: 'cardTitle',
      showOverlay: true,
    },
  },
  {
    id: 2,
    label: 'Вариант 2',
    value: {
      classCardDuck: 'cardImageRight',
      titleClass: 'cardTitle2',
      showOverlay: false,
    },
  },
  {
    id: 3,
    label: 'Вариант 3',
    value: {
      classCardDuck: 'cardImageLeft2',
      titleClass: 'cardTitle2',
      showOverlay: false,
    },
  },
  {
    id: 4,
    label: 'Вариант 4',
    value: {
      classCardDuck: 'cardImageRight2',
      titleClass: 'cardTitle',
      showOverlay: true,
    },
  },
];

export const PRODUCT_BADGE_PRESETS = [
  { label: 'Без бейджа', newBadge: '', classNewBadge: '' },
  { label: 'SALE', newBadge: 'SALE', classNewBadge: 'actionBadge sale' },
  { label: 'NEW', newBadge: 'NEW', classNewBadge: 'actionBadge new' },
];

/** Быстрые цвета для палитры в каталоге (hex) */
export const CATALOG_SWATCH_PRESETS = [
  '#2082e7',
  '#5ec4a8',
  '#ff6b4a',
  '#a855f7',
  '#f59e0b',
  '#22c55e',
  '#ec4899',
  '#1a1a2e',
  '#4a4a6a',
  '#ffffff',
];

export const defaultCategoryForm = () => ({
  title: '',
  key: '',
  badgeText: '',
  badgeSide: 'left',
  showOverlay: false,
  classCardDuck: 'cardImageLeft',
  titleClass: 'cardTitle',
  cardBgUrl: '',
  cardDuckUrl: '',
  cardImageUrl: '',
  cardImageDirect: false,
  sortOrder: 0,
  isActive: true,
});

export const CATALOG_ART_FALLBACK_BY_KEY = {
  'elf-duck-3000': '/products/elf-duck-3000-catalog.webp',
  'elf-duck-d3-25k': '/products/elf-duck-d3-25k-catalog.webp',
  'elf-duck-moon-40k': '/products/elf-duck-moon-40k-catalog.webp',
  'elf-duck-gh-33000-pro': '/products/elf-duck-gh-33000-pro-catalog.webp',
  'elf-duck-trio-40k': '/products/elf-duck-trio-40k-catalog.webp',
  'elf-duck-1500-2': '/products/elf-duck-1500-2-catalog.webp',
  'elf-duck-1500': '/products/elf-duck-1500-catalog.webp',
  'merry-mi-blade-30k': '/products/merry-mi-blade-30k-catalog.webp',
  'elf-duck-bc-45000': '/products/elf-duck-bc-45000-catalog.webp',
};

export const CATALOG_ART_DEFAULT_KEYS = new Set(Object.keys(CATALOG_ART_FALLBACK_BY_KEY));

export function defaultCatalogArtOnly(product) {
  if (product?.catalogArtOnly === true || product?.catalogArtOnly === false) {
    return product.catalogArtOnly;
  }
  return CATALOG_ART_DEFAULT_KEYS.has(String(product?.productKey || '').trim());
}

export function resolveCatalogArtPreviewUrl(product) {
  const uploaded = String(product?.catalogArtUrl || '').trim();
  if (uploaded) return uploaded;
  const key = String(product?.productKey || '').trim();
  return CATALOG_ART_FALLBACK_BY_KEY[key] || String(product?.cardImageUrl || '').trim();
}

export function resolveCatalogPricePlace(product) {
  const raw = String(product?.cardPricePlace || '').trim().toLowerCase();
  if (raw === 'top' || raw === 'bottom') return raw;
  return defaultCatalogArtOnly(product) ? 'bottom' : 'top';
}

export function resolveCatalogShowTitle(product) {
  if (product?.cardShowTitle === true || product?.cardShowTitle === false) {
    return product.cardShowTitle;
  }
  return !defaultCatalogArtOnly(product);
}

export const defaultProductForm = () => ({
  categoryKey: '',
  productKey: '',
  title1: '',
  title2: '',
  titleModal: '',
  price: 0,
  cardBgUrl: '',
  cardDuckUrl: '',
  catalogArtOnly: false,
  catalogArtUrl: '',
  cardShowTitle: true,
  cardPricePlace: '',
  orderImgUrl: '',
  classCardDuck: '',
  classActions: '',
  classNewBadge: '',
  newBadge: '',
  accentColor: '',
  sortOrder: 0,
  isActive: true,
});
