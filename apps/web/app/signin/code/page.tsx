import type { Metadata } from "next";
import { twoStepCodeAction } from "../../actions";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../../components/auth-shell";
import { safeNext } from "@/lib/server";

export const metadata: Metadata = { title: "Enter your code | Living Budget", robots: { index: false } };

export default async function TwoStepCode({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const back = safeNext(next);
  return (
    <AuthShell page="signin">
      <h1>Enter your code</h1>
      <p className="auth-sub">Open your authenticator app and enter the 6-digit code for Living Budget. Lost your phone? Enter one of your recovery codes instead.</p>
      <ErrorNote error={error} />
      <form className="stack" action={twoStepCodeAction}>
        {back ? <input type="hidden" name="next" value={back} /> : null}
        <label>
          Code
          <input name="code" autoComplete="one-time-code" inputMode="text" required maxLength={20} autoFocus />
        </label>
        <button type="submit">Sign in</button>
      </form>
      <p className="auth-links">
        <a href="/signin">Start over</a>
      </p>
    </AuthShell>
  );
}
