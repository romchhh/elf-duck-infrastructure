import { useCallback, useEffect, useState } from 'react';
import { useCrmSession } from '@/lib/crmMiniApp';

const STORAGE_KEY = 'elfduck.crm.locationId';

function readStoredLocation() {
  try {
    return String(sessionStorage.getItem(STORAGE_KEY) || 'all').trim() || 'all';
  } catch {
    return 'all';
  }
}

function writeStoredLocation(value) {
  try {
    sessionStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* ignore */
  }
}

export function useCrmLocation() {
  const { data: session } = useCrmSession();
  const [locationId, setLocationIdState] = useState(readStoredLocation);

  const setLocationId = useCallback((next) => {
    const value = String(next || 'all').trim() || 'all';
    setLocationIdState(value);
    writeStoredLocation(value);
  }, []);

  useEffect(() => {
    const ids = Array.isArray(session?.locationIds) ? session.locationIds : [];
    if (session?.pointScoped && ids.length === 1 && locationId === 'all') {
      setLocationId(ids[0]);
    }
  }, [session?.pointScoped, session?.locationIds, locationId, setLocationId]);

  const syncLocationOptions = useCallback(
    (options) => {
      const rows = Array.isArray(options) ? options : [];
      if (!rows.length) return;
      if (!rows.some((option) => option.id === locationId)) {
        setLocationId(rows[0].id);
      }
    },
    [locationId, setLocationId]
  );

  return { locationId, setLocationId, syncLocationOptions };
}
