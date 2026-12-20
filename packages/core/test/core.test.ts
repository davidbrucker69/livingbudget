import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import {
  acceptProposal,
  activateBudget,
  checkupReport,
  listCheckups,
  personalBudgetExport,
  transactionsExport,
  categorizeTransaction,
  callerIn,
  confirmImport,
  createTenant,
  declineProposal,
  LbError,
  personalVsActual,
  previewFile,
  resolveSession,
  runPersonalCheckup,
  setPlan,
  signIn,
  signUp,
  type Caller,
} from "../src/index.js";
import type { Tx } from "@livingbudget/db";

// The server core end to end on a real database: sign in, a household, an import, a checkup,
// accept, edit, decline, versions and budget against actual. Names and amounts are made up.

let db: TestDb;
let owner: string, viewer: string, tenant: string;
const ids: Record<string, string> = {};

const as = <T>(userId: string, work: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { tenantId: tenant, userId }, async (tx) => work(tx, await callerIn(tx, userId, tenant)));

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "none";
  } catch (e) {
    return e instanceof LbError ? e.code : `other: ${(e as Error).message}`;
  }
}

function csv(): Uint8Array {
  const rows = ["Date,Description,Amount"];
  for (const m of ["09", "10", "11"]) {
    rows.push(`${m}/01/2026,ACME PAYROLL,5000.00`);
    rows.push(`${m}/02/2026,Landlord LLC,-1500.00`);
    rows.push(`${m}/05/2026,KROGER #123,-400.00`);
    rows.push(`${m}/19/2026,KROGER #123,-530.00`);
    rows.push(`${m}/10/2026,Gym Club,-45.00`);
  }
  return new TextEncoder().encode(rows.join("\n"));
}

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@example.test", name: "Made Up", password: "correct horse battery" }))!;
  viewer = (await signUp(db.app, { email: "viewer@example.test", name: "Also Made Up", password: "another long password" }))!;
  tenant = await createTenant(db.app, owner, { mode: "personal", name: "Test Household", acceptTerms: true });
  await withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => {
    await tx`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${tenant}, 'viewer')`;
    const [a] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${tenant}, 'Checking') RETURNING id`;
    ids.account = a!.id as string;
    for (const [name, kind] of [["Salary", "income"], ["Rent", "fixed_bill"], ["Groceries", "variable"]] as const) {
      const [c] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${tenant}, ${name}, ${kind}) RETURNING id`;
      ids[name] = c!.id as string;
    }
    await tx`INSERT INTO categorization_rules (tenant_id, category_id, payee_contains) VALUES (${tenant}, ${ids.Salary!}, 'acme payroll'), (${tenant}, ${ids.Rent!}, 'landlord')`;
    await tx`INSERT INTO commitments (tenant_id, category_id, name, kind, amount_cents, starts_on, locked_by, locked_at)
      VALUES (${tenant}, ${ids.Rent!}, 'Rent', 'bill', 150000, '2026-01-01', ${owner}, now())`;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name) VALUES (${tenant}, 'personal', 2026, 'Home 2026') RETURNING id`;
    ids.budget = b!.id as string;
    for (let m = 1; m <= 12; m++) {
      const month = `2026-${String(m).padStart(2, "0")}-01`;
      for (const [cat, cents] of [["Salary", 500000n], ["Rent", 150000n], ["Groceries", 80000n]] as const) {
        await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${tenant}, ${ids.budget!}, ${month}, ${ids[cat]!}, ${cents})`;
      }
    }
  });
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("sign in", () => {
  it("signs in with the right password only and finds the session by its token", async () => {
    expect(await signIn(db.app, "owner@example.test", "wrong password here")).toBeNull();
    expect(await signIn(db.app, "nobody@example.test", "correct horse battery")).toBeNull();
    const s = await signIn(db.app, "OWNER@example.test", "correct horse battery");
    expect(s?.userId).toBe(owner);
    expect(await resolveSession(db.app, s!.token)).toEqual({ userId: owner, tenantId: null });
    expect(await signUp(db.app, { email: "owner@example.test", name: null, password: "yet another password" })).toBeNull();
  });

  it("records the terms and data sharing for a new household on the Free plan", async () => {
    const r = await as(owner, async (tx, c) => ({
      plan: c.plan,
      terms: await tx`SELECT terms_version FROM terms_acceptances`,
      sharing: await tx`SELECT anonymous_aggregates FROM data_sharing`,
    }));
    expect(r.plan).toBe("free");
    expect(r.terms).toHaveLength(1);
    expect(r.sharing).toEqual([{ anonymous_aggregates: true }]);
  });
});

