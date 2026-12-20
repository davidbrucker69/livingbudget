import { asUser } from "@livingbudget/db";
import { myTenants } from "@livingbudget/core";
import { publicBilling, publicPlan } from "@livingbudget/connectors";
import { createTenantAction, signOutAction } from "../actions";
import { InstallApp } from "../components/pwa";
import { ErrorNote } from "@/lib/error";
import { requireUser, sql } from "@/lib/server";

export default async function MyBudgets({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; plan?: string; billing?: string; note?: string }>;
}) {
  const { userId } = await requireUser();
  const q = await searchParams;
  const tenants = await myTenants(sql(), userId);
  const [me] = await asUser(sql(), userId, (tx) => tx`SELECT email_confirmed_at FROM users WHERE id = ${userId}`);
  const plan = publicPlan(q.plan);
  const billing = publicBilling(q.billing);
  const defaultMode = plan?.mode ?? "personal";
  return (
    <>
      <h1>My budgets</h1>
      <InstallApp />
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note.slice(0, 200)}</p> : null}
      {me && !me.email_confirmed_at ? (
        <p className="note">
          Please confirm your email with the link we sent you. <a href="/account#security">Send it again</a>
        </p>
      ) : null}
      {plan && billing ? (
        <p className="note">
          Chosen plan: {plan.name}, {billing}. After you start this {plan.mode === "business" ? "business" : "household"}, checkout opens for the 30-day trial.
        </p>
      ) : null}
      {tenants.length === 0 ? <p className="muted">Nothing here yet. Start a household or a business below.</p> : null}
      {tenants.map((t) => (
        <div className="card" key={t.tenantId}>
          <a href={`/app/${t.tenantId}`}>{t.name}</a> <span className="muted">({t.mode === "business" ? "business" : "household"})</span>
        </div>
      ))}
      <h2>Start a new one</h2>
      <form className="stack" action={createTenantAction}>
        {plan ? <input type="hidden" name="plan" value={plan.id} /> : null}
        {billing ? <input type="hidden" name="billing" value={billing} /> : null}
        <label>
          Name
          <input name="name" required maxLength={120} placeholder={defaultMode === "business" ? "Our shop" : "Our household"} />
        </label>
        <label>
          Kind
          <select name="mode" defaultValue={defaultMode}>
            <option value="personal">Household</option>
            <option value="business">Business</option>
          </select>
        </label>
        <label>
          Time zone
          <input name="timezone" defaultValue="America/Chicago" />
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" name="terms" required /> I agree to the <a href="/terms">Terms of Service</a> and{" "}
          <a href="/privacy">Privacy Policy</a>.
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
