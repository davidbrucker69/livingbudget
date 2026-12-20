import type { Metadata } from "next";
import { asUser } from "@livingbudget/db";
import { DELETE_PHRASE, myTenants, ownedTenantCount } from "@livingbudget/core";
import { deleteAccountAction } from "./actions";
import { ErrorNote } from "@/lib/error";
import { requireUser, sql } from "@/lib/server";

export const metadata: Metadata = { title: "My account | Living Budget", robots: { index: false } };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string; note?: string }> }) {
  const { userId } = await requireUser("/account");
  const q = await searchParams;
  const me = await asUser(sql(), userId, async (tx) => {
    const [u] = await tx`SELECT email::text AS email, name, created_at FROM users WHERE id = ${userId}`;
    return { email: u!.email as string, name: (u!.name as string | null) ?? null, since: u!.created_at as Date, owned: await ownedTenantCount(tx, userId) };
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
