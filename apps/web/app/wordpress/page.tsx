import { join } from "node:path";
import type { Metadata } from "next";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { FREE_CTA, START_NOTE } from "@/lib/offer";
import { pluginVersion } from "@/lib/plugin-zip";

// The WordPress plugin's own page: what it does, the download and the steps. Built once.
export const dynamic = "force-static";

const URL = "https://livingbudget.com/wordpress";
const DOWNLOAD = "/downloads/living-budget.zip";
const SETUP = "/signup?interest=plugin";
const TITLE = "Living Budget for WordPress and WooCommerce";
const DESCRIPTION =
  "See your Living Budget in WordPress, run a checkup, and send WooCommerce orders to your budget as store sales. Free, or Pro at $99.00 per site per year. Patent pending.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: URL },
  openGraph: { title: TITLE, description: DESCRIPTION, url: URL, siteName: "Living Budget", type: "website" },
};

const FEATURES = [
  { title: "Your budget in WordPress", body: "See the budget, its last checkup, and its open suggestions in your WordPress admin. Run a checkup with one click." },
  { title: "Store sales that keep up", body: "Turn on order sending and paid WooCommerce orders and refunds become store sales. An order sent twice is counted once." },
  { title: "You decide", body: "Allow it for a site, and its admins can accept, change, or decline a suggestion in WordPress. It is off until you turn it on." },
  { title: "Private by default", body: "The block and shortcode show your budget only to signed-in people you choose. Visitors never see it." },
];

const STEPS = [
  <>
    <a href={DOWNLOAD}>Download the plugin</a>. Keep it as a zip file.
  </>,
  <>In WordPress, open Plugins, Add Plugin, then Upload Plugin. Choose the zip, install it, and activate it.</>,
  <>
    <a href="/signin">Sign in to Living Budget</a> or <a href={SETUP}>create an account</a>. Open your household or business, then WordPress, and make a site
    key.
  </>,
  <>In WordPress, open Living Budget and paste the key. On a store, check the box to send orders.</>,
];

const PLANS = [
  {
    name: "Free",
    price: "$0.00",
    points: ["Your budget and its suggestions in WordPress", "Checkups you run yourself", "Store orders from this month and last month", "The block and shortcode"],
  },
  {
    name: "Pro",
    price: "$99.00 / site / year",
    points: [
      "Everything in Free",
      "Store sales counted in your business budget",
      "Orders from the last 24 months",
      "Scheduled checkups with plain-English explanations",
      "Included for one site with a Business plan",
    ],
  },
];

const FAQ = [
  { q: "What do I need?", a: "WordPress 6.4 or newer, PHP 7.4 or newer, and a Living Budget account. Store sales need WooCommerce 8.0 or newer." },
  {
    q: "What does the plugin send?",
    a: "Your site key and the plugin's version, and the WordPress username of an admin who decides on a suggestion. If you turn on order sending: each order's number, date, status, currency, item total, and refunds. It never sends customer names, addresses, emails, or payment details.",
  },
  { q: "Which orders count as sales?", a: "Orders in US dollars that are processing, completed, or refunded. Tax and shipping are left out, and refunds are taken off." },
  { q: "How do I get Pro?", a: "Start a business in Living Budget, open WordPress there, and choose Get Pro. It starts with a 30-day free trial, which needs a card, and then renews yearly unless you cancel." },
  { q: "How do I disconnect a site?", a: "Open WordPress in Living Budget and choose Disconnect this site. Its key stops working at once. Your budget stays." },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Living Budget for WordPress",
  description: DESCRIPTION,
  url: URL,
  applicationCategory: "BusinessApplication",
  operatingSystem: "WordPress",
  offers: [
    { "@type": "Offer", name: "Free", price: "0.00", priceCurrency: "USD" },
    { "@type": "Offer", name: "Pro, per site per year", price: "99.00", priceCurrency: "USD" },
  ],
};

