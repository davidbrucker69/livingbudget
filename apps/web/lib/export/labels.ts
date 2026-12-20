/** What became of a suggested change, in plain words. */
export function proposalStatus(status: string, hasAmounts: boolean): string {
  switch (status) {
    case "open":
      return "Waiting for a decision";
    case "accepted":
      return "Accepted";
    case "edited_accepted":
      return "Accepted with your own amount";
    case "declined":
      return hasAmounts ? "Declined" : "Dismissed";
    case "replaced":
      return "Replaced by a later checkup";
    case "suppressed":
      return "Held back: declined before";
    default:
      return status;
  }
}

export const CATEGORY_KIND: Record<string, string> = {
  income: "Income",
  fixed_bill: "Fixed bill",
  variable: "Spending",
  savings: "Savings",
  debt_payment: "Debt payment",
  goal: "Goal",
};

export const LEDGER_TYPE: Record<string, string> = {
  income: "Income",
  other_income: "Other income",
  cost_of_goods_sold: "Cost of goods sold",
  expense: "Expense",
  other_expense: "Other expense",
};

/** A date as the workspace sees it: Dec 20, 2026. */
export function dayLabel(d: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "short", day: "numeric" }).format(d);
}

/** A date as YYYY-MM-DD in the workspace's time zone, for spreadsheets and file names. */
export function isoDay(d: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** A file name piece from free text: letters, digits and dashes only. */
export function fileSlug(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 60) || "export"
  );
}
