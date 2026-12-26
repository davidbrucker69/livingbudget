import { redirect } from "next/navigation";
import { adminDeleteCheck, type AdminDeleteItem, type AdminDeleteKind, type DeleteBlock } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { ADMIN_LISTS, backValue, listHref, stateFromBack } from "@/lib/admin-list";
import { adminDeleteAction } from "../clean-up-actions";
import { adminPage } from "../gate";
import { AdminNav } from "../nav";

const WHY: Record<DeleteBlock, string> = {
  gone: "Already deleted.",
  self: "This is you.",
  admin: "An admin.",
  billing: "Has a paid plan, now or before. Billing records are kept.",
  shared: "Other people use this budget.",
  no_owner: "Has no owner to close it for.",
  sent: "It has gone out, so it stays as a record. You can archive it.",
  busy: "It is waiting to go out, or turned on. Stop it first.",
  in_use: "An email or automation goes to it. Change that first.",
  account: "Has an account. Delete them from People, or unsubscribe them.",
};

const NAMES: Record<AdminDeleteKind, [string, string, string]> = {
  people: ["person", "people", "Person"],
  workspaces: ["workspace", "workspaces", "Workspace"],
  campaigns: ["email", "emails", "Email"],
  templates: ["template", "templates", "Template"],
  automations: ["automation", "automations", "Automation"],
  segments: ["segment", "segments", "Segment"],
  audience: ["person", "people", "Person"],
};

const goes = (kind: AdminDeleteKind, i: AdminDeleteItem) => {
  if (kind === "campaigns" || kind === "templates") return "The email and its words";
  if (kind === "automations") return "The automation and its emails";
  if (kind === "segments") return "The segment. The people in it stay.";
  if (kind === "audience") return "Their name, email and tags on the news list";
  const banks = i.banks ? `${i.banks} bank link${i.banks === 1 ? "" : "s"}` : "";
  const plans = i.plans ? `${i.plans} plan${i.plans === 1 ? "" : "s"}, canceled at Stripe first` : "";
  if (kind === "workspaces") return ["The budget and all its records", banks, plans].filter(Boolean).join(", ");
  return ["The login", i.workspaces ? `${i.workspaces} budget${i.workspaces === 1 ? "" : "s"} and all their records` : "", banks, plans].filter(Boolean).join(", ");
};

// The one page every admin delete goes through: what will go, what will stay and why.
export default async function AdminDelete({ searchParams }: { searchParams: Promise<{ kind?: string; id?: string | string[]; back?: string; error?: string }> }) {
  const p = await searchParams;
  const g = await adminPage("/admin/delete", searchParams);
  if ("signIn" in g) return g.signIn;
  if (!p.kind || !Object.hasOwn(NAMES, p.kind)) redirect("/admin");
  const kind = p.kind as AdminDeleteKind;
  const state = stateFromBack(kind, p.back);
  const items = await adminDeleteCheck(g.ctx, kind, [p.id ?? []].flat());
  if (!items.length) redirect(listHref(kind, state));
  const going = items.filter((i) => !i.blocked);
  const staying = items.filter((i) => i.blocked);
  const noun = NAMES[kind][going.length === 1 ? 0 : 1];
  return (
    <>
      <h1>{going.length ? `Delete ${going.length} ${noun}?` : "Nothing here can be deleted"}</h1>
      <AdminNav current={ADMIN_LISTS[kind].path.startsWith("/admin/campaigns") ? "/admin/campaigns" : ADMIN_LISTS[kind].path} />
      <ErrorNote error={p.error} />
      {going.length ? (
        <div className="card">
          <p>
            <strong>This cannot be undone.</strong> No email is sent to anyone.
          </p>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th>{NAMES[kind][2]}</th>
                  {kind === "workspaces" ? <th>Owner</th> : null}
                  <th>What goes</th>
                </tr>
              </thead>
              <tbody>
                {going.map((i) => (
                  <tr key={i.id}>
                    <td>{i.label}</td>
                    {kind === "workspaces" ? <td>{i.ownerEmail}</td> : null}
                    <td>{goes(kind, i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form className="row" action={adminDeleteAction.bind(null, kind)}>
            <input type="hidden" name="back" value={backValue(kind, state)} />
            {going.map((i) => (
              <input key={i.id} type="hidden" name="id" value={i.id} />
            ))}
            <label>
              Type DELETE to confirm
              <input name="confirm" autoComplete="off" required maxLength={20} />
            </label>
            <button type="submit" className="danger">
              Delete for good
            </button>
          </form>
        </div>
      ) : null}
      {staying.length ? (
        <div className="card">
          <h2>Staying</h2>
          <ul>
            {staying.map((i) => (
              <li key={i.id}>
                {i.label}: {WHY[i.blocked!]}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p>
        <a href={listHref(kind, state)}>Go back without deleting</a>
      </p>
    </>
  );
}
