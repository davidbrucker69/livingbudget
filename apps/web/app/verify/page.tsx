import type { Metadata } from "next";
import { verifyEmailAction } from "./actions";
import { AuthShell } from "../components/auth-shell";

export const metadata: Metadata = { title: "Confirm your email | Living Budget", robots: { index: false } };

// The link only opens this page; the button does the change. Mail scanners that open links
// ahead of the person then cannot use it up.
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ t?: string; done?: string; bad?: string }> }) {
  const q = await searchParams;
  return (
    <AuthShell page="signin">
      {q.done ? (
        <>
          <h1>{q.done === "change" ? "Your email is changed" : "Your email is confirmed"}</h1>
          <p className="auth-sub">{q.done === "change" ? "Sign in with your new email from now on." : "Thanks. You are all set."}</p>
          <p className="auth-alt">
            <a href="/app">Go to my budgets</a>
          </p>
        </>
      ) : q.bad || !q.t ? (
        <>
          <h1>This link has ended</h1>
          <p className="auth-sub">It was already used or is more than 24 hours old. Send a new one from My account.</p>
          <p className="auth-alt">
            <a href="/account">Go to My account</a>
          </p>
        </>
      ) : (
        <>
          <h1>Confirm your email</h1>
          <form className="stack" action={verifyEmailAction}>
            <input type="hidden" name="t" value={q.t} />
            <button type="submit">Confirm</button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
