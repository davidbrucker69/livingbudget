export const WELCOME_TEXT = "Welcome to Living Budget. Your 30-day free trial is active. Let's set up your first budget.";
export const WELCOME_SYNCING_TEXT =
  "Stripe is still confirming your checkout, which usually takes a few seconds. You can start setting up your first budget right now.";
export const WELCOME_FREE_TEXT = "Welcome to Living Budget. You are on the Free plan, with no card needed. Let's set up your first budget.";

/**
 * Shown at the top of the workspace after Stripe Checkout returns to /app/<id>?welcome=1.
 * The workspace itself never waits on billing, so a webhook that is still a few seconds
 * behind cannot block setup: while the plan still reads Free, a second line says the
 * confirmation is on its way. A Free workspace that never started a checkout (no Stripe
 * customer) gets a Free welcome instead, with no mention of a trial or of Stripe.
 * A plain link back to the workspace (no query) dismisses it.
 */
export function WelcomeBanner({ tenant, plan, checkoutStarted = true }: { tenant: string; plan: string; checkoutStarted?: boolean }) {
  const freeOnly = plan === "free" && !checkoutStarted;
  const syncing = plan === "free" && checkoutStarted;
  return (
    <div className="welcome-banner" role="status">
      <div className="welcome-banner-text">
        <p>{freeOnly ? WELCOME_FREE_TEXT : WELCOME_TEXT}</p>
        {syncing ? <p className="welcome-banner-sync">{WELCOME_SYNCING_TEXT}</p> : null}
      </div>
      <a className="welcome-banner-dismiss" href={`/app/${tenant}`} aria-label="Dismiss welcome message">
        Dismiss
      </a>
    </div>
  );
}
