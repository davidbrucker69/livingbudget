/**
 * Parse a money amount from a bank or spreadsheet export into integer cents. Handles a
 * currency symbol or code, thousands separators of either locale (1,234.56 and 1.234,56),
 * parentheses and trailing minus for negatives, and spaces. Returns null for anything that
 * is not an amount. Never goes through a float.
 */
export function parseAmount(raw: string | number | null | undefined, decimal: "." | "," | "auto" = "auto"): bigint | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return parseAmount(raw.toFixed(2), ".");
  }
  let s = raw.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1).trim();
  }
  if (/-$/.test(s)) {
    neg = !neg;
    s = s.slice(0, -1).trim();
  }
  s = s.replace(/^(USD|US\$|CAD|EUR|GBP)\s*/i, "").replace(/\s*(USD|CAD|EUR|GBP)$/i, "");
  if (/^[-+]/.test(s)) {
    if (s[0] === "-") neg = !neg;
    s = s.slice(1).trim();
  }
  s = s.replace(/^[$€£¥]\s*/, "");
  if (/^[-+]/.test(s)) {
    if (s[0] === "-") neg = !neg;
    s = s.slice(1).trim();
  }
  s = s.replace(/[\s\u00a0']/g, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  let dec: "." | "," | null = null;
  if (decimal !== "auto") dec = decimal;
  else {
    const lastDot = s.lastIndexOf(".");
    const lastComma = s.lastIndexOf(",");
    if (lastDot >= 0 && lastComma >= 0) dec = lastDot > lastComma ? "." : ",";
    else if (lastDot >= 0) dec = /\.\d{3}$/.test(s) && (s.match(/\./g)?.length ?? 0) > 1 ? null : ".";
    else if (lastComma >= 0) dec = /,\d{1,2}$/.test(s) && (s.match(/,/g)?.length ?? 0) === 1 ? "," : null;
  }
  let whole = s;
  let frac = "";
  if (dec) {
    const i = s.lastIndexOf(dec);
    if (i >= 0) {
      whole = s.slice(0, i);
      frac = s.slice(i + 1);
    }
  }
  const thou = dec === "," ? "." : ",";
  if (dec && whole.includes(dec)) return null;
  whole = whole.split(thou).join("");
  if (dec === null) whole = whole.replace(/[.,]/g, "");
  if (!/^\d*$/.test(whole) || !/^\d{0,2}$/.test(frac)) return null;
  const cents = BigInt(whole || "0") * 100n + BigInt((frac + "00").slice(0, 2));
  return neg ? -cents : cents;
}
