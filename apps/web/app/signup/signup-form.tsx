"use client";

import { useActionState, useState } from "react";
import { PasswordField } from "../components/password-field";
import { signUpAction, type SignUpState } from "../actions";

export function SignUpForm({
  plan,
  billing,
  mode,
  interest,
  waitlistOnly,
  next,
  email,
}: {
  plan?: string;
  billing?: string;
  mode?: "personal" | "business";
  interest?: string;
  waitlistOnly: boolean;
  /** Where to go after the account is made, such as an invite link. */
  next?: string;
  /** An email to start with, such as the one an invite was sent to. */
  email?: string;
}) {
  const [state, run, pending] = useActionState<SignUpState, FormData>(signUpAction, {});
  const v = state.values;
  const free = plan === "free";
  // React resets uncontrolled fields after a form action, so after a server error
  // remount the inputs with the values the visitor typed (returned in state).
  const [attempt, setAttempt] = useState(0);
  const [seen, setSeen] = useState(state);
  // The password lives only in this browser. The server never returns it, and
  // React's form reset after an action does not clear a controlled input.
  const [password, setPassword] = useState("");
  if (seen !== state) {
    setSeen(state);
    setAttempt((n) => n + 1);
  }

  return (
    <>
      {state.error ? (
        <p className="error" role="alert">
          {state.error.slice(0, 300)}
        </p>
      ) : null}
      <form className="stack" action={run} key={attempt}>
        {interest ? <input type="hidden" name="interest" value={interest} /> : null}
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {plan ? (
          <>
            <input type="hidden" name="plan" value={plan} />
            <input type="hidden" name="billing" value={billing} />
            <input type="hidden" name="mode" value={mode} />
          </>
        ) : null}
        <label>
          Your name
          <input name="name" autoComplete="name" maxLength={120} defaultValue={v?.name ?? ""} />
        </label>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required defaultValue={v?.email ?? email ?? ""} />
        </label>
        <PasswordField
          label="Password (10 characters or more)"
          name="password"
          autoComplete="new-password"
          minLength={10}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <label>
          ZIP code
          <input
            name="postalCode"
            autoComplete="postal-code"
            maxLength={16}
            placeholder="66062"
            required
            defaultValue={v?.postalCode ?? ""}
          />
        </label>
        {plan ? (
          <>
            <label>
              {mode === "business" ? "Business name" : "Household name"}
              <input
                name="workspace"
                required
                maxLength={120}
                placeholder={mode === "business" ? "Our shop" : "Our household"}
                defaultValue={v?.workspace ?? ""}
              />
            </label>
            <p className="auth-workspace-kind">
              Workspace type: <strong>{mode === "business" ? "Business" : "Household"}</strong>
              {free
                ? ". You are starting on the Free plan."
                : mode === "business"
                ? ". This matches the Business plan you chose."
                : ". This matches the Personal plan you chose."}
            </p>
            <label className="auth-terms">
              <input type="checkbox" name="terms" required defaultChecked={v?.terms ?? false} />{" "}
              <span>
                I agree to the <a href="/terms">Terms of Service</a> and{" "}
                <a href="/privacy">Privacy Policy</a>.
              </span>
            </label>
          </>
        ) : null}
        {next && !plan ? (
          <label className="auth-terms">
            <input type="checkbox" name="terms" required defaultChecked={v?.terms ?? false} />{" "}
            <span>
              I agree to the <a href="/terms">Terms of Service</a> and <a href="/privacy">Privacy Policy</a>.
            </span>
          </label>
        ) : null}
        <button type="submit" disabled={pending}>
          {waitlistOnly || next ? "Create my account" : free ? "Start free" : "Create account and continue"}
        </button>
      </form>
    </>
  );
}
