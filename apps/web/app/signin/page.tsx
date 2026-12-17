import { signInAction } from "../actions";
import { ErrorNote } from "@/lib/error";
import { safeNext } from "@/lib/server";

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string; next?: string }> }) {
  const { error, reset, next } = await searchParams;
  const back = safeNext(next);
  return (
    <>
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
      <p>
        <a href="/forgot">Forgot your password?</a> · New here? <a href="/signup">Start free</a>.
      </p>
    </>
  );
}
