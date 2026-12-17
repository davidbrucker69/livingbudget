import { signUpAction } from "../actions";
import { ErrorNote } from "@/lib/error";

export default async function SignUp({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h1>Start free</h1>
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
    </>
  );
}
