// Times typed by an admin are Central Time, like every time the admin pages show.

const parts = (at: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

/** A date as the value of a datetime-local box, in Central Time. */
export const centralInput = (at: Date): string => parts(at);

/** The moment a datetime-local value names in Central Time, or null when it is not one (such as an hour skipped in spring). */
export function fromCentralInput(v: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  for (const offset of ["-06:00", "-05:00"]) {
    const at = new Date(`${v}:00${offset}`);
    if (!Number.isNaN(at.getTime()) && parts(at) === v) return at;
  }
  return null;
}
