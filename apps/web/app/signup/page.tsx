import type { Metadata } from "next";
import { peekInvite } from "@livingbudget/core";
import { SignUpForm } from "./signup-form";
import { safeNext, sql } from "@/lib/server";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";
import {
  PUBLIC_PLANS,
  TRIAL_CTA,
  TRIAL_PERIOD_DAYS,
  planPriceLabel,
  publicBilling,
  publicPlan,
  signupHref,
  yearlySavingsCents,
  trialRenewalSentence,
  type PublicBilling,
} from "@/lib/offer";

export const metadata: Metadata = {
  title: "Start 30-day free trial | Living Budget",
  description:
    "Create a Living Budget account and start a 30-day free trial. A card is required. Cancel anytime.",
  alternates: { canonical: "/signup" },
};

const INTERESTS: Record<string, { title: string; body: string }> = {
  plugin: {
    title: "WordPress & WooCommerce plugin: coming soon",
    body: "The plugin is not available yet. Create an account and we will email you when it is ready.",
  },
  licensing: {
    title: "B2B licensing: coming soon",
    body: "Licensing is not available yet. Create an account and we will email you when it is ready.",
  },
};

export default async function SignUp({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; interest?: string; plan?: string; mode?: string; billing?: string; next?: string }>;
}) {
  const q = await searchParams;
  const key = q.interest?.toLowerCase();
  const inquiry = key ? INTERESTS[key] : undefined;
  const plan = publicPlan(q.plan) ?? publicPlan(q.mode);
  const billing: PublicBilling = publicBilling(q.billing) ?? "monthly";
  const waitlistOnly = !!inquiry && !plan;
  // Joining someone's budget from an invite: a free account, no plan to pick.
  const next = safeNext(q.next);
  const inviteToken = next?.startsWith("/invite?t=") ? next.slice("/invite?t=".length) : null;
  const invite = inviteToken && !plan ? await peekInvite(sql(), inviteToken) : null;
  if (invite) {
    return (
      <AuthShell page="signup">
        <h1>Create your account to join</h1>
        <p className="auth-sub">
          {invite.invitedByName} invited {invite.email} to {invite.tenantName}. Your own account is free.
        </p>
        <ErrorNote error={q.error} />
        <SignUpForm waitlistOnly={false} next={next!} email={invite.email} />
        <p className="auth-alt">
          Already have an account? <a href={`/signin?next=${encodeURIComponent(next!)}`}>Sign in</a>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell page="signup">
      {inquiry ? (
        <div className="auth-interest" role="note">
          <p className="auth-interest-title">{inquiry.title}</p>
          <p>{inquiry.body}</p>
        </div>
      ) : null}

      {plan ? (
        <div className="auth-plan" role="status">
          <p className="auth-plan-kicker">Your plan</p>
          <p className="auth-plan-name">
            {plan.name}, {planPriceLabel(plan, billing)}
          </p>
          <p className="auth-plan-trial">
            {TRIAL_PERIOD_DAYS}-day free trial. A card is required. You will not be charged today. {trialRenewalSentence(plan, billing)}
          </p>
          <p className="auth-plan-switch">
            <span className="auth-plan-switch-line">
              <a href={signupHref(plan.id, billing === "monthly" ? "yearly" : "monthly")}>
                Switch to {billing === "monthly" ? "yearly" : "monthly"} billing
              </a>
              {billing === "monthly" ? (
                <span className="auth-plan-switch-save">
                  Save ${(yearlySavingsCents(plan) / 100).toFixed(2)} by going yearly
                </span>
              ) : null}
            </span>
            <span className="auth-plan-switch-line">
              <a href="/signup">Choose a different plan</a>
            </span>
          </p>
        </div>
      ) : waitlistOnly ? null : (
        <div className="auth-plan-pick">
          <p className="auth-plan-kicker">Choose a plan to start</p>
          <p className="auth-plan-note">
            Every plan starts with a {TRIAL_PERIOD_DAYS}-day free trial. A card is required at checkout.
          </p>
          <div className="auth-plan-grid">
            {PUBLIC_PLANS.map((p) => (
              <div key={p.id} className="auth-plan-option">
                <strong>{p.name}</strong>
                <span>
                  ${(p.monthlyCents / 100).toFixed(2)} / month or ${(p.yearlyCents / 100).toFixed(2)} / year
                </span>
                <div className="auth-plan-option-links">
                  <a href={signupHref(p.id, "monthly")}>Monthly</a>
                  <a href={signupHref(p.id, "yearly")}>Yearly</a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <h1>{waitlistOnly ? "Get notified" : TRIAL_CTA}</h1>
      <p className="auth-sub">
        {waitlistOnly
          ? "Watch your money. Easily track your budget."
          : plan
            ? `Create your account, then add a card to start the ${TRIAL_PERIOD_DAYS}-day trial.`
            : "Pick a plan above, then create your account."}
      </p>
      <ErrorNote error={q.error} />

      {plan || waitlistOnly ? (
        <SignUpForm
          plan={plan?.id}
          billing={billing}
          mode={plan?.mode}
          interest={inquiry ? key : undefined}
          waitlistOnly={waitlistOnly}
        />
      ) : (
        <p className="auth-alt">
          Already have an account? <a href="/signin">Sign in</a>
        </p>
      )}

      {plan || waitlistOnly ? (
        <p className="auth-alt">
          Already have an account? <a href="/signin">Sign in</a>
        </p>
      ) : null}
    </AuthShell>
  );
}
