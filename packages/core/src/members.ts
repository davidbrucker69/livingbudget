import { randomBytes } from "node:crypto";
import { asUser, type Sql, type Tx } from "@livingbudget/db";
import { simpleMail, type Mailer } from "@livingbudget/connectors";
import { requireFeature, type Caller, type Role } from "./access.js";
import { tokenHash } from "./auth.js";
import { audit, track } from "./audit.js";
import { badInput, forbidden, notFound } from "./errors.js";

// Shared budgets: an owner or co-owner invites people by email and picks their role (spec:
// owner, co-owner/partner, contributor, viewer; editor is kept from the data model). Free
// stays single member, so inviting needs the shared_members feature (Personal and up).

export const INVITE_ROLES = ["co_owner", "editor", "contributor", "viewer"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];
const INVITE_DAYS = 7;
// Default chosen here: up to 10 people in one budget, counting the owner and open invites.
export const MEMBER_LIMIT = 10;

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  co_owner: "Co-owner",
  editor: "Editor",
  contributor: "Contributor",
  viewer: "Viewer",
};

export const ROLE_HELP: Record<InviteRole, string> = {
  co_owner: "Everything the owner can do except billing and closing the budget.",
  editor: "Change the budget and decide suggestions.",
  contributor: "Add and sort transactions, and see the budget.",
  viewer: "See the budget only.",
};

export const canManageMembers = (c: Caller) => (c.role === "owner" || c.role === "co_owner") && !!c.userId && !c.assistant && !c.site;

function requireManager(c: Caller): asserts c is Caller & { userId: string } {
  if (!canManageMembers(c)) throw forbidden("Only an owner or co-owner can manage who is in this budget.");
}

export function inviteRoleOf(v: string | null | undefined): InviteRole | null {
  return (INVITE_ROLES as readonly string[]).includes(String(v)) ? (v as InviteRole) : null;
}

export interface Member {
  userId: string;
  email: string;
  name: string | null;
  role: Role;
  joinedAt: Date;
}

export interface OpenInvite {
  id: string;
  email: string;
  role: InviteRole;
  createdAt: Date;
  expiresAt: Date;
}

/** Active members of the caller's tenant, owner first. */
export async function listMembers(tx: Tx): Promise<Member[]> {
  const rows = await tx`SELECT user_id, email, name, role, joined_at FROM lb_tenant_members() WHERE active`;
  return rows.map((r) => ({ userId: r.user_id as string, email: r.email as string, name: (r.name as string | null) ?? null, role: r.role as Role, joinedAt: r.joined_at as Date }));
}

/** Invites not yet taken, withdrawn or past their date. Only managers see them. */
export async function listInvites(tx: Tx, c: Caller): Promise<OpenInvite[]> {
  if (!canManageMembers(c)) return [];
  const rows = await tx`SELECT id, email, role, created_at, expires_at FROM invitations
    WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() ORDER BY created_at`;
  return rows.map((r) => ({ id: r.id as string, email: r.email as string, role: r.role as InviteRole, createdAt: r.created_at as Date, expiresAt: r.expires_at as Date }));
}

/**
 * Invite an email with a role and send the link. A newer invite to the same email ends the
 * older one. Returns the link too, so the page can offer to copy it when email is off.
 */
export async function inviteMember(
  tx: Tx,
  c: Caller,
  mailer: Mailer,
  input: { email: string; role: string },
  appUrl: string,
  now = new Date(),
): Promise<{ url: string; emailed: boolean }> {
  requireManager(c);
  requireFeature(c, "shared_members");
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw badInput("Enter a valid email.");
  const role = inviteRoleOf(input.role);
  if (!role) throw badInput("Pick a role.");
  // Only the owner can make another co-owner.
  if (role === "co_owner" && c.role !== "owner") throw forbidden("Only the owner can invite a co-owner.");
  const members = await listMembers(tx);
  if (members.some((m) => m.email.toLowerCase() === email)) throw badInput("That person is already in this budget.");
  await tx`UPDATE invitations SET revoked_at = now() WHERE email = ${email} AND accepted_at IS NULL AND revoked_at IS NULL`;
  const [open] = await tx`SELECT count(*)::int AS n FROM invitations WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`;
  if (members.length + Number(open!.n) >= MEMBER_LIMIT) throw badInput(`A budget can have up to ${MEMBER_LIMIT} people, counting open invites.`);
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(now.getTime() + INVITE_DAYS * 86_400_000);
  const [inv] = await tx`INSERT INTO invitations (tenant_id, email, role, token_hash, invited_by, expires_at)
    VALUES (${c.tenantId}, ${email}, ${role}, ${tokenHash(token)}, ${c.userId}, ${expires}) RETURNING id`;
  await audit(tx, c, "member.invited", { type: "invitation", id: inv!.id as string }, null, { email, role });
  await track(tx, c, "member.invited", { kind: role });
  const [t] = await tx`SELECT name FROM tenants`;
  const [me] = await tx`SELECT name, email FROM users WHERE id = ${c.userId}`;
  const who = (me?.name as string | null) || (me?.email as string) || "Someone";
  const url = `${appUrl.replace(/\/$/, "")}/invite?t=${token}`;
  const r = await mailer.send(
    simpleMail(
      email,
      `${String(who).slice(0, 60)} invited you to ${String(t?.name ?? "a budget").slice(0, 80)} on Living Budget`,
      [
        "Hi,",
        `${String(who).slice(0, 60)} invited you to join ${String(t?.name ?? "their budget").slice(0, 80)} on Living Budget as ${ROLE_LABELS[role].toLowerCase()}. ${ROLE_HELP[role]}`,
        `Sign in or create a free account with this email (${email}) to join. The link works once, for ${INVITE_DAYS} days.`,
        "If you did not expect this, you can ignore this email.",
      ],
      { label: "Join the budget", url },
    ),
  );
  return { url, emailed: r === "sent" };
}

