import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { takeRateLimit } from "../src/index.js";

// Shared Postgres counters: a key may take `limit` hits in the window, then waits.
// Keys are stored hashed. Five refusals in 15 minutes is a burst, alerted at most hourly.

let db: TestDb;

beforeAll(async () => {
  db = await testDatabase();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const take = (key: string, limit = 3, windowSeconds = 60, bucket = "test") =>
  takeRateLimit(db.app, { bucket, key, limit, windowSeconds });

describe("shared rate limit", () => {
  it("allows hits up to the limit and refuses the next one", async () => {
    const key = "allow-" + Math.random();
    for (let i = 0; i < 3; i++) expect((await take(key)).allowed).toBe(true);
    const over = await take(key);
    expect(over.allowed).toBe(false);
    expect(over.burst).toBe(false);
  });

  it("does not share a window across keys or buckets", async () => {
    const a = "split-a-" + Math.random();
    const b = "split-b-" + Math.random();
    for (let i = 0; i < 3; i++) await take(a);
    expect((await take(a)).allowed).toBe(false);
    expect((await take(b)).allowed).toBe(true);
    expect((await take(a, 3, 60, "other")).allowed).toBe(true);
  });

  it("lets the key through after the window", async () => {
    const key = "window-" + Math.random();
    for (let i = 0; i < 3; i++) await take(key, 3, 60);
    expect((await take(key, 3, 60)).allowed).toBe(false);
    await db.owner`UPDATE rate_limit_hits SET created_at = created_at - interval '2 minutes'`;
    expect((await take(key, 3, 60)).allowed).toBe(true);
  });

  it("marks a burst after five refusals and asks to alert once", async () => {
    const key = "burst-" + Math.random();
    for (let i = 0; i < 2; i++) await take(key, 2, 60, "burst");
    const refusals = [];
    for (let i = 0; i < 5; i++) refusals.push(await take(key, 2, 60, "burst"));
    expect(refusals.every((r) => !r.allowed)).toBe(true);
    expect(refusals.slice(0, 4).every((r) => !r.burst)).toBe(true);
    expect(refusals[4]).toMatchObject({ allowed: false, burst: true, alert: true });
    const again = await take(key, 2, 60, "burst");
    expect(again).toMatchObject({ allowed: false, burst: true, alert: false });
  });

  it("stores hashes only, and the app cannot read the tables", async () => {
    const key = "203.0.113.44";
    await take(key, 5, 60, "hash");
    const rows = await db.owner`SELECT bucket, key_hash FROM rate_limit_hits WHERE bucket = 'hash'`;
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain("203.0.113");
    await expect(db.app`SELECT * FROM rate_limit_hits`).rejects.toThrow(/permission denied/);
    await expect(db.app`SELECT * FROM rate_limit_refusals`).rejects.toThrow(/permission denied/);
    await expect(db.app`SELECT * FROM rate_limit_alerts`).rejects.toThrow(/permission denied/);
  });

  it("many takes at once cannot slip past the limit", async () => {
    const key = "race-" + Math.random();
    const all = await Promise.all(Array.from({ length: 12 }, () => take(key, 5, 60, "race")));
    expect(all.filter((r) => r.allowed)).toHaveLength(5);
  });

  it("fails open with a log when the limiter function is missing", async () => {
    const errors: string[] = [];
    const spy = console.error;
    console.error = (msg?: unknown) => {
      errors.push(String(msg ?? ""));
    };
    try {
      await db.owner`DROP FUNCTION lb_rate_limit_take(text, text, integer, integer)`;
      const r = await take("missing-fn-" + Math.random());
      expect(r).toEqual({ allowed: true, burst: false, alert: false });
      expect(errors.some((l) => l.includes("rate_limit_unavailable"))).toBe(true);
      expect(errors.join("\n")).not.toMatch(/missing-fn/);
    } finally {
      console.error = spy;
    }
  });
});
