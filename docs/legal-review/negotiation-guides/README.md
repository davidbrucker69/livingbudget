# Negotiation guides: legal review record

**Status: published at /guides on Dave's instruction, December 26, 2026.** The attorney and CPA sign-offs below had not been done when they were published.

Living Budget is budgeting software for households and businesses. These guides help customers make their own calls to people they owe, and help business customers collect what they are owed.

| Guide | For |
| --- | --- |
| [1. Before you call](../../../apps/web/content/guides/before-you-call.md) | Anyone. The first step for guides 2, 3 and 4 |
| [2. Credit card companies](../../../apps/web/content/guides/credit-card-companies.md) | Households |
| [3. Other creditors and debt collectors](../../../apps/web/content/guides/creditors-and-debt-collectors.md) | Households |
| [4. The IRS](../../../apps/web/content/guides/irs.md) | Households, with a short part for businesses |
| [5. Customers who owe you](../../../apps/web/content/guides/customers-who-owe-you.md) | Businesses |

## How the guides are used

- They are free public pages, not part of a paid plan. See answer 1. The text is in `apps/web/content/guides`.
- The app already shows a customer what is left each month after bills, everyday spending and money for themselves. The guides point to that number.
- The customer makes every call and every payment. Living Budget does not contact creditors, negotiate, hold or move debt payments, or promise a result or a better credit score.
- Each guide has a place to write down what was agreed. The app should not store those notes yet. See answer 9.
- They cover United States federal rules only, in English only. State rules are mentioned but not explained.

## Where the review stands

Legal reviewed all five guides on December 25, 2026, and its edits are in the guides. **Legal's review was not done by a licensed attorney.**

### Still needed

- [ ] **A consumer finance attorney** signs off on the debt relief rules, state licensing, and whether the guides come too close to practicing law (answers 1, 2 and 4). No one has checked states other than Kansas and Missouri.
- [ ] **A CPA or enrolled agent** reviews guide 4, The IRS.
- [ ] **An attorney** reviews the construction lien paragraph in guide 5.
- [x] **Terms of Service:** the sentence Legal suggested was added when the guides were published.
- [ ] **A named person** owns rechecking the facts.

### Legal's answers, in short

| Question | Answer |
| --- | --- |
| 1. Are these a debt relief service under FTC rules? | Probably not as written, because the customer does everything. Not settled, above all for a paid plan |
| 2. Do state licensing laws apply? | As written, they point away from the Kansas and Missouri laws. Other states not checked |
| 3. Is guide 4 tax advice? | Reasonable distance, as long as it never says which option fits the reader |
| 4. Is this practicing law? | The scripts are on the right side of the line. Don't add dispute letters, lawsuit answers or state time limits |
| 5. Is the notice enough? | Reworded, and now at the top and bottom of each guide |
| 6. Is the old debt wording right? | Yes. The script in guide 3 was changed so a reader doesn't admit to an old debt by accident |
| 7. Is guide 5 right about collecting your own debts? | Yes. Lines on automated calls and recording were added. State laws not checked |
| 8. Late fees, stopping work and liens? | Contractor paragraph expanded, with no deadlines stated |
| 9. Can the app save call notes? | Not until the Privacy Policy covers them. Keep them out of anonymous totals, let users delete them, and share them with no one |
| 10. Can a script show the customer's own number? | Yes, labeled "Your plan shows $____ left this month. You decide what to offer." Never suggest or fill in an offer |
| 11. How often to recheck? | At least twice a year, when a source changes, and a yearly check of IRS figures by a tax professional |

### Rules for the app and for marketing

- Frame every guide as general education, not advice. Each one says it's a general guide and isn't advice for your own situation. (Dave, December 26, 2026)
- Never say or imply that Living Budget negotiates, settles, lowers payments or improves credit.
- Don't advertise the guides as debt settlement or negotiation help, and don't discuss a customer's debts with them by phone.
- Keep the full "last checked" date on every guide (`GUIDES_CHECKED` in `apps/web/lib/guides.ts`), and change it only after a real check.

## How the facts were checked

- Facts come from the pages linked at the end of each guide, read in December 2026 with a tool that summarizes pages. Legal then checked them separately.
- We rechecked the facts Legal changed, and differ from its suggested wording in two places:
  - **Guide 1, debt settlement.** Legal could only open an archived FTC page and thought "many people have trouble making the payments long enough" was not the FTC's wording. The current [FTC page](https://consumer.ftc.gov/articles/how-get-out-debt) does say it, so the line stays.
  - **Guide 4, penalty relief.** Legal's wording left out that people can still ask for First Time Abate on earlier returns. The [IRS page](https://www.irs.gov/payments/administrative-penalty-relief) says they can, so the guide does too.
- The call scripts, checklists and suggested timings are ours.

## Not covered yet

Mortgages and foreclosure, car repossession, student loans, evictions, child support, state taxes, court judgments, and business vendors and lenders.
