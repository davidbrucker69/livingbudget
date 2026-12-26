import type { Metadata } from "next";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";
import { SubmitGuard } from "../components/submit-guard";
import { newsSignupAction } from "./actions";

export const metadata: Metadata = {
  title: "News from Living Budget",
  description: "Get a useful email now and then about keeping a budget that fits real life.",
  alternates: { canonical: "/news" },
};

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const q = await searchParams;
  return (
    <AuthShell page="signin">
      {q.sent ? (
        <>
          <h1>Check your email</h1>
          <p className="auth-sub">If you are not on the list yet, we sent you an email. Use the button in it to say yes. You will not get news until you do.</p>
        </>
      ) : (
        <>
          <h1>Get news from Living Budget</h1>
          <p className="auth-sub">A useful email now and then about keeping a budget that fits real life. Unsubscribe any time with one click.</p>
          <ErrorNote error={q.error} />
          <form className="stack" action={newsSignupAction}>
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
            <label>
              First name (optional)
              <input name="name" autoComplete="given-name" maxLength={60} />
            </label>
            <div hidden>
              <label>
                Leave this empty
                <input name="website" tabIndex={-1} autoComplete="off" />
              </label>
            </div>
            <button type="submit">Join the list</button>
          </form>
          <p className="auth-sub">
            See how we use your email in our <a href="/privacy">Privacy Policy</a>.
          </p>
        </>
      )}
      <SubmitGuard />
    </AuthShell>
  );
}
