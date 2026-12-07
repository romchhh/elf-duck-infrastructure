import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { API_URL } from "../../api.js";
import { getGuestOrders } from "../../utils/guestLocalStore";
import { isGuestShopping } from "../../utils/shoppingSession";

/**
 * Resolve checkout order from route param + optional seedOrder in location.state,
 * then refresh from GET /orders when possible.
 */
export default function useCheckoutOrder(orderIdInput) {
  const location = useLocation();
  const orderId = String(orderIdInput || "").trim();
  const seedOrder = location.state?.seedOrder || null;

  const seededMatch = useMemo(() => {
    if (!orderId) return null;
    if (seedOrder && String(seedOrder._id || "") === orderId) return seedOrder;
    if (isGuestShopping()) {
      const guest = (getGuestOrders() || []).find(
        (o) => String(o?._id || "") === orderId
      );
      if (guest) return guest;
    }
    return null;
  }, [orderId, seedOrder]);

  const [order, setOrder] = useState(seededMatch);
  const [loading, setLoading] = useState(!seededMatch);
  const [error, setError] = useState("");

  useEffect(() => {
    if (seededMatch) {
      setOrder(seededMatch);
      setLoading(false);
    }
  }, [seededMatch]);

  useEffect(() => {
    if (!orderId) {
      setOrder(null);
      setLoading(false);
      setError("missing_order");
      return undefined;
    }

    let cancelled = false;

    (async () => {
      try {
        if (!seededMatch) setLoading(true);
        setError("");

        if (isGuestShopping()) {
          const guest = (getGuestOrders() || []).find(
            (o) => String(o?._id || "") === orderId
          );
          if (!cancelled) {
            setOrder(guest || seededMatch || null);
            if (!guest && !seededMatch) setError("not_found");
          }
          return;
        }

        const r = await fetch(`${API_URL}/orders?_ts=${Date.now()}`, {
          headers: {
            "x-telegram-init-data": window?.Telegram?.WebApp?.initData || "",
          },
        });
        const data = await r.json().catch(() => ({}));
        if (cancelled) return;

        const list = Array.isArray(data?.orders)
          ? data.orders
          : Array.isArray(data)
            ? data
            : [];
        const next =
          list.find((o) => String(o?._id || "") === orderId) ||
          seededMatch ||
          null;

        if (!r.ok || !next) {
          setOrder(seededMatch || null);
          if (!seededMatch) setError(data?.error || "not_found");
          return;
        }

        setOrder(next);
      } catch (e) {
        if (!cancelled) {
          console.error("useCheckoutOrder load failed", e);
          setOrder(seededMatch || null);
          if (!seededMatch) setError(e?.message || "load_failed");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [orderId, seededMatch]);

  return { order, setOrder, loading, error, orderId };
}
