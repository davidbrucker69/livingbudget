import { signInAction } from "../actions";
import { ErrorNote } from "@/lib/error";

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h1>Sign in</h1>
      <ErrorNote error={error} />
      <form className="stack" action={signInAction}>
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
        New here? <a href="/signup">Start free</a>.
      </p>
    </>
  );
}
