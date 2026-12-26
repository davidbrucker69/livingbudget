import type { Metadata } from "next";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { TRIAL_CTA, TRIAL_PERIOD_DAYS } from "@/lib/offer";
import { CopyUrlButton } from "./copy-url-button";

const MCP_ENDPOINT = "https://livingbudget.com/api/mcp";
const TITLE = "Connect Living Budget to Claude, ChatGPT, and Grok Bot (MCP)";
const DESCRIPTION =
  "Connect your Living Budget household or business budget to Claude, ChatGPT, or Grok Bot over remote MCP with OAuth 2.1. Ask what changed, check bills and savings goals, or run a checkup.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "https://livingbudget.com/mcp" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://livingbudget.com/mcp",
    siteName: "Living Budget",
    type: "website",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: TITLE,
  description: DESCRIPTION,
  url: "https://livingbudget.com/mcp",
  isPartOf: {
    "@type": "WebSite",
    name: "Living Budget",
    url: "https://livingbudget.com",
  },
};

const CLIENT_GUIDES = [
  {
    name: "Claude",
    steps: [
      "Open Claude and go to Settings, then Connectors (or Integrations).",
      "Choose Add custom connector and paste https://livingbudget.com/api/mcp as the remote MCP server URL.",
      "Click Connect, sign in to Living Budget, pick the household or business workspace to share, and approve access.",
    ],
  },
  {
    name: "ChatGPT",
    steps: [
      "Open ChatGPT and go to Settings, then Connectors (or Apps and Connectors).",
      "Select Add custom MCP server and enter https://livingbudget.com/api/mcp with OAuth authentication.",
      "Sign in to Living Budget when prompted, choose your workspace, and approve the scopes you want to grant.",
    ],
  },
  {
    name: "Grok Bot",
    steps: [
      "Open your Grok Bot workspace and go to Connectors, then Add MCP connector.",
      "Paste https://livingbudget.com/api/mcp as the server address. OAuth 2.1 discovery and client registration happen automatically.",
      "Sign in to Living Budget, select one workspace, and confirm access. You can revoke the connection anytime.",
    ],
  },
];

const TOOLS = [
  {
    name: "list_budgets",
    scope: "budget:read",
    summary: "Lists the budgets in your connected household or business, including mode, year, status, and latest version.",
  },
  {
    name: "get_budget",
    scope: "budget:read",
    summary: "Shows your active plan by category (Personal) with locked bills marked, or by division and overhead line (Business).",
  },
  {
    name: "budget_vs_actual",
    scope: "budget:read",
    summary: "Compares planned amounts against real spending or business job-cost drift for any month.",
  },
  {
    name: "list_suggestions",
    scope: "budget:read",
    summary: "Shows open checkup suggestions, held suggestions, and recent decisions with the exact engine math.",
  },
  {
    name: "list_versions",
    scope: "budget:read",
    summary: "Returns dated budget version history so your assistant can explain how your budget changed over time.",
  },
  {
    name: "list_bills",
    scope: "budget:read",
    summary: "Lists recurring bills, frequencies, locked status, next due dates, and what is due in the next 30 days.",
  },
  {
    name: "list_goals",
    scope: "budget:read",
    summary: "Shows savings goals, amount saved so far, target dates, remaining balance, and recent monthly pace.",
  },
  {
    name: "get_alerts",
    scope: "budget:read",
    summary: "Returns your spending alert thresholds and how far each category is into its monthly plan.",
  },
  {
    name: "list_transactions",
    scope: "budget:read",
    summary: "Lists transactions for any month with optional search filtering, plus your active accounts and categories.",
  },
  {
    name: "run_checkup",
    scope: "checkup:run",
    summary: "Runs Living Budget's rules engine on demand and returns fresh update suggestions.",
  },
  {
    name: "request_decision",
    scope: "decisions:request",
    summary: "Creates a single-use 15-minute confirmation link so you can accept, edit, or decline a suggestion in Living Budget.",
  },
  {
    name: "get_decision",
    scope: "decisions:request",
    summary: "Checks whether a confirmation link is still waiting, expired, accepted, or declined.",
  },
  {
    name: "add_transaction",
    scope: "transactions:write",
    summary: "Records a manual transaction into an active account when you explicitly grant the transactions:write scope.",
  },
];

const EXAMPLE_PROMPTS = [
  "What changed in my budget this month, and which categories are over plan?",
  "Which recurring bills are locked and due in the next 30 days?",
  "How are my savings goals tracking against their target dates?",
  "Run a budget checkup and walk me through any suggested updates in plain English.",
  "Show my grocery transactions from this month and total them up.",
  "Log a $42.50 expense at Trader Joe's today in my checking account.",
];

