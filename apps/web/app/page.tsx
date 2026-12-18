import { HeroCheckupPreview } from "./components/landing/hero-checkup-preview";
import { MobileStickyCta } from "./components/landing/mobile-sticky-cta";
import { PricingSection } from "./components/landing/pricing-section";
import { ProposalReviewPreview } from "./components/landing/proposal-review-preview";
import { VersionTimelinePreview } from "./components/landing/version-timeline-preview";

const COMPARE_ROWS = [
  {
    question: "Who notices when spending drifts from the plan?",
    staticBudget: "You do, if you check.",
    livingBudget: "Living Budget checks and lists what drifted.",
  },
  {
    question: "Does it suggest an updated amount?",
    staticBudget: "No.",
    livingBudget: "Yes, with the reason.",
  },
  {
    question: "Who makes the change?",
    staticBudget: "You, by hand.",
    livingBudget: "You, by accepting, changing, or declining a proposal.",
  },
  {
    question: "Can a bill be protected from changes?",
    staticBudget: "Only by remembering not to edit it.",
    livingBudget: "Yes. Locked commitments are never changed.",
  },
  {
    question: "Can you see past versions?",
    staticBudget: "Only if you saved copies.",
    livingBudget: "Yes. Every accepted change is a dated version.",
  },
  {
    question: "What happens to a declined suggestion?",
    staticBudget: "Not applicable.",
    livingBudget: "It is remembered and not raised again unless the amount moves enough.",
  },
  {
    question: "Business: what happens to estimates already sent?",
    staticBudget: "Depends on how you keep them.",
    livingBudget: "They stay as they were. New estimates can use updated rates.",
  },
];

const FAQS = [
  {
    q: "Will Living Budget change my budget without asking me?",
    a: "No. Living Budget only proposes changes. Each proposal shows the current amount, the proposed amount, and the reason. Nothing changes until you accept it or save your own amount. You can decline any proposal, and Living Budget remembers your decline so it does not ask again unless the amount moves enough.",
  },
  {
    q: "How does Living Budget decide what to propose?",
    a: "A rules engine compares your plan with what actually happened over recent months. It proposes a change only when the difference passes the thresholds you can set. The same numbers always give the same findings. Each proposal comes with rule text that shows the amounts behind it, so you can check the reason yourself.",
  },
  {
    q: "Does AI set the amounts?",
    a: "No. AI may write a plain-English explanation of a proposal, but it never sets or changes an amount. Every amount comes from the rules engine or from your own edit. Before an explanation is shown, it is checked, and any explanation with a figure the engine did not compute is thrown out. Without AI, you still see the rule text.",
  },
  {
    q: "What happens to bills I cannot change, like rent?",
    a: "You can lock commitments such as rent, loan payments, insurance, and savings transfers. A locked commitment is never changed by a proposal or by an accepted change. If a change would lower a category below its locked bills, Living Budget refuses it and tells you why. If an outside cost moves, you get a notice instead of a change.",
  },
  {
    q: "Can I see what changed in my budget before?",
    a: "Yes. Every accepted change is saved as a new dated version, with the reason and the date. Earlier versions are kept, so you can see what your budget was at the time. Past months are compared with the version that was in force then. This gives you a clear record of how your budget changed.",
  },
  {
    q: "How do I get my numbers into Living Budget?",
    a: "You can enter transactions by hand or import bank files in CSV, Excel, OFX, QFX, or QIF format, including up to 12 months of history. Personal plans add linked bank and card accounts, with 2 included. Businesses can start from a guided setup or import 12 months of ledger history.",
  },
  {
    q: "I run a business. What changes when I accept a proposal?",
    a: "When you accept a business proposal, Living Budget updates the budget and can update labor rates, overhead shares, and item prices for estimates you create after that. Estimates you already sent stay locked as they were. Draft estimates that are not sent yet are marked out of date, so you can refresh them when you choose.",
  },
  {
    q: "Is there a free plan, and what does it cost to upgrade?",
    a: "Yes. Free is $0.00, forever. Personal is $4.99 a month or $48.00 a year, with 2 linked bank or card accounts and $1.00 a month for each extra account. Business Single Entity is $29.00 a month or $278.00 a year. Business Multi-Entity is $59.00 a month or $566.00 a year.",
  },
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "Living Budget",
      url: "https://livingbudget.com/",
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      description:
        "Living Budget compares your plan with what actually happened and proposes changes, each with the reason. You decide every one. Start free. Patent pending.",
      offers: [
        {
          "@type": "Offer",
          name: "Free",
          price: "0.00",
          priceCurrency: "USD",
        },
        {
          "@type": "Offer",
          name: "Personal",
          price: "4.99",
          priceCurrency: "USD",
        },
        {
          "@type": "Offer",
          name: "Business Single Entity",
          price: "29.00",
          priceCurrency: "USD",
        },
        {
          "@type": "Offer",
          name: "Business Multi-Entity",
          price: "59.00",
          priceCurrency: "USD",
        },
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a,
        },
      })),
    },
  ],
};

