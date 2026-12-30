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
          <strong>Your account.</strong> Your email address, your ZIP or postal code, your name if you give it, and your
          password, which we store only as a secure hash.
        </li>
        <li>
          <strong>Your budgets.</strong> The budget plans, actual spending, categories, locked
          bills, and dated budget versions you enter, plus any transactions you import from CSV,
          Excel, OFX, QFX, or QIF files.
        </li>
        <li>
          <strong>Linked accounts, only if you choose them.</strong> On paid plans you can link bank or card
          accounts through Plaid, a bank connection service. Your bank sign in goes to Plaid, never to us. If you
          link an account, we receive the bank or card name, each account&apos;s name, type and last few digits,
          and transactions (date, amount, description or merchant, and Plaid&apos;s spending category).
          We use them to bring your transactions into Living Budget, track spending against your budget, run your
          checkups, and, for a business, keep your books up to date. We do not use data from linked banks or cards in our anonymous aggregate
          totals or benchmarks. We do not use them for advertising, and we do not sell them. Plaid handles your bank data under its own{" "}
          <a href="https://plaid.com/legal/#end-user-privacy-policy" target="_blank" rel="noopener noreferrer">
            End User Privacy Policy
          </a>
          . By linking an account, you agree that Plaid may access and share your bank data with us for these
          purposes. Linking a bank requires two-step sign in on your Living Budget login.
        </li>
        <li>
          <strong>The WordPress plugin, only if you connect a site.</strong> The site&apos;s name and address, the plugin&apos;s version, and
          the WordPress username of an admin who accepts or declines a suggestion there. If you turn on order sending, each
          WooCommerce order&apos;s number, date, status, currency, item total, and refunds. The plugin never sends your customers&apos;
          names, addresses, emails, or payment details.
        </li>
        <li>
          <strong>Billing.</strong> Paid plans start with a 30-day trial. Our payment processor
          handles your card details. We keep your plan, billing status, and invoices, not your full card number.
        </li>
        <li>
          <strong>News emails.</strong> If you join our news list, your email and your name if you give it. For each news
          email, whether it arrived, was opened, and which links in it were used, so we can see which emails are useful.
        </li>
        <li>
          <strong>Basic usage measurement.</strong> Which features are used and when, such as
          creating a budget, running a checkup, or accepting a proposal, so we can see what works
          and what breaks.
        </li>
        <li>
          <strong>Sign-in tries.</strong> To slow down password guessing, a scrambled (hashed) copy of the email and internet
          address used, kept for about a day.
        </li>
        <li>
          <strong>Sign-in cookie.</strong> A cookie that keeps you signed in. We do not use it for
          advertising.
        </li>
        <li>
          <strong>Your &quot;I understand&quot; click on the money guides.</strong> Your browser remembers that you clicked it, so
          we do not ask again. It holds only that choice, stays in your browser and is not sent to us.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run your Living Budget checkups and show you what drifted, with the math.</li>
        <li>To keep your dated budget versions and history.</li>
        <li>To keep your account secure, send account emails, and handle billing.</li>
        <li>
          To send you occasional news emails about Living Budget. Every one has an unsubscribe link,
          and turning them off does not change your account emails. After you unsubscribe we keep a scrambled (hashed) copy
          of your email, only so we do not send you news again.
        </li>
        <li>To fix problems and improve the service.</li>
      </ul>

      <h2>Anonymous aggregate totals and benchmarks</h2>
      <p>
        Figures from your budgets, such as spending categories, merchant types, category totals,
        spending ratios, cost-drift trends, and general geographic area (such as ZIP code, city, or
        region), may be combined with figures from many other budgets to create anonymized, aggregated
        totals, benchmarks, indexes, and reports, such as typical household or small business spending
        patterns and cost-drift indexes. We may use, publish, share, license, or sell these
        anonymized, aggregated outputs. Before anything is included, we remove names, emails, business
        names, and all banking and account details, and we combine figures across enough budgets that
        no individual, household, or business can reasonably be identified. We will not try to
        re-identify anyone from these aggregates, and we require any recipient or licensee not to try
        to re-identify anyone. Anonymous aggregates start on. An owner or co-owner can turn them off
        at any time under Account settings in each budget. Turning them off stops your budget figures
        from being included in future aggregates and reports, though it does not undo anonymized
        aggregates already created. All accounts include basic usage measurement.
      </p>

      <h2>We do not sell your personal data</h2>
      <p>
        We do not sell your personal data, and we do not share your budgets or transactions with
        advertisers. We use service providers only to run Living Budget, such as hosting, email
        delivery, payments, and Plaid for bank connections, and only for that purpose. Plaid also uses the
        data it collects for its own purposes, including improving its services and developing new products, as
        described in its{" "}
        <a href="https://plaid.com/legal/#end-user-privacy-policy" target="_blank" rel="noopener noreferrer">
          End User Privacy Policy
        </a>
        . If you share a budget with other people, they can see its data, including linked bank and card data,
        according to the access they have. If you choose to connect an AI assistant, it can receive the data for the
        budget and access you approve, including linked bank and card data. You can revoke an assistant&apos;s access
        at any time. The anonymized,
        aggregated benchmarks and reports described above do not contain personal data, banking
        details, or account details, and never identify you or your business.
      </p>

      <h2>Linked banks: keeping and disconnecting</h2>
      <p>
        We keep the connection to a linked bank, and the transactions brought in from it, while the bank stays
        linked and your budget is open. You can disconnect a bank at any time on the Linked banks page. When you
        disconnect, we tell Plaid to end the connection and we delete the stored access key for it, so no new
        transactions come in. If your paid plan ends, we pause syncing but keep the bank connection and the transactions already
        brought in until you disconnect the bank, close the budget, or delete your account. You can still
        disconnect the bank after your paid plan ends. Transactions already brought in stay in your budget until
        you delete those transactions, close the budget, or delete your account. When you close a budget, we tell
        Plaid to end that budget&apos;s bank connections and we delete that budget&apos;s bank data from Living Budget.
        When you delete your account, we do the same for every budget you own. Plaid deletes the data it holds under
        its own policy, which describes some exceptions.
      </p>

      <h2>Keeping and deleting your data</h2>
      <p>
        We keep your data while your account is open. You can download a copy of your data and
        delete your account yourself at any time from My account after you sign in. Deleting your
        account deletes the budgets you own and their data. You can also ask us to delete your
        account and your data by emailing{" "}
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
