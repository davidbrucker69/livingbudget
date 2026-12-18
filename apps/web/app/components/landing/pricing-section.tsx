"use client";

import { useState } from "react";

interface Plan {
  id: string;
  name: string;
  tag?: string;
  monthly: string;
  yearly: string;
  monthlyPeriod: string;
  yearlyPeriod: string;
  subline: string;
  bullets: string[];
  featured?: boolean;
}

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    monthly: "$0.00",
    yearly: "$0.00",
    monthlyPeriod: "/ forever",
    yearlyPeriod: "/ forever",
    subline: "No card needed. Start with a CSV or manual entries.",
    bullets: [
      "Manual entry + CSV, Excel, OFX, QFX, QIF imports",
      "Deterministic drift checkups with clear math",
      "Locked bills and full dated version history",
    ],
  },
  {
    id: "personal",
    name: "Personal",
    tag: "MOST COMMON",
    monthly: "$4.99",
    yearly: "$48.00",
    monthlyPeriod: "/ month",
    yearlyPeriod: "/ year",
    subline: "2 linked bank or card accounts included. +$1.00/mo per extra account.",
    bullets: [
      "Everything in Free",
      "Automatic bank and card sync (2 accounts included)",
      "Household drift alerts before small leaks compound",
    ],
    featured: true,
  },
  {
    id: "business-single",
    name: "Business Single Entity",
    monthly: "$29.00",
    yearly: "$278.00",
    monthlyPeriod: "/ month",
    yearlyPeriod: "/ year",
    subline: "One operating company. The WordPress Pro plugin is included when it launches.",
    bullets: [
      "12-month ledger import or guided business setup",
      "Living checkup of sales and overhead against your books",
      "WordPress & WooCommerce Pro plugin, coming soon",
    ],
  },
  {
    id: "business-multi",
    name: "Business Multi-Entity",
    monthly: "$59.00",
    yearly: "$566.00",
    monthlyPeriod: "/ month",
    yearlyPeriod: "/ year",
    subline: "Multiple entities or divisions. The WordPress Pro plugin is included when it launches.",
    bullets: [
      "Separate living budgets per entity or division",
      "Consolidated oversight without mixing books",
      "WordPress & WooCommerce Pro plugin, coming soon",
    ],
  },
];

export function PricingSection() {
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");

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
        <p className="ed-pricing-note">Exact two-decimal pricing. Cancel anytime.</p>
      </div>

      <div className="ed-rate-grid">
        {PLANS.map((plan) => {
          const price = billing === "monthly" ? plan.monthly : plan.yearly;
          const period = billing === "monthly" ? plan.monthlyPeriod : plan.yearlyPeriod;
          return (
            <article
              key={plan.id}
              className={plan.featured ? "ed-rate-col is-featured" : "ed-rate-col"}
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
                {plan.monthly !== plan.yearly ? (
                  <p className="ed-rate-alt">
                    {billing === "monthly" ? `or ${plan.yearly} / year` : `or ${plan.monthly} / month`}
                  </p>
                ) : null}
                <p className="ed-rate-sub">{plan.subline}</p>
              </div>

              <ul className="ed-rate-list">
                {plan.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>

              <div className="ed-rate-cta">
                <a
                  href="/signup"
                  className={plan.featured ? "lp-btn-ink is-full" : "lp-btn-outline is-full"}
                >
                  Start free
                </a>
              </div>
            </article>
          );
        })}
      </div>

      <div className="ed-ext-grid">
        <article className="ed-ext-cell" id="plugin">
          <div className="ed-ext-head">
            <h3>
              WordPress &amp; WooCommerce Plugin <span className="ed-rate-badge">Coming soon</span>
            </h3>
            <p className="ed-ext-price">
              Free <span className="ed-mono">$0.00</span> · Pro{" "}
              <span className="ed-mono ed-nowrap">$99.00 / site / year</span>
            </p>
          </div>
          <p className="ed-ext-body">
            Run Living Budget checkups right inside WordPress. Not available yet. When it launches,
            Pro is included free with Business Single Entity and Business Multi-Entity.
          </p>
          <a href="/signup?interest=plugin" className="ed-text-arrow">
            Tell me when it is ready →
          </a>
        </article>

        <article className="ed-ext-cell" id="licensing">
          <div className="ed-ext-head">
            <h3>
              B2B SaaS Licensing <span className="ed-rate-badge">Coming soon</span>
            </h3>
            <p className="ed-ext-price">Custom / Licensing</p>
          </div>
          <p className="ed-ext-body">
            License the deterministic Living Budget engine for your own software platform through
            the B2B SaaS API. Not available yet.
          </p>
          <a href="/signup?interest=licensing" className="ed-text-arrow">
            Tell me when it is ready →
          </a>
        </article>
      </div>

      <table className="ed-price-table">
        <caption>Every plan and price, in US dollars</caption>
        <thead>
          <tr>
            <th scope="col">Plan</th>
            <th scope="col">Monthly</th>
            <th scope="col">Yearly</th>
          </tr>
        </thead>
        <tbody>
          {PLANS.map((plan) => (
            <tr key={plan.id}>
              <th scope="row">{plan.name}</th>
              <td>{plan.id === "free" ? "$0.00, forever" : `${plan.monthly} / month`}</td>
              <td>{plan.id === "free" ? "$0.00, forever" : `${plan.yearly} / year`}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">Extra linked account (Personal)</th>
            <td>$1.00 / month</td>
            <td>$12.00 / year</td>
          </tr>
        </tbody>
      </table>

      <p className="ed-footnote">
        Free stays free. Usage is measured, and your figures join anonymous totals unless you turn
        that off.
      </p>
    </div>
  );
}
