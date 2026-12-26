import type { Metadata } from "next";
import { LegalShell } from "../components/legal-shell";

export const metadata: Metadata = {
  title: "Help and contact | Living Budget",
  description: "How to reach Living Budget, get back into your account, cancel a plan, and find answers to common questions.",
  alternates: { canonical: "/help" },
};

const MAIL = "support@livingbudget.com";

export default function HelpPage() {
  return (
    <LegalShell>
      <p className="ed-kicker">
        <span className="ed-kicker-sq" aria-hidden="true" />
        Help
      </p>
      <h1>Help and contact</h1>
      <p className="legal-lead">
        Email <a href={`mailto:${MAIL}`}>{MAIL}</a>. A real person replies within one business day. Please never send us your
        password, a sign-in code, or a full card or account number.
      </p>

      <h2>Signing in</h2>
      <ul>
        <li>
          <strong>Forgot your password?</strong> <a href="/forgot">Ask for a reset link</a>. It works once, for one hour.
        </li>
        <li>
          <strong>Too many sign in tries?</strong> Wait 15 minutes, or <a href="/forgot">reset your password</a> to get in right away.
        </li>
        <li>
          <strong>Lost your phone with two-step sign in on?</strong> Type one of your recovery codes where it asks for the code. If you
          have none left, email us.
        </li>
        <li>
          <strong>Think someone else got in?</strong> Change your password under <a href="/account#security">My account</a>. That signs
          out every other device. Then email us.
        </li>
      </ul>

      <h2>Your account and data</h2>
      <ul>
        <li>
          <strong>Change your name, email or password:</strong> open <a href="/account">My account</a>.
        </li>
        <li>
          <strong>Rename a household or business:</strong> open it, then Account settings. An owner or co-owner can do this.
        </li>
        <li>
          <strong>Download your data or delete your account:</strong> both are under <a href="/account#download">My account</a>.
        </li>
      </ul>

      <h2>Plans and billing</h2>
      <ul>
        <li>
          <strong>Cancel or change a plan:</strong> open your household or business, then Plan and billing. If you cancel during the
          30-day trial, you are not charged.
        </li>
        <li>
          <strong>A charge you don&apos;t recognize:</strong> email us with the date and amount.
        </li>
        <li>
          <strong>Prices:</strong> see <a href="/#pricing">household plans</a> and <a href="/business#pricing">business plans</a>.
        </li>
      </ul>

      <h2>Using Living Budget</h2>
      <ul>
        <li>
          <a href="/#faq">Common questions</a>
        </li>
        <li>
          <a href="/answers">Answers to budgeting questions</a>
        </li>
        <li>
          <a href="/guides">Free guides on talking to people you owe, and customers who owe you</a>
        </li>
        <li>
          <a href="/wordpress">The WordPress and WooCommerce plugin</a>
        </li>
        <li>
          <a href="/mcp">Connecting an AI assistant</a>
        </li>
      </ul>
    </LegalShell>
  );
}
