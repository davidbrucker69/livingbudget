import type { AdminWorkspaceRow } from "@livingbudget/core";
import { planName, stripeCustomerUrl, when } from "@/lib/admin";
import type { AdminListState } from "@/lib/admin-list";
import { RowArchive, RowCheck, SortHead } from "./clean-up";

const BANK: Record<AdminWorkspaceRow["bank"], string> = { yes: "Yes", no: "No", needs_relink: "Needs relink" };

function billing(w: AdminWorkspaceRow): string {
  if (w.plan === "free") return "Free";
  const parts = [planName(w.plan), w.billingInterval === "year" ? "yearly" : w.billingInterval === "month" ? "monthly" : null, w.stripeStatus ?? w.planStatus].filter(Boolean);
  return parts.join(", ");
}

/**
 * Workspaces with plan, billing state, bank link (yes or no only) and last checkup. No figures.
 * With list, inside a BulkForm: sortable headings, and rows to tick, archive or restore.
 */
export function WorkspaceTable({ rows, showRole = false, list }: { rows: (AdminWorkspaceRow & { archived?: boolean })[]; showRole?: boolean; list?: AdminListState }) {
  const head = (label: string, sort: string, first: "asc" | "desc" = "asc", num = false) =>
    list ? (
      <SortHead kind="workspaces" state={list} sort={sort} first={first} num={num}>
        {label}
      </SortHead>
    ) : (
      <th className={num ? "num" : undefined}>{label}</th>
    );
  if (!rows.length) return <p className="muted">No workspaces.</p>;
  return (
    <div className="admin-table">
      <table>
        <thead>
          <tr>
            {list ? <th aria-label="Select" /> : null}
            {head("Workspace", "name")}
            <th>Kind</th>
            {showRole ? <th>Role</th> : head("Owner", "owner")}
            <th>Plan and billing</th>
            <th>Renews or ends</th>
            <th>Bank linked</th>
            {head("Last checkup", "last_checkup", "desc")}
            {head("People", "members", "desc", true)}
            {head("Created", "created", "desc")}
            {list ? <th aria-label="Archive" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((w) => (
            <tr key={w.id}>
              {list ? <RowCheck id={w.id} label={w.name} /> : null}
              <td>
                {w.name}
                {w.archived ? <span className="muted"> (archived)</span> : null}
              </td>
              <td>{w.mode === "business" ? "Business" : w.mode === "personal" ? "Personal" : "Partner"}</td>
              {showRole ? <td>{w.role?.replace("_", "-") ?? ""}</td> : <td>{w.ownerEmail ?? ""}</td>}
              <td>
                {billing(w)}
                {w.stripeCustomerId ? (
                  <>
                    {" "}
                    <a href={stripeCustomerUrl(w.stripeCustomerId)} target="_blank" rel="noopener noreferrer">
                      Stripe
                    </a>
                  </>
                ) : null}
              </td>
              <td>{w.currentPeriodEnd ? `${w.cancelAtPeriodEnd ? "Ends" : "Renews"} ${when(w.currentPeriodEnd)}` : ""}</td>
              <td>{BANK[w.bank]}</td>
              <td>{w.lastCheckupAt ? `${when(w.lastCheckupAt)} (${w.lastCheckupKind}${w.lastCheckupState === "failed" ? ", failed" : ""})` : "None"}</td>
              <td className="num">{w.members}</td>
              <td>{when(w.createdAt)}</td>
              {list ? <RowArchive id={w.id} label={w.name} archived={Boolean(w.archived)} off={w.plan === "free" ? undefined : "Paid"} /> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
