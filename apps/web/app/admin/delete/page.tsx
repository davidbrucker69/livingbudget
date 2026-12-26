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
};

const goes = (kind: AdminDeleteKind, i: AdminDeleteItem) => {
  const banks = i.banks ? `${i.banks} bank link${i.banks === 1 ? "" : "s"}` : "";
  if (kind === "workspaces") return ["The budget and all its records", banks].filter(Boolean).join(", ");
  return ["The login", i.workspaces ? `${i.workspaces} budget${i.workspaces === 1 ? "" : "s"} and all their records` : "", banks].filter(Boolean).join(", ");
};

// The one page every admin delete goes through: what will go, what will stay and why.
export default async function AdminDelete({ searchParams }: { searchParams: Promise<{ kind?: string; id?: string | string[]; back?: string; error?: string }> }) {
  const p = await searchParams;
  const g = await adminPage("/admin/delete", searchParams);
  if ("signIn" in g) return g.signIn;
  if (p.kind !== "people" && p.kind !== "workspaces") redirect("/admin");
  const kind: AdminDeleteKind = p.kind;
  const state = stateFromBack(kind, p.back);
  const items = await adminDeleteCheck(g.ctx, kind, [p.id ?? []].flat());
  if (!items.length) redirect(listHref(kind, state));
  const going = items.filter((i) => !i.blocked);
  const staying = items.filter((i) => i.blocked);
  const noun = kind === "people" ? (going.length === 1 ? "person" : "people") : going.length === 1 ? "workspace" : "workspaces";
  return (
    <>
      <h1>{going.length ? `Delete ${going.length} ${noun}?` : "Nothing here can be deleted"}</h1>
      <AdminNav current={ADMIN_LISTS[kind].path} />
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
                  <th>{kind === "people" ? "Person" : "Workspace"}</th>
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
