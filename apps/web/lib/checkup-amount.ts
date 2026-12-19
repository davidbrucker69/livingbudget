/** Parse a typed "Change" amount on the landing live checkup cards.
 * Keeps the minus sign so a negative entry is rejected instead of saved as positive. */
export type CheckupAmountResult = { ok: true; amount: number } | { ok: false; error: string };

export const CHECKUP_AMOUNT_ERROR = "Enter an amount above $0.00, like 900 or 1,000.50.";
export const CHECKUP_NEGATIVE_ERROR = "Enter an amount above $0.00. Negative amounts are not allowed.";

export function parseCheckupAmount(raw: string): CheckupAmountResult {
  const text = raw.trim().replace(/\$/g, "").replace(/,/g, "").trim();
  if (!text) return { ok: false, error: CHECKUP_AMOUNT_ERROR };
  if (/^[-\u2212(]/.test(text)) return { ok: false, error: CHECKUP_NEGATIVE_ERROR };
  if (!/^\+?(\d+(\.\d*)?|\.\d+)$/.test(text)) return { ok: false, error: CHECKUP_AMOUNT_ERROR };
  const value = Number(text.replace(/^\+/, ""));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: CHECKUP_AMOUNT_ERROR };
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) return { ok: false, error: CHECKUP_AMOUNT_ERROR };
  return { ok: true, amount: rounded };
}
