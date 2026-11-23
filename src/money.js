// The ledger stores whole currency units. Locale decimals are accepted only
// when they are zero; ambiguous or fractional values must not inflate amounts.
export function parseWholeMoney(raw, currency = "IDR") {
  const value = raw
    .trim()
    .replace(/^(?:Rp\.?|IDR|USD|SGD|AUD|EUR|\$|€)\s*/i, "")
    .replace(/[\s\u00a0]/g, "");
  if (!value) return "";
  const [group, decimal] = currency === "IDR" ? [".", ","] : [",", "."];
  const parts = value.split(decimal);
  if (parts.length > 2 || (parts.length === 2 && !/^0{1,2}$/.test(parts[1])))
    return null;
  const pattern =
    group === "."
      ? /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/
      : /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;
  if (!pattern.test(parts[0])) return null;
  const amount = Number(parts[0].split(group).join(""));
  return Number.isSafeInteger(amount) ? String(amount) : null;
}
