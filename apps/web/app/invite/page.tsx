import type { Metadata } from "next";
import { cookies } from "next/headers";
import { peekInvite, resolveSession, ROLE_HELP, ROLE_LABELS } from "@livingbudget/core";
import { acceptInviteAction } from "./actions";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";
import { SESSION_COOKIE, sql } from "@/lib/server";

export const metadata: Metadata = {
  title: "Join a budget | Living Budget",
  robots: { index: false },
};

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ t?: string; error?: string }> }) {
  const q = await searchParams;
  const token = q.t ?? "";
  const invite = await peekInvite(sql(), token);
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = cookie ? await resolveSession(sql(), cookie) : null;
  const here = `/invite?t=${encodeURIComponent(token)}`;
  return (
    <AuthShell page="signin">
      {!invite ? (
        <>
          <h1>This invite has ended</h1>
          <p className="auth-sub">It was already used, withdrawn, or is more than 7 days old. Ask the person who invited you to send a new one.</p>
          <p className="auth-alt">
            <a href="/app">Go to my budgets</a>
          </p>
        </>
      ) : (
        <>
          <h1>Join {invite.tenantName}</h1>
          <p className="auth-sub">
            {invite.invitedByName} invited {invite.email} as {ROLE_LABELS[invite.role].toLowerCase()}. {ROLE_HELP[invite.role]}
          </p>
          <ErrorNote error={q.error} />
          {session ? (
            <form className="stack" action={acceptInviteAction}>
              <input type="hidden" name="t" value={token} />
              <button type="submit">Join {invite.tenantMode === "business" ? "the business" : "the household"}</button>
            </form>
          ) : (
            <>
              <p className="auth-links">
                <a href={`/signin?next=${encodeURIComponent(here)}`}>
                  Sign in to join
                </a>
              </p>
              <p className="auth-alt">
                New to Living Budget? <a href={`/signup?next=${encodeURIComponent(here)}`}>Create a free account</a> with {invite.email}.
              </p>
            </>
          )}
        </>
      )}
    </AuthShell>
  );
}
