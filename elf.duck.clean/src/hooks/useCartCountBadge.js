import { useCallback, useEffect, useState } from "react";
import { getCart } from "../cartApi";
import { sumCartItemQty } from "../utils/cartItemCount";

/** Live cart qty for header / side-menu notification badges. */
export function useCartCountBadge() {
  const [cartCount, setCartCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const cartData = await getCart().catch(() => null);
      const items = Array.isArray(cartData?.items) ? cartData.items : [];
      setCartCount(sumCartItemQty(items));
    } catch {
      setCartCount(0);
    }
  }, []);

  useEffect(() => {
    refresh();
    const onUpdate = () => {
      refresh();
    };
    window.addEventListener("storage", onUpdate);
    window.addEventListener("elf-cart-updated", onUpdate);
    return () => {
      window.removeEventListener("storage", onUpdate);
      window.removeEventListener("elf-cart-updated", onUpdate);
    };
  }, [refresh]);

  return cartCount;
}
