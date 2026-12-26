import type { Metadata } from "next";
import { unsubscribeAction } from "./actions";
import { AuthShell } from "../components/auth-shell";

export const metadata: Metadata = { title: "Email settings | Living Budget", robots: { index: false } };

const WHAT: Record<string, string> = {
  checkup_ready: "checkup ready emails",
  spending_alerts: "spending alerts",
  bank_alerts: "bank sign in alerts",
  bill_reminders: "bill reminders",
};

// The link opens this page and the button turns the emails off, so mail scanners that open
// links cannot. Mail apps' own unsubscribe button posts to /api/unsubscribe instead.
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ t?: string; done?: string; name?: string; bad?: string }> }) {
  const q = await searchParams;
  return (
    <AuthShell page="signin">
      {q.done === "news" ? (
        <>
          <h1>You are unsubscribed</h1>
          <p className="auth-sub">You will not get news emails from Living Budget anymore. Emails about your own account and budgets are not changed.</p>
          <p className="auth-sub">
            Changed your mind? <a href="/news">Join the list again</a>.
          </p>
        </>
      ) : q.done ? (
        <>
          <h1>You are unsubscribed</h1>
          <p className="auth-sub">
            You will not get {WHAT[q.done] ?? "these emails"} for {q.name ?? "this budget"} anymore. You can turn them back on from Alerts and emails in the app.
          </p>
        </>
      ) : q.bad || !q.t ? (
        <>
          <h1>This link did not work</h1>
          <p className="auth-sub">Sign in and choose your emails on the Alerts and emails page of your budget.</p>
        </>
      ) : (
        <>
          <h1>Turn off these emails?</h1>
          <form className="stack" action={unsubscribeAction}>
            <input type="hidden" name="t" value={q.t} />
            <button type="submit">Unsubscribe</button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
