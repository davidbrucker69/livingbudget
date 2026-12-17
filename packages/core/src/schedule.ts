import { withTenant, type Sql, type Tx } from "@livingbudget/db";
import { business } from "@livingbudget/engine";
import { processCaller, requireEdit, requireFeature, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { badInput } from "./errors.js";
import { runBusinessCheckup } from "./business.js";
import { runPersonalCheckup } from "./checkup.js";

/** The tenant's own date, YYYY-MM-DD, for a moment. */
export function dateIn(timezone: string, at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The period key a scheduled checkup claims: 2027-03, 2027-Q1 or 2027-W09. */
export function periodKeyOf(frequency: string, day: string): string {
  if (frequency === "weekly") return business.isoWeekOf(day);
  if (frequency === "quarterly") return `${day.slice(0, 4)}-Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;
  return day.slice(0, 7);
}

/** Due on a day: on or after the run day of the period (weekday for weekly). A missed day catches up later in the period. */
export function isDue(frequency: string, runDay: number, day: string): boolean {
  if (frequency === "weekly") return business.weekdayOf(day) >= runDay;
  const dom = Number(day.slice(8, 10));
  if (frequency === "quarterly") return (Number(day.slice(5, 7)) - 1) % 3 > 0 || dom >= runDay;
  return dom >= runDay;
}

export interface TickResult {
  ran: number;
  alreadyDone: number;
  skipped: number;
  failed: number;
}

/**
 * One pass of the scheduler: every budget with scheduled checkups on whose period is due runs
 * once for that period. The unique claim on (budget, period) keeps a second server, or a
 * second pass, from running it again. A plan without scheduled checkups is skipped.
 */
export async function scheduledTick(sql: Sql, now: Date, onRan?: (r: { tenantId: string; budgetId: string }) => Promise<void>): Promise<TickResult> {
  const out: TickResult = { ran: 0, alreadyDone: 0, skipped: 0, failed: 0 };
  const due = await sql`SELECT tenant_id, budget_id, mode, frequency, run_day, timezone FROM lb_live_reviews_due()`;
  for (const d of due) {
    const day = dateIn(d.timezone as string, now);
    if (!isDue(d.frequency as string, Number(d.run_day), day)) continue;
    const periodKey = periodKeyOf(d.frequency as string, day);
    let ranNow = false;
    try {
      await withTenant(sql, { tenantId: d.tenant_id as string }, async (tx) => {
        const [done] = await tx`SELECT 1 AS x FROM reviews WHERE budget_id = ${d.budget_id as string} AND period_key = ${periodKey}`;
        if (done) {
          out.alreadyDone += 1;
          return;
        }
        const c = await processCaller(tx, d.tenant_id as string, "scheduler");
        if (!c.features.has("scheduled_reviews")) {
          out.skipped += 1;
          return;
        }
        if (d.mode === "business") await runBusinessCheckup(tx, c, d.budget_id as string, day, { kind: "scheduled", periodKey });
        else await runPersonalCheckup(tx, c, d.budget_id as string, day.slice(0, 7), { kind: "scheduled", periodKey });
        out.ran += 1;
        ranNow = true;
      });
      if (onRan && ranNow) {
        try {
          await onRan({ tenantId: d.tenant_id as string, budgetId: d.budget_id as string });
        } catch (e) {
          // The checkup is saved; a notice that failed does not undo it.
          console.error("checkup notice failed", { budgetId: d.budget_id, error: (e as Error).message });
        }
      }
    } catch (e) {
      // Another server claimed the same period first: that is the claim working.
      if ((e as { code?: string }).code === "23505") out.alreadyDone += 1;
      else {
        out.failed += 1;
        console.error("scheduled checkup failed", { budgetId: d.budget_id, periodKey, error: (e as Error).message });
      }
    }
  }
  return out;
}

/** Turn scheduled checkups on or off for a budget, with how often and on which day. */
export async function setScheduledCheckups(
  tx: Tx,
  c: Caller,
  budgetId: string,
  input: { on: boolean; frequency: "weekly" | "monthly" | "quarterly"; runDay: number },
) {
  requireFeature(c, "scheduled_reviews");
  requireEdit(c);
  const max = input.frequency === "weekly" ? 7 : 28;
  if (!Number.isInteger(input.runDay) || input.runDay < 1 || input.runDay > max) throw badInput(input.frequency === "weekly" ? "Pick a weekday." : "Pick a day from 1 to 28.");
  const [before] = await tx`SELECT live_on, frequency, run_day FROM review_settings WHERE budget_id = ${budgetId}`;
  await tx`INSERT INTO review_settings (tenant_id, budget_id, live_on, frequency, run_day, updated_by)
    VALUES (${c.tenantId}, ${budgetId}, ${input.on}, ${input.frequency}, ${input.runDay}, ${c.userId})
    ON CONFLICT (tenant_id, budget_id) DO UPDATE SET live_on = EXCLUDED.live_on, frequency = EXCLUDED.frequency, run_day = EXCLUDED.run_day,
      updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(tx, c, "checkups.schedule", { type: "budget", id: budgetId }, before ?? null, input);
}