/** Withdraw an open invite. */
export async function revokeInvite(tx: Tx, c: Caller, inviteId: string): Promise<void> {
  requireManager(c);
  const [r] = await tx`UPDATE invitations SET revoked_at = now() WHERE id = ${inviteId} AND accepted_at IS NULL AND revoked_at IS NULL RETURNING email`;
  if (!r) throw notFound("That invite");
  await audit(tx, c, "member.invite_withdrawn", { type: "invitation", id: inviteId }, { email: r.email }, null);
}

async function targetRole(tx: Tx, userId: string): Promise<Role> {
  const [m] = await tx`SELECT role FROM user_tenant_memberships WHERE user_id = ${userId} AND tenant_id = lb_tenant() AND active`;
  if (!m) throw notFound("That person");
  return m.role as Role;
}

/** Change someone's role. Nobody changes the owner; only the owner names or unnames co-owners. */
export async function changeMemberRole(tx: Tx, c: Caller, userId: string, roleRaw: string): Promise<void> {
  requireManager(c);
  const role = inviteRoleOf(roleRaw);
  if (!role) throw badInput("Pick a role.");
  if (userId === c.userId) throw badInput("You cannot change your own role.");
  const before = await targetRole(tx, userId);
  if (before === "owner") throw forbidden("The owner's role cannot be changed.");
  if ((before === "co_owner" || role === "co_owner") && c.role !== "owner") throw forbidden("Only the owner can add or remove a co-owner.");
  if (before === role) return;
  await tx`UPDATE user_tenant_memberships SET role = ${role} WHERE user_id = ${userId} AND tenant_id = ${c.tenantId}`;
  await audit(tx, c, "member.role_changed", { type: "user", id: userId }, { role: before }, { role });
}

/** Take someone out of the budget. Their login stays; they just stop seeing this budget. */
export async function removeMember(tx: Tx, c: Caller, userId: string): Promise<void> {
  requireManager(c);
  if (userId === c.userId) throw badInput("Use Leave this budget to take yourself out.");
  const before = await targetRole(tx, userId);
  if (before === "owner") throw forbidden("The owner cannot be removed.");
  if (before === "co_owner" && c.role !== "owner") throw forbidden("Only the owner can remove a co-owner.");
  await tx`UPDATE user_tenant_memberships SET active = false WHERE user_id = ${userId} AND tenant_id = ${c.tenantId}`;
  await audit(tx, c, "member.removed", { type: "user", id: userId }, { role: before }, null);
}

/** Leave a budget you were invited to. The owner cannot leave their own budget. */
export async function leaveTenant(tx: Tx, c: Caller): Promise<void> {
  if (!c.userId || c.assistant || c.site) throw forbidden("Only a person can do this.");
  if (c.role === "owner") throw forbidden("The owner cannot leave their own budget.");
  await tx`UPDATE user_tenant_memberships SET active = false WHERE user_id = ${c.userId} AND tenant_id = ${c.tenantId}`;
  await audit(tx, c, "member.left", { type: "user", id: c.userId }, { role: c.role }, null);
}

export interface InviteInfo {
  tenantName: string;
  tenantMode: string;
  email: string;
  role: InviteRole;
  invitedByName: string;
  expiresAt: Date;
}

const tokenOk = (t: string) => /^[A-Za-z0-9_-]{40,60}$/.test(t);

/** What an invite link is for, or null when it is unknown, used, withdrawn or past its date. */
export async function peekInvite(sql: Sql, token: string): Promise<InviteInfo | null> {
  if (!tokenOk(token)) return null;
  const [r] = await sql`SELECT tenant_name, tenant_mode, email, role, invited_by_name, expires_at FROM lb_invite_peek(${tokenHash(token)})`;
  return r
    ? { tenantName: r.tenant_name as string, tenantMode: r.tenant_mode as string, email: r.email as string, role: r.role as InviteRole, invitedByName: r.invited_by_name as string, expiresAt: r.expires_at as Date }
    : null;
}

/** Take an invite as a signed in login. */
export async function acceptInvite(sql: Sql, userId: string, token: string): Promise<{ tenantId: string } | { error: "gone" | "email" }> {
  if (!tokenOk(token)) return { error: "gone" };
  const [r] = await asUser(sql, userId, (tx) => tx`SELECT lb_invite_accept(${tokenHash(token)}) AS out`);
  const out = String(r?.out ?? "gone");
  if (out === "gone" || out === "email") return { error: out };
  return { tenantId: out };
}
