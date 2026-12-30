import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { bankLinks, bankMfaState } from "@livingbudget/core";
import { syncNow, toggleAccountSync, unlink } from "../money-actions";
import { LinkButton } from "./link-button";
import { ErrorNote, StatusNote } from "@/lib/error";
import { inTenant, requireUser, sql } from "@/lib/server";
import { bankDeps } from "@/lib/services";

export const metadata: Metadata = { title: "Linked banks | Living Budget" };

const TYPE: Record<string, string> = { checking: "Checking", savings: "Savings", credit_card: "Credit card", loan: "Loan", investment: "Investment", other: "Other" };

export default async function BanksPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const user = await requireUser();
  const state = await bankMfaState(sql(), user.userId, user.token);
  const data = await inTenant(tenant, async (tx, c) => {
    const canLink = c.features.has("bank_link") && (c.role === "owner" || c.role === "co_owner" || c.role === "editor");
    if (state !== "ok" && canLink) return { links: [], allowed: false, gate: true };
    return { links: await bankLinks(tx), allowed: c.features.has("bank_link"), gate: false };
  });
  if (data.gate) redirect("/bank-two-step?tenant=" + encodeURIComponent(tenant));
  const { links, allowed } = data;
  const ready = !!bankDeps();
  return (
    <>
      <h1>Linked banks</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <p className="muted">
        Your bank sign in goes to Plaid, never to us. Access is read only: nothing here can move money. Pending charges show up once they post.
      </p>
      <p className="note">
        Automatic bank and card sync is coming soon while Plaid finishes Production review. Until then, you can{" "}
        <a href={`/app/${tenant}/import`}>import CSV, Excel, OFX, QFX, or QIF files</a> right away.
      </p>
      {!allowed ? (
        <p>
          Linked banks come with the Personal plan. <a href={`/app/${tenant}/billing`}>See plans</a>. You can still <a href={`/app/${tenant}/import`}>import a bank file</a> on Free.
        </p>
      ) : !ready ? (
        <p className="muted">Bank linking opens here once it is set up.</p>
      ) : (
        <p>
          <LinkButton tenant={tenant} label="Link a bank" />
        </p>
      )}

      {links.map((l) => (
        <div className="card" key={l.id}>
          <div>
            <strong>{l.institution}</strong>{" "}
            {l.status === "needs_relink" ? (
              <span className="bad">Needs you to sign in again</span>
            ) : (
              <span className="muted">{l.lastSyncAt ? `Updated ${l.lastSyncAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}` : "Not updated yet"}</span>
            )}
          </div>
          <table>
            <tbody>
              {l.accounts.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.name}
                    {a.mask ? <span className="muted"> ending {a.mask}</span> : null}
                  </td>
                  <td className="muted hide">{TYPE[a.type] ?? a.type}</td>
                  <td className="num">
                    {allowed ? (
                      <form action={toggleAccountSync.bind(null, tenant)}>
                        <input type="hidden" name="account" value={a.id} />
                        <input type="hidden" name="on" value={a.syncOn ? "0" : "1"} />
                        <button type="submit" className="plain">
                          {a.syncOn ? "Stop syncing" : "Sync this account"}
                        </button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {allowed && ready ? (
            <div className="row" style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              {l.status === "needs_relink" ? <LinkButton tenant={tenant} connectionId={l.id} label="Sign in again" /> : null}
              <form action={syncNow.bind(null, tenant)}>
                <input type="hidden" name="connection" value={l.id} />
                <button type="submit" className="plain">
                  Update now
                </button>
              </form>
              <form action={unlink.bind(null, tenant)}>
                <input type="hidden" name="connection" value={l.id} />
                <button type="submit" className="plain">
                  Unlink
                </button>
              </form>
            </div>
          ) : ready ? (
            // Disconnecting stays available after a paid plan ends. Syncing and linking do not.
            <div className="row" style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              <form action={unlink.bind(null, tenant)}>
                <input type="hidden" name="connection" value={l.id} />
                <button type="submit" className="plain">
                  Unlink
                </button>
              </form>
            </div>
          ) : null}
        </div>
      ))}
      <p>
        <a href={`/app/${tenant}`}>Back</a>
      </p>
    </>
  );
}
