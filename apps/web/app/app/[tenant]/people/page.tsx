import type { Metadata } from "next";
import { canManageMembers, INVITE_ROLES, listInvites, listMembers, MEMBER_LIMIT, ROLE_HELP, ROLE_LABELS } from "@livingbudget/core";
import { changeRoleAction, inviteAction, leaveAction, removeMemberAction, revokeInviteAction } from "../member-actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { inTenant, requireUser } from "@/lib/server";

export const metadata: Metadata = { title: "People | Living Budget" };

const date = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium" });

export default async function PeoplePage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string; link?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const { userId } = await requireUser();
  const data = await inTenant(tenant, async (tx, c) => ({
    members: await listMembers(tx),
    invites: await listInvites(tx, c),
    manage: canManageMembers(c),
    shared: c.features.has("shared_members"),
    role: c.role,
  }));
  const link = q.link && q.link.startsWith("http") ? q.link : null;
  const roles = INVITE_ROLES.filter((r) => r !== "co_owner" || data.role === "owner");
  return (
    <>
      <h1>People</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      {link ? (
        <p>
          <code style={{ wordBreak: "break-all" }}>{link}</code>
        </p>
      ) : null}
      <div className="card">
        <h2>In this budget</h2>
        <table>
          <tbody>
            {data.members.map((m) => (
              <tr key={m.userId}>
                <td style={{ overflowWrap: "anywhere" }}>
                  {m.name ? <strong>{m.name}</strong> : null} {m.email}
                  {m.userId === userId ? <span className="muted"> (you)</span> : null}
                </td>
                <td>
                  {data.manage && m.role !== "owner" && m.userId !== userId && (m.role !== "co_owner" || data.role === "owner") ? (
                    <form action={changeRoleAction.bind(null, tenant)} style={{ display: "flex", gap: 6 }}>
                      <input type="hidden" name="user" value={m.userId} />
                      <select name="role" defaultValue={m.role} aria-label={`Role for ${m.email}`}>
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                      <button className="plain" type="submit">
                        Save
                      </button>
                    </form>
                  ) : (
                    ROLE_LABELS[m.role]
                  )}
                </td>
                <td>
                  {data.manage && m.role !== "owner" && m.userId !== userId && (m.role !== "co_owner" || data.role === "owner") ? (
                    <form action={removeMemberAction.bind(null, tenant)}>
                      <input type="hidden" name="user" value={m.userId} />
                      <button className="plain" type="submit">
                        Remove
                      </button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.manage && data.invites.length ? (
        <div className="card">
          <h2>Invites waiting</h2>
          <table>
            <tbody>
              {data.invites.map((i) => (
                <tr key={i.id}>
                  <td style={{ overflowWrap: "anywhere" }}>{i.email}</td>
                  <td>{ROLE_LABELS[i.role]}</td>
                  <td className="muted">Ends {date(i.expiresAt)}</td>
                  <td>
                    <form action={revokeInviteAction.bind(null, tenant)}>
                      <input type="hidden" name="invite" value={i.id} />
                      <button className="plain" type="submit">
                        Withdraw
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {data.manage ? (
        <div className="card">
          <h2>Invite someone</h2>
          {data.shared ? (
            <form className="stack" action={inviteAction.bind(null, tenant)}>
              <label>
                Email
                <input name="email" type="email" required maxLength={254} autoComplete="off" />
              </label>
              <label>
                Role
                <select name="role" defaultValue="editor">
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}: {ROLE_HELP[r]}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit">Send invite</button>
              <p className="muted">They get an email with a link that works for 7 days. Up to {MEMBER_LIMIT} people per budget.</p>
            </form>
          ) : (
            <p>
              Sharing a budget with a partner, family or team is part of the Personal and Business plans. <a href={`/app/${tenant}/billing`}>See plans</a>
            </p>
          )}
        </div>
      ) : null}

      {data.role !== "owner" ? (
        <form action={leaveAction.bind(null, tenant)} style={{ marginTop: 16 }}>
          <button className="plain" type="submit">
            Leave this budget
          </button>
        </form>
      ) : null}
      <p>
        <a href={`/app/${tenant}`}>Back to your budget</a>
      </p>
    </>
  );
}
