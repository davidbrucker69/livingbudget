import type { Metadata } from "next";
import { billingState } from "@livingbudget/core";
import { TRIAL_PERIOD_DAYS, basePrice, extraPrice, publicBilling, publicPlan, type PaidPlan } from "@livingbudget/connectors";
import { choosePlan, manageBilling } from "../money-actions";
import { ErrorNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant } from "@/lib/server";
import { stripe } from "@/lib/services";

export const metadata: Metadata = { title: "Plan and billing | Living Budget" };

const PLAN_NAME: Record<string, string> = {
  free: "Free",
  personal_paid: "Personal",
  business_paid: "Business",
  business_multi: "Multi-Entity",
};

const OFFER: Record<string, { plan: PaidPlan; points: string[] }[]> = {
  personal: [{ plan: "personal_paid", points: ["Automatic bank and card sync (coming soon; 2 accounts included)", "Scheduled checkups", "Shared household members"] }],
  business: [
    { plan: "business_paid", points: ["Business budget from your books", "Living checkup of sales and overhead", "Scheduled checkups"] },
    { plan: "business_multi", points: ["Everything in Business", "More than one company"] },
  ],
};

const STATUS: Record<string, string> = { active: "Active", past_due: "Payment past due", paused: "Paused", canceled: "Ended" };

export default async function BillingPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; checkout?: string; plan?: string; billing?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const chosen = publicPlan(q.plan);
  const chosenBilling = publicBilling(q.billing);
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
      {q.checkout === "done" ? <p className="note">Thank you. Your {TRIAL_PERIOD_DAYS}-day trial turns on as soon as checkout is confirmed, usually within a minute.</p> : null}
      {q.checkout === "canceled" ? <p className="note">Checkout was canceled. You can start the {TRIAL_PERIOD_DAYS}-day trial whenever you are ready. A card is required, and you will not be charged today.</p> : null}
      {chosen && chosenBilling ? (
        <p className="note">
          Chosen plan: {chosen.name}, {chosenBilling === "yearly" ? `${usd(BigInt(chosen.yearlyCents))} / year` : `${usd(BigInt(chosen.monthlyCents))} / month`}.
          Start the {TRIAL_PERIOD_DAYS}-day trial below. A card is required. After {TRIAL_PERIOD_DAYS} days the plan renews at that price unless you cancel.
        </p>
      ) : null}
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
          <div className="muted">
            {mode === "personal" ? "You are on Free. It needs no card and does not run out. When you want more, start" : "This workspace does not have a paid plan yet. Start"} a {TRIAL_PERIOD_DAYS}-day free trial below. The trial needs a card. After {TRIAL_PERIOD_DAYS} days the plan renews at the price you pick unless you cancel. Cancel anytime.
          </div>
        )}
        {mode === "personal" ? (
          <div className="muted">
            Linked bank accounts: {state.linkedAccounts}
            {state.extraAccounts ? `, ${state.extraAccounts} past the 2 included` : ""}
          </div>
        ) : null}
        <div className="billing-actions">
          <a className="btn-open-budget" href={`/app/${tenant}`}>
            Open my budget
          </a>
          {state.hasCustomer && state.canBill && ready ? (
            <form action={manageBilling.bind(null, tenant)}>
              <button type="submit" className="plain">
                Manage billing
              </button>
            </form>
          ) : null}
        </div>
      </div>

      {!paid && state.canBill ? (
        ready ? (
          <div className="plans">
            {(OFFER[mode] ?? []).map((o) => (
              <div className="card" key={o.plan}>
                <h3>{PLAN_NAME[o.plan]}</h3>
                <div className="price">{usd(BigInt(basePrice(o.plan, "month").amountCents))}</div>
                <div className="muted">
                  {TRIAL_PERIOD_DAYS}-day free trial, then {usd(BigInt(basePrice(o.plan, "month").amountCents))} a month or {usd(BigInt(basePrice(o.plan, "year").amountCents))} a year. Card required. Cancel anytime.
                </div>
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
                    Start trial, monthly
                  </button>
                  <button type="submit" name="interval" value="year" className="plain">
                    Start trial, yearly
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
