import { canChangeDataSharing, dataSharing, tenantPostalCode } from "@livingbudget/core";
import { saveDataSharing, savePostalCode } from "../money-actions";
import { ErrorNote } from "@/lib/error";
import { inTenant } from "@/lib/server";

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const { sharing, canChange, postalCode } = await inTenant(tenant, async (tx, c) => ({
    sharing: await dataSharing(tx),
    canChange: canChangeDataSharing(c),
    postalCode: await tenantPostalCode(tx),
  }));
  return (
    <>
      <h1>Account settings</h1>
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note}</p> : null}
      <div className="card">
        <h2 id="postal-code">ZIP code</h2>
        <p>Optional. Used only for anonymous regional spending totals.</p>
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
      <p>
        <a href={`/app/${tenant}`}>Back to your budget</a>
      </p>
    </>
  );
}