export default function McpConnectorPage() {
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
            <a href="/mcp" className="lp-nav-link is-desktop is-current" aria-current="page">
              AI Connector
            </a>
            <a href="/signin" className="lp-nav-link is-always">
              Sign in
            </a>
            <a href="/signup" className="lp-btn-ink is-header">
              <span className="lp-cta-full">{TRIAL_CTA}</span>
              <span className="lp-cta-short">Start trial</span>
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="ed-section about-hero">
          <div className="ed-wrap about-hero-inner">
            <p className="ed-section-index">Remote MCP Connector</p>
            <h1 className="about-title">
              Ask Claude, ChatGPT, or Grok Bot about your real budget.
            </h1>
            <p className="about-lead">
              Connect Living Budget over the Model Context Protocol (MCP) with OAuth 2.1 and PKCE. Check plan vs.
              actual, review upcoming bills and savings goals, run a checkup, or log a manual transaction without
              leaving your AI chat.
            </p>

            <div
              className="about-card"
              style={{
                marginTop: 28,
                padding: 24,
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 16,
              }}
            >
              <div style={{ minWidth: 260, flex: "1 1 320px" }}>
                <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Remote MCP Server URL</div>
                <code
                  style={{
                    display: "inline-block",
                    fontSize: 17,
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: "rgba(61, 22, 69, 0.08)",
                    color: "#0a5f5b",
                    wordBreak: "break-all",
                  }}
                >
                  {MCP_ENDPOINT}
                </code>
              </div>
              <CopyUrlButton url={MCP_ENDPOINT} />
            </div>

            <div className="about-actions" style={{ marginTop: 24 }}>
              <a
                href="/signup"
                className="lp-btn-ink is-lg"
                style={{ minHeight: 48, backgroundColor: "#c93426", color: "#ffffff" }}
              >
                {TRIAL_CTA}
              </a>
              <a href="/signin" className="lp-btn-outline is-lg" style={{ minHeight: 48 }}>
                Sign in to manage connections
              </a>
            </div>
          </div>
        </section>

        <section className="ed-section about-track" aria-labelledby="mcp-setup-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Three-step setup</p>
              <h2 className="ed-section-title" id="mcp-setup-title">
                Works with Claude, ChatGPT, and Grok Bot.
              </h2>
              <p className="about-sub" style={{ fontSize: 17 }}>
                Standard OAuth 2.1 with PKCE and Dynamic Client Registration. No API keys to copy or rotate.
              </p>
            </div>
            <div className="about-grid">
              {CLIENT_GUIDES.map((client) => (
                <article className="about-card" key={client.name}>
                  <h3 style={{ fontSize: 20, marginBottom: 12 }}>{client.name}</h3>
                  <ol style={{ paddingLeft: 20, margin: 0, display: "grid", gap: 10, fontSize: 16, lineHeight: 1.55 }}>
                    {client.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-section about-story" aria-labelledby="mcp-prompts-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">What you can ask</p>
              <h2 className="ed-section-title" id="mcp-prompts-title">
                Plain-English questions backed by your real numbers.
              </h2>
            </div>
            <div className="about-grid is-two">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <article className="about-card" key={prompt}>
                  <p style={{ fontSize: 17, margin: 0, lineHeight: 1.5 }}>&ldquo;{prompt}&rdquo;</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-section about-both" aria-labelledby="mcp-tools-title">
          <div className="ed-wrap">
            <div className="ed-section-head">
              <p className="ed-section-index">Available MCP tools</p>
              <h2 className="ed-section-title" id="mcp-tools-title">
                13 focused tools, strictly scoped to one workspace.
              </h2>
              <p className="about-sub" style={{ fontSize: 17 }}>
                Every figure comes directly from Living Budget&apos;s rules engine. Your assistant never edits your
                budget silently: any budget update creates a single-use link that you confirm in Living Budget.
              </p>
            </div>
            <div className="about-grid is-two">
              {TOOLS.map((tool) => (
                <article className="about-card" key={tool.name}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
                    <code style={{ fontSize: 16, fontWeight: 700, color: "#0a5f5b" }}>{tool.name}</code>
                    <span style={{ fontSize: 16, opacity: 0.75 }}>{tool.scope}</span>
                  </div>
                  <p style={{ fontSize: 16, margin: 0, lineHeight: 1.55 }}>{tool.summary}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="ed-section about-story" aria-labelledby="mcp-security-title">
          <div className="ed-wrap about-two-col">
            <div>
              <p className="ed-section-index">Security and control</p>
              <h2 className="ed-section-title" id="mcp-security-title">
                Your data stays private and under your control.
              </h2>
            </div>
            <div className="about-card about-prose" style={{ fontSize: 16, lineHeight: 1.6 }}>
              <p>
                Every connection uses OAuth 2.1 with PKCE (S256). Access tokens expire every hour, refresh tokens
                rotate on every use, and tokens are stored only as SHA-256 hashes.
              </p>
              <p>
                Each connection is scoped to the single household or business you choose on the consent screen. You
                can inspect active connections and end any connection in one click under Connected assistants in your
                workspace.
              </p>
              <p>
                Read our <a className="about-link" href="/privacy">Privacy Policy</a> and{" "}
                <a className="about-link" href="/terms">Terms of Service</a> for full details.
              </p>
            </div>
          </div>
        </section>

        <section className="ed-close">
          <div className="ed-wrap ed-close-inner">
            <div>
              <h2 className="ed-close-title">Ready to connect your budget?</h2>
              <p className="ed-close-sub">
                Start a {TRIAL_PERIOD_DAYS}-day free trial. A card is required. Cancel anytime.
              </p>
            </div>
            <div className="ed-close-actions">
              <a href="/signup" className="lp-btn-cream is-lg">
                {TRIAL_CTA}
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
            <strong>Living Budget</strong>
            <span>Watch your money. Easily track your budget.</span>
          </div>
          <nav className="ed-footer-links" aria-label="Footer">
            <a href="/">Home</a>
            <a href="/personal">Personal</a>
            <a href="/business">Business</a>
            <a href="/about">About</a>
            <a href="/tools">Free tools</a>
            <a href="/answers">Answers</a>
            <a href="/mcp" aria-current="page">
              AI Connector (MCP)
            </a>
            <a href="/signin">Sign in</a>
            <a href="/signup">{TRIAL_CTA}</a>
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
