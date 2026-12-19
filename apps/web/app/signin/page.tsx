import type { Metadata } from "next";
import { signInAction } from "../actions";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";
import { safeNext } from "@/lib/server";

export const metadata: Metadata = {
  title: "Sign in | Living Budget",
  description: "Sign in to Living Budget.",
  alternates: { canonical: "/signin" },
};

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string; next?: string }> }) {
  const { error, reset, next } = await searchParams;
  const back = safeNext(next);
  return (
    <AuthShell page="signin">
      <h1>Sign in</h1>
      <ErrorNote error={error} />
      {reset ? <p className="note">Your new password is set. Sign in with it.</p> : null}
      {back?.startsWith("/oauth/") ? <p className="note">Sign in to connect your AI assistant to Living Budget.</p> : null}
      <form className="stack" action={signInAction}>
        {back ? <input type="hidden" name="next" value={back} /> : null}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button type="submit">Sign in</button>
      </form>
      <p className="auth-links">
        <a href="/forgot">Forgot your password?</a>
      </p>
      <p className="auth-alt">
        Need an account? <a href="/signup">Start 30-day free trial</a>
      </p>
    </AuthShell>
  );
}
