import "server-only";
import { mailerFromEnv, plaidFromEnv, sealKeyReady, stripeFromEnv, type Mailer, type Plaid, type Stripe } from "@livingbudget/connectors";
import { mailerWithFailureLog, type BankDeps } from "@livingbudget/core";
import { sql } from "./server";
import { plaidRedirectUri } from "./plaid-oauth";

// Outside services, each on only when its settings exist. Keys come from the environment
// only and never reach a page or a log.

const g = globalThis as unknown as { lbPlaid?: Plaid | null; lbStripe?: Stripe | null; lbMailer?: Mailer };

/** The public address of the app, for webhooks and return links. Railway names its own domain. */
export function appUrl(): string {
  const set = process.env.APP_URL;
  if (set) return set.replace(/\/$/, "");
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN;
  if (railway) return `https://${railway}`;
  return "http://localhost:3000";
}

export function plaid(): Plaid | null {
  if (g.lbPlaid === undefined) g.lbPlaid = plaidFromEnv();
  return g.lbPlaid;
}

export function stripe(): Stripe | null {
  if (g.lbStripe === undefined) g.lbStripe = stripeFromEnv();
  return g.lbStripe;
}

/** Bank linking needs Plaid keys and the seal key; without both it stays off. */
export function bankDeps(): BankDeps | null {
  const p = plaid();
  if (!p || !sealKeyReady()) return null;
  const redirectUri = plaidRedirectUri();
  return { plaid: p, webhookUrl: `${appUrl()}/api/webhooks/plaid`, ...(redirectUri ? { redirectUri } : {}) };
}

/** SendGrid when SENDGRID_API_KEY and MAIL_FROM are set; otherwise nothing is sent. Refused sends are noted for the admin health page. */
export function mailer(): Mailer {
  g.lbMailer ??= mailerWithFailureLog(mailerFromEnv(), sql);
  return g.lbMailer;
}
