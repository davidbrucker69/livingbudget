import { myTenants } from "@livingbudget/core";
import { createTenantAction, signOutAction } from "../actions";
import { ErrorNote } from "@/lib/error";
import { requireUser, sql } from "@/lib/server";

export default async function MyBudgets({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { userId } = await requireUser();
  const { error } = await searchParams;
  const tenants = await myTenants(sql(), userId);
  return (
    <>
      <h1>My budgets</h1>
      <ErrorNote error={error} />
      {tenants.length === 0 ? <p className="muted">Nothing here yet. Start a household or a business below.</p> : null}
      {tenants.map((t) => (
        <div className="card" key={t.tenantId}>
          <a href={`/app/${t.tenantId}`}>{t.name}</a> <span className="muted">({t.mode === "business" ? "business" : "household"})</span>
        </div>
      ))}
      <h2>Start a new one</h2>
      <form className="stack" action={createTenantAction}>
        <label>
          Name
          <input name="name" required maxLength={120} placeholder="Our household" />
        </label>
        <label>
          Kind
          <select name="mode" defaultValue="personal">
            <option value="personal">Household</option>
            <option value="business">Business</option>
          </select>
        </label>
        <label>
          Time zone
          <input name="timezone" defaultValue="America/Chicago" />
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" name="terms" required /> I agree to the Terms of Service and Privacy Policy. Usage is measured, and figures join anonymous
          totals unless turned off.
        </label>
        <button type="submit">Start</button>
      </form>
      <form action={signOutAction} style={{ marginTop: 24 }}>
        <button className="plain" type="submit">
          Sign out
        </button>
      </form>
    </>
  );
}
