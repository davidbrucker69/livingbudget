import type { Metadata } from "next";
import { AuthShell } from "../../components/auth-shell";
import { newsConfirmAction } from "../actions";

export const metadata: Metadata = { title: "News from Living Budget", robots: { index: false } };

// The link opens this page and the button says yes, so mail scanners that open links cannot.
export default async function NewsConfirmPage({ searchParams }: { searchParams: Promise<{ t?: string; done?: string; bad?: string }> }) {
  const q = await searchParams;
  return (
    <AuthShell page="signin">
      {q.done ? (
        <>
          <h1>You are on the list</h1>
          <p className="auth-sub">
            Thanks. Want a quick look at your numbers now? Try the free <a href="/tools/budget-checkup">Budget Checkup</a>.
          </p>
        </>
      ) : q.bad || !q.t ? (
        <>
          <h1>This link did not work</h1>
          <p className="auth-sub">
            It may have been used already, or be over 7 days old. <a href="/news">Ask for a new one</a>.
          </p>
        </>
      ) : (
        <>
          <h1>Get news from Living Budget?</h1>
          <form className="stack" action={newsConfirmAction}>
            <input type="hidden" name="t" value={q.t} />
            <button type="submit">Yes, send me news</button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
