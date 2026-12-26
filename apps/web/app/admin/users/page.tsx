import { adminPage } from "../gate";
import type { AdminSignInQuery } from "../sign-in";
import { adminUsers } from "@livingbudget/core";
import { requireAdmin, when } from "@/lib/admin";
import { AdminNav } from "../nav";

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 120);
  const g = await adminPage("/admin/users", searchParams, null, q ? { search: q } : null);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const rows = await adminUsers(a, q || null, 200);
  return (
    <>
      <h1>People</h1>
      <AdminNav current="/admin/users" />
      <form className="admin-search card" action="/admin/users">
        <label>
          Email or name
          <input name="q" type="search" defaultValue={q} placeholder="name@example.com" />
        </label>
        <button type="submit">Find</button>
      </form>
      <p className="muted">{q ? `${rows.length} match${rows.length === 1 ? "" : "es"}, newest first.` : `Newest ${rows.length} people.`}</p>
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <th>Email</th>
              <th>Name</th>
              <th>Signed up</th>
              <th>Last sign in</th>
              <th className="num">Workspaces</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td>
                  <a href={`/admin/users/${u.id}`}>{u.email}</a>
                </td>
                <td>{u.name ?? ""}</td>
                <td>{when(u.createdAt)}</td>
                <td>{when(u.lastSignIn)}</td>
                <td className="num">{u.workspaces}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