function CheckIcon() {
  return (
    <svg
      className="lp-check-icon"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="lp-root" id="top">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      {/* Section 0: Header */}
      <header className="lp-header">
        <div className="lp-header-inner">
          <a href="#top" className="lp-wordmark">
            <img
              src="/icon.svg"
              alt=""
              width={32}
              height={32}
              className="lp-wordmark-icon"
            />
            <span>Living Budget</span>
          </a>

          <nav className="lp-nav" aria-label="Primary">
            <div className="lp-nav-links">
              <a href="#how" className="lp-nav-link">
                How it works
              </a>
              <a href="#pricing" className="lp-nav-link">
                Pricing
              </a>
              <a href="#faq" className="lp-nav-link">
                FAQ
              </a>
            </div>
            <a href="/signin" className="lp-nav-signin">
              Sign in
            </a>
            <a href="/signup" className="lp-btn-primary is-header">
              Start free
            </a>
          </nav>
        </div>
      </header>

      <main>
        {/* Section 1: Hero */}
        <section className="lp-hero">
          <div className="lp-container">
            <div className="lp-hero-grid">
              <div className="lp-hero-copy">
                <p className="lp-eyebrow">
                  Budgeting software for households and small businesses
                </p>
                <h1>Watch your money. Easily track your budget.</h1>
                <p className="lp-hero-promise">
                  Living Budget compares your plan with what actually happened and proposes
                  changes, each with the reason. You accept, change, or decline every one.
                </p>
                <p className="lp-hero-entity">
                  Living Budget is budgeting software at livingbudget.com for households and
                  businesses. It works from your bank files, manual entries, or business books.
                </p>

                <div className="lp-hero-actions" data-hero-cta>
                  <a href="/signup" className="lp-btn-primary">
                    Start free
                  </a>
                  <a href="#pricing" className="lp-text-link">
                    See pricing
                  </a>
                </div>
                <p className="lp-microcopy">Free stays free. No card needed.</p>

                <ul className="lp-hero-cues">
                  <li>
                    <CheckIcon />
                    <span>Nothing changes without your OK</span>
                  </li>
                  <li>
                    <CheckIcon />
                    <span>Every change saved as a dated version</span>
                  </li>
                  <li>
                    <CheckIcon />
                    <span>Locked bills are never changed</span>
                  </li>
                </ul>
              </div>

              <div className="lp-hero-visual">
                <HeroCheckupPreview />
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Proof strip */}
        <section className="lp-section is-alt is-compact" aria-labelledby="proof-heading">
          <div className="lp-container">
            <h2 id="proof-heading" className="lp-sr-only">
              You stay in control
            </h2>
            <div className="lp-proof-grid">
              <div className="lp-proof-item">
                <span className="lp-proof-icon" aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </span>
                <div>
                  <h3>Nothing changes on its own.</h3>
                  <p>
                    Living Budget only proposes. A change is made only when you accept it or save
                    your own amount.
                  </p>
                </div>
              </div>

              <div className="lp-proof-item">
                <span className="lp-proof-icon" aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                </span>
                <div>
                  <h3>Every change is dated.</h3>
                  <p>
                    Each accepted change is saved as a new dated version, with the reason, so you
                    can see what changed and when.
                  </p>
                </div>
              </div>

              <div className="lp-proof-item">
                <span className="lp-proof-icon" aria-hidden="true">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </span>
                <div>
                  <h3>Locked bills stay locked.</h3>
                  <p>
                    Rent, loan payments, insurance, and savings transfers you lock are never
                    changed by a proposal.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: What is Living Budget? */}
        <section className="lp-section" id="what">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>What is Living Budget?</h2>
              <p className="lp-lead">
                Living Budget is budgeting software for households and businesses. It compares your
                budget with what actually happened, such as bank transactions, manual entries, or
                business books, and proposes changes with the reason for each. You accept, change,
                or decline every proposal. Nothing changes on its own, and every accepted change is
                saved as a dated version.
              </p>
            </div>

            <div className="lp-two-col">
              <article className="lp-card">
                <h3>For households</h3>
                <p>
                  Plan your monthly income, bills, and spending. Lock the bills that must not
                  change. Living Budget watches for categories that run over or under plan and
                  suggests an update.
                </p>
              </article>

              <article className="lp-card">
                <h3>For businesses</h3>
                <p>
                  Build a yearly budget from your books. Living Budget checks sales and overhead
                  against the plan and proposes updates. When you accept, new estimates can use the
                  updated rates.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Section 4: How does Living Budget work? */}
        <section className="lp-section" id="how">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>How does Living Budget work?</h2>
              <p className="lp-lead">
                You add your numbers, run a checkup, and decide on each proposal. Living Budget
                compares your plan with your actual numbers and lists only the changes that pass
                your thresholds. Each proposal shows the current amount, the proposed amount, and
                the reason. You accept it, change the amount, or decline it.
              </p>
            </div>

            <div className="lp-steps-grid">
              <article className="lp-step-card">
                <div className="lp-step-top">
                  <span className="lp-step-num" aria-hidden="true">
                    1
                  </span>
                  <svg
                    className="lp-step-icon"
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12" />
                    <path d="m7 8 5-5 5 5" />
                    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                  </svg>
                </div>
                <h3>Add your numbers.</h3>
                <p>
                  Set up your budget by hand, or import bank files (CSV, Excel, OFX, QFX, QIF).
                  Businesses can start from their books.
                </p>
              </article>

              <article className="lp-step-card">
                <div className="lp-step-top">
                  <span className="lp-step-num" aria-hidden="true">
                    2
                  </span>
                  <svg
                    className="lp-step-icon"
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9 6h11" />
                    <path d="M9 12h11" />
                    <path d="M9 18h11" />
                    <path d="m4 6 1 1 2-2" />
                    <path d="m4 12 1 1 2-2" />
                    <path d="m4 18 1 1 2-2" />
                  </svg>
                </div>
                <h3>Run a checkup.</h3>
                <p>
                  Tap &ldquo;Check my budget.&rdquo; Living Budget compares your plan with what
                  happened and lists proposed changes with the reason for each.
                </p>
              </article>

              <article className="lp-step-card">
                <div className="lp-step-top">
                  <span className="lp-step-num" aria-hidden="true">
                    3
                  </span>
                  <svg
                    className="lp-step-icon"
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </div>
                <h3>Decide.</h3>
                <p>
                  Accept, change, or decline each proposal. Accepted changes are saved as a new
                  dated version.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Section 5: What does a proposal look like? */}
        <section className="lp-section is-alt" id="proposal">
          <div className="lp-container">
            <div className="lp-proposal-split">
              <div className="lp-proposal-intro">
                <h2>What does a proposal look like?</h2>
                <p className="lp-lead">
                  A proposal shows the category or line, the current amount, the proposed amount,
                  and a short reason based on your own numbers. You get three choices: Accept,
                  Change, or Decline. If you decline, Living Budget remembers and does not ask
                  again unless the amount moves enough.
                </p>

                <div className="lp-guardrail-note">
                  <strong>Checked explanations</strong>
                  Explanations are checked before you see them. If an explanation includes a figure
                  Living Budget did not compute, it is thrown out and you see the rule text
                  instead.
                </div>
              </div>

              <div className="lp-proposal-demo">
                <ProposalReviewPreview />
              </div>
            </div>
          </div>
        </section>

        {/* Section 6: What happens after you accept a change? */}
        <section className="lp-section" id="versions">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>What happens after you accept a change?</h2>
              <p className="lp-lead">
                Living Budget saves a new dated version of your budget with the reason for the
                change. For households, future months use the new version, and locked bills stay
                the same. For businesses, new estimates can use the updated rates, while estimates
                you already sent stay as they were.
              </p>
            </div>

            <VersionTimelinePreview />
          </div>
        </section>

        {/* Section 7: Who is Living Budget for? */}
        <section className="lp-section" id="who">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>Who is Living Budget for?</h2>
              <p className="lp-lead">
                Living Budget is for households that want a monthly budget that stays current, and
                for small businesses that price work from a yearly budget. It also comes as a
                WordPress and WooCommerce plugin for store owners, and it can be licensed by
                software companies that want the engine in their own product.
              </p>
            </div>

            <div className="lp-audience-grid">
              <article className="lp-audience-card">
                <h3>Households</h3>
                <p>Keep your monthly plan in line with what you really spend and earn.</p>
              </article>

              <article className="lp-audience-card">
                <h3>Small businesses</h3>
                <p>Keep your yearly budget, overhead, and rates in line with your books.</p>
              </article>

              <article className="lp-audience-card">
                <h3>WordPress and WooCommerce stores</h3>
                <p>Run checkups from your site and use your store sales.</p>
              </article>

              <article className="lp-audience-card">
                <h3>Software companies</h3>
                <p>License the Living Budget engine through the B2B SaaS API.</p>
              </article>
            </div>
          </div>
        </section>

        {/* Section 8: Static budget vs Living Budget */}
        <section className="lp-section is-alt" id="compare">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>How is Living Budget different from a static budget?</h2>
              <p className="lp-lead">
                A static budget stays as you first wrote it until you update it by hand. Living
                Budget compares your plan with what actually happened and proposes updates, each
                with the reason. You still decide every change. Each accepted change is saved as a
                dated version, and bills you lock are never changed.
              </p>
            </div>

            <div className="lp-table-wrap">
              <table className="lp-compare-table">
                <thead>
                  <tr>
                    <th scope="col">Question</th>
                    <th scope="col">Static budget</th>
                    <th scope="col" className="is-lb-col">
                      Living Budget
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE_ROWS.map((row) => (
                    <tr key={row.question}>
                      <th scope="row">{row.question}</th>
                      <td data-label="Static budget">{row.staticBudget}</td>
                      <td data-label="Living Budget" className="is-lb-col">
                        {row.livingBudget}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Section 9: Is Living Budget a good fit for you? */}
        <section className="lp-section" id="fit">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>Is Living Budget a good fit for you?</h2>
              <p className="lp-lead">
                Living Budget fits people who keep a budget and want it to stay current without
                giving up control. It fits households, small businesses, and store owners on
                WordPress or WooCommerce. It is not a fit if you want software that moves money,
                pays bills, or changes your budget on its own.
              </p>
            </div>

            <div className="lp-two-col">
              <article className="lp-card">
                <h3>Who it is for</h3>
                <ul className="lp-fit-list">
                  <li>
                    <span className="lp-fit-marker" aria-hidden="true">
                      &#10003;
                    </span>
                    <span>
                      Households that keep a monthly budget and want to see when it drifts.
                    </span>
                  </li>
                  <li>
                    <span className="lp-fit-marker" aria-hidden="true">
                      &#10003;
                    </span>
                    <span>People who want suggestions but want to approve every change.</span>
                  </li>
                  <li>
                    <span className="lp-fit-marker" aria-hidden="true">
                      &#10003;
                    </span>
                    <span>Small business owners who price jobs from a yearly budget.</span>
                  </li>
                  <li>
                    <span className="lp-fit-marker" aria-hidden="true">
                      &#10003;
                    </span>
                    <span>Owners of more than one company who split shared costs.</span>
                  </li>
                  <li>
                    <span className="lp-fit-marker" aria-hidden="true">
                      &#10003;
                    </span>
                    <span>WordPress and WooCommerce store owners.</span>
                  </li>
                </ul>
              </article>

              <article className="lp-card">
                <h3>Who it is not for</h3>
                <ul className="lp-fit-list">
                  <li>
                    <span className="lp-fit-marker is-not" aria-hidden="true">
                      &#10005;
                    </span>
                    <span>
                      Anyone who wants an app to move money or pay bills. Living Budget does not
                      move money.
                    </span>
                  </li>
                  <li>
                    <span className="lp-fit-marker is-not" aria-hidden="true">
                      &#10005;
                    </span>
                    <span>
                      Anyone who wants the budget changed automatically without review.
                    </span>
                  </li>
                  <li>
                    <span className="lp-fit-marker is-not" aria-hidden="true">
                      &#10005;
                    </span>
                    <span>Anyone looking for tax filing or full accounting software.</span>
                  </li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Section 10: Pricing */}
        <section className="lp-section is-alt" id="pricing">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>How much does Living Budget cost?</h2>
              <p className="lp-lead">
                Living Budget starts free, forever. Personal is $4.99 a month or $48.00 a year and
                includes 2 linked bank or card accounts, with $1.00 a month for each extra account.
                Business Single Entity is $29.00 a month or $278.00 a year. Business Multi-Entity
                is $59.00 a month or $566.00 a year.
              </p>
            </div>

            <PricingSection />
          </div>
        </section>

        {/* Section 11: FAQ */}
        <section className="lp-section" id="faq">
          <div className="lp-container">
            <div className="lp-section-head">
              <h2>Questions about Living Budget</h2>
            </div>

            <div className="lp-faq-list">
              {FAQS.map((item, idx) => (
                <details key={item.q} className="lp-faq-item" open={idx === 0}>
                  <summary>
                    <span>{item.q}</span>
                    <span className="lp-faq-icon" aria-hidden="true">
                      <span className="lp-faq-plus">+</span>
                      <span className="lp-faq-minus">&#8722;</span>
                    </span>
                  </summary>
                  <div className="lp-faq-answer">
                    <p>{item.a}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Section 12: Final CTA */}
        <section className="lp-final-cta" data-final-cta>
          <div className="lp-container">
            <div className="lp-final-cta-inner">
              <h2>Start with a budget that keeps itself current</h2>
              <p className="lp-final-cta-line">
                Set up your budget, run a checkup, and decide every change yourself.
              </p>
              <div className="lp-final-cta-btn">
                <a href="/signup" className="lp-btn-primary is-on-dark">
                  Start free
                </a>
              </div>
              <p className="lp-final-cta-micro">Free stays free. No card needed.</p>
            </div>
          </div>
        </section>
      </main>

      {/* Section 13: Footer */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div className="lp-footer-brand">
              <a href="#top" className="lp-footer-wordmark">
                <img
                  src="/icon.svg"
                  alt=""
                  width={32}
                  height={32}
                  className="lp-wordmark-icon"
                />
                <span>Living Budget</span>
              </a>
              <p>Living Budget. Budgeting software for households and businesses.</p>
            </div>

            <div className="lp-footer-col">
              <h3>Product</h3>
              <ul>
                <li>
                  <a href="#how">How it works</a>
                </li>
                <li>
                  <a href="#what">What is Living Budget?</a>
                </li>
                <li>
                  <a href="#compare">Compare</a>
                </li>
                <li>
                  <a href="#faq">FAQ</a>
                </li>
              </ul>
            </div>

            <div className="lp-footer-col">
              <h3>Plans</h3>
              <ul>
                <li>
                  <a href="#pricing">Pricing</a>
                </li>
                <li>
                  <a href="#plugin">WordPress / WooCommerce plugin</a>
                </li>
                <li>
                  <a href="#licensing">B2B SaaS Licensing</a>
                </li>
              </ul>
            </div>

            <div className="lp-footer-col">
              <h3>Account</h3>
              <ul>
                <li>
                  <a href="/signup">Start free</a>
                </li>
                <li>
                  <a href="/signin">Sign in</a>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <span>Living Budget. Patent pending.</span>
            <span>(c) 2026 Living Budget.</span>
          </div>
        </div>
      </footer>

      <MobileStickyCta />
    </div>
  );
}