describe("personal budget", () => {
  it("activates with version 1", async () => {
    expect(await as(owner, (tx, c) => activateBudget(tx, c, ids.budget!))).toBe(1);
  });

  it("imports a CSV once, categorized by rules and the merchant table", async () => {
    const preview = await previewFile("checking.csv", csv());
    expect(preview.kind).toBe("table");
    if (preview.kind !== "table") return;
    const first = await as(owner, (tx, c) => confirmImport(tx, c, { accountId: ids.account!, fileName: "checking.csv", preview, map: preview.proposedMap! }));
    expect(first).toMatchObject({ added: 15, skipped: 0 });
    const again = await as(owner, (tx, c) => confirmImport(tx, c, { accountId: ids.account!, fileName: "checking.csv", preview, map: preview.proposedMap! }));
    expect(again).toMatchObject({ added: 0, skipped: 15 });
    const byCat = await as(owner, (tx) => tx`SELECT c.name, count(*)::int AS n FROM transactions t LEFT JOIN categories c ON c.id = t.category_id GROUP BY c.name ORDER BY c.name`);
    expect(byCat).toEqual([
      { name: "Groceries", n: 6 },
      { name: "Rent", n: 3 },
      { name: "Salary", n: 3 },
      { name: null, n: 3 },
    ]);
  });

  it("refuses a plan under a locked commitment", async () => {
    expect(await code(as(owner, (tx, c) => setPlan(tx, c, ids.budget!, ids.Rent!, "2026-12", 100000n)))).toBe("LOCKED");
  });

  it("keeps scheduled reviews off the Free plan and viewers out of checkups", async () => {
    expect(await code(as(owner, (tx, c) => runPersonalCheckup(tx, c, ids.budget!, "2026-12", { kind: "scheduled", periodKey: "2026-12" })))).toBe("NOT_FOUND");
    expect(await code(as(viewer, (tx, c) => runPersonalCheckup(tx, c, ids.budget!, "2026-12")))).toBe("FORBIDDEN");
  });

  let first: Awaited<ReturnType<typeof runPersonalCheckup>>;
  it("runs a checkup: Groceries over plan and an unbudgeted gym", async () => {
    first = await as(owner, (tx, c) => runPersonalCheckup(tx, c, ids.budget!, "2026-12"));
    expect(first.skippedReason).toBeNull();
    const rows = await as(owner, (tx) => tx`SELECT key, from_cents, to_cents, rule_text, status FROM proposals WHERE review_id = ${first.reviewId} ORDER BY key`);
    expect(rows.map((r) => [r.key, r.from_cents, r.to_cents, r.status])).toEqual([
      [`cat:${ids.Groceries}`, 80000n, 93000n, "open"],
      ["new:gym club", 0n, 4500n, "open"],
    ]);
    expect(rows[0]!.rule_text).toBe("Groceries averaged $930 a month over the last 3 months against a plan of $800.");
  });

  it("remembers a decline and holds the same amount back next time", async () => {
    const gym = first.proposals.find((p) => p.key === "new:gym club")!;
    await as(owner, (tx, c) => declineProposal(tx, c, gym.id));
    const second = await as(owner, (tx, c) => runPersonalCheckup(tx, c, ids.budget!, "2026-12"));
    expect(second.proposals.map((p) => [p.key, p.status])).toEqual([
      [`cat:${ids.Groceries}`, "open"],
      ["new:gym club", "suppressed"],
    ]);
    // The first checkup's open proposal was replaced and cannot be accepted.
    const old = first.proposals.find((p) => p.key.startsWith("cat:"))!;
    expect(await code(as(owner, (tx, c) => acceptProposal(tx, c, old.id)))).toBe("CONFLICT");
    first = second;
  });

  it("refuses an acceptance once the plan moved since the checkup", async () => {
    await as(owner, (tx, c) => setPlan(tx, c, ids.budget!, ids.Groceries!, "2026-12", 84000n));
    const p = first.proposals.find((x) => x.key.startsWith("cat:"))!;
    expect(await code(as(owner, (tx, c) => acceptProposal(tx, c, p.id)))).toBe("STALE");
  });

  it("accepts with the person's own amount, writes a version, and keeps earlier months on their version", async () => {
    const run = await as(owner, (tx, c) => runPersonalCheckup(tx, c, ids.budget!, "2026-12"));
    const p = run.proposals.find((x) => x.key.startsWith("cat:"))!;
    const before = await as(owner, (tx) => tx`SELECT from_cents, to_cents FROM proposals WHERE id = ${p.id}`);
    expect(before).toEqual([{ from_cents: 84000n, to_cents: 93000n }]);
    const r = await as(owner, (tx, c) => acceptProposal(tx, c, p.id, { editedToCents: 90000n }));
    expect(r.status).toBe("edited_accepted");
    const stored = await as(owner, (tx) => tx`SELECT status, to_cents, edited_to_cents, version_no FROM proposals WHERE id = ${p.id}`);
    expect(stored).toEqual([{ status: "edited_accepted", to_cents: 93000n, edited_to_cents: 90000n, version_no: r.versionNo }]);
    const versions = await as(owner, (tx) => tx`SELECT version_no, reason, to_char(effective_on, 'YYYY-MM') AS eff FROM budget_versions ORDER BY version_no`);
    expect(versions.map((v) => v.reason)).toEqual(["activation", "manual_edit", "edited_acceptance"]);

    const nov = await as(owner, (tx, c) => personalVsActual(tx, c, ids.budget!, "2026-11"));
    expect(nov.versionNo).toBe(1);
    expect(nov.rows.find((x) => x.name === "Groceries")).toMatchObject({ plannedCents: 80000n, actualCents: 93000n, differenceCents: -13000n });
    const dec = await as(owner, (tx, c) => personalVsActual(tx, c, ids.budget!, "2026-12"));
    expect(dec.versionNo).toBe(r.versionNo);
    expect(dec.rows.find((x) => x.name === "Groceries")!.plannedCents).toBe(90000n);
  });

  it("writes every decision to the audit log", async () => {
    const actions = await as(owner, (tx) => tx`SELECT action FROM audit_log ORDER BY id`);
    const names = actions.map((a) => a.action as string);
    for (const a of ["budget.activate", "import.confirm", "review.run", "proposal.declined", "proposal.edited_accepted", "budget.version"]) {
      expect(names).toContain(a);
    }
  });

  it("puts a payee in a category for good with one choice", async () => {
    const r = await as(owner, async (tx, c) => {
      for (const d of ["2026-12-01", "2026-12-08"]) {
        await tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, source, fingerprint)
          VALUES (${tenant}, ${ids.account!}, ${d}, -1200, 'Corner Store', 'corner store', 'manual', ${"corner" + d})`;
      }
      const [t] = await tx`SELECT id FROM transactions WHERE payee = 'Corner Store' ORDER BY posted_date LIMIT 1`;
      const out = await categorizeTransaction(tx, c, { transactionId: t!.id as string, categoryId: ids.Groceries!, always: true });
      const left = await tx`SELECT count(*)::int AS n FROM transactions WHERE payee = 'Corner Store' AND category_id IS NULL`;
      const rules = await tx`SELECT payee_contains FROM categorization_rules WHERE category_id = ${ids.Groceries!}`;
      return { out, left: left[0]!.n, rules };
    });
    expect(r).toEqual({ out: { moved: 1 }, left: 0, rules: [{ payee_contains: "corner store" }] });
    expect(await code(as(viewer, (tx, c) => categorizeTransaction(tx, c, { transactionId: ids.account!, categoryId: null, always: false })))).toBe("FORBIDDEN");
  });
});

describe("downloads", () => {
  it("lists checkups newest first and reports one with the plan before and after", async () => {
    const list = await as(viewer, (tx) => listCheckups(tx, ids.budget!));
    expect(list).toHaveLength(3);
    expect(list[0]!.accepted).toBe(1);
    const r = await as(viewer, (tx, c) => checkupReport(tx, c, list[0]!.id));
    expect(r.budget).toEqual({ name: "Home 2026", year: 2026, mode: "personal" });
    expect(r.review).toMatchObject({ month: "2026-12", versionNo: 2, kind: "manual" });
    expect(r.per).toBe("month");
    expect(r.proposals.map((p) => [p.title.length > 0, p.status, p.fromCents, p.toCents, p.editedToCents])).toEqual([
      [true, "suppressed", 0n, 4500n, null],
      [true, "edited_accepted", 84000n, 93000n, 90000n],
    ]);
    expect(r.proposals[1]!.ruleText).toContain("Groceries averaged");
    // Sep to Nov: income 3 x $5,000 against 3 x $5,000; out 3 x ($1,500 + $800) planned against $1,500 + $930 spent each month.
    expect(r.summary).toEqual({
      period: "Sep to Nov 2026",
      lines: [
        { label: "Income", plannedCents: 1500000n, actualCents: 1500000n },
        { label: "Spending, bills and savings", plannedCents: 690000n, actualCents: 729000n },
      ],
      plannedIsYear: false,
      suggested: 2,
      accepted: 1,
      declined: 0,
      open: 0,
      inChangeCents: 0n,
      outChangeCents: 6000n,
      netCents: -6000n,
    });
    expect(r.plan).toEqual([
      {
        title: "Plan for Dec 2026",
        rows: [
          { label: "Groceries", kind: "variable", atCheckupCents: 84000n, nowCents: 90000n },
          { label: "Rent", kind: "fixed_bill", atCheckupCents: 150000n, nowCents: 150000n },
          { label: "Salary", kind: "income", atCheckupCents: 500000n, nowCents: 500000n },
        ],
      },
    ]);
  });

  it("answers not found for a checkup outside the workspace or a made up id", async () => {
    expect(await code(as(owner, (tx, c) => checkupReport(tx, c, "00000000-0000-0000-0000-000000000000")))).toBe("NOT_FOUND");
    expect(await code(as(owner, (tx, c) => checkupReport(tx, c, "not an id")))).toBe("NOT_FOUND");
  });

  it("exports the budget year with plan and actual per month, and every checkup change", async () => {
    const d = await as(viewer, (tx, c) => personalBudgetExport(tx, c, ids.budget!));
    expect(d.months[0]).toBe("2026-01");
    const g = d.categories.find((c) => c.name === "Groceries")!;
    expect(g.planned[10]).toBe(80000n);
    expect(g.planned[11]).toBe(90000n);
    expect(g.actual[10]).toBe(93000n);
    expect(g.actual[11]).toBe(2400n);
    const salary = d.categories.find((c) => c.name === "Salary")!;
    expect(salary.actual[9]).toBe(500000n);
    expect(d.checkups.map((p) => p.status)).toEqual(["suppressed", "edited_accepted", "suppressed", "replaced", "declined", "replaced"]);
  });

  it("exports transactions for a range of months, oldest first, and refuses a bad range", async () => {
    const rows = await as(viewer, (tx, c) => transactionsExport(tx, c, "2026-09", "2026-12"));
    expect(rows).toHaveLength(17);
    expect(rows[0]).toMatchObject({ date: "2026-09-01", payee: "ACME PAYROLL", account: "Checking", category: "Salary", amountCents: 500000n });
    expect(rows.filter((r) => r.category === null)).toHaveLength(3);
    expect(await as(viewer, (tx, c) => transactionsExport(tx, c, "2026-12", "2026-12"))).toHaveLength(2);
    expect(await code(as(viewer, (tx, c) => transactionsExport(tx, c, "2026-12", "2026-01")))).toBe("BAD_INPUT");
    expect(await code(as(viewer, (tx, c) => transactionsExport(tx, c, "2020-01", "2026-12")))).toBe("BAD_INPUT");
  });
});
