import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { readDelimited, readProfitAndLossByMonth } from "@livingbudget/ingest";
import { acceptBusinessProposal, businessPlanExport, callerIn, checkupReport, createBusinessBudget, createTenant, importBooks, declineProposal, LbError, runBusinessCheckup, signUp, type Caller } from "../src/index.js";

// The living business budget on a real database: books in, the lifted Werks checkup, accept
// and decline. Company, accounts and amounts are made up.

let db: TestDb;
let owner: string, tenant: string;
const ids: Record<string, string> = {};
const as = <T>(work: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => work(tx, await callerIn(tx, owner, tenant)));

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "none";
  } catch (e) {
    return e instanceof LbError ? e.code : `other: ${(e as Error).message}`;
  }
}

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "shop@example.test", name: "Made Up", password: "a long test password" }))!;
  tenant = await createTenant(db.app, owner, { mode: "business", name: "Made Up Landscaping", acceptTerms: true });
  await withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => {
    const [e] = await tx`INSERT INTO legal_entities (tenant_id, name) VALUES (${tenant}, 'Made Up Landscaping LLC') RETURNING id`;
    ids.entity = e!.id as string;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, entity_id, budget_year, name, status, activated_at)
      VALUES (${tenant}, 'business', ${ids.entity!}, 2026, 'Plan 2026', 'active', now()) RETURNING id`;
    ids.budget = b!.id as string;
    await tx`INSERT INTO business_budget_inputs (tenant_id, budget_id) VALUES (${tenant}, ${ids.budget!})`;
    await tx`INSERT INTO budget_divisions (tenant_id, budget_id, name, position, forecast_sales_cents)
      VALUES (${tenant}, ${ids.budget!}, 'Install', 1, 80000000), (${tenant}, ${ids.budget!}, 'Maintenance', 2, 40000000)`;
    const [line] = await tx`INSERT INTO budget_overhead_lines (tenant_id, budget_id, kind, name, amount_cents)
      VALUES (${tenant}, ${ids.budget!}, 'expense', 'Office rent', 2400000) RETURNING id`;
    ids.rentLine = line!.id as string;
    const acct = async (name: string, type: string) => {
      const [a] = await tx`INSERT INTO ledger_accounts (tenant_id, entity_id, name, type) VALUES (${tenant}, ${ids.entity!}, ${name}, ${type}) RETURNING id`;
      return a!.id as string;
    };
    ids.sales = await acct("Sales", "income");
    ids.rent = await acct("Office rent", "expense");
    ids.software = await acct("Software", "expense");
    await tx`INSERT INTO budget_account_maps (tenant_id, budget_id, target, target_id, account_id) VALUES (${tenant}, ${ids.budget!}, 'overhead_line', ${ids.rentLine!}, ${ids.rent!})`;
    const put = async (account: string, month: string, cents: bigint) =>
      tx`INSERT INTO ledger_monthly_totals (tenant_id, entity_id, account_id, month, net_cents) VALUES (${tenant}, ${ids.entity!}, ${account}, ${month}, ${cents})`;
    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, "0");
      await put(ids.sales!, `2025-${mm}-01`, -10000000n); // income is a credit: negative in the books
      await put(ids.rent!, `2025-${mm}-01`, 200000n);
      await put(ids.software!, `2025-${mm}-01`, 150000n);
      if (m <= 6) {
        await put(ids.sales!, `2026-${mm}-01`, -12000000n);
        await put(ids.rent!, `2026-${mm}-01`, 300000n);
        await put(ids.software!, `2026-${mm}-01`, 150000n);
      }
    }
  });
  // Billing writes entitlements as the owner role; the app only reads them.
  await db.owner`UPDATE entitlements SET plan = 'business_paid' WHERE tenant_id = ${tenant}`;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("business checkup", () => {
  let run: Awaited<ReturnType<typeof runBusinessCheckup>>;

  it("proposes sales, an over plan line and an unbudgeted account from the books", async () => {
    run = await as((tx, c) => runBusinessCheckup(tx, c, ids.budget!, "2026-07-10"));
    expect(run.view?.monthsDone).toBe(6);
    const rows = await as((tx) => tx`SELECT kind, key, from_cents, to_cents, target_type FROM proposals WHERE review_id = ${run.reviewId} ORDER BY key`);
    const byKind = Object.fromEntries(rows.map((r) => [r.kind, r]));
    expect(byKind.sales).toMatchObject({ from_cents: 120000000n, to_cents: 144000000n });
    expect(byKind.line).toMatchObject({ from_cents: 2400000n, to_cents: 3600000n, target_type: "overhead_line" });
    expect(byKind.new).toMatchObject({ from_cents: 0n, to_cents: 1800000n, target_type: "new_overhead_line" });
  });

  it("accepts sales across the divisions in proportion and writes a version", async () => {
    const id = run.proposals.find((p) => p.key.startsWith("sales"))?.id ?? (await as((tx) => tx`SELECT id FROM proposals WHERE review_id = ${run.reviewId} AND kind = 'sales'`))[0]!.id as string;
    const r = await as((tx, c) => acceptBusinessProposal(tx, c, id));
    expect(r.status).toBe("accepted");
    expect(r.versionNo).toBe(2);
    const divs = await as((tx) => tx`SELECT name, forecast_sales_cents FROM budget_divisions ORDER BY position`);
    expect(divs).toEqual([
      { name: "Install", forecast_sales_cents: 96000000n },
      { name: "Maintenance", forecast_sales_cents: 48000000n },
    ]);
  });

  it("adds the unbudgeted account as a mapped line with the person's amount", async () => {
    const [p] = await as((tx) => tx`SELECT id FROM proposals WHERE review_id = ${run.reviewId} AND kind = 'new'`);
    const r = await as((tx, c) => acceptBusinessProposal(tx, c, p!.id as string, { editedToCents: 2000000n }));
    expect(r.status).toBe("edited_accepted");
    const maps = await as((tx) => tx`SELECT l.amount_cents FROM budget_account_maps m JOIN budget_overhead_lines l ON l.id = m.target_id WHERE m.account_id = ${ids.software!}`);
    expect(maps).toEqual([{ amount_cents: 2000000n }]);
  });

  it("remembers a declined line and holds it back on the next checkup", async () => {
    const [p] = await as((tx) => tx`SELECT id FROM proposals WHERE review_id = ${run.reviewId} AND kind = 'line'`);
    await as((tx, c) => declineProposal(tx, c, p!.id as string));
    const again = await as((tx, c) => runBusinessCheckup(tx, c, ids.budget!, "2026-07-10"));
    const kinds = await as((tx) => tx`SELECT kind, status FROM proposals WHERE review_id = ${again.reviewId} ORDER BY kind`);
    expect(kinds).toEqual([{ kind: "line", status: "suppressed" }]);
    // The earlier review's proposals cannot be accepted any more.
    expect(await code(as((tx, c) => acceptBusinessProposal(tx, c, p!.id as string)))).toBe("CONFLICT");
  });

  it("reports the first checkup with sales and overhead before and after, and exports the plan and books", async () => {
    const r = await as((tx, c) => checkupReport(tx, c, run.reviewId));
    expect(r.per).toBe("year");
    expect(r.review).toMatchObject({ month: "2026-06", versionNo: 1 });
    expect(r.proposals.map((p) => [p.kind, p.status, p.editedToCents])).toEqual([
      ["sales", "accepted", null],
      ["new", "edited_accepted", 2000000n],
      ["line", "declined", null],
    ]);
    expect(r.plan[0]!.rows).toEqual([
      { label: "Install", kind: "sales", atCheckupCents: 80000000n, nowCents: 96000000n },
      { label: "Maintenance", kind: "sales", atCheckupCents: 40000000n, nowCents: 48000000n },
    ]);
    expect(r.plan[1]!.rows.map((x) => [x.label, x.atCheckupCents, x.nowCents])).toEqual([
      ["Office rent", 2400000n, 2400000n],
      ["Software", null, 2000000n],
    ]);

    // Plan at the checkup against the books Jan to Jun: sales 6 x $120,000; the mapped rent 6 x $3,000.
    expect(r.summary).toMatchObject({
      period: "Jan to Jun 2026",
      lines: [
        { label: "Sales", plannedCents: 120000000n, actualCents: 72000000n },
        { label: "Overhead", plannedCents: 2400000n, actualCents: 1800000n },
      ],
      plannedIsYear: true,
      suggested: 3,
      accepted: 2,
      declined: 1,
    });
    expect(r.summary.netCents).toBe(r.summary.inChangeCents - r.summary.outChangeCents);
    expect(r.summary.outChangeCents).toBe(2000000n);

    const d = await as((tx, c) => businessPlanExport(tx, c, ids.budget!));
    expect(d.entity).toBe("Made Up Landscaping LLC");
    expect(d.sales).toEqual([
      { name: "Install", cents: 96000000n },
      { name: "Maintenance", cents: 48000000n },
    ]);
    expect(d.overhead.find((l) => l.name === "Office rent")).toMatchObject({ cents: 2400000n, accounts: "Office rent" });
    const sales = d.books.accounts.find((a) => a.name === "Sales")!;
    expect(sales.type).toBe("income");
    expect(sales.amounts.slice(0, 7)).toEqual([12000000n, 12000000n, 12000000n, 12000000n, 12000000n, 12000000n, 0n]);
    expect(d.books.accounts.find((a) => a.name === "Office rent")!.amounts[0]).toBe(300000n);
    expect(d.checkups.length).toBeGreaterThanOrEqual(4);
  });

  it("stays closed on the Free plan", async () => {
    await db.owner`UPDATE entitlements SET plan = 'free' WHERE tenant_id = ${tenant}`;
    expect(await code(as((tx, c) => runBusinessCheckup(tx, c, ids.budget!, "2026-07-10")))).toBe("NOT_FOUND");
    await db.owner`UPDATE entitlements SET plan = 'business_paid' WHERE tenant_id = ${tenant}`;
  });

  it("sets up a budget and loads a profit and loss by month; a second company needs Multi-Entity", async () => {
    const csv = [",Jan 2026,Feb 2026", "Income,,", "Sales,\"9,000.00\",\"9,500.00\"", "Expenses,,", "Fuel,400.00,450.00", "Total Expenses,400.00,450.00"].join("\n");
    const pl = readProfitAndLossByMonth(readDelimited(csv));
    const r = await as(async (tx, c) => {
      const books = await importBooks(tx, c, { entityId: ids.entity!, fileName: "pl.csv", months: pl.months, rejected: pl.rejected.length });
      const again = await importBooks(tx, c, { entityId: ids.entity!, fileName: "pl.csv", months: pl.months, rejected: 0 });
      const fuel = await tx`SELECT t.net_cents FROM ledger_monthly_totals t JOIN ledger_accounts a ON a.id = t.account_id WHERE a.name = 'Fuel' ORDER BY month`;
      const made = await createBusinessBudget(tx, c, { entityName: "Made Up Landscaping LLC", year: 2027, divisions: [{ name: "Install", salesCents: 50000000n }] });
      return { books, again, fuel, made };
    });
    expect(r.books).toMatchObject({ accounts: 2, months: 4 });
    expect(r.again).toMatchObject({ accounts: 2, months: 4 });
    expect(r.fuel).toEqual([{ net_cents: 40000n }, { net_cents: 45000n }]);
    expect(r.made.entityId).toBe(ids.entity);
    expect(await code(as((tx, c) => createBusinessBudget(tx, c, { entityName: "Second Co", year: 2027, divisions: [{ name: "All work", salesCents: 0n }] })))).toBe("NOT_FOUND");
  });
});
