"use client";

import { useState } from "react";

type Billing = "monthly" | "annual";

interface Plan {
  name: string;
  badge?: string;
  highlight?: boolean;
  primaryCta?: boolean;
  monthlyPrice: string;
  monthlyPeriod: string;
  annualPrice: string;
  annualPeriod: string;
  features: string[];
}

const PLANS: Plan[] = [
  {
    name: "Free",
    primaryCta: true,
    monthlyPrice: "$0.00",
    monthlyPeriod: "/ forever",
    annualPrice: "$0.00",
    annualPeriod: "/ forever",
    features: [
      "Set up your budget by hand",
      "Import bank files (CSV, Excel, OFX, QFX, QIF)",
      "Checkups on demand",
      "Dated versions of every change",
      "Locked commitments",
    ],
  },
  {
    name: "Personal",
    monthlyPrice: "$4.99",
    monthlyPeriod: "/ month",
    annualPrice: "$48.00",
    annualPeriod: "/ year",
    features: [
      "Everything in Free",
      "2 linked bank or card accounts included",
      "+$1.00 / month per extra account",
      "Scheduled checkups",
      "Plain-English explanations",
      "Decline memory",
    ],
  },
  {
    name: "Business Single Entity",
    badge: "For one business",
    highlight: true,
    monthlyPrice: "$29.00",
    monthlyPeriod: "/ month",
    annualPrice: "$278.00",
    annualPeriod: "/ year",
    features: [
      "Everything in Personal",
      "Business budget from your books",
      "Living checkup of sales and overhead",
      "Updated rates for new estimates",
      "WP/Woo Pro plugin included",
    ],
  },
  {
    name: "Business Multi-Entity",
    monthlyPrice: "$59.00",
    monthlyPeriod: "/ month",
    annualPrice: "$566.00",
    annualPeriod: "/ year",
    features: [
      "Everything in Business Single Entity",
      "More than one company",
      "Shared costs split across companies",
      "WP/Woo Pro plugin included",
    ],
  },
];

export function PricingSection() {
  const [billing, setBilling] = useState<Billing>("monthly");

  return (
    <div className="lp-pricing-wrap">
      <div className="lp-billing-toggle-wrap">
        <div className="lp-billing-toggle" role="group" aria-label="Billing period">
          <button
            type="button"
            aria-pressed={billing === "monthly"}
            className={`lp-toggle-btn${billing === "monthly" ? " is-active" : ""}`}
            onClick={() => setBilling("monthly")}
          >
            Monthly
          </button>
          <button
            type="button"
            aria-pressed={billing === "annual"}
            className={`lp-toggle-btn${billing === "annual" ? " is-active" : ""}`}
            onClick={() => setBilling("annual")}
          >
            Annual
          </button>
        </div>
        <span className="lp-billing-note">Annual costs less</span>
      </div>

      <div className="lp-plans-grid" data-pricing-cta>
        {PLANS.map((plan) => {
          const price = billing === "monthly" ? plan.monthlyPrice : plan.annualPrice;
          const period = billing === "monthly" ? plan.monthlyPeriod : plan.annualPeriod;
          return (
            <article
              key={plan.name}
              className={`lp-plan-card${plan.highlight ? " is-highlighted" : ""}`}
            >
              <div className="lp-plan-head">
                <h3>{plan.name}</h3>
                {plan.badge && <span className="lp-plan-chip">{plan.badge}</span>}
              </div>

              <div className="lp-plan-price-row">
                <span className="lp-plan-price">{price}</span>
                <span className="lp-plan-period">{period}</span>
              </div>

              <ul className="lp-plan-features">
                {plan.features.map((feat) => (
                  <li key={feat}>{feat}</li>
                ))}
              </ul>

              <div className="lp-plan-cta">
                <a
                  href="/signup"
                  className={plan.primaryCta ? "lp-btn-primary is-full" : "lp-btn-secondary is-full"}
                >
                  Start free
                </a>
              </div>
            </article>
          );
        })}
      </div>

      <div className="lp-wide-plans-grid">
        <article className="lp-wide-plan-card" id="plugin">
          <div className="lp-wide-plan-body">
            <h3>WordPress / WooCommerce plugin</h3>
            <p className="lp-wide-plan-price">
              Free plugin <span className="lp-tabular">$0.00</span>. Pro{" "}
              <span className="lp-tabular lp-nowrap">$99.00 / site / year</span>.
            </p>
            <p>
              Run Living Budget checkups from your WordPress site. The Pro plugin is included
              with Business Single Entity and Business Multi-Entity.
            </p>
          </div>
          <div className="lp-wide-plan-action">
            <a href="/signup?interest=plugin" className="lp-text-link">
              Ask about the plugin
            </a>
          </div>
        </article>

        <article className="lp-wide-plan-card" id="licensing">
          <div className="lp-wide-plan-body">
            <h3>B2B SaaS Licensing</h3>
            <p className="lp-wide-plan-price">Custom / Licensing</p>
            <p>
              License the Living Budget engine for your own software through the B2B SaaS API.
            </p>
          </div>
          <div className="lp-wide-plan-action">
            <a href="/signup?interest=licensing" className="lp-text-link">
              Ask about licensing
            </a>
          </div>
        </article>
      </div>

      <p className="lp-pricing-footnote">
        Free stays free. Usage is measured, and your figures join anonymous totals unless you turn
        that off.
      </p>
    </div>
  );
}
