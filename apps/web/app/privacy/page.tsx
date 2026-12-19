import type { Metadata } from "next";
import { LegalShell } from "../components/legal-shell";

export const metadata: Metadata = {
  title: "Privacy Policy | Living Budget",
  description:
    "What Living Budget collects, how we use it, anonymous aggregate totals, and how to have your data deleted.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalShell>
      <p className="ed-kicker">
        <span className="ed-kicker-sq" aria-hidden="true" />
        Privacy
      </p>
      <h1>Privacy Policy</h1>
      <p className="legal-updated">Last updated December 2026</p>
      <p className="legal-lead">
        Living Budget helps you watch your money and track your budget. This page explains, in
        plain English, what we collect, what we do with it, and the choices you have.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your account.</strong> Your email address, your name if you give it, and your
          password, which we store only as a secure hash.
        </li>
        <li>
          <strong>Your budgets.</strong> The budget plans, actual spending, categories, locked
          bills, and dated budget versions you enter, plus any transactions you import from CSV,
          Excel, OFX, QFX, or QIF files.
        </li>
        <li>
          <strong>Linked accounts, only if you choose them.</strong> On paid plans you can link
          bank or card accounts. If you do, we receive the transactions from those accounts so
          they can be compared against your plan.
        </li>
        <li>
          <strong>Billing.</strong> Paid plans start with a 30-day trial. Our payment processor
          handles your card details. We keep your plan, billing status, and invoices, not your full card number.
        </li>
        <li>
          <strong>Basic usage measurement.</strong> Which features are used and when, such as
          creating a budget, running a checkup, or accepting a proposal, so we can see what works
          and what breaks.
        </li>
        <li>
          <strong>Sign-in cookie.</strong> A cookie that keeps you signed in. We do not use it for
          advertising.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run your Living Budget checkups and show you what drifted, with the math.</li>
        <li>To keep your dated budget versions and history.</li>
        <li>To keep your account secure, send account emails, and handle billing.</li>
        <li>To fix problems and improve the service.</li>
      </ul>

      <h2>Anonymous aggregate totals</h2>
      <p>
        Figures from your budgets may contribute to anonymous, aggregated totals, such as typical
        spending patterns across many users. These totals are not tied to your name or email, and
        they are never shown to anyone in a way that identifies you. Anonymous aggregates start on.
        An owner or co-owner can turn them off at any time under Account settings in each budget.
        Usage measurement stays on for every account.
      </p>

      <h2>We do not sell your personal data</h2>
      <p>
        We do not sell your personal data, and we do not share your budgets or transactions with
        advertisers. We use service providers only to run Living Budget, such as hosting, email
        delivery, payments, and bank connections, and only for that purpose.
      </p>

      <h2>Keeping and deleting your data</h2>
      <p>
        We keep your data while your account is open. You can ask us to delete your account and
        your data at any time by emailing{" "}
        <a href="mailto:support@livingbudget.com">support@livingbudget.com</a>. We will delete it
        unless the law requires us to keep certain billing records.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If we change this policy, we will update the date at the top of this page. See also our{" "}
        <a href="/terms">Terms of Service</a>.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about privacy? Email{" "}
        <a href="mailto:support@livingbudget.com">support@livingbudget.com</a>.
      </p>
    </LegalShell>
  );
}
