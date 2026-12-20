import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { adjustGoal, callerIn, closeGoal, createGoal, createTenant, listGoals, scheduleGoal, setCommitmentLock, signUp, updateGoal, type Caller } from "../src/index.js";

// Savings goals: saved = start + category money since the start + recorded amounts; the pace
// over full months; a monthly schedule from the engine's figure; reached and stopped. Made up data.

let db: TestDb;
let owner: string, viewer: string, home: string, acct: string;
const today = "2026-12-20";
const as = <T>(userId: string, fn: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { userId, tenantId: home }, async (tx) => fn(tx, await callerIn(tx, userId, home)));

async function move(day: string, cents: number, category: string, extra: { transfer?: boolean } = {}) {
  await db.owner`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, category_id, fingerprint, source, transfer)
    VALUES (${home}, ${acct}, ${day}, ${-cents}, 'To savings', ${category}, ${`fp-${Math.random()}`}, 'manual', ${extra.transfer ?? false})`;
}

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@goals.test", name: "Pat", password: "a long test password" }))!;
  viewer = (await signUp(db.app, { email: "viewer@goals.test", name: null, password: "a long test password" }))!;
  home = await createTenant(db.app, owner, { mode: "personal", name: "Home", acceptTerms: true });
  await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${home}, 'viewer')`;
  const [a] = await db.owner`INSERT INTO accounts (tenant_id, name) VALUES (${home}, 'Checking') RETURNING id`;
  acct = a!.id as string;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

let trip: string;
describe("goals", () => {
  it("creates a goal with its own goal category, and only editors may", async () => {
    trip = await as(owner, (tx, c) => createGoal(tx, c, { name: "Trip", targetCents: 300_000n, targetDate: "2027-06-30", alreadySavedCents: 60_000n }, "2026-09-01"));
    const [cat] = await db.owner`SELECT c.kind, c.name FROM savings_goals g JOIN categories c ON c.id = g.category_id WHERE g.id = ${trip}`;
    expect(cat).toMatchObject({ kind: "goal", name: "Trip" });
    await expect(as(viewer, (tx, c) => createGoal(tx, c, { name: "X", targetCents: 1n }, today))).rejects.toThrow(/owner or editor/);
    await expect(as(owner, (tx, c) => createGoal(tx, c, { name: "Old", targetCents: 100n, targetDate: "2026-01-01" }, today))).rejects.toThrow(/from today/);
    const [fun] = await db.owner`INSERT INTO categories (tenant_id, name, kind) VALUES (${home}, 'Fun', 'variable') RETURNING id`;
    await expect(as(owner, (tx, c) => createGoal(tx, c, { name: "Fun goal", targetCents: 100n, categoryId: fun!.id as string }, today))).rejects.toThrow(/savings or goal/);
  });

  it("adds category money since the start and recorded amounts, and paces over full months", async () => {
    const [g] = await db.owner`SELECT category_id FROM savings_goals WHERE id = ${trip}`;
    const cat = g!.category_id as string;
    await move("2026-08-15", 99_900, cat); // before the start: not counted
    await move("2026-09-05", 40_000, cat);
    await move("2026-10-05", 40_000, cat);
    await move("2026-11-05", 30_000, cat);
    await move("2026-11-06", 5_000, cat, { transfer: true }); // marked transfer: not counted
    await move("2026-12-05", 40_000, cat);
    await as(owner, (tx, c) => adjustGoal(tx, c, trip, 10_000n, "2026-11-20", "cash from birthday"));
    const [row] = await as(owner, (tx) => listGoals(tx, today));
    expect(row).toMatchObject({ name: "Trip", savedCents: 220_000n, paceMonths: 3, status: "active", schedule: null });
    // Sep 40,000; Oct 40,000; Nov 40,000 (30,000 + 10,000 by hand): pace 40,000.
    expect(row!.pace).toMatchObject({ remainingCents: 80_000n, pct: 73, monthsLeft: 6, monthlyNeededCents: 13_334n, paceCents: 40_000n, status: "on_track", projectedMonth: "2027-02" });
  });

  it("sets a monthly schedule from the engine's figure, follows edits, and keeps a locked one", async () => {
    expect(await as(owner, (tx, c) => scheduleGoal(tx, c, trip, today))).toBe(13_334n);
    const [s] = await db.owner`SELECT kind, amount_cents, frequency, to_char(starts_on, 'YYYY-MM-DD') AS s, to_char(ends_on, 'YYYY-MM-DD') AS e FROM commitments WHERE id = (SELECT schedule_id FROM savings_goals WHERE id = ${trip})`;
    expect(s).toMatchObject({ kind: "goal_schedule", amount_cents: 13_334n, frequency: "monthly", s: "2027-01-01", e: "2027-06-30" });
    await as(owner, (tx, c) => updateGoal(tx, c, trip, { name: "Big trip", targetCents: 340_000n, targetDate: "2027-06-30", alreadySavedCents: 60_000n }, today));
    expect(await as(owner, (tx, c) => scheduleGoal(tx, c, trip, today))).toBe(20_000n);
    const [row] = await as(owner, (tx) => listGoals(tx, today));
    await as(owner, (tx, c) => setCommitmentLock(tx, c, row!.schedule!.id, true));
    await expect(as(owner, (tx, c) => scheduleGoal(tx, c, trip, today))).rejects.toThrow(/locked/);
  });

  it("marks reached, which ends the schedule and frees the category for a new goal", async () => {
    await as(owner, (tx, c) => closeGoal(tx, c, trip, "reached"));
    const [row] = await as(owner, (tx) => listGoals(tx, today));
    expect(row).toMatchObject({ status: "reached", schedule: null });
    const [s] = await db.owner`SELECT active, locked FROM commitments WHERE kind = 'goal_schedule' AND tenant_id = ${home}`;
    expect(s).toMatchObject({ active: false, locked: false });
    await expect(as(owner, (tx, c) => adjustGoal(tx, c, trip, 100n, today))).resolves.toBeUndefined();
    await as(owner, (tx, c) => closeGoal(tx, c, trip, "stopped"));
    expect(await as(owner, (tx) => listGoals(tx, today))).toEqual([]);
    const [g] = await db.owner`SELECT category_id FROM savings_goals WHERE id = ${trip}`;
    await as(owner, (tx, c) => createGoal(tx, c, { name: "Next trip", targetCents: 100_000n, categoryId: g!.category_id as string }, today));
    const audit = await db.owner`SELECT action FROM audit_log WHERE tenant_id = ${home} AND target_type = 'goal' ORDER BY id`;
    expect(audit.map((r) => r.action)).toEqual(["goal.create", "goal.adjust", "goal.schedule", "goal.update", "goal.schedule", "goal.reached", "goal.adjust", "goal.stop", "goal.create"]);
  });
});
