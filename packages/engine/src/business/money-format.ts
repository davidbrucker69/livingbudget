// Display rule for every dollar amount: a dollar sign, thousands commas and two decimals,
// with a minus sign ahead of the dollar sign for a negative. Display only: nothing here changes
// stored values, math or rounding. Safe to import from client components.

function groupThousands(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fromCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = groupThousands((abs / 100n).toString());
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}$${whole}.${frac}`;
}

/** Integer cents in the shared money format. A non integer number is rounded half away from zero. */
export function formatMoney(cents: number | bigint): string {
  if (typeof cents === 'bigint') return fromCents(cents);
  if (!Number.isFinite(cents)) return '';
  const rounded = Math.sign(cents) * Math.round(Math.abs(cents));
  return fromCents(BigInt(rounded));
}

const DECIMAL = /^(-)?(\d*)(?:\.(\d*))?$/;

/**
 * A decimal dollar amount ("1234.5", "-12.30", 1234.5) in the shared money format. Places past two are
 * rounded half up on the absolute value. Text that is not a number comes back unchanged,
 * and null, undefined or empty text comes back as the empty string.
 */
export function formatMoneyText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return formatMoney(Math.round(value * 100));
  }
  const text = value.trim();
  if (text === '') return '';
  const cents = parseMoney(text);
  return cents === null ? value : fromCents(cents);
}

/**
 * Typed money as integer cents. Accepts a dollar sign, thousands commas and spaces, for
 * example "1234.56" and "1,234", each with or without a leading dollar sign. Returns null for anything else.
 */
export function parseMoney(input: string): bigint | null {
  let text = input.trim().replace(/[\s,]/g, '');
  let negative = false;
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1);
  }
  if (text.startsWith('$')) text = text.slice(1);
  if (!negative && text.startsWith('-')) {
    negative = true;
    text = text.slice(1);
  }
  const match = DECIMAL.exec(text);
  if (!match || match[1]) return null;
  const whole = match[2] ?? '';
  const frac = match[3] ?? '';
  if (whole === '' && frac === '') return null;
  let cents = BigInt(whole || '0') * 100n + BigInt(frac.slice(0, 2).padEnd(2, '0'));
  if (frac.length > 2 && Number(frac[2]) >= 5) cents += 1n;
  return negative ? -cents : cents;
}

/**
 * Typed money as the plain decimal text the API takes: the dollar sign, commas and spaces
 * are dropped and the digits are kept exactly (a dollar sign and "1,234.5" becomes "1234.5"). Text that does
 * not parse comes back trimmed and unchanged, so the server's own check still reports it.
 */
export function moneyInputValue(input: string): string {
  if (parseMoney(input) === null) return input.trim();
  const text = input.trim().replace(/[\s,$]/g, '');
  return text.startsWith('.') ? `0${text}` : text.replace(/^-\./, '-0.');
}

/**
 * Integer cents as the plain decimal text an edit field starts with and the API takes
 * (1250 is "12.50", -5 is "-0.05"): no symbol and no commas. The one place display code
 * turns cents into dollars; a field shows the money format once it loses focus.
 */
export function centsToDecimalText(cents: number | bigint | string): string {
  const value =
    typeof cents === 'bigint'
      ? cents
      : typeof cents === 'number'
        ? BigInt(Math.sign(cents) * Math.round(Math.abs(cents)))
        : BigInt(cents.trim());
  const negative = value < 0n;
  const abs = negative ? -value : value;
  return `${negative ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}

/**
 * The one line hint under every Margin % field that prices a bought item from its cost:
 * the worked example, 100 dollars at a 30 percent margin sells at 142.86 dollars. Both
 * amounts follow the money rule like every other dollar amount (David, 12/3/2026).
 */
export const MARGIN_HINT = `Price = cost / (1 - margin). ${formatMoney(10000n)} at 30% = ${formatMoney(14286n)}.`;
