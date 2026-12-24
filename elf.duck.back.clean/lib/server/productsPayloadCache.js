/** Last successful GET /products payload — served while Mongo rebuilds. */
const lastProductsPayload = new Map();

export function getLastProductsPayload(cacheKey) {
  return lastProductsPayload.get(cacheKey);
}

export function setLastProductsPayload(cacheKey, payload) {
  lastProductsPayload.set(cacheKey, payload);
}

export function clearProductsPayloadCache() {
  lastProductsPayload.clear();
}
