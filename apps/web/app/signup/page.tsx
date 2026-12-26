import type { Metadata } from "next";
import { peekInvite } from "@livingbudget/core";
import { SignUpForm } from "./signup-form";
import { safeNext, sql } from "@/lib/server";
import { ErrorNote } from "@/lib/error";
import { AuthShell } from "../components/auth-shell";
import { wantsFree } from "@livingbudget/connectors";
import {
  FREE_CTA,
  FREE_HREF,
  FREE_POINTS,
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
  title: "Start free | Living Budget",
  description:
    "Start a household budget free, with no card needed. Paid plans start with a 30-day free trial, which needs a card.",
  alternates: { canonical: "/signup" },
};

const INTERESTS: Record<string, { title: string; body: string; ready?: boolean }> = {
  plugin: {
    title: "Set up the WordPress and WooCommerce plugin",
    body: "Create your account, then start a household or business. Open WordPress there to connect your site.",
    ready: true,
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
  const free = wantsFree(q.plan);
  const plan = free ? null : (publicPlan(q.plan) ?? publicPlan(q.mode));
  const billing: PublicBilling = publicBilling(q.billing) ?? "monthly";
  const waitlistOnly = !!inquiry && !plan && !free;
  // Joining someone's budget from an invite: a free account, no plan to pick.
  const next = safeNext(q.next);
  const inviteToken = next?.startsWith("/invite?t=") ? next.slice("/invite?t=".length) : null;
  const invite = inviteToken && !plan && !free ? await peekInvite(sql(), inviteToken) : null;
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

      {free ? (
        <div className="auth-plan" role="status">
          <p className="auth-plan-kicker">Your plan</p>
          <p className="auth-plan-name">Free, $0.00</p>
          <p className="auth-plan-trial">
            For your household. No card needed, and it does not run out. You can move to Personal whenever you want more.
          </p>
          <p className="auth-plan-switch">
            <span className="auth-plan-switch-line">
              <a href="/signup">Choose a different plan</a>
            </span>
          </p>
        </div>
      ) : plan ? (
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
            Households can start free, with no card. Paid plans start with a {TRIAL_PERIOD_DAYS}-day free trial, which needs a card.
          </p>
          <div className="auth-plan-grid">
            <div className="auth-plan-option">
              <strong>Free</strong>
              <span>$0.00. No card needed. {FREE_POINTS[0]}.</span>
              <div className="auth-plan-option-links">
                <a href={FREE_HREF}>{FREE_CTA}</a>
              </div>
            </div>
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

      <h1>{waitlistOnly ? (inquiry.ready ? "Create your account" : "Get notified") : plan ? TRIAL_CTA : free ? FREE_CTA : "Get started"}</h1>
      <p className="auth-sub">
        {waitlistOnly
          ? "Watch your money. Easily track your budget."
          : free
            ? "Create your account and we will walk you through your first plan."
            : plan
            ? `Create your account, then add a card to start the ${TRIAL_PERIOD_DAYS}-day trial.`
            : "Pick a plan above, then create your account."}
      </p>
      <ErrorNote error={q.error} />

      {plan || free || waitlistOnly ? (
        <SignUpForm
          plan={free ? "free" : plan?.id}
          billing={billing}
          mode={free ? "personal" : plan?.mode}
          interest={inquiry && !inquiry.ready ? key : undefined}
          waitlistOnly={waitlistOnly}
        />
      ) : (
        <p className="auth-alt">
          Already have an account? <a href="/signin">Sign in</a>
        </p>
      )}

      {plan || free || waitlistOnly ? (
        <p className="auth-alt">
          Already have an account? <a href="/signin">Sign in</a>
        </p>
      ) : null}
    </AuthShell>
  );
}
