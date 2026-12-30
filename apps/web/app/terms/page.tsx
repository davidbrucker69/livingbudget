import type { Metadata } from "next";
import { LegalShell } from "../components/legal-shell";

export const metadata: Metadata = {
  title: "Terms of Service | Living Budget",
  description: "Plain-English terms for using Living Budget at livingbudget.com.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalShell>
      <p className="ed-kicker">
        <span className="ed-kicker-sq" aria-hidden="true" />
        Terms
      </p>
      <h1>Terms of Service</h1>
      <p className="legal-updated">Last updated December 2026</p>
      <p className="legal-lead">
        These terms cover your use of Living Budget at livingbudget.com. By creating an account,
        you agree to them.
      </p>

      <h2>Your account</h2>
      <p>
        You are responsible for keeping your password safe and for what happens in your account.
        Give us accurate information, and tell us at{" "}
        <a href="mailto:support@livingbudget.com">support@livingbudget.com</a> if you think someone
        else has gotten into your account. You must be old enough to enter into a contract where
        you live.
      </p>

      <h2>Plans and pricing</h2>
      <ul>
        <li>Free, for a household: $0.00. No card needed.</li>
        <li>Personal: $4.99 / month or $48.00 / year. Automatic bank and card sync (coming soon; 2 accounts included, +$1.00 / month or +$12.00 / year per extra account).</li>
        <li>Business, single entity: $29.00 / month or $278.00 / year.</li>
        <li>Business, multi-entity: $59.00 / month or $566.00 / year.</li>
        <li>WordPress and WooCommerce plugin: Free $0.00, or Pro $99.00 / site / year.</li>
      </ul>
      <p>
        Every new paid plan starts with a 30-day free trial. Checkout saves a card up front. You
        are not charged during the trial. After 30 days the plan renews at the monthly or yearly
        price you picked unless you cancel. Paid plans are billed in advance for the billing
        period you choose and renew until you cancel. If we change a price, we will tell you
        before the change applies to you.
      </p>

      <h2>Cancellation</h2>
      <p>
        You can cancel at any time from Plan and billing, including during the 30-day trial. If
        you cancel during the trial, you are not charged. If you cancel after a paid period has
        started, paid features stay on until the end of the period you already paid for. You can
        also ask us to delete your account and data, as explained in our <a href="/privacy">Privacy Policy</a>.
      </p>

      <h2>Linked banks</h2>
      <p>
        If you link a bank or card account, you connect it through Plaid. By linking, you agree to Plaid&apos;s{" "}
        <a href="https://plaid.com/legal/#end-user-privacy-policy" target="_blank" rel="noopener noreferrer">
          End User Privacy Policy
        </a>{" "}
        for how Plaid handles your bank data. Living Budget uses that data only to provide Living Budget to you,
        as described in our <a href="/privacy">Privacy Policy</a>. Bank connections are read only: Living Budget
        cannot move money. To protect linked bank data, your login must use two-step sign in before you can link a
        bank or see linked bank data. You can disconnect a bank at any time on the Linked banks page.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Do not use Living Budget to break the law, to access someone else&apos;s account or data,
        or to interfere with the service. Do not copy, resell, or reverse engineer the service
        except where the law allows it.
      </p>

      <h2>Intellectual property</h2>
      <p>
        Living Budget and its software, design, and content belong to us. Living Budget is patent pending. Your budgets and data stay yours. You give us permission to store and process your
        data to provide and improve Living Budget, and, unless you turn off anonymous aggregates in
        your budget settings, to create anonymized, aggregated totals, benchmarks, indexes, and
        reports as described in our Privacy Policy.
      </p>

      <h2>Anonymized benchmarks and reports</h2>
      <p>
        Living Budget owns any anonymized, aggregated totals, benchmarks, indexes, and reports it
        creates, and may publish, share, license, or sell them. These outputs never include banking or
        account details and never identify you, your household, or your business. We will not try to
        re-identify anyone from them, and we require recipients not to try to re-identify anyone. If
        you turn off anonymous aggregates under Account settings or delete your account, your budget
        figures will not be included in future aggregates, but we do not have to recall or rebuild
        anonymized aggregates already created.
      </p>

      <h2>Planning tool, not advice</h2>
      <p>
        Living Budget is budgeting software for planning. It is not tax, legal, accounting, or
        investment advice. Check important decisions with a qualified professional. Any
        guides in Living Budget, including guides about talking to creditors, collectors, the IRS or
        customers, are general information only.
      </p>

      <h2>Availability and changes</h2>
      <p>
        We work to keep Living Budget running and accurate, but the service is provided as is,
        without guarantees that it will always be available or error free. We may add, change, or
        remove features over time.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the fullest extent the law allows, Living Budget is not liable for indirect, incidental,
        or consequential losses, or for decisions you make based on your budget. Our total
        liability for any claim is limited to the amount you paid us for Living Budget in the 12
        months before the claim.
      </p>

      <h2>Changes to these terms</h2>
      <p>If we change these terms, we will update the date at the top of this page.</p>

      <h2>Contact</h2>
      <p>
        Questions about these terms? Email{" "}
        <a href="mailto:support@livingbudget.com">support@livingbudget.com</a>.
      </p>
    </LegalShell>
  );
}
