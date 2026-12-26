import type { Metadata } from "next";
import { asUser } from "@livingbudget/db";
import { DELETE_PHRASE, myTenants, openSessions, ownedTenantCount, twoStepStatus } from "@livingbudget/core";
import { changeEmailAction, changeNameAction, changePasswordAction, deleteAccountAction, disableTwoStepAction, resendConfirmAction, signOutOthersAction, startTwoStepAction } from "./actions";
import { signOutAction } from "../actions";
import { NewRecoveryCodes } from "./recovery-form";
import { ErrorNote } from "@/lib/error";
import { requireUser, sql } from "@/lib/server";

export const metadata: Metadata = { title: "My account | Living Budget", robots: { index: false } };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string; note?: string }> }) {
  const { userId } = await requireUser("/account");
  const [twoStep, sessions] = await Promise.all([twoStepStatus(sql(), userId), openSessions(sql(), userId)]);
  const q = await searchParams;
  const me = await asUser(sql(), userId, async (tx) => {
    const [u] = await tx`SELECT email::text AS email, name, created_at, email_confirmed_at FROM users WHERE id = ${userId}`;
    return { email: u!.email as string, name: (u!.name as string | null) ?? null, since: u!.created_at as Date, confirmed: !!u!.email_confirmed_at, owned: await ownedTenantCount(tx, userId) };
  });
  const tenants = await myTenants(sql(), userId);
  const exportable = tenants.filter((t) => t.role === "owner" || t.role === "co_owner");
  return (
    <>
      <h1>My account</h1>
      <ErrorNote error={q.error} />
      {q.note ? <p className="note">{q.note}</p> : null}
      <div className="card">
        <h2>Sign in</h2>
        <p>
          {me.name ? (
            <>
              <strong>{me.name}</strong>,{" "}
            </>
          ) : null}
          {me.email}
        </p>
        <p className="muted">Member since {me.since.toLocaleDateString("en-US", { dateStyle: "medium" })}.</p>
        <details>
          <summary>{me.name ? "Change your name" : "Add your name"}</summary>
          <form className="stack" action={changeNameAction} style={{ marginTop: 10 }}>
            <label>
              Your name
              <input name="name" autoComplete="name" maxLength={120} defaultValue={me.name ?? ""} />
            </label>
            <button type="submit">Save name</button>
          </form>
        </details>
        <form action={signOutAction}>
          <button className="plain" type="submit">
            Sign out
          </button>
        </form>
      </div>

      <div className="card" id="security">
        <h2>Security</h2>
        <h3>Email</h3>
        {me.confirmed ? (
          <p>
            {me.email} <span className="good">(confirmed)</span>
          </p>
        ) : (
          <form className="row" action={resendConfirmAction}>
            <p style={{ margin: 0 }}>
              {me.email} <span className="bad">(not confirmed yet)</span>
            </p>
            <button className="plain" type="submit">
              Send the confirm link again
            </button>
          </form>
        )}
        <details>
          <summary>Change your email</summary>
          <form className="stack" action={changeEmailAction} style={{ marginTop: 10 }}>
            <label>
              New email
              <input name="email" type="email" required maxLength={254} autoComplete="email" />
            </label>
            <label>
              Your password
              <input name="password" type="password" required autoComplete="current-password" />
            </label>
            <button type="submit">Send a link to the new email</button>
          </form>
        </details>

        <h3>Password</h3>
        <details>
          <summary>Change your password</summary>
          <form className="stack" action={changePasswordAction} style={{ marginTop: 10 }}>
            <label>
              Current password
              <input name="current" type="password" required autoComplete="current-password" />
            </label>
            <label>
              New password (10 characters or more)
              <input name="next" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
            </label>
            <label>
              New password again
              <input name="confirm" type="password" required minLength={10} maxLength={200} autoComplete="new-password" />
            </label>
            <button type="submit">Change password</button>
          </form>
        </details>

        <h3>Two-step sign in</h3>
        {twoStep.on ? (
          <>
            <p>
              <span className="good">On.</span> Signing in asks for a code from your authenticator app. {twoStep.recoveryLeft} recovery {twoStep.recoveryLeft === 1 ? "code" : "codes"} left.
            </p>
            <NewRecoveryCodes />
            <form className="row" action={disableTwoStepAction} style={{ marginTop: 10 }}>
              <label>
                Your password
                <input name="password" type="password" required autoComplete="current-password" />
              </label>
              <button className="plain" type="submit">
                Turn off two-step sign in
              </button>
            </form>
          </>
        ) : (
          <form action={startTwoStepAction}>
            <p>Off. Add a code from an authenticator app on your phone each time you sign in, so a stolen password is not enough.</p>
            <button type="submit">Turn on two-step sign in</button>
          </form>
        )}

        <h3>Devices</h3>
        <form className="row" action={signOutOthersAction}>
          <p style={{ margin: 0 }}>
            Signed in on {sessions} {sessions === 1 ? "device or browser" : "devices or browsers"}, counting this one.
          </p>
          {sessions > 1 ? (
            <button className="plain" type="submit">
              Sign out everywhere else
            </button>
          ) : null}
        </form>
      </div>

      <div className="card" id="download">
        <h2>Download your data</h2>
        <p>Get a copy of everything Living Budget holds, as JSON files you can keep or open in other tools. Amounts are in cents.</p>
        <ul>
          <li>
            <a href="/account/export">Your account</a> <span className="muted">(your sign in details and which budgets you are in)</span>
          </li>
          {exportable.map((t) => (
            <li key={t.tenantId}>
              <a href={`/app/${t.tenantId}/export-all`}>{t.name}</a> <span className="muted">(every record in this {t.mode === "business" ? "business" : "household"})</span>
            </li>
          ))}
        </ul>
        <p className="muted">For spreadsheets of a budget, a plan or transactions, use Download on those pages.</p>
      </div>

      <div className="card" id="delete">
        <h2>Delete your account</h2>
        <p>
          This deletes your sign in for good.
          {me.owned
            ? ` The ${me.owned === 1 ? "budget you own is" : `${me.owned} budgets you own are`} closed for everyone in ${me.owned === 1 ? "it" : "them"}: every record is deleted, any paid plan is canceled right away with no further charges, and bank links are removed.`
            : ""}{" "}
          Budgets other people invited you to stay theirs; you just leave them. This cannot be undone, so download your data first if you want a copy.
        </p>
        <form className="stack" action={deleteAccountAction}>
          <label>
            Your password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <label>
            Type {DELETE_PHRASE} to confirm
            <input name="confirm" required autoComplete="off" pattern={DELETE_PHRASE} />
          </label>
          <button type="submit" className="danger">
            Delete my account
          </button>
        </form>
      </div>
    </>
  );
}