export default function WordPressPluginPage() {
  const version = pluginVersion(join(process.cwd(), "../../plugins/wordpress/living-budget"));
  return (
    <div className="lp-root about-root">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <header className="lp-header">
        <div className="lp-header-inner">
          <a href="/" className="lp-wordmark">
            <img src="/icon.svg" alt="" width={30} height={30} className="lp-wordmark-icon" />
            <span>Living Budget</span>
            <span className="lp-wordmark-tag">Patent pending</span>
          </a>
          <nav className="lp-nav" aria-label="Primary">
            <a href="/personal" className="lp-nav-link is-desktop">
              Personal
            </a>
            <a href="/business" className="lp-nav-link is-desktop">
              Business
            </a>
            <a href="/about" className="lp-nav-link is-desktop">
              About
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              Sign in
            </a>
            <a href="/signup" className="lp-btn-ink is-header">
              {FREE_CTA}
            </a>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="ed-section about-hero">
          <div className="ed-wrap about-hero-inner">
            <p className="ed-section-index">WordPress and WooCommerce plugin</p>
            <h1 className="about-title">Your budget, right where you run your site.</h1>
            <p className="about-lead">
              See your Living Budget in WordPress, run a checkup, and let your WooCommerce sales flow into your plan. No copying numbers from one screen to
              another.
            </p>
            <div className="about-actions" style={{ marginTop: 24 }}>
              <a href={DOWNLOAD} className="lp-btn-ink is-lg" style={{ minHeight: 48, backgroundColor: "#c93426", color: "#ffffff" }}>
                Download the plugin
              </a>
              <a href="#setup" className="lp-btn-outline is-lg" style={{ minHeight: 48 }}>
                See the steps
              </a>
            </div>
            <p style={{ fontSize: 16, marginTop: 14 }}>Free. Version {version}, for WordPress 6.4 and newer.</p>
            <img
              src="/wordpress/admin.webp"
              alt="The Living Budget screen in WordPress, with a budget, a suggestion to accept or decline, and store sales by month. The numbers are made up."
              width={1280}
              height={1120}
              style={{ width: "100%", height: "auto", marginTop: 28, border: "1px solid #ecd9cf", borderRadius: 14 }}
            />
            <p style={{ fontSize: 16, marginTop: 10 }}>Example with made-up numbers.</p>
          </div>
        </section>

        <section className="ed-section about-story" aria-labelledby="wp-does">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <h2 className="ed-section-title" id="wp-does">
                What it does
              </h2>
            </div>
            <div className="about-grid is-two">
              {FEATURES.map((f) => (
                <article className="about-card" key={f.title}>
                  <h3 style={{ fontSize: 20, marginBottom: 8 }}>{f.title}</h3>
                  <p style={{ fontSize: 17, margin: 0, lineHeight: 1.55 }}>{f.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-section about-track" aria-labelledby="setup">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <h2 className="ed-section-title" id="setup">
                Set it up in four steps
              </h2>
            </div>
            <ol className="about-card" style={{ margin: 0, padding: "24px 24px 24px 48px", display: "grid", gap: 14, fontSize: 17, lineHeight: 1.55 }}>
              {STEPS.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        </section>

        <section className="ed-section about-both" aria-labelledby="wp-plans">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <h2 className="ed-section-title" id="wp-plans">
                Free, or Pro for a store
              </h2>
            </div>
            <div className="about-grid is-two">
              {PLANS.map((p) => (
                <article className="about-card" key={p.name}>
                  <h3 style={{ fontSize: 20, marginBottom: 4 }}>{p.name}</h3>
                  <p style={{ fontSize: 22, fontWeight: 800, margin: "0 0 12px" }}>{p.price}</p>
                  <ul style={{ paddingLeft: 20, margin: 0, display: "grid", gap: 8, fontSize: 17, lineHeight: 1.5 }}>
                    {p.points.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-section about-story" aria-labelledby="wp-faq">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <h2 className="ed-section-title" id="wp-faq">
                Questions
              </h2>
            </div>
            <div className="about-grid is-two">
              {FAQ.map((f) => (
                <article className="about-card" key={f.q}>
                  <h3 style={{ fontSize: 18, marginBottom: 8 }}>{f.q}</h3>
                  <p style={{ fontSize: 17, margin: 0, lineHeight: 1.55 }}>{f.a}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-close">
          <div className="ed-wrap ed-close-inner">
            <div>
              <h2 className="ed-close-title">New to Living Budget?</h2>
              <p className="ed-close-sub">{START_NOTE}</p>
            </div>
            <div className="ed-close-actions">
              <a href={SETUP} className="lp-btn-cream is-lg">
                Create an account
              </a>
              <a href="/signin" className="ed-close-signin">
                Sign in
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="ed-footer">
        <div className="ed-wrap ed-footer-inner">
          <div className="ed-footer-brand">
            <strong>Living Budget.</strong>
            <span>Built for Life.</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href="/">Home</a>
            <a href="/personal">Personal</a>
            <a href="/business">Business</a>
            <a href="/about">About</a>
            <a href="/tools">Free tools</a>
            <a href="/answers">Answers</a>
            <a href="/mcp">AI Connector (MCP)</a>
            <a href="/wordpress" aria-current="page">
              WordPress plugin
            </a>
            <a href="/signin">Sign in</a>
            <a href="/help">Help</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <LanguageSwitcher page="home" current="en" />
          <p className="ed-footer-legal">Patent pending.</p>
        </div>
      </footer>
    </div>
  );
}
