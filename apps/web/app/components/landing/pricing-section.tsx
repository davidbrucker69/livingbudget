"use client";

import { useState } from "react";
import {
  FREE_CTA,
  FREE_HREF,
  FREE_POINTS,
  PUBLIC_PLANS,
  TRIAL_PERIOD_DAYS,
  planPriceLabel,
  signupHref,
  yearlySavingsLabel,
  type PublicBilling,
} from "@/lib/offer";
import type { Audience } from "@/lib/videos";
import { WerksCallout } from "./werks-callout";

export function PricingSection({ audience }: { audience: Audience }) {
  const [billing, setBilling] = useState<PublicBilling>("monthly");
  const plans = PUBLIC_PLANS.filter((plan) => plan.mode === audience);

  return (
    <div className="ed-pricing-wrap">
      <div className="ed-pricing-controls">
        <div className="ed-billing-toggle" role="group" aria-label="Billing period">
          <button
            type="button"
            className={billing === "monthly" ? "ed-bill-btn is-active" : "ed-bill-btn"}
            onClick={() => setBilling("monthly")}
            aria-pressed={billing === "monthly"}
          >
            Monthly
          </button>
          <button
            type="button"
            className={billing === "yearly" ? "ed-bill-btn is-active" : "ed-bill-btn"}
            onClick={() => setBilling("yearly")}
            aria-pressed={billing === "yearly"}
          >
            Yearly <span className="ed-save-tag">Save 20%</span>
          </button>
        </div>
        <p className="ed-pricing-note">
          {audience === "personal" ? "Free needs no card. Personal starts with a " : ""}
          {TRIAL_PERIOD_DAYS}-day free trial. Card required{audience === "personal" ? " for the trial" : ""}. Then the plan renews at the price shown unless you cancel.
        </p>
      </div>

      <div className="ed-rate-grid is-two">
        {audience === "personal" ? (
          <article className="ed-rate-col">
            <div className="ed-rate-top">
              <div className="ed-rate-name-row">
                <h3>Free</h3>
              </div>
              <div className="ed-rate-price-row">
                <span className="ed-rate-price">$0.00</span>
              </div>
              <p className="ed-rate-alt">No card needed</p>
              <p className="ed-rate-trial">For one household. It does not run out.</p>
            </div>
            <ul className="ed-rate-list">
              {FREE_POINTS.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <div className="ed-rate-cta">
              <a href={FREE_HREF} className="lp-btn-ink is-full">
                {FREE_CTA}
              </a>
            </div>
          </article>
        ) : null}
        {plans.map((plan) => {
          const price = billing === "monthly" ? `$${(plan.monthlyCents / 100).toFixed(2)}` : `$${(plan.yearlyCents / 100).toFixed(2)}`;
          const period = billing === "monthly" ? "/ month" : "/ year";
          const alt =
            billing === "monthly"
              ? `or $${(plan.yearlyCents / 100).toFixed(2)} / year`
              : `or $${(plan.monthlyCents / 100).toFixed(2)} / month`;
          return (
            <article
              key={plan.id}
              className={[
                "ed-rate-col",
                plan.featured ? "is-featured" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div className="ed-rate-top">
                <div className="ed-rate-name-row">
                  <h3>{plan.name}</h3>
                  {plan.tag ? <span className="ed-rate-badge">{plan.tag}</span> : null}
                </div>
                <div className="ed-rate-price-row">
                  <span className="ed-rate-price">{price}</span>
                  <span className="ed-rate-period">{period}</span>
                </div>
                <p className="ed-rate-alt">{alt}</p>
                <p className={billing === "yearly" ? "ed-rate-save is-annual" : "ed-rate-save"}>
                  {yearlySavingsLabel(plan)}
                </p>
                {plan.subline ? <p className="ed-rate-sub">{plan.subline}</p> : null}
                <p className="ed-rate-trial">
                  {TRIAL_PERIOD_DAYS}-day free trial, then {planPriceLabel(plan, billing)}. Cancel anytime.
                </p>
              </div>

              <ul className="ed-rate-list">
                {plan.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>

              <div className="ed-rate-cta">
                <a
                  href={signupHref(plan.id, billing)}
                  className={audience === "business" ? "lp-btn-ink is-full" : "lp-btn-outline is-full"}
                >
                  {plan.chooseLabel}
                </a>
              </div>
            </article>
          );
        })}
      </div>

      {audience === "business" ? <WerksCallout /> : null}

      {audience === "business" ? (
        <aside className="ed-soon-banner" id="plugin">
          <div>
            <p className="ed-soon-kicker">WordPress and WooCommerce</p>
            <p className="ed-soon-copy">
              See your budget and send store sales from your own site. Free $0.00, Pro $99.00 / site / year. B2B SaaS licensing is coming soon.
            </p>
          </div>
          <div className="ed-soon-links">
            <a href="/wordpress" className="ed-text-arrow">
              Get the plugin
            </a>
            <a href="/signup?interest=licensing" className="ed-text-arrow" id="licensing">
              Licensing waitlist
            </a>
          </div>
        </aside>
      ) : null}

      <p className="ed-footnote">
        Exact two-decimal pricing.
        {audience === "personal" ? (
          <>
            {" "}
            Run a company too? <a href="/business">See Business pricing</a>.
          </>
        ) : (
          <>
            {" "}
            Need a household budget? <a href="/personal">See Personal pricing</a>.
          </>
        )}
      </p>
    </div>
  );
}
