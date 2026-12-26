"use client";

import { useActionState } from "react";
import { confirmTwoStepAction } from "../actions";

export function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="card">
      <h2>Save your recovery codes</h2>
      <p>If you lose your phone, each of these codes signs you in once. Keep them somewhere safe, such as a password manager. They are shown only now.</p>
      <pre style={{ fontSize: "1.05rem", lineHeight: 1.7 }}>{codes.join("\n")}</pre>
      <p>
        <a href="/account#security">Done</a>
      </p>
    </div>
  );
}

export function ConfirmTwoStep({ alreadyOn = false }: { alreadyOn?: boolean }) {
  const [state, run, pending] = useActionState(confirmTwoStepAction, {});
  if (state.codes) {
    return (
      <>
        <p className="note" role="status">Two-step sign in is on.</p>
        <RecoveryCodes codes={state.codes} />
      </>
    );
  }
  if (alreadyOn) return <p className="note">Two-step sign in is already on.</p>;
  return (
    <form className="stack" action={run}>
      {state.error ? <p className="error" role="alert">{state.error}</p> : null}
      <label>
        Code from the app
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required maxLength={7} />
      </label>
      <button type="submit" disabled={pending}>
        Turn on
      </button>
    </form>
  );
}
