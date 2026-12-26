import { ErrorNote } from "@/lib/error";
import { safeAdminNext } from "@/lib/admin";
import { sendAdminCodeAction, verifyAdminCodeAction } from "./actions";

export const ADMIN_NEUTRAL_NOTE = "If that's an admin email, a code is on its way. It works once, for 10 minutes, in this browser.";

export interface AdminSignInQuery {
  error?: string;
  sent?: string;
  email?: string;
  next?: string;
}

/** The admin sign in: an admin email, then the code emailed to it. No password. */
export function AdminSignIn({ next, q }: { next: string; q: AdminSignInQuery }) {
  const back = safeAdminNext(next);
  const email = (q.email ?? "").slice(0, 254);
  const sent = q.sent === "1";
  return (
    <div className="admin-signin">
      <h1>Admin sign in</h1>
      <ErrorNote error={q.error} />
      {!sent ? (
        <form className="stack card" action={sendAdminCodeAction}>
          <input type="hidden" name="next" value={back} />
          <p>Enter your admin email and we will send you a six digit code.</p>
          <label>
            Admin email
            <input name="email" type="email" autoComplete="email" defaultValue={email} required autoFocus maxLength={254} />
          </label>
          <button type="submit">Send code</button>
        </form>
      ) : (
        <div className="card">
          {!q.error ? <p className="note">{ADMIN_NEUTRAL_NOTE}</p> : null}
          <form className="stack" action={verifyAdminCodeAction}>
            <input type="hidden" name="next" value={back} />
            <input type="hidden" name="email" value={email} />
            <label>
              Six digit code
              <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
            </label>
            <button type="submit">Sign in to admin</button>
          </form>
          <form action={sendAdminCodeAction} className="admin-signin-again">
            <input type="hidden" name="next" value={back} />
            <input type="hidden" name="email" value={email} />
            <button type="submit" className="plain">Send a new code</button>
          </form>
          <p className="admin-signin-again">
            <a href={back}>Use a different email</a>
          </p>
        </div>
      )}
    </div>
  );
}
