import type { Metadata } from "next";
import { signUpAction } from "../actions";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";

export const metadata: Metadata = {
  title: "Start free | Living Budget",
  description: "Create a free Living Budget account. Free is free forever: $0.00, no card needed.",
  alternates: { canonical: "/signup" },
};

const INTERESTS: Record<string, { title: string; body: string }> = {
  plugin: {
    title: "WordPress & WooCommerce plugin: coming soon",
    body: "The plugin is not available yet. Create a free account and we will email you when it is ready.",
  },
  licensing: {
    title: "B2B licensing: coming soon",
    body: "Licensing is not available yet. Create a free account and we will email you when it is ready.",
  },
};

export default async function SignUp({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; interest?: string }>;
}) {
  const { error, interest } = await searchParams;
  const key = interest?.toLowerCase();
  const inquiry = key ? INTERESTS[key] : undefined;
  return (
    <AuthShell page="signup">
      {inquiry ? (
        <div className="auth-interest" role="note">
          <p className="auth-interest-title">{inquiry.title}</p>
          <p>{inquiry.body}</p>
        </div>
      ) : null}
      <h1>Start free</h1>
      <p className="auth-sub">Watch your money. Easily track your budget.</p>
      <ErrorNote error={error} />
      <form className="stack" action={signUpAction}>
        {inquiry ? <input type="hidden" name="interest" value={key} /> : null}
        <label>
          Your name
          <input name="name" autoComplete="name" maxLength={120} />
        </label>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password (10 characters or more)
          <input name="password" type="password" autoComplete="new-password" minLength={10} required />
        </label>
        <button type="submit">Create my account</button>
      </form>
      <p className="auth-alt">
        Already have an account? <a href="/signin">Sign in</a>
      </p>
    </AuthShell>
  );
}
