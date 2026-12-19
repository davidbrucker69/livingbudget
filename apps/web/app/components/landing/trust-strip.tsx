import type { Audience } from "@/lib/videos";
import { WerksLinkText } from "./werks-link-text";

function ShieldIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M10 2.2 16.5 4.6v4.6c0 4-2.7 7.3-6.5 8.6C6.2 16.5 3.5 13.2 3.5 9.2V4.6L10 2.2Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="m7.2 10 2 2 3.7-3.9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PeopleIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <circle cx="7.2" cy="6.6" r="2.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M2.4 16.6c.4-3 2.3-4.6 4.8-4.6s4.4 1.6 4.8 4.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="14" cy="7.4" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M13.4 12.2c2.3 0 3.9 1.5 4.2 4.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="2.5" y="4.5" width="15" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="m3.5 6 6.5 5 6.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TrustStrip({ audience }: { audience: Audience }) {
  return (
    <section className="ed-section ed-trust" id="trust" aria-labelledby="trust-title">
      <div className="ed-wrap">
        <div className="ed-section-head">
          <p className="ed-section-index">Who makes Living Budget</p>
          <h2 className="ed-section-title" id="trust-title">
            Built by people who budget for real.
          </h2>
        </div>
        <div className="ed-trust-grid">
          <article className="ed-trust-card">
            <span className="ed-trust-icon" aria-hidden="true">
              <PeopleIcon />
            </span>
            <h3>Who is behind it</h3>
            <p>
              {audience === "business"
                ? <WerksLinkText text="Living Budget is built by the team behind Werks For You. It was founded and invented by David W. Brucker, P.E., of Kansas City, an owner who runs one." />
                : "Living Budget was founded and invented by David W. Brucker, P.E., of Kansas City, a business owner who wanted a budget that keeps up with real life."}
            </p>
            <p>
              <a className="ed-trust-about" href="/about">
                Meet David and read about Living Budget
              </a>
            </p>
            <p>
              <strong>Patent pending</strong> means protection for how Living Budget works has been applied for and
              is still under review.
            </p>
          </article>
          <article className="ed-trust-card">
            <span className="ed-trust-icon" aria-hidden="true">
              <ShieldIcon />
            </span>
            <h3>Your data</h3>
            <p>
              Your password is stored only as a secure hash, and card details are handled by Stripe, our payment
              processor. Living Budget does not keep your full card number. We do not sell your personal data.
            </p>
            <p>
              Want a copy of your data, or want it deleted? Email us and we will help. Read the{" "}
              <a href="/privacy">Privacy Policy</a>.
            </p>
          </article>
          <article className="ed-trust-card">
            <span className="ed-trust-icon" aria-hidden="true">
              <MailIcon />
            </span>
            <h3>Support</h3>
            <p>Questions about your trial, billing, or your budget?</p>
            <p>
              <a className="ed-trust-mail" href="mailto:support@livingbudget.com">
                support@livingbudget.com
              </a>
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
