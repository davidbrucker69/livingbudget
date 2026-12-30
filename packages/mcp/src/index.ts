import { McpServer, createMcpHandler, type McpHttpHandler } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { Sql, Tx } from "@livingbudget/db";
import {
  LbError,
  addTransaction,
  alertOverview,
  asAssistant,
  assistantBankBlocked,
  budgetMonths,
  budgetsList,
  businessDrift,
  businessFigures,
  decisionStatus,
  listBills,
  listGoals,
  loadBudget,
  lockedByCategory,
  monthTransactions,
  personalFigures,
  personalVsActual,
  proposalsList,
  requestDecision,
  requireEdit,
  requireScope,
  runBusinessCheckup,
  runPersonalCheckup,
  versionsList,
  type AssistantAuth,
  type AssistantScope,
  type Caller,
} from "@livingbudget/core";
import type { Month } from "@livingbudget/engine";

// The Living Budget connector for AI assistants (Model Context Protocol, 2026-07-28, with
// stateless serving for 2025-era clients). One server instance per request, bound to the
// connection the bearer token names. Every amount comes from the engine or a person's recorded
// edit, as integer cents with a display string; no tool takes an amount from the assistant.

export interface McpDeps {
  sql: Sql;
  /** Public address of the app, for decision links. */
  appUrl: string;
  /** Today in a time zone, as YYYY-MM-DD. Tests pass a fixed day. */
  today?: (timezone: string) => string;
}

const AUTH_KEY = "livingBudget";

/** The verified connection travels on the SDK's AuthInfo. */
export function authInfoFor(token: string, auth: AssistantAuth, resource: string) {
  return {
    token,
    clientId: auth.clientId,
    scopes: [...auth.scopes],
    expiresAt: Math.floor(auth.expiresAt.getTime() / 1000),
    resource: new URL(resource),
    extra: { [AUTH_KEY]: auth },
  };
}

const todayIn = (timezone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** An amount as the engine stored it: whole cents and the way the app shows it. */
export function money(cents: bigint | null | undefined) {
  if (cents === null || cents === undefined) return null;
  const neg = cents < 0n;
  const a = neg ? -cents : cents;
  const whole = (a / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const display = `${neg ? "-" : ""}$${whole}.${(a % 100n).toString().padStart(2, "0")}`;
  const n = Number(cents);
  return { cents: Number.isSafeInteger(n) ? n : cents.toString(), display };
}

const plain = (v: unknown): unknown =>
  JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x instanceof Date ? x.toISOString() : x)));

function ok(data: Record<string, unknown>) {
  const structured = plain(data) as Record<string, unknown>;
  return { content: [{ type: "text" as const, text: JSON.stringify(structured) }], structuredContent: structured };
}

function fail(e: unknown) {
  if (e instanceof LbError) return { isError: true, content: [{ type: "text" as const, text: e.message }] };
  if (e instanceof z.ZodError) return { isError: true, content: [{ type: "text" as const, text: `Check the arguments: ${e.issues[0]?.message ?? "invalid"}.` }] };
  console.error("assistant tool failed", { error: (e as Error).message });
  return { isError: true, content: [{ type: "text" as const, text: "Living Budget could not finish this request. Try again in a moment." }] };
}

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const uuid = z.string().uuid();
const monthArg = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "a month as YYYY-MM")
  .optional()
  .describe("Month as YYYY-MM. Defaults to the current month in the budget's year.");

async function monthFor(tx: Tx, budget: { budgetYear: number; fiscalYearStartMonth: number }, asked: string | undefined, today: string): Promise<Month> {
  const months = budgetMonths(budget);
  if (asked) {
    if (!months.includes(asked as Month)) throw new LbError("BAD_INPUT", `That budget runs ${months[0]} to ${months[11]}.`);
    return asked as Month;
  }
  const now = today.slice(0, 7) as Month;
  return months.includes(now) ? now : months[0]!;
}

