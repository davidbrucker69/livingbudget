import { signUpAction } from "../actions";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";

const INTERESTS: Record<string, { title: string; body: string }> = {
  plugin: {
    title: "WordPress & WooCommerce plugin inquiry",
    body: "Create your free account to get started and we'll follow up on plugin access.",
  },
  licensing: {
    title: "B2B SaaS licensing inquiry",
    body: "Create your account and we'll reach out about licensing the Living Budget engine.",
  },
};

export default async function SignUp({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; interest?: string }>;
}) {
  const { error, interest } = await searchParams;
  const inquiry = interest ? INTERESTS[interest.toLowerCase()] : undefined;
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
