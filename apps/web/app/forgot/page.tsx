import type { Metadata } from "next";
import { forgotAction } from "../actions";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";

export const metadata: Metadata = {
  title: "Reset your password | Living Budget",
  description: "Ask for a link to set a new Living Budget password.",
  alternates: { canonical: "/forgot" },
  robots: { index: false, follow: false },
};

export default async function Forgot({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const { error, sent } = await searchParams;
  return (
    <AuthShell page="forgot">
      <h1>Reset your password</h1>
      <ErrorNote error={error} />
      {sent ? (
        <p className="note">If that email has an account, a link to choose a new password is on its way. It works once, for one hour.</p>
      ) : (
        <form className="stack" action={forgotAction}>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <button type="submit">Email me a link</button>
        </form>
      )}
      <p className="auth-alt">
        <a href="/signin">Back to sign in</a>
      </p>
    </AuthShell>
  );
}
