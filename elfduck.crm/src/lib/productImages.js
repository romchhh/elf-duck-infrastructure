/** Fallback catalog cards for products that still have no CRM catalog photo. */
export const productImageByKey = {
  'elf-duck-moon-40k': '/products/elf-duck-moon-40k-catalog.webp',
  'elf-duck-bc-45000': '/products/elf-duck-bc-45000-catalog.webp',
  'elf-duck-1500-2': '/products/elf-duck-1500-2-catalog.webp',
  'elf-duck-1500': '/products/elf-duck-1500-catalog.webp',
  'elf-duck-d3-25k': '/products/elf-duck-d3-25k-catalog.webp',
  'elf-duck-gh-33000-pro': '/products/elf-duck-gh-33000-pro-catalog.webp',
  'elf-duck-trio-40k': '/products/elf-duck-trio-40k-catalog.webp',
  'merry-mi-blade-30k': '/products/merry-mi-blade-30k-catalog.webp',
};

export const BRAND_LOGO_URL = '/brand/elfduck-logo.webp';

export function resolveProductImage(productKey, imageUrl) {
  return imageUrl || productImageByKey[productKey] || '';
}
