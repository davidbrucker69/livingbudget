import { billingState } from "@livingbudget/core";
import { basePrice, extraPrice, type PaidPlan } from "@livingbudget/connectors";
import { choosePlan, manageBilling } from "../money-actions";
import { ErrorNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant } from "@/lib/server";
import { stripe } from "@/lib/services";

const PLAN_NAME: Record<string, string> = {
  free: "Free",
  personal_paid: "Personal",
  business_paid: "Business",
  business_multi: "Multi-Entity",
};

const OFFER: Record<string, { plan: PaidPlan; points: string[] }[]> = {
  personal: [{ plan: "personal_paid", points: ["Linked bank accounts, 2 included", "Scheduled checkups", "Shared household members"] }],
  business: [
    { plan: "business_paid", points: ["Business budget from your books", "Living checkup of sales and overhead", "Scheduled checkups"] },
    { plan: "business_multi", points: ["Everything in Business", "More than one company"] },
  ],
};

const STATUS: Record<string, string> = { active: "Active", past_due: "Payment past due", paused: "Paused", canceled: "Ended" };

export default async function BillingPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; checkout?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const { state, mode } = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT mode FROM tenants`;
    return { state: await billingState(tx, c), mode: t!.mode as string };
  });
  const ready = !!stripe();
  const paid = state.plan !== "free";
  return (
    <>
      <h1>Plan and billing</h1>
      <ErrorNote error={q.error} />
      {q.checkout === "done" ? <p className="note">Thank you. Your plan turns on as soon as the payment is confirmed, usually within a minute.</p> : null}
      <div className="card">
        <div>
          Your plan: <strong>{PLAN_NAME[state.plan] ?? state.plan}</strong>
          {paid && state.interval ? <span className="muted"> ({state.interval === "year" ? "yearly" : "monthly"})</span> : null}
        </div>
        {paid ? (
          <div className="muted">
            {STATUS[state.status] ?? state.status}
            {state.periodEnd ? `. ${state.cancelAtPeriodEnd ? "Ends" : "Renews"} ${state.periodEnd.toLocaleDateString("en-US", { dateStyle: "medium" })}.` : "."}
          </div>
        ) : (
          <div className="muted">Free is free forever. Your budgets, imports and versions stay on every plan.</div>
        )}
        {mode === "personal" ? (
          <div className="muted">
            Linked bank accounts: {state.linkedAccounts}
            {state.extraAccounts ? `, ${state.extraAccounts} past the 2 included` : ""}
          </div>
        ) : null}
        {state.hasCustomer && state.canBill && ready ? (
          <form action={manageBilling.bind(null, tenant)} style={{ marginTop: 10 }}>
            <button type="submit" className="plain">
              Manage billing
            </button>
          </form>
        ) : null}
      </div>

      {!paid && state.canBill ? (
        ready ? (
          <div className="plans">
            {(OFFER[mode] ?? []).map((o) => (
              <div className="card" key={o.plan}>
                <h3>{PLAN_NAME[o.plan]}</h3>
                <div className="price">{usd(BigInt(basePrice(o.plan, "month").amountCents))}</div>
                <div className="muted">a month, or {usd(BigInt(basePrice(o.plan, "year").amountCents))} a year</div>
                <ul>
                  {o.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                  {o.plan === "personal_paid" ? (
                    <li>
                      Each extra linked account {usd(BigInt(extraPrice("month").amountCents))} a month ({usd(BigInt(extraPrice("year").amountCents))} a year on yearly)
                    </li>
                  ) : null}
                </ul>
                <form className="row" action={choosePlan.bind(null, tenant)}>
                  <input type="hidden" name="plan" value={o.plan} />
                  <button type="submit" name="interval" value="month">
                    Monthly
                  </button>
                  <button type="submit" name="interval" value="year" className="plain">
                    Yearly
                  </button>
                </form>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Paid plans open here once billing is set up.</p>
        )
      ) : null}
      {!state.canBill ? <p className="muted">Only an owner can change the plan.</p> : null}
      <p>
        <a href={`/app/${tenant}`}>Back</a>
      </p>
    </>
  );
}
