import type { Metadata } from "next";
import { listAssistantConnections, SCOPE_LABELS, type AssistantScope } from "@livingbudget/core";
import { ErrorNote, StatusNote } from "@/lib/error";
import { resourceUrl } from "@/lib/assistant";
import { inTenant } from "@/lib/server";
import { revokeAssistant } from "../assistant-actions";
import { assistantListings } from "@/lib/assistant-listings";
import { ConnectAssistants } from "./connect-assistants";

export const metadata: Metadata = { title: "Connected assistants | Living Budget" };

export const dynamic = "force-dynamic";

const when = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "not yet");

export default async function Assistants({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => ({ caller: c, rows: await listAssistantConnections(tx, c) }));
  return (
    <>
      <h1>Connected assistants</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <ConnectAssistants listings={assistantListings()} />
      <h2>Set up by hand</h2>
      <p>
        You can use Living Budget from an AI assistant by adding a custom connector. Use this address as the connector address, then sign in
        here when it asks:
      </p>
      <p className="card assistant-address">
        <code>{resourceUrl()}</code>
      </p>
      <p className="muted">
        An assistant can read your budget and run a checkup. It cannot change your budget: when you tell it to accept or decline a suggestion, it gives
        you a link to confirm here.
      </p>
      <h2>Connections</h2>
      {data.rows.length === 0 ? <p className="muted">No assistant is connected.</p> : null}
      {data.rows.map((r) => (
        <div className="card" key={r.id}>
          <strong>{r.clientName}</strong> {r.mine ? null : <span className="muted">(connected by another member)</span>}
          <ul>
            {r.scopes.map((s) => (
              <li key={s}>{SCOPE_LABELS[s as AssistantScope] ?? s}</li>
            ))}
          </ul>
          <p className="muted">
            Connected {when(r.createdAt)}. Last used {when(r.lastUsedAt)}.
          </p>
          <form action={revokeAssistant.bind(null, tenant)}>
            <input type="hidden" name="connection" value={r.id} />
            <button className="plain" type="submit">
              End this connection
            </button>
          </form>
        </div>
      ))}
    </>
  );
}
