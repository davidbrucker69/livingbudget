import { adminPage } from "../gate";
import type { AdminSignInQuery } from "../sign-in";
import { adminWorkspaces } from "@livingbudget/core";
import { requireAdmin } from "@/lib/admin";
import { AdminNav } from "../nav";
import { WorkspaceTable } from "../workspace-table";

const FILTERS: [string, string][] = [
  ["", "All"],
  ["paid", "Paid"],
  ["past_due", "Past due"],
  ["free", "Free"],
];

export default async function AdminWorkspaces({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const p = await searchParams;
  const q = (p.q ?? "").trim().slice(0, 120);
  const show = FILTERS.some(([k]) => k === p.show) ? (p.show as string) : "";
  const g = await adminPage("/admin/workspaces", searchParams, null, q || show ? { search: q, show } : null);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const all = await adminWorkspaces(a, { search: q || null, limit: 500 });
  const rows = all.filter((w) => (show === "paid" ? w.plan !== "free" : show === "past_due" ? w.planStatus === "past_due" : show === "free" ? w.plan === "free" : true));
  return (
    <>
      <h1>Workspaces and billing</h1>
      <AdminNav current="/admin/workspaces" />
      <form className="admin-search card" action="/admin/workspaces">
        <label>
          Workspace name or a member&apos;s email
          <input name="q" type="search" defaultValue={q} />
        </label>
        <label>
          Show
          <select name="show" defaultValue={show}>
            {FILTERS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Find</button>
      </form>
      <p className="muted">
        {rows.length} workspace{rows.length === 1 ? "" : "s"}, newest first. Billing comes from Stripe&apos;s webhooks; card details stay at Stripe.
      </p>
      <WorkspaceTable rows={rows} />
    </>
  );
}
