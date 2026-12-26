import type { Metadata } from "next";
import { resetAction } from "../actions";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";
import { PasswordField } from "../components/password-field";

export const metadata: Metadata = {
  title: "Set a new password | Living Budget",
  description: "Set a new Living Budget password.",
  alternates: { canonical: "/reset" },
  robots: { index: false, follow: false },
};

export default async function Reset({ searchParams }: { searchParams: Promise<{ t?: string; error?: string }> }) {
  const { t, error } = await searchParams;
  return (
    <AuthShell page="reset">
      <h1>Choose a new password</h1>
      <ErrorNote error={error} />
      {t ? (
        <form className="stack" action={resetAction}>
          <input type="hidden" name="t" value={t.slice(0, 100)} />
          <PasswordField label="New password (10 characters or more)" name="password" autoComplete="new-password" minLength={10} maxLength={200} required />
          <button type="submit">Set my password</button>
        </form>
      ) : (
        <p>
          This link is not complete. <a href="/forgot">Ask for a new one</a>.
        </p>
      )}
      <p className="muted auth-fine">Setting a new password signs you out everywhere else.</p>
    </AuthShell>
  );
}