async function tenantToday(tx: Tx, deps: McpDeps) {
  const [t] = await tx`SELECT timezone FROM tenants`;
  return (deps.today ?? todayIn)(t!.timezone as string);
}

function suggestionOut(p: Record<string, unknown>) {
  return {
    id: p.id,
    key: p.key,
    kind: p.kind,
    title: p.title,
    rule_text: p.rule_text,
    explanation: p.model_explanation ?? null,
    held: p.hold ?? false,
    status: p.status,
    from: money(p.from_cents as bigint | null),
    to: money(p.to_cents as bigint | null),
  };
}

/** The server for one request, acting as the connection in `auth`. */
export function buildServer(deps: McpDeps, auth: AssistantAuth): McpServer {
  const server = new McpServer(
    { name: "living-budget", title: "Living Budget", version: "1.0.0" },
    {
      instructions:
        "Living Budget keeps a household or business budget current with what actually happened. " +
        "Amounts in results are computed by Living Budget's rules engine and are given as integer cents plus a display string. " +
        "Suggestions are accepted or declined only by the person in Living Budget: request_decision returns a link for them to confirm.",
    },
  );

  const run = <T>(scope: AssistantScope, work: (tx: Tx, c: Caller) => Promise<T>) =>
    asAssistant(deps.sql, auth, async (tx, c) => {
      requireScope(c, scope);
      if (await assistantBankBlocked(tx, { ...c, userId: auth.userId })) throw new LbError("FORBIDDEN", "Linked banks need two-step sign in. Turn it on in Living Budget under My account, then try again.");
      return work(tx, c);
    });

  server.registerTool(
    "list_budgets",
    {
      title: "List budgets",
      description: "Lists the budgets in the connected Living Budget household or business: id, name, personal or business, year, status and latest version number.",
      inputSchema: z.object({}),
      annotations: READ,
    },
    async () => {
      try {
        return ok(await run("budget:read", async (tx) => {
          const [t] = await tx`SELECT name, mode FROM tenants`;
          return { household_or_business: t!.name, mode: t!.mode, budgets: await budgetsList(tx) };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "get_budget",
    {
      title: "Get a budget's plan",
      description:
        "Returns a budget's plan. Personal: each category's planned amount for one month, with locked commitments marked. " +
        "Business: each division's planned sales and job costs and each overhead line's annual amount.",
      inputSchema: z.object({ budget_id: uuid.describe("Budget id from list_budgets."), month: monthArg }),
      annotations: READ,
    },
    async ({ budget_id, month }) => {
      try {
        return ok(await run("budget:read", async (tx) => {
          const budget = await loadBudget(tx, budget_id);
          if (budget.mode === "business") {
            const f = (await businessFigures(tx, budget_id)) as {
              divisions: Record<string, { name: string; sales: string | null; materials: string | null; subs: string | null }>;
              overhead: Record<string, { kind: string; name: string; amount: string | null; ownerPay: boolean }>;
              pricingAdjustment: string | null;
            };
            const big = (s: string | null) => (s === null ? null : BigInt(s));
            return {
              budget: { id: budget.id, name: budget.name, mode: budget.mode, year: budget.budgetYear, status: budget.status },
              divisions: Object.entries(f.divisions).map(([id, d]) => ({
                id,
                name: d.name,
                planned_sales: money(big(d.sales)),
                materials: money(big(d.materials)),
                subcontracts: money(big(d.subs)),
              })),
              overhead_lines: Object.entries(f.overhead).map(([id, l]) => ({ id, name: l.name, kind: l.kind, annual: money(big(l.amount)), owner_pay: l.ownerPay })),
              pricing_adjustment: money(big(f.pricingAdjustment)),
            };
          }
          const m = await monthFor(tx, budget, month, await tenantToday(tx, deps));
          const plan = (await personalFigures(tx, budget_id))[m] ?? {};
          const locked = await lockedByCategory(tx, m);
          const cats = await tx`SELECT id, name, kind FROM categories WHERE active ORDER BY name, id`;
          return {
            budget: { id: budget.id, name: budget.name, mode: budget.mode, year: budget.budgetYear, status: budget.status },
            month: m,
            categories: cats.map((c) => ({
              id: c.id,
              name: c.name,
              kind: c.kind,
              planned: money(BigInt(plan[c.id as string] ?? "0")),
              locked_commitments: money(locked.get(c.id as string) ?? null),
            })),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "budget_vs_actual",
    {
      title: "Budget vs actual",
      description:
        "Compares plan with actuals. Personal: each category's planned and actual amount for one month and the difference (positive is better than plan). " +
        "Business: sales and overhead so far this year and the engine's full-year forecast from the books.",
      inputSchema: z.object({ budget_id: uuid.describe("Budget id from list_budgets."), month: monthArg }),
      annotations: READ,
    },
    async ({ budget_id, month }) => {
      try {
        return ok(await run("budget:read", async (tx, c) => {
          const budget = await loadBudget(tx, budget_id);
          const today = await tenantToday(tx, deps);
          if (budget.mode === "business") {
            const drift = await businessDrift(tx, budget, today);
            if (!drift) return { budget_id, note: "The comparison starts after the first full month of the budget year." };
            const v = drift.view;
            return {
              budget_id,
              books_through: v.through,
              months_done: v.monthsDone,
              forecast_basis: v.basis,
              sales_so_far: money(v.salesSoFarCents),
              sales_forecast_full_year: money(v.salesForecastCents),
              overhead_so_far: money(v.overheadSoFarCents),
              overhead_forecast_full_year: money(v.overheadForecastCents),
              net_so_far: money(v.netSoFarCents),
            };
          }
          const m = await monthFor(tx, budget, month, today);
          const r = await personalVsActual(tx, c, budget_id, m);
          return {
            budget_id,
            month: r.month,
            compared_with_version: r.versionNo,
            categories: r.rows.map((row) => ({
              id: row.categoryId,
              name: row.name,
              kind: row.kind,
              planned: money(row.plannedCents),
              actual: money(row.actualCents),
              difference: money(row.differenceCents),
            })),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "list_suggestions",
    {
      title: "List checkup suggestions",
      description:
        "Lists a budget's suggestions from its latest checkup: open ones, ones held back because a similar one was declined, and the last 20 decided. " +
        "Each carries the engine's rule text and its from and to amounts.",
      inputSchema: z.object({ budget_id: uuid.describe("Budget id from list_budgets.") }),
      annotations: READ,
    },
    async ({ budget_id }) => {
      try {
        return ok(await run("budget:read", async (tx) => {
          const r = await proposalsList(tx, budget_id);
          return {
            budget_id,
            latest_checkup: r.review
              ? { id: r.review.id, ran_at: r.review.run_at, kind: r.review.kind, books_through: r.review.books_through, summary: r.review.summary, budget_version: r.review.version_no }
              : null,
            open: r.open.filter((p) => p.status === "open").map(suggestionOut),
            held_by_earlier_decline: r.open.filter((p) => p.status === "suppressed").map(suggestionOut),
            recently_decided: r.decided.map((p) => ({
              id: p.id,
              title: p.title,
              status: p.status,
              from: money(p.from_cents as bigint | null),
              to: money(p.to_cents as bigint | null),
              edited_to: money(p.edited_to_cents as bigint | null),
              decided_at: p.decided_at,
              budget_version: p.version_no,
            })),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "list_versions",
    {
      title: "List budget versions",
      description: "Lists a budget's dated versions, newest first: version number, why it was made, the date it takes effect and the suggestion behind it.",
      inputSchema: z.object({ budget_id: uuid.describe("Budget id from list_budgets.") }),
      annotations: READ,
    },
    async ({ budget_id }) => {
      try {
        return ok(await run("budget:read", async (tx) => ({
          budget_id,
          versions: (await versionsList(tx, budget_id)).map((v) => ({
            version: v.version_no,
            reason: v.reason,
            effective_on: v.effective_on,
            created_at: v.created_at,
            suggestion_id: v.proposal_id,
            suggestion_title: v.proposal_title,
          })),
        })));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "get_decision",
    {
      title: "Check a decision request",
      description: "Shows where a decision asked for with request_decision stands: waiting, expired, accepted, edited_accepted, declined or cancelled, and the new budget version once accepted.",
      inputSchema: z.object({ decision_id: uuid.describe("decision_id from request_decision.") }),
      annotations: READ,
    },
    async ({ decision_id }) => {
      try {
        return ok(await run("decisions:request", async (tx) => decisionStatus(tx, decision_id)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "run_checkup",
    {
      title: "Run a budget checkup",
      description:
        "Reviews recent spending against the plan, the same checkup as the button in the app, and returns suggested changes with the engine's rule text and amounts. " +
        "It never changes budgets, bills, goals, or transactions. Suggestions from an earlier checkup that were never acted on are kept in the history and marked as replaced by the new results, " +
        "and any change still needs the person's confirmation in Living Budget.",
      inputSchema: z.object({ budget_id: uuid.describe("Budget id from list_budgets.") }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ budget_id }) => {
      try {
        return ok(await run("checkup:run", async (tx, c) => {
          requireEdit(c);
          const budget = await loadBudget(tx, budget_id);
          const today = await tenantToday(tx, deps);
          const r =
            budget.mode === "business"
              ? await runBusinessCheckup(tx, c, budget_id, today)
              : await runPersonalCheckup(tx, c, budget_id, today.slice(0, 7) as Month);
          const ids = r.proposals.map((p) => p.id);
          const rows = ids.length
            ? await tx`SELECT id, key, kind, title, rule_text, model_explanation, hold, from_cents, to_cents, status FROM proposals WHERE id = ANY(${ids}) ORDER BY status, key`
            : [];
          return {
            budget_id,
            checkup_id: r.reviewId,
            budget_version: r.versionNo,
            note: r.skippedReason,
            open: rows.filter((p) => p.status === "open").map(suggestionOut),
            held_by_earlier_decline: rows.filter((p) => p.status === "suppressed").map(suggestionOut),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "request_decision",
    {
      title: "Ask the person to decide a suggestion",
      description:
        "Starts an accept or decline of one open suggestion and returns a single-use Living Budget link, valid 15 minutes. " +
        "Nothing changes until the person opens the link signed in to Living Budget and confirms; there they can also change the amount or choose otherwise. " +
        "Use get_decision to see the result.",
      inputSchema: z.object({
        suggestion_id: uuid.describe("Suggestion id from list_suggestions or run_checkup."),
        action: z.enum(["accept", "decline"]).describe("What the person said they want."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ suggestion_id, action }) => {
      try {
        return ok(await run("decisions:request", async (tx, c) => {
          const r = await requestDecision(tx, c, { proposalId: suggestion_id, action });
          return {
            decision_id: r.linkId,
            confirm_url: `${deps.appUrl}/app/${c.tenantId}/decide/${r.token}`,
            expires_at: r.expiresAt,
            note: "The person opens confirm_url, signed in to Living Budget, to confirm. Nothing has changed yet.",
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "list_bills",
    {
      title: "List recurring bills",
      description:
        "Lists recurring bills in the connected household or business: name, category, amount, frequency, next due date, whether it is locked in the plan, and whether it is due within the next 30 days.",
      inputSchema: z.object({}),
      annotations: READ,
    },
    async () => {
      try {
        return ok(await run("budget:read", async (tx) => {
          const today = await tenantToday(tx, deps);
          const cutoff = new Date(today + "T00:00:00Z");
          cutoff.setUTCDate(cutoff.getUTCDate() + 30);
          const cutoffStr = cutoff.toISOString().slice(0, 10);
          const bills = await listBills(tx, today);
          return {
            as_of: today,
            bills: bills.map((b) => ({
              id: b.id,
              name: b.name,
              category_id: b.categoryId,
              category: b.category,
              amount: money(b.amountCents),
              frequency: b.frequency,
              next_due: b.nextDue,
              due_within_30_days: b.nextDue !== null && b.nextDue >= today && b.nextDue <= cutoffStr,
              locked: b.locked,
              starts_on: b.startsOn,
              ends_on: b.endsOn,
            })),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "list_goals",
    {
      title: "List savings goals",
      description:
        "Lists savings goals in the connected household or business: target amount, saved so far, target date, recent monthly pace, and status.",
      inputSchema: z.object({
        include_closed: z.boolean().optional().describe("Include reached or stopped goals as well as active ones. Defaults to false."),
      }),
      annotations: READ,
    },
    async ({ include_closed }) => {
      try {
        return ok(await run("budget:read", async (tx) => {
          const today = await tenantToday(tx, deps);
          const goals = await listGoals(tx, today, { all: include_closed ?? false });
          return {
            as_of: today,
            goals: goals.map((g) => ({
              id: g.id,
              name: g.name,
              category_id: g.categoryId,
              category: g.category,
              status: g.status,
              target: money(g.targetCents),
              saved: money(g.savedCents),
              remaining: money(g.targetCents > g.savedCents ? g.targetCents - g.savedCents : 0n),
              target_date: g.targetDate,
              started_on: g.startedOn,
              pace_months: g.paceMonths,
              pace: g.pace,
            })),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "get_alerts",
    {
      title: "Get spending alerts",
      description:
        "Returns spending alert settings and each watched category's alert threshold and percent of monthly plan spent so far.",
      inputSchema: z.object({
        budget_id: uuid.optional().describe("Budget id from list_budgets. If omitted, uses the first active personal budget if present."),
        month: monthArg,
      }),
      annotations: READ,
    },
    async ({ budget_id, month }) => {
      try {
        return ok(await run("budget:read", async (tx, c) => {
          const today = await tenantToday(tx, deps);
          let resolvedBudgetId = budget_id ?? null;
          let resolvedMonth = month ?? today.slice(0, 7);
          if (resolvedBudgetId) {
            const budget = await loadBudget(tx, resolvedBudgetId);
            resolvedMonth = await monthFor(tx, budget, month, today);
          } else {
            const list = await budgetsList(tx);
            const firstPersonal = list.find((b) => b.mode === "personal" && b.status === "active") ?? list.find((b) => b.mode === "personal");
            if (firstPersonal) {
              resolvedBudgetId = firstPersonal.id;
              const budget = await loadBudget(tx, resolvedBudgetId);
              resolvedMonth = await monthFor(tx, budget, month, today);
            }
          }
          const overview = await alertOverview(tx, c, resolvedBudgetId, resolvedMonth);
          return {
            budget_id: resolvedBudgetId,
            month: resolvedMonth,
            alerts_enabled: overview.settings.enabled,
            default_threshold_pct: overview.settings.thresholdPct,
            categories: overview.rows.map((r) => ({
              category_id: r.categoryId,
              name: r.name,
              choice: r.choice,
              threshold_pct: r.thresholdPct,
              spent_pct: r.spentPct,
            })),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "list_transactions",
    {
      title: "List transactions",
      description:
        "Lists transactions for a given month (defaults to the current month), with optional search filter and limit. Also returns active accounts and categories for reference.",
      inputSchema: z.object({
        month: monthArg,
        search: z.string().max(120).optional().describe("Optional case-insensitive substring to filter payee, category, account, or note."),
        limit: z.number().int().min(1).max(200).optional().describe("Maximum transactions to return (1 to 200, default 50)."),
      }),
      annotations: READ,
    },
    async ({ month, search, limit }) => {
      try {
        return ok(await run("budget:read", async (tx) => {
          const today = await tenantToday(tx, deps);
          const m = month ?? today.slice(0, 7);
          const rows = await monthTransactions(tx, m);
          const q = search?.trim().toLowerCase() ?? "";
          const filtered = q
            ? rows.filter((r) =>
                [r.payee, r.category, r.account, r.note].some((v) => typeof v === "string" && v.toLowerCase().includes(q)),
              )
            : rows;
          const cap = limit ?? 50;
          const accounts = await tx`SELECT id, name FROM accounts WHERE active ORDER BY name, id`;
          const categories = await tx`SELECT id, name, kind FROM categories WHERE active ORDER BY name, id`;
          return {
            month: m,
            total_matching: filtered.length,
            returned: Math.min(filtered.length, cap),
            transactions: filtered.slice(0, cap).map((r) => ({
              id: r.id,
              date: r.date,
              payee: r.payee,
              amount: money(r.amount_cents as bigint),
              account_id: r.account_id,
              account: r.account,
              category_id: r.category_id,
              category: r.category,
              note: r.note,
              source: r.source,
              transfer: Boolean(r.transfer),
              one_time: Boolean(r.one_time),
            })),
            accounts: accounts.map((a) => ({ id: a.id, name: a.name })),
            categories: categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  server.registerTool(
    "add_transaction",
    {
      title: "Add a manual transaction",
      description:
        "Records a manual transaction in an active account. Requires the transactions:write scope and contributor or higher role. Use negative amount_cents for an expense (for example -4500 for -$45.00) and positive for income.",
      inputSchema: z.object({
        payee: z.string().min(1).max(200).describe("Who the transaction was paid to or received from."),
        amount_cents: z.number().int().refine((n) => n !== 0, "amount_cents cannot be zero").describe("Signed integer cents: negative for money out, positive for money in."),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").optional().describe("Transaction date as YYYY-MM-DD. Defaults to today in the workspace timezone."),
        account_id: uuid.optional().describe("Account id from list_transactions. Optional when the workspace has only one active account."),
        category_id: uuid.optional().describe("Optional category id from list_transactions."),
        note: z.string().max(500).optional().describe("Optional note up to 500 characters."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ payee, amount_cents, date, account_id, category_id, note }) => {
      try {
        return ok(await run("transactions:write", async (tx, c) => {
          const today = await tenantToday(tx, deps);
          let resolvedAccountId = account_id;
          if (!resolvedAccountId) {
            const accounts = await tx`SELECT id, name FROM accounts WHERE active ORDER BY name, id`;
            if (accounts.length === 1) {
              resolvedAccountId = accounts[0]!.id as string;
            } else if (accounts.length === 0) {
              throw new LbError("BAD_INPUT", "No active account exists in this workspace yet. Add an account in Living Budget first.");
            } else {
              throw new LbError("BAD_INPUT", "This workspace has multiple accounts. Call list_transactions first and pass account_id.");
            }
          }
          const resolvedDate = date ?? today;
          const id = await addTransaction(tx, c, {
            accountId: resolvedAccountId,
            date: resolvedDate,
            payee,
            amountCents: BigInt(amount_cents),
            categoryId: category_id ?? null,
            note: note ?? null,
          });
          return {
            transaction_id: id,
            account_id: resolvedAccountId,
            date: resolvedDate,
            payee: payee.trim(),
            amount: money(BigInt(amount_cents)),
            category_id: category_id ?? null,
            note: note?.trim() || null,
          };
        }));
      } catch (e) {
        return fail(e);
      }
    },
  );

  return server;
}

/** The HTTP handler for /api/mcp. The caller verifies the bearer token and passes authInfo. */
export function mcpHandler(deps: McpDeps): McpHttpHandler {
  return createMcpHandler(
    ({ authInfo }) => {
      const auth = authInfo?.extra?.[AUTH_KEY] as AssistantAuth | undefined;
      if (!auth) throw new Error("mcpHandler needs a verified connection");
      return buildServer(deps, auth);
    },
    { onerror: (e) => console.error("mcp", { error: e.message }) },
  );
}
