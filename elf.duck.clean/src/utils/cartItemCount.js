/** Sum line quantities in cart items (multi-flavor groups included). */
export function sumCartItemQty(items) {
  if (!Array.isArray(items) || !items.length) return 0;
  return items.reduce((sum, item) => {
    const flavors = Array.isArray(item?.flavors) ? item.flavors : null;
    if (flavors?.length) {
      return (
        sum +
        flavors.reduce(
          (s, f) =>
            s + Math.max(0, Number(f?.qty ?? f?.quantity ?? 0) || 0),
          0
        )
      );
    }
    return sum + Math.max(0, Number(item?.qty ?? item?.quantity ?? 0) || 0);
  }, 0);
}