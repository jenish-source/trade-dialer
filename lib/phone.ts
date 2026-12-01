/** Normalise a UK-first phone number to E.164 (+44...). Returns null if it can't be parsed. */
export function toE164(raw: string | null | undefined, defaultCountry = "44"): string | null {
  if (!raw) return null;
  let s = raw.replace(/[^\d+]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (s.startsWith("+")) return s.length >= 8 ? s : null;
  if (s.startsWith("0")) return `+${defaultCountry}${s.slice(1)}`;
  if (s.startsWith(defaultCountry)) return `+${s}`;
  return s.length >= 8 ? `+${defaultCountry}${s}` : null;
}

/** Show +447700900101 as 07700 900101. */
export function displayPhone(e164: string | null | undefined) {
  if (!e164) return "";
  if (e164.startsWith("+44") && e164.length === 13) {
    const n = "0" + e164.slice(3);
    return `${n.slice(0, 5)} ${n.slice(5)}`;
  }
  return e164;
}
