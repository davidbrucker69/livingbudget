import type { Metadata } from "next";
import { signInAction } from "../actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";
import { PasswordField } from "../components/password-field";
import { safeNext } from "@/lib/server";

export const metadata: Metadata = {
  title: "Sign in | Living Budget",
  description: "Sign in to Living Budget.",
  alternates: { canonical: "/signin" },
};

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string; signedout?: string; next?: string }> }) {
  const { error, reset, signedout, next } = await searchParams;
  const back = safeNext(next);
  return (
    <AuthShell page="signin">
      <h1>Sign in</h1>
      <ErrorNote error={error} />
      <StatusNote note={signedout ? "You are signed out." : undefined} />
      <StatusNote note={reset ? "Your new password is set. Sign in with it." : undefined} />
      {back?.startsWith("/oauth/") ? <p className="note">Sign in to connect your AI assistant to Living Budget.</p> : null}
      <form className="stack" action={signInAction}>
        {back ? <input type="hidden" name="next" value={back} /> : null}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <PasswordField label="Password" name="password" autoComplete="current-password" required />
        <button type="submit">Sign in</button>
      </form>
      <p className="auth-links">
        <a href="/forgot">Forgot your password?</a>
      </p>
      <p className="auth-alt">
        Need an account? <a href="/signup">Start free</a>
      </p>
    </AuthShell>
  );
}
