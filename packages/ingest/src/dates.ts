export type DateOrder = "MDY" | "DMY" | "YMD";

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

const pad = (n: number) => String(n).padStart(2, "0");

function valid(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const year4 = (y: number) => (y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y);

/** A calendar date from an export, as YYYY-MM-DD, or null. Dates carry no time zone. */
export function parseDate(raw: string | Date | null | undefined, order: DateOrder = "MDY"): string | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : valid(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
  const s = raw.trim();
  let m = /^(\d{4})(\d{2})(\d{2})(?:\d{6})?(?:\.\d+)?(?:\[.*\])?$/.exec(s); // OFX 20270301120000[-5:EST]
  if (m) return valid(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return valid(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.'](\d{2,4})$/.exec(s);
  if (m) {
    const a = +m[1]!, b = +m[2]!, y = year4(+m[3]!);
    return order === "DMY" ? valid(y, b, a) : valid(y, a, b);
  }
  m = /^([A-Za-z]{3,4})\.? (\d{1,2}),? (\d{4})$/.exec(s);
  if (m && MONTHS[m[1]!.toLowerCase()]) return valid(+m[3]!, MONTHS[m[1]!.toLowerCase()]!, +m[2]!);
  m = /^(\d{1,2}) ([A-Za-z]{3,4})\.? (\d{4})$/.exec(s);
  if (m && MONTHS[m[2]!.toLowerCase()]) return valid(+m[3]!, MONTHS[m[2]!.toLowerCase()]!, +m[1]!);
  return null;
}

/** Guess day/month order from a column of samples: a first part over 12 means day first. */
export function guessDateOrder(samples: readonly string[]): DateOrder {
  let dmy = false;
  let mdy = false;
  for (const s of samples) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.'](\d{2,4})$/.exec(s.trim());
    if (!m) continue;
    if (+m[1]! > 12) dmy = true;
    if (+m[2]! > 12) mdy = true;
  }
  return dmy && !mdy ? "DMY" : "MDY";
}
