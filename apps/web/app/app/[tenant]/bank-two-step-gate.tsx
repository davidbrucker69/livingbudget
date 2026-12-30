import { SignOutButton } from "../../components/sign-out";
import { startTwoStepAction } from "../../account/actions";
import { disconnectAllBanks } from "./money-actions";

export function BankTwoStepGate({ tenant, state, links, backToBudget, resume }: { tenant: string; state: "enroll" | "signin"; links: number; backToBudget?: boolean; resume?: string }) {
  return (
    <>
      <h1>Two-step sign in for linked banks</h1>
      <div className="card">
        {state === "enroll" ? (
          <>
            <p>Linked banks need two-step sign in. Each time you sign in, you enter your password and a code from an authenticator app on your phone, so a stolen password is not enough to see your bank data.</p>
            <p>It takes about two minutes to set up. You will get recovery codes in case you lose your phone.</p>
            <form action={startTwoStepAction}>
              <input type="hidden" name="next" value={resume ?? "/app/" + tenant + "/banks"} />
              <button type="submit">Set up two-step sign in</button>
            </form>
          </>
        ) : (
          <>
            <p>Two-step sign in is on for your login, but this browser signed in before it was on. Sign out, then sign in again with your password and the code from your authenticator app.</p>
            <SignOutButton />
          </>
        )}
      </div>
      {links > 0 ? (
        <div className="card">
          <h2>Disconnect your banks</h2>
          <p>
            You can disconnect {links === 1 ? "your linked bank" : `all ${links} linked banks`} now without two-step sign in. Transactions already brought in stay in this budget.
          </p>
          <form action={disconnectAllBanks.bind(null, tenant)}>
            <button className="plain" type="submit">
              {links === 1 ? "Disconnect bank" : "Disconnect all banks"}
            </button>
          </form>
        </div>
      ) : null}
      <p style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
        {backToBudget ? <a style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }} href={"/app/" + tenant}>Back to this budget</a> : null}
        <a style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }} href="/app">Back to My budgets</a>
      </p>
    </>
  );
}
