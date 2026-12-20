import type { AdminWorkspaceRow } from "@livingbudget/core";
import { planName, stripeCustomerUrl, when } from "@/lib/admin";

const BANK: Record<AdminWorkspaceRow["bank"], string> = { yes: "Yes", no: "No", needs_relink: "Needs relink" };

function billing(w: AdminWorkspaceRow): string {
  if (w.plan === "free") return "Free";
  const parts = [planName(w.plan), w.billingInterval === "year" ? "yearly" : w.billingInterval === "month" ? "monthly" : null, w.stripeStatus ?? w.planStatus].filter(Boolean);
  return parts.join(", ");
}

/** Workspaces with plan, billing state, bank link (yes or no only) and last checkup. No figures. */
export function WorkspaceTable({ rows, showRole = false }: { rows: AdminWorkspaceRow[]; showRole?: boolean }) {
  if (!rows.length) return <p className="muted">No workspaces.</p>;
  return (
    <div className="admin-table">
      <table>
        <thead>
          <tr>
            <th>Workspace</th>
            <th>Kind</th>
            {showRole ? <th>Role</th> : <th>Owner</th>}
            <th>Plan and billing</th>
            <th>Renews or ends</th>
            <th>Bank linked</th>
            <th>Last checkup</th>
            <th className="num">People</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((w) => (
            <tr key={w.id}>
              <td>{w.name}</td>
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
