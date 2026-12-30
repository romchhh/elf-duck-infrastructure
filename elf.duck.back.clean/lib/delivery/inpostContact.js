export function resolveInpostFullName(raw = {}) {
  const fullName = String(raw?.fullName || "").trim();
  if (fullName) return fullName;
  return [raw?.firstName, raw?.lastName]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(" ");
}

export function normalizeInpostContact(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const firstName = String(src.firstName || "").trim() || null;
  const lastName = String(src.lastName || "").trim() || null;
  const fullName = resolveInpostFullName({ ...src, firstName, lastName }) || null;
  const parts = String(fullName || "")
    .split(/\s+/)
    .filter(Boolean);

  return {
    fullName,
    firstName: firstName || parts[0] || null,
    lastName: lastName || parts.slice(1).join(" ") || null,
    phone: String(src.phone || "").trim() || null,
    email: String(src.email || "").trim() || null,
    city: String(src.city || "").trim() || null,
    postalCode: String(src.postalCode || "").trim() || null,
    street: String(src.street || "").trim() || null,
    houseNumber: String(src.houseNumber || "").trim() || null,
    apartment: String(src.apartment || "").trim() || null,
    lockerAddress: String(src.lockerAddress || "").trim() || null,
    country: String(src.country || "").trim().toUpperCase() || null,
  };
}
