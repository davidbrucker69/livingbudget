"use client";

import { useActionState } from "react";
import { newRecoveryCodesAction } from "./actions";
import { RecoveryCodes } from "./two-step/confirm-form";

export function NewRecoveryCodes() {
  const [state, run, pending] = useActionState(newRecoveryCodesAction, {});
  if (state.codes) return <RecoveryCodes codes={state.codes} />;
  return (
    <form className="row" action={run}>
      {state.error ? <p className="error" role="alert">{state.error}</p> : null}
      <label>
        Your password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <button className="plain" type="submit" disabled={pending}>
        Get new recovery codes
      </button>
    </form>
  );
}
