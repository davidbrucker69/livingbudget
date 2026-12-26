import type { Metadata } from "next";
import { canChangeDataSharing, canExportTenant, dataSharing, tenantPostalCode } from "@livingbudget/core";
import { closeTenantAction } from "@/app/account/actions";
import { saveDataSharing, savePostalCode, saveTenantName } from "../money-actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { inTenant } from "@/lib/server";

export const metadata: Metadata = { title: "Account settings | Living Budget" };

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const { sharing, canChange, postalCode, canExport, owner, name, mode } = await inTenant(tenant, async (tx, c) => ({
    sharing: await dataSharing(tx),
    canChange: canChangeDataSharing(c),
    postalCode: await tenantPostalCode(tx),
    canExport: canExportTenant(c),
    owner: c.role === "owner",
    name: ((await tx`SELECT name FROM tenants`)[0]?.name as string | undefined) ?? "this budget",
    mode: (await tx`SELECT mode FROM tenants`)[0]?.mode as string | undefined,
  }));
  return (
    <>
      <h1>Account settings</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <div className="card">
        <h2 id="name">Name</h2>
        {canChange ? (
          <form className="stack" action={saveTenantName.bind(null, tenant)}>
            <label>
              Name of this {mode === "business" ? "business" : "household"}
              <input name="name" required maxLength={120} defaultValue={name} />
            </label>
            <button type="submit">Save name</button>
          </form>
        ) : (
          <>
            <p>
              Now: <strong>{name}</strong>
            </p>
            <p className="muted">Only an owner or co-owner can change this.</p>
          </>
        )}
      </div>
      <div className="card">
        <h2 id="postal-code">ZIP code</h2>
        {canChange ? (
          <form className="stack" action={savePostalCode.bind(null, tenant)}>
            <label>
              ZIP code
              <input name="postalCode" autoComplete="postal-code" maxLength={16} placeholder="66062" defaultValue={postalCode ?? ""} />
            </label>
            <button type="submit">Save ZIP code</button>
          </form>
        ) : (
          <p>
            Now: <strong>{postalCode ?? "None"}</strong>
          </p>
        )}
        {!canChange ? <p className="muted">Only an owner or co-owner can change this.</p> : null}
      </div>
      <div className="card">
        <h2 id="anonymous-totals">Anonymous totals</h2>
        <p>
          When this is on, this budget&apos;s figures may be counted in anonymous totals, such as the typical grocery
          spend for a household. They are never shown with your name, email, payees, account numbers or notes. Product usage (which screens were used) is collected either way. See the <a href="/privacy">privacy policy</a>.
        </p>
        <p>
          Now: <strong>{sharing.anonymousAggregates ? "On" : "Off"}</strong>
          {sharing.updatedAt ? <span className="muted"> (changed {sharing.updatedAt.toLocaleDateString("en-US", { dateStyle: "medium" })})</span> : null}
        </p>
        {canChange ? (
          <form action={saveDataSharing.bind(null, tenant)}>
            <input type="hidden" name="on" value={sharing.anonymousAggregates ? "0" : "1"} />
            <button type="submit">{sharing.anonymousAggregates ? "Turn off anonymous totals" : "Turn on anonymous totals"}</button>
          </form>
        ) : (
          <p className="muted">Only an owner or co-owner can change this.</p>
        )}
      </div>
      {canExport ? (
        <div className="card">
          <h2 id="download">Download all data</h2>
          <p>
            Every record in {name}, as one JSON file: accounts, categories, transactions, budgets and their versions, checkups and decisions, and the history log. <a href={`/app/${tenant}/export-all`}>Download all data</a>
          </p>
        </div>
      ) : null}
      {owner ? (
        <div className="card">
          <h2 id="close">Close this budget</h2>
          <p>
            Closing {name} deletes every record in it for everyone in it. Any paid plan is canceled right away with no further charges, and bank links are removed. This cannot be undone, so download the data first if you want a copy.
          </p>
          <form className="stack" action={closeTenantAction.bind(null, tenant)}>
            <label>
              Your password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button type="submit" className="danger">
              Close and delete {name}
            </button>
          </form>
        </div>
      ) : null}
      <p>
        <a href={`/app/${tenant}`}>Back to your budget</a>
      </p>
    </>
  );
}
