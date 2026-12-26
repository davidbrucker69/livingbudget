import type { Metadata } from "next";
import { budgetsList, listPluginSites } from "@livingbudget/core";
import { ErrorNote, StatusNote } from "@/lib/error";
import { inTenant } from "@/lib/server";
import { stripe } from "@/lib/services";
import { addSite, buyPro, changeSite, removeSite } from "./actions";
import { NewSiteForm } from "./new-site-form";

export const metadata: Metadata = { title: "WordPress and WooCommerce | Living Budget" };

export const dynamic = "force-dynamic";

const when = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "not yet");

export default async function WordPress({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string; checkout?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT mode FROM tenants`;
    return { mode: t!.mode as string, plan: c.plan, list: await listPluginSites(tx, c), budgets: await budgetsList(tx) };
  });
  const budgets = data.budgets.map((b) => ({ id: b.id, label: `${b.name} (${b.year})` }));
  const included = data.plan === "business_paid" || data.plan === "business_multi";
  const canBuy = data.mode === "business" && data.list.canManage && !included && data.plan !== "plugin_pro" && !!stripe();
  return (
    <>
      <h1>WordPress and WooCommerce</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      {q.checkout === "done" ? <p className="note">Thanks. Pro turns on for your sites as soon as the payment goes through.</p> : null}
      <p>
        The Living Budget plugin shows your budget and its checkup inside WordPress, and on a WooCommerce store it sends your orders here as sales.
        <a href="/downloads/living-budget.zip">Download the plugin</a>, add it in WordPress under Plugins, Add Plugin, Upload Plugin, then give it a site key from
        this page. <a href="/wordpress">See the steps</a>.
      </p>
      <p className="muted">
        The key stays on your WordPress server and is never sent to a browser. The plugin acts with your role here, and every checkup and decision runs in
        Living Budget.
      </p>

      <h2>Plan</h2>
      <p>
        {included
          ? "Pro is included with your plan for one site."
          : data.plan === "plugin_pro"
            ? `You have Pro for ${data.list.proAllowance} site${data.list.proAllowance === 1 ? "" : "s"}.`
            : "Your sites use the free plugin: a checkup on demand, your budget versions, and this month's and last month's store orders."}{" "}
        Pro adds scheduled checkups, explanations, store sales in your business budget and 24 months of order history. Pro is $99.00 per site per year, or
        included with Business.
      </p>
      {canBuy ? (
        <form className="row" action={buyPro.bind(null, tenant)}>
          <label>
            Sites <input name="sites" type="number" min={1} max={100} defaultValue={1} style={{ width: 80 }} />
          </label>
          <button type="submit">Get Pro, $99.00 per site per year</button>
        </form>
      ) : null}

      <h2>Sites</h2>
      {data.list.sites.length === 0 ? <p className="muted">No site is connected.</p> : null}
      {data.list.sites.map((s) => (
        <div className="card" key={s.id}>
          <strong>{s.name}</strong> <span className="muted">{s.pro ? "Pro" : "Free"}</span>
          <p className="muted">
            {s.siteUrl} · key {s.keyHint}… · last heard from {when(s.lastSeenAt)}
            {s.pluginVersion ? ` · plugin ${s.pluginVersion}` : ""} · {s.orders} store order{s.orders === 1 ? "" : "s"}
          </p>
          {data.list.canManage ? (
            <>
              <form action={changeSite.bind(null, tenant)}>
                <input type="hidden" name="site" value={s.id} />
                <label>
                  Budget to show
                  <select name="budget" defaultValue={s.budgetId ?? ""}>
                    <option value="">None</option>
                    {budgets.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="row">
                  <input type="checkbox" name="decide" defaultChecked={s.allowDecisions} /> Site admins may accept or decline suggestions in WordPress
                </label>
                <button type="submit" className="plain">
                  Save
                </button>
              </form>
              <form action={removeSite.bind(null, tenant)}>
                <input type="hidden" name="site" value={s.id} />
                <button type="submit" className="plain">
                  Disconnect this site
                </button>
              </form>
            </>
          ) : null}
        </div>
      ))}
      {data.list.canManage ? <NewSiteForm action={addSite.bind(null, tenant)} budgets={budgets} /> : <p className="muted">Only an owner can connect a site.</p>}
      <p>
        <a href={`/app/${tenant}`}>Back</a>
      </p>
    </>
  );
}
