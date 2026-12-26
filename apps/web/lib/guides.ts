import { readFileSync } from "node:fs";
import { join } from "node:path";

// General education guides at /guides. The text lives in content/guides as Markdown.
// Legal's rules for changing them are in docs/legal-review/negotiation-guides/README.md.
export type Guide = { slug: string; title: string; description: string; who: string };

/** The day the facts in every guide were last checked against their sources. */
export const GUIDES_CHECKED = "2026-12-26";
export const GUIDES_CHECKED_TEXT = "December 26, 2026";

export const GUIDES: Guide[] = [
  { slug: "before-you-call", title: "Before you call: find a number you can keep", description: "A general guide to working out what you can pay each month before you talk to anyone you owe.", who: "Start here" },
  { slug: "credit-card-companies", title: "Talking to your credit card company", description: "A general guide to questions you can ask your card company when a payment is hard to make.", who: "Households" },
  { slug: "creditors-and-debt-collectors", title: "Talking to other creditors and debt collectors", description: "A general guide to checking a debt, your federal rights with debt collectors, and getting things in writing.", who: "Households" },
  { slug: "irs", title: "Talking to the IRS when you can't pay", description: "A general guide to the options the IRS lists for people who can't pay their federal taxes in full.", who: "Households, with a short part for businesses" },
  { slug: "customers-who-owe-you", title: "Collecting from customers who owe you", description: "A general guide for business owners to following up on late invoices politely and fairly.", who: "Businesses" },
];

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug);
export const guideUrl = (slug: string) => `https://livingbudget.com/guides/${slug}`;

/** Read when the site is built: every guide page is static. */
export function guideMarkdown(slug: string): string {
  return readFileSync(join(process.cwd(), "content", "guides", `${slug}.md`), "utf8");
}
