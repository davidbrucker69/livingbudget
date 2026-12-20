import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveAdmin } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { ADMIN_COOKIE, requireAdminLogin } from "@/lib/admin";
import { sql } from "@/lib/server";
import { sendAdminCodeAction, verifyAdminCodeAction } from "../actions";

export default async function AdminVerify({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const { token, email } = await requireAdminLogin("/admin/verify");
  const admin = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (admin && (await resolveAdmin(sql(), admin, token))) redirect("/admin");
  const q = await searchParams;
  return (
    <>
      <h1>Admin sign in</h1>
      <ErrorNote error={q.error} />
      <div className="card">
        <p>
          For the admin area, we email a six digit code to <strong>{email}</strong>. It works once, for 10 minutes, in this browser. Admin access lasts 8 hours, or until you sign out.
        </p>
        <form action={sendAdminCodeAction}>
          <button type="submit">{q.sent ? "Send a new code" : "Email me a code"}</button>
        </form>
      </div>
      {q.sent ? (
        <div className="card">
          {!q.error ? <p className="note">Code sent. Check your email.</p> : null}
          <form className="stack" action={verifyAdminCodeAction}>
            <label>
              Code
              <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
            </label>
            <button type="submit">Open admin</button>
          </form>
        </div>
      ) : null}
    </>
  );
}
