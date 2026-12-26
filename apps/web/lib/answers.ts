// The 40-question AI answer hub (/answers and /answers/[slug]). Plain-English answers to real
// personal and business budgeting questions, written so readers and AI assistants get a clear
// short answer first. Illustrative examples are labeled "Suppose".

export type AnswerCategoryId = "personal" | "business" | "locked" | "ai";

export interface AnswerCategory {
  id: AnswerCategoryId;
  name: string;
  blurb: string;
}

export interface AnswerSection {
  heading: string;
  paragraphs: string[];
}

export interface Answer {
  slug: string;
  category: AnswerCategoryId;
  question: string;
  /** Two or three sentences that answer the question directly. */
  short: string;
  sections: AnswerSection[];
  related: string[];
}

export const ANSWER_CATEGORIES: readonly AnswerCategory[] = [
  { id: "personal", name: "Personal Budgeting", blurb: "Household income, spending, shared bills, and savings." },
  { id: "business", name: "Business and Multi-Entity", blurb: "Operating budgets, multiple companies, divisions, and cash flow." },
  { id: "locked", name: "Locked Bills and Drift", blurb: "Why bills stay locked, how budgets drift, and how to update them." },
  { id: "ai", name: "AI and Setup", blurb: "AI assistant connections, pricing, privacy, imports, and setup." },
];

export const ANSWERS: readonly Answer[] = [
  {
    slug: "budget-with-irregular-income",
    category: "personal",
    question: "How do I budget with irregular income?",
    short: "Budget from a careful low month, not your best month. Cover your locked bills and basic flexible spending from that lower number, and when a good month comes in, set the extra aside to carry you through the lean ones.",
    sections: [
      { heading: "Start from a low month", paragraphs: ["Look back over the last several months and pick a month on the low side, not the average and not the best. Plan your spending from that number so a slow month does not break the plan."] },
      { heading: "Cover locked bills first", paragraphs: ["Rent, insurance, loan payments, and other fixed bills come first. Keep them locked at their exact amounts so a slow month never squeezes them."] },
      { heading: "Use good months to fill the gaps", paragraphs: ["Suppose a slow month brings in $3,200.00 and a good month brings in $5,100.00. If you live on the $3,200.00 plan, the extra $1,900.00 can go into a buffer that pays the difference in the next slow month."] },
      { heading: "Review each month", paragraphs: ["At the end of each month, compare what came in with what you planned. If your income has settled at a new level, adjust the plan for next month instead of hoping the old one still fits."] },
    ],
    related: ["paycheck-to-paycheck-buffer", "save-for-annual-and-irregular-bills", "reset-a-broken-budget-mid-year", "how-much-buffer-when-categories-spike"],
  },
  {
    slug: "avoid-double-counting-credit-card-payments",
    category: "personal",
    question: "How do I avoid double-counting credit card payments in my budget?",
    short: "Count each purchase once, in the category where you bought it, and treat the payment from checking to the card as a transfer, not new spending. Otherwise the same groceries show up twice: once when you swipe the card and again when you pay the card bill.",
    sections: [
      { heading: "The double count", paragraphs: ["Suppose you buy $240.00 of groceries on a credit card. Later you pay $240.00 from checking to the card. If both are counted as spending, your budget thinks you spent $480.00 on groceries."] },
      { heading: "Count the purchase, not the payment", paragraphs: ["Record the $240.00 as groceries on the day of the purchase. When the card payment leaves checking, mark it as a card payment or transfer so it does not land in a spending category again."] },
      { heading: "Watch for interest and fees", paragraphs: ["Interest and card fees are real costs. Put them in their own category so they are counted once and easy to see."] },
      { heading: "Check your imports", paragraphs: ["If you import both your checking and card files, look for payments that appear in both. Living Budget lets you edit, split, and sort transactions, and category rules can sort repeat payees the same way each time."] },
    ],
    related: ["csv-bank-imports-vs-bank-sync", "track-subscriptions-and-recurring-bills", "grocery-and-variable-spending-drift", "couples-budgeting-separate-and-joint-accounts"],
  },
  {
    slug: "split-shared-household-expenses",
    category: "personal",
    question: "How should I split shared household expenses?",
    short: "Agree on a split before the bills arrive, write it down, and track each shared bill in one place. Split evenly, by income, or by who uses what, as long as everyone knows the rule and can see the numbers.",
    sections: [
      { heading: "Pick a rule", paragraphs: ["An even split is simple. A split by income can feel fairer when one person earns much more. Some households split by use, such as one person paying for a car only they drive."] },
      { heading: "Example by income", paragraphs: ["Suppose shared bills are $3,000.00 a month, one person brings in $4,000.00 and the other $2,000.00. By income, the first pays two thirds, $2,000.00, and the second pays one third, $1,000.00."] },
      { heading: "Keep shared bills visible", paragraphs: ["List shared locked bills, like rent and utilities, separately from personal spending. That way everyone can see what is shared and what is their own."] },
      { heading: "Review together", paragraphs: ["Once a month, look at what was planned and what was spent. If a shared category keeps drifting, agree on a change together before next month."] },
    ],
    related: ["couples-budgeting-separate-and-joint-accounts", "what-is-a-locked-bill", "save-for-annual-and-irregular-bills", "read-only-access-for-partners-and-bookkeepers"],
  },
  {
    slug: "save-for-annual-and-irregular-bills",
    category: "personal",
    question: "How do I save for annual and irregular bills?",
    short: "Turn each yearly or occasional bill into a monthly amount and set that amount aside every month. When the bill arrives, the money is already there and it does not blow up that month's budget.",
    sections: [
      { heading: "Find the irregular bills", paragraphs: ["Car registration, insurance paid twice a year, holiday gifts, school costs, and yearly subscriptions are easy to forget because they do not show up every month."] },
      { heading: "Divide by the months", paragraphs: ["Suppose car insurance is $1,200.00 every six months. Set aside $200.00 a month. A $900.00 yearly bill works out to $75.00 a month."] },
      { heading: "Treat the set-aside as a bill", paragraphs: ["Move the monthly amount into savings as if it were a bill. Living Budget lets you add savings goals with a monthly schedule, so the set-aside shows up in your plan."] },
      { heading: "Update when the bill changes", paragraphs: ["When a renewal comes in higher, divide the new amount by the months left and adjust the monthly set-aside."] },
    ],
    related: ["track-subscriptions-and-recurring-bills", "budget-with-irregular-income", "one-time-expense-vs-ongoing-drift", "paycheck-to-paycheck-buffer"],
  },
  {
    slug: "reset-a-broken-budget-mid-year",
    category: "personal",
    question: "How do I reset a budget that broke in the middle of the year?",
    short: "Start from what you actually spent in the last few months, not from the plan you wrote in January. Keep locked bills as they are, reset flexible categories to realistic amounts, and move forward from this month without rewriting the past.",
    sections: [
      { heading: "Look at what really happened", paragraphs: ["Pull the last two or three months of spending. The categories that kept going over are the ones the old plan got wrong."] },
      { heading: "Keep locked bills locked", paragraphs: ["Rent, insurance, and loan payments stay at their exact amounts. A reset is about the flexible categories, not about pretending fixed bills are smaller."] },
      { heading: "Reset flexible categories", paragraphs: ["Suppose groceries were planned at $600.00 but averaged $735.00 for three months. Set the new plan near $735.00, or decide on a specific change that brings it down."] },
      { heading: "Leave history alone", paragraphs: ["Past months stay compared against the budget that was live then. Living Budget saves each change as a new dated version, so you can see what the plan was before and after the reset."] },
    ],
    related: ["revise-next-months-budget-without-rewriting-history", "why-budgets-fail-when-one-cost-rises", "grocery-and-variable-spending-drift", "version-history-for-budget-decisions"],
  },
  {
    slug: "grocery-and-variable-spending-drift",
    category: "personal",
    question: "Why does my grocery and variable spending drift from my budget?",
    short: "Variable categories drift because prices, habits, and seasons change while the plan stays the same. Watch the gap between planned and actual each month, and update the plan when the gap keeps showing up.",
    sections: [
      { heading: "Why it happens", paragraphs: ["Grocery prices rise, a new routine adds takeout, or summer brings more driving. A plan written months ago slowly stops matching real life."] },
      { heading: "Measure the gap", paragraphs: ["Suppose groceries were planned at $650.00 and came in at $742.50. That is $92.50 over plan, about 14% over. One month can be a one-off, but three months in a row is drift."] },
      { heading: "Spot it early", paragraphs: ["Check planned versus actual at the end of each month, or sooner with spending alerts. Living Budget compares your plan with what happened and proposes an update with the math shown."] },
      { heading: "Decide on purpose", paragraphs: ["You can accept the proposed amount, type your own, or keep the plan and change a habit. Nothing changes until you say so."] },
    ],
    related: ["what-is-budget-drift", "monthly-budget-checkup", "cut-a-category-or-raise-the-budget", "monthly-budget-checkup"],
  },
  {
    slug: "paycheck-to-paycheck-buffer",
    category: "personal",
    question: "How much buffer should I keep if I live paycheck to paycheck?",
    short: "Start small and build steadily. Even a buffer of a few hundred dollars can cover a surprise bill, and over time many people aim for about one month of essential costs. What matters most is having something set aside before the next surprise.",
    sections: [
      { heading: "Start with a small target", paragraphs: ["Pick an amount you can reach in a few months, such as $500.00. A small, reachable goal is easier to keep than a large one that feels impossible."] },
      { heading: "Know your essential costs", paragraphs: ["Add up locked bills and basic flexible spending like groceries and fuel. That total is what one month of essentials costs, and it is a useful long-term target."] },
      { heading: "Build it a little at a time", paragraphs: ["Suppose you can set aside $50.00 from each paycheck. Paid every two weeks, that is about $1,300.00 in a year."] },
      { heading: "Protect the buffer", paragraphs: ["Use the buffer for real surprises, then refill it. If a category keeps running over, fix the plan instead of draining the buffer every month."] },
    ],
    related: ["how-much-buffer-when-categories-spike", "budget-with-irregular-income", "one-time-expense-vs-ongoing-drift", "save-for-annual-and-irregular-bills"],
  },
  {
    slug: "csv-bank-imports-vs-bank-sync",
    category: "personal",
    question: "Should I import a bank CSV or wait for automatic bank sync?",
    short: "Import now. You can download CSV, Excel, OFX, QFX, or QIF files from your bank or card website and import them into Living Budget today. Automatic bank and card sync is coming soon.",
    sections: [
      { heading: "How a CSV import works", paragraphs: ["Sign in to your bank or card website, download your transactions for the period you want, and import the file in Living Budget. Up to 12 months of history can come in at once."] },
      { heading: "No duplicates", paragraphs: ["Importing the same file twice adds nothing twice, so you can import on a regular schedule without worrying about overlap."] },
      { heading: "What sync will add", paragraphs: ["Automatic bank and card sync will bring in transactions without downloading files. Until then, imports and manual entry keep your budget current."] },
      { heading: "Sort as you go", paragraphs: ["Category rules sort repeat payees the same way every time, so each new import takes less cleanup than the last."] },
    ],
    related: ["import-csv-vs-automatic-bank-sync", "avoid-double-counting-credit-card-payments", "track-subscriptions-and-recurring-bills", "monthly-budget-checkup"],
  },
  {
    slug: "couples-budgeting-separate-and-joint-accounts",
    category: "personal",
    question: "How do couples budget with separate and joint accounts?",
    short: "Decide which bills are shared and which are personal, then track shared bills together and personal spending separately. Each person can keep their own accounts while both see the shared picture.",
    sections: [
      { heading: "Sort bills into shared and personal", paragraphs: ["Rent, utilities, and groceries are often shared. Personal spending, gifts, and hobbies usually stay with each person."] },
      { heading: "Fund the shared bills", paragraphs: ["Each person moves their agreed share into the joint account, or pays specific shared bills directly. Write down who pays what so nothing gets missed."] },
      { heading: "Keep personal spending private if you want", paragraphs: ["Personal categories can stay with each person. The shared budget only needs the shared bills and shared categories."] },
      { heading: "Share visibility", paragraphs: ["Living Budget lets you invite someone to a budget with a role. A Viewer can see the budget only, which works well when one person wants to look without changing anything."] },
    ],
    related: ["split-shared-household-expenses", "read-only-access-for-partners-and-bookkeepers", "what-is-a-locked-bill", "track-subscriptions-and-recurring-bills"],
  },
  {
    slug: "track-subscriptions-and-recurring-bills",
    category: "personal",
    question: "How do I track subscriptions and recurring bills?",
    short: "List every recurring charge, note how often it bills and how much, and review the list every few months. Seeing them together makes it easy to spot price increases and subscriptions you no longer use.",
    sections: [
      { heading: "Make the list", paragraphs: ["Go through a few months of transactions and write down every charge that repeats: streaming, apps, phone, insurance, memberships."] },
      { heading: "Put yearly costs on a monthly basis", paragraphs: ["Suppose a yearly app costs $119.88. That is $9.99 a month. Putting yearly charges on a monthly basis shows what they really cost."] },
      { heading: "Mark fixed bills as locked", paragraphs: ["Recurring bills that must be paid, like insurance or a loan, can be locked so budget updates never reduce them."] },
      { heading: "Review and cancel", paragraphs: ["Every few months, check the list for price increases and services you stopped using. Living Budget has a bills screen for recurring bills and reminders, so due dates are easy to see."] },
    ],
    related: ["what-is-a-locked-bill", "save-for-annual-and-irregular-bills", "avoid-double-counting-credit-card-payments", "monthly-budget-checkup"],
  },
  {
    slug: "business-budget-when-costs-change-mid-year",
    category: "business",
    question: "How do I keep a business budget accurate when costs change mid-year?",
    short: "Compare budget versus actual every month and update the plan when costs move, instead of waiting for next year. Keep fixed overhead locked, and adjust the flexible costs that actually changed.",
    sections: [
      { heading: "Watch the monthly gap", paragraphs: ["Each month, compare what you planned for materials, fuel, subcontractors, and other costs with what you actually spent."] },
      { heading: "Example", paragraphs: ["Suppose fuel was planned at $1,800.00 a month and has come in near $2,140.00 for three months. That is $340.00 a month over plan, and it will keep adding up if the plan stays the same."] },
      { heading: "Keep fixed overhead locked", paragraphs: ["Rent, insurance, and loan payments stay locked at their exact amounts. Only the costs that changed are candidates for an update."] },
      { heading: "Update with your OK", paragraphs: ["Living Budget for Business runs checkups of sales and overhead against your books and proposes updates with the math shown. Nothing changes until you accept it."] },
    ],
    related: ["compare-budget-vs-actual-monthly-without-spreadsheets", "why-budgets-fail-when-one-cost-rises", "seasonal-cash-flow-swings", "monthly-budget-checkup"],
  },
  {
    slug: "separate-multiple-llcs-without-mixing-books",
    category: "business",
    question: "How do I budget multiple LLCs without mixing the books?",
    short: "Give each LLC its own budget and keep its income and costs separate. Then look at the entities side by side for oversight, without combining their records into one set of books.",
    sections: [
      { heading: "One budget per entity", paragraphs: ["Each company keeps its own income, overhead, and categories. That keeps each entity's numbers clean for its own books and taxes."] },
      { heading: "Oversee them together", paragraphs: ["Business Multi-Entity gives you separate living budgets per entity or division, with consolidated oversight without mixing books."] },
      { heading: "Watch transfers between entities", paragraphs: ["Money moved from one LLC to another is a transfer, not income for one and an expense for the other in the combined view. Track it as a transfer so it is not counted twice."] },
      { heading: "Review each entity monthly", paragraphs: ["Run a monthly comparison for each entity, then look at the combined picture to see which company is ahead or behind plan."] },
    ],
    related: ["avoid-double-counting-intercompany-transfers", "single-entity-vs-multi-entity-budget", "job-and-division-margins", "read-only-access-for-partners-and-bookkeepers"],
  },
  {
    slug: "job-and-division-margins",
    category: "business",
    question: "How do I track job or division margins alongside the entity budget?",
    short: "Keep the entity budget for the whole company, and track each job or division's income and direct costs separately. The margin is income minus direct costs, and comparing it with the plan shows which work is paying off.",
    sections: [
      { heading: "Margin basics", paragraphs: ["Suppose a job brings in $12,000.00 and its direct costs for materials, labor, and subcontractors are $8,400.00. The margin is $3,600.00, or 30%."] },
      { heading: "Compare with the plan", paragraphs: ["If the estimate planned a $4,200.00 margin, the job came in $600.00 short. Seeing that early helps you price or staff the next job better."] },
      { heading: "Divisions", paragraphs: ["Business Multi-Entity supports separate living budgets per entity or division, so a division can have its own plan while the company sees the whole picture."] },
      { heading: "Where operations live", paragraphs: ["Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free. Updating your budget in Living Budget never changes an estimate you already sent."] },
    ],
    related: ["separate-multiple-llcs-without-mixing-books", "single-entity-vs-multi-entity-budget", "business-software-and-saas-in-the-budget", "compare-budget-vs-actual-monthly-without-spreadsheets"],
  },
  {
    slug: "budget-for-quarterly-taxes-and-owner-draws",
    category: "business",
    question: "How do I budget for quarterly taxes and owner draws?",
    short: "Treat quarterly taxes and planned owner draws as planned outflows in the budget, and set money aside for taxes as income comes in. That way a tax due date or a draw does not catch the business short.",
    sections: [
      { heading: "Plan taxes ahead", paragraphs: ["Estimate what you expect to owe for the quarter with your tax preparer, then divide it across the months so the cash is ready when it is due."] },
      { heading: "Example", paragraphs: ["Suppose you expect to owe $6,000.00 for the quarter. Setting aside $2,000.00 a month keeps the payment from landing all at once."] },
      { heading: "Plan owner draws", paragraphs: ["If you take regular draws, put them in the plan as their own line so the budget shows what is left after you pay yourself."] },
      { heading: "Check against actual", paragraphs: ["Each month, compare planned set-asides and draws with what actually happened, and adjust the next months if income changed."] },
    ],
    related: ["seasonal-cash-flow-swings", "save-for-annual-and-irregular-bills", "business-budget-when-costs-change-mid-year", "compare-budget-vs-actual-monthly-without-spreadsheets"],
  },
  {
    slug: "seasonal-cash-flow-swings",
    category: "business",
    question: "How do I handle seasonal cash flow swings in a business budget?",
    short: "Plan each month on its own instead of dividing the year by twelve. Use last year's monthly pattern to set this year's plan, and build a cash cushion in strong months to cover the slow ones.",
    sections: [
      { heading: "Use monthly plans", paragraphs: ["A landscaping or pool business may earn most of its revenue in a few months. A flat monthly plan hides that and makes busy months look like a windfall and slow months look like a failure."] },
      { heading: "Example", paragraphs: ["Suppose a slow month brings in $18,000.00 while overhead and payroll are $24,000.00. The $6,000.00 gap has to be covered by cash saved in the busy months."] },
      { heading: "Build the cushion", paragraphs: ["In strong months, set aside part of the extra cash. Track it as a planned set-aside so it does not get spent by accident."] },
      { heading: "Compare against the right month", paragraphs: ["Compare each month with the plan for that month, and with the same month last year when you have it. Living Budget for Business can load your books from a profit and loss by month."] },
    ],
    related: ["budget-for-quarterly-taxes-and-owner-draws", "business-budget-when-costs-change-mid-year", "budget-with-irregular-income", "compare-budget-vs-actual-monthly-without-spreadsheets"],
  },
  {
    slug: "avoid-double-counting-intercompany-transfers",
    category: "business",
    question: "How do I avoid double-counting transfers between my companies?",
    short: "Record money moved between your own companies as a transfer, not as revenue or an expense. If one entity pays a real bill for another, record it once as that cost and track the repayment as a transfer.",
    sections: [
      { heading: "The double count", paragraphs: ["Suppose LLC A sends $5,000.00 to LLC B. If B records it as revenue and A records it as an expense, the combined view shows activity that never happened with the outside world."] },
      { heading: "Use a transfer label", paragraphs: ["Give transfers between your entities their own label so they can be left out of income and spending totals."] },
      { heading: "Shared costs", paragraphs: ["If one LLC pays a $1,200.00 insurance bill that belongs to another, record the cost once for the entity it belongs to, and record any repayment as a transfer."] },
      { heading: "Review the combined view", paragraphs: ["When you look across entities, check that transfers between them net out and do not inflate totals."] },
    ],
    related: ["separate-multiple-llcs-without-mixing-books", "avoid-double-counting-credit-card-payments", "single-entity-vs-multi-entity-budget", "compare-budget-vs-actual-monthly-without-spreadsheets"],
  },
  {
    slug: "compare-budget-vs-actual-monthly-without-spreadsheets",
    category: "business",
    question: "How can I compare budget versus actual each month without spreadsheets?",
    short: "Use a budgeting tool that lines up each category's planned amount with what actually happened and shows the difference. Living Budget for Business compares sales and overhead against your books and proposes updates with the math shown.",
    sections: [
      { heading: "What to compare", paragraphs: ["For each line, look at planned, actual, and the difference in dollars and percent. Focus first on the lines with the biggest gaps."] },
      { heading: "Example", paragraphs: ["Suppose materials were planned at $6,200.00 and came in at $7,150.00. That is $950.00 over plan, about 15% over."] },
      { heading: "Load your books", paragraphs: ["Business loads your books from a profit and loss by month exported from your accounting software as a CSV or Excel file, with this year so far and last year."] },
      { heading: "Keep a record", paragraphs: ["Each accepted change becomes a new dated version, so you can see how the plan changed over the year. You can also download your numbers to Excel or CSV."] },
    ],
    related: ["business-budget-when-costs-change-mid-year", "monthly-budget-checkup", "version-history-for-budget-decisions", "export-pdf-excel-and-close-account"],
  },
  {
    slug: "read-only-access-for-partners-and-bookkeepers",
    category: "business",
    question: "How can I give a partner or bookkeeper read-only access to my budget?",
    short: "Invite them to the budget with the Viewer role. A Viewer can see the budget only, and cannot change it or decide suggestions.",
    sections: [
      { heading: "Roles in Living Budget", paragraphs: ["Living Budget has roles for the people you invite: Co-owner, Editor, Contributor, and Viewer. A Viewer sees the budget only. A Contributor can add and sort transactions and see the budget. An Editor can change the budget and decide suggestions."] },
      { heading: "Invite someone", paragraphs: ["Open People in your budget, enter their email, and pick the role. They get an invite link that works once."] },
      { heading: "Change access later", paragraphs: ["Owners and co-owners can change someone's role or remove them at any time."] },
      { heading: "Keep decisions with you", paragraphs: ["Because a Viewer cannot decide suggestions, you stay in control of what changes in the budget."] },
    ],
    related: ["couples-budgeting-separate-and-joint-accounts", "stay-in-control-of-budget-changes", "separate-multiple-llcs-without-mixing-books", "privacy-and-security"],
  },
  {
    slug: "single-entity-vs-multi-entity-budget",
    category: "business",
    question: "Should I set up a single-entity budget or a multi-entity budget?",
    short: "Use Business Single Entity if you run one operating company. Use Business Multi-Entity if you run more than one entity or want separate budgets for divisions, with consolidated oversight without mixing books.",
    sections: [
      { heading: "Single Entity", paragraphs: ["Business Single Entity is $29.00/mo or $278.00/yr. It fits one operating company with its own sales, overhead, and books."] },
      { heading: "Multi-Entity", paragraphs: ["Business Multi-Entity is $59.00/mo or $566.00/yr. It gives separate living budgets per entity or division, with consolidated oversight without mixing books."] },
      { heading: "Questions to ask", paragraphs: ["Do you file separate books for more than one company? Do you want to see divisions separately? If yes, Multi-Entity is likely the better fit."] },
      { heading: "Try it first", paragraphs: ["Every paid plan starts with a 30-day free trial. A card is required. Cancel anytime."] },
    ],
    related: ["separate-multiple-llcs-without-mixing-books", "job-and-division-margins", "pricing-and-30-day-free-trial", "business-software-and-saas-in-the-budget"],
  },
  {
    slug: "business-software-and-saas-in-the-budget",
    category: "business",
    question: "Should software and SaaS subscriptions be in my business budget?",
    short: "Yes. Software subscriptions are real recurring costs, so list each one with its monthly or yearly price and review them regularly. Many small subscriptions add up, and some overlap.",
    sections: [
      { heading: "List every subscription", paragraphs: ["Check card and bank statements for recurring software charges: accounting, scheduling, email, storage, design, and industry tools."] },
      { heading: "Put yearly plans on a monthly basis", paragraphs: ["Suppose a yearly tool costs $1,188.00. That is $99.00 a month. Seeing yearly plans monthly makes the total easier to compare."] },
      { heading: "Lock the ones you must keep", paragraphs: ["Core software you rely on can be treated as fixed overhead and locked, so budget updates never reduce it by accident."] },
      { heading: "Where operations live", paragraphs: ["Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free."] },
    ],
    related: ["track-subscriptions-and-recurring-bills", "job-and-division-margins", "single-entity-vs-multi-entity-budget", "what-is-a-locked-bill"],
  },
  {
    slug: "what-is-a-locked-bill",
    category: "locked",
    question: "What is a locked bill?",
    short: "A locked bill is a fixed cost, like rent, insurance, or a loan payment, that stays at its exact amount when the budget is updated. Living Budget never lets a proposal change a locked bill.",
    sections: [
      { heading: "Why lock bills", paragraphs: ["Fixed bills must be paid in full no matter what else happens. Locking them keeps a budget update from quietly shrinking them to make the numbers fit."] },
      { heading: "What usually gets locked", paragraphs: ["Rent or mortgage, insurance, car or equipment loans, phone, and other fixed monthly costs are common locked bills. In a business, rent, insurance, and software can be locked overhead."] },
      { heading: "What stays flexible", paragraphs: ["Groceries, fuel, dining out, materials, and other costs that move from month to month stay flexible, and those are the categories a checkup may propose changing."] },
      { heading: "Protection built in", paragraphs: ["Locked commitments are never changed by a proposal, and Living Budget refuses any category drop that would undercut your locked bills."] },
    ],
    related: ["keep-rent-insurance-loans-untouched", "why-budgets-fail-when-one-cost-rises", "what-is-budget-drift", "track-subscriptions-and-recurring-bills"],
  },
  {
    slug: "why-budgets-fail-when-one-cost-rises",
    category: "locked",
    question: "Why do traditional budgets fail when one cost rises?",
    short: "Most budgets are written once and left alone. When one cost rises, the plan no longer matches reality, and the gap grows every month until the budget is ignored. A budget that checks itself against what happened, and proposes updates for your OK, keeps up.",
    sections: [
      { heading: "The frozen plan", paragraphs: ["A spreadsheet written in January does not know that groceries, fuel, or materials went up in April."] },
      { heading: "Example", paragraphs: ["Suppose fuel was planned at $180.00 and now runs $215.00 a month. After six months, that is $210.00 more than planned, and other categories may be drifting too."] },
      { heading: "Updating by hand is easy to put off", paragraphs: ["Reworking a budget by hand takes time, so many people stop looking at it once it stops matching."] },
      { heading: "A budget that keeps up", paragraphs: ["Living Budget compares your plan with what really happened, proposes the update with the exact math behind it, and waits for you to accept it, change it, or keep things as they are. Locked bills stay untouched."] },
    ],
    related: ["what-is-budget-drift", "what-is-a-locked-bill", "reset-a-broken-budget-mid-year", "business-budget-when-costs-change-mid-year"],
  },
  {
    slug: "what-is-budget-drift",
    category: "locked",
    question: "What is budget drift, and how do I spot it early?",
    short: "Budget drift is the gap between what you planned to spend and what you actually spent. Spot it early by comparing planned and actual for each category every month, and watch for gaps that repeat.",
    sections: [
      { heading: "Drift in plain terms", paragraphs: ["If groceries were planned at $650.00 and came in at $742.50, that category drifted $92.50 over plan."] },
      { heading: "One-off or drift", paragraphs: ["One unusual month is often a one-off. The same gap two or three months in a row is drift, and the plan probably needs an update."] },
      { heading: "Watch as the month goes", paragraphs: ["Spending alerts can show how far each category is into its monthly plan, so you see a category running hot before the month ends."] },
      { heading: "Try it now", paragraphs: ["The free Budget Checkup and Drift Calculator on this site shows your monthly drift in your browser, with no account needed."] },
    ],
    related: ["grocery-and-variable-spending-drift", "monthly-budget-checkup", "one-time-expense-vs-ongoing-drift", "cut-a-category-or-raise-the-budget"],
  },
  {
    slug: "revise-next-months-budget-without-rewriting-history",
    category: "locked",
    question: "How do I revise next month's budget without rewriting history?",
    short: "Make the change as a new version that starts now, and leave past months tied to the budget that was live then. That way you can still see what you planned before and compare each past month fairly.",
    sections: [
      { heading: "Why history matters", paragraphs: ["If you overwrite the old plan, you lose the record of what you planned and why it changed."] },
      { heading: "Dated versions", paragraphs: ["In Living Budget, every accepted change creates a new dated version, such as Version 1, Version 2, and Version 3. Earlier versions stay saved."] },
      { heading: "Fair comparisons", paragraphs: ["Past months are always compared against the version that was live then, so an update today does not change how last spring looks."] },
      { heading: "Example", paragraphs: ["Suppose you raise groceries from $650.00 to $742.50 starting next month. Last month is still compared with the $650.00 plan that was live then."] },
    ],
    related: ["version-history-for-budget-decisions", "reset-a-broken-budget-mid-year", "keep-rent-insurance-loans-untouched", "monthly-budget-checkup"],
  },
  {
    slug: "keep-rent-insurance-loans-untouched",
    category: "locked",
    question: "How do I keep rent, insurance, and loans untouched when I rebalance my budget?",
    short: "Lock them. Locked bills stay at their exact amounts when the budget is rebalanced, and only flexible categories are adjusted.",
    sections: [
      { heading: "Lock the fixed bills", paragraphs: ["Mark rent or mortgage, insurance, and loan payments as locked. Their amounts stay exactly as they are."] },
      { heading: "Rebalance the flexible part", paragraphs: ["When money is tight, the adjustment comes from flexible categories like dining out, shopping, or subscriptions, not from fixed bills."] },
      { heading: "Example", paragraphs: ["Suppose you need to free up $150.00 a month. With rent at $1,850.00 and insurance at $210.00 locked, the $150.00 comes from flexible categories such as dining out and shopping."] },
      { heading: "Built-in guard", paragraphs: ["Living Budget refuses any category drop that would undercut your locked bills."] },
    ],
    related: ["what-is-a-locked-bill", "cut-a-category-or-raise-the-budget", "how-much-buffer-when-categories-spike", "revise-next-months-budget-without-rewriting-history"],
  },
  {
    slug: "version-history-for-budget-decisions",
    category: "locked",
    question: "Can I see the history of my budget decisions and earlier versions?",
    short: "Yes. In Living Budget, every accepted change creates a new dated version, and earlier versions stay saved, so you can see what your budget looked like months ago and what changed.",
    sections: [
      { heading: "What gets saved", paragraphs: ["Each accepted change creates a new dated version. Earlier versions stay saved, so the history is not lost."] },
      { heading: "What you can learn", paragraphs: ["Looking back shows which categories changed, when, and how the plan evolved through the year."] },
      { heading: "Decisions from suggestions", paragraphs: ["Checkups create suggestions. You can accept, edit, or decline each one, and declined suggestions are remembered so similar ones are held back."] },
      { heading: "Download your records", paragraphs: ["You can download your transactions and budget details to Excel or CSV, and checkup reports as PDF."] },
    ],
    related: ["revise-next-months-budget-without-rewriting-history", "stay-in-control-of-budget-changes", "export-pdf-excel-and-close-account", "monthly-budget-checkup"],
  },
  {
    slug: "monthly-budget-checkup",
    category: "locked",
    question: "What happens in a monthly budget checkup?",
    short: "A monthly checkup compares your plan with what actually happened, finds categories that drifted, and proposes updates with the math shown. Locked bills stay untouched, and nothing changes until you decide.",
    sections: [
      { heading: "Compare plan and actual", paragraphs: ["The checkup looks at each category's planned amount and what was really spent or earned."] },
      { heading: "Propose with the math", paragraphs: ["When a category has drifted, the checkup proposes a new amount and shows how it got there in plain words. The same numbers always give the same proposal."] },
      { heading: "You decide", paragraphs: ["Accept the proposal, type your own amount, or decline it. Nothing moves until you say so."] },
      { heading: "Try a quick checkup", paragraphs: ["The free Budget Checkup and Drift Calculator lets you try this with sample or your own numbers in your browser."] },
    ],
    related: ["what-is-budget-drift", "stay-in-control-of-budget-changes", "version-history-for-budget-decisions", "cut-a-category-or-raise-the-budget"],
  },
  {
    slug: "how-much-buffer-when-categories-spike",
    category: "locked",
    question: "How much buffer should I keep when variable categories spike?",
    short: "Keep enough buffer to cover the usual swings in your variable categories, based on how far they have gone over in past months. If a category spikes once, the buffer covers it. If it spikes often, update the plan.",
    sections: [
      { heading: "Look at past swings", paragraphs: ["Check how far groceries, fuel, or utilities went over plan in recent months. The largest usual overage is a good guide for your buffer."] },
      { heading: "Example", paragraphs: ["Suppose utilities were planned at $245.00 but reached $310.00 in a hot month. A buffer of about $65.00 covers that swing."] },
      { heading: "Keep locked bills safe", paragraphs: ["A buffer protects fixed bills from surprise spikes, so rent, insurance, and loans stay paid on time."] },
      { heading: "When to change the plan", paragraphs: ["If the spike happens most months, it is drift, not a spike. Raise that category's plan instead of relying on the buffer."] },
    ],
    related: ["paycheck-to-paycheck-buffer", "one-time-expense-vs-ongoing-drift", "what-is-a-locked-bill", "cut-a-category-or-raise-the-budget"],
  },
  {
    slug: "cut-a-category-or-raise-the-budget",
    category: "locked",
    question: "Should I cut a category or raise the budget when spending runs over?",
    short: "It depends on whether the higher spending is a choice or the new normal. If prices went up and the spending is necessary, raise that category's plan. If it is optional spending, you can choose to cut it, and either way, locked bills stay as they are.",
    sections: [
      { heading: "Ask why it went over", paragraphs: ["Price increases on necessities usually call for a higher plan. Extra optional spending may be something you choose to reduce."] },
      { heading: "Example", paragraphs: ["Suppose dining out was planned at $220.00 and came in at $310.00. You could raise the plan to $310.00, or keep $220.00 and plan specific changes."] },
      { heading: "Balance the whole plan", paragraphs: ["If you raise one category, check that income still covers locked bills and the other categories. If not, look for a flexible category to trim."] },
      { heading: "Decide with the math in front of you", paragraphs: ["Living Budget shows the proposed change and the math behind it, and you can accept it, type your own amount, or decline."] },
    ],
    related: ["what-is-budget-drift", "keep-rent-insurance-loans-untouched", "grocery-and-variable-spending-drift", "one-time-expense-vs-ongoing-drift"],
  },
  {
    slug: "one-time-expense-vs-ongoing-drift",
    category: "locked",
    question: "How should I handle a one-time unexpected expense versus ongoing drift?",
    short: "Cover a one-time expense from your buffer or savings and keep the plan as it is. If the higher spending repeats month after month, it is ongoing drift, and the plan should be updated.",
    sections: [
      { heading: "One-time expense", paragraphs: ["A car repair, a medical bill, or a broken appliance happens once. Record it, cover it from your buffer, and do not change next month's plan because of it."] },
      { heading: "Ongoing drift", paragraphs: ["If the same category runs over for two or three months, the plan is out of date. Update that category for the months ahead."] },
      { heading: "Example", paragraphs: ["Suppose a $480.00 car repair hits in March. That is one-time. If fuel is $35.00 over plan every month, that is drift."] },
      { heading: "Plan for the unexpected", paragraphs: ["Setting aside money for irregular costs makes one-time surprises less painful."] },
    ],
    related: ["how-much-buffer-when-categories-spike", "what-is-budget-drift", "save-for-annual-and-irregular-bills", "paycheck-to-paycheck-buffer"],
  },
  {
    slug: "connect-living-budget-to-claude-mcp",
    category: "ai",
    question: "How do I connect Living Budget to Claude with MCP?",
    short: "Add Living Budget as a custom connector in Claude using the remote MCP server address https://livingbudget.com/api/mcp. Then sign in to Living Budget, choose the household or business workspace to share, and approve access.",
    sections: [
      { heading: "Steps in Claude", paragraphs: ["Open Claude and go to Settings, then Connectors (or Integrations).", "Choose Add custom connector and paste https://livingbudget.com/api/mcp as the remote MCP server URL.", "Click Connect, sign in to Living Budget, pick the household or business workspace to share, and approve access."] },
      { heading: "What you can ask", paragraphs: ["Once connected, you can ask things like what changed in your budget this month, which bills are due soon, or ask Claude to run a checkup and explain the suggestions."] },
      { heading: "You stay in control", paragraphs: ["The connection uses OAuth 2.1, is limited to the one workspace you choose, and you can end it anytime under Connected assistants in your workspace. An assistant cannot accept a budget change for you."] },
    ],
    related: ["connect-living-budget-to-chatgpt-mcp", "connect-living-budget-to-grok-bot-mcp", "ai-assistant-tools-read-and-add", "stay-in-control-of-budget-changes"],
  },
  {
    slug: "connect-living-budget-to-chatgpt-mcp",
    category: "ai",
    question: "How do I connect Living Budget to ChatGPT with MCP?",
    short: "Add Living Budget as a custom MCP server in ChatGPT using https://livingbudget.com/api/mcp with OAuth authentication. Then sign in to Living Budget, choose your workspace, and approve the access you want to grant.",
    sections: [
      { heading: "Steps in ChatGPT", paragraphs: ["Open ChatGPT and go to Settings, then Connectors (or Apps and Connectors).", "Select Add custom MCP server and enter https://livingbudget.com/api/mcp with OAuth authentication.", "Sign in to Living Budget when prompted, choose your workspace, and approve the scopes you want to grant."] },
      { heading: "What you can ask", paragraphs: ["You can ask ChatGPT to show your budget versus actual for a month, list savings goals, or explain recent checkup suggestions in plain English."] },
      { heading: "You stay in control", paragraphs: ["Access is limited to the workspace you choose and the scopes you approve, and you can revoke the connection anytime. Budget changes still need your decision in Living Budget."] },
    ],
    related: ["connect-living-budget-to-claude-mcp", "connect-living-budget-to-grok-bot-mcp", "ai-assistant-tools-read-and-add", "stay-in-control-of-budget-changes"],
  },
  {
    slug: "connect-living-budget-to-grok-bot-mcp",
    category: "ai",
    question: "How do I connect Living Budget to Grok Bot with MCP?",
    short: "Add Living Budget as an MCP connector in Grok Bot using https://livingbudget.com/api/mcp. Sign in to Living Budget, select one workspace, and confirm access.",
    sections: [
      { heading: "Steps in Grok Bot", paragraphs: ["Open your Grok Bot workspace and go to Connectors, then Add MCP connector.", "Paste https://livingbudget.com/api/mcp as the server address. OAuth 2.1 discovery and client registration happen automatically.", "Sign in to Living Budget, select one workspace, and confirm access. You can revoke the connection anytime."] },
      { heading: "What you can ask", paragraphs: ["Ask what changed, check bills and savings goals, look up transactions, or run a checkup and walk through the suggestions."] },
      { heading: "You stay in control", paragraphs: ["The connection is scoped to the single household or business you choose, and nothing in your budget changes without your decision in Living Budget."] },
    ],
    related: ["connect-living-budget-to-claude-mcp", "connect-living-budget-to-chatgpt-mcp", "ai-assistant-tools-read-and-add", "stay-in-control-of-budget-changes"],
  },
  {
    slug: "ai-assistant-tools-read-and-add",
    category: "ai",
    question: "What can Living Budget's AI assistant tools read and add?",
    short: "Living Budget offers 13 MCP tools. Most read your budget, such as budgets, budget versus actual, suggestions, versions, bills, goals, alerts, and transactions. One tool runs a checkup, two handle decision requests, and one can add a manual transaction only if you grant the transactions:write scope.",
    sections: [
      { heading: "Read tools", paragraphs: ["With the budget:read scope, an assistant can list budgets, show a budget with locked bills marked, compare budget versus actual, list suggestions and versions, and list bills, savings goals, alerts, and transactions."] },
      { heading: "Checkups and decisions", paragraphs: ["With checkup:run, an assistant can run a checkup on demand. With decisions:request, it can create a single-use 15-minute confirmation link and check whether that decision is still waiting, accepted, or declined."] },
      { heading: "Adding a transaction", paragraphs: ["With transactions:write, an assistant can record a manual transaction into an active account. You choose whether to grant this scope."] },
      { heading: "Security", paragraphs: ["Connections use OAuth 2.1 with PKCE. Access tokens expire every hour, refresh tokens rotate on every use, and tokens are stored only as SHA-256 hashes."] },
    ],
    related: ["stay-in-control-of-budget-changes", "connect-living-budget-to-claude-mcp", "connect-living-budget-to-chatgpt-mcp", "privacy-and-security"],
  },
  {
    slug: "stay-in-control-of-budget-changes",
    category: "ai",
    question: "How do I stay in control when an AI assistant suggests a budget change?",
    short: "An AI assistant can ask for a decision, but it cannot make one. Living Budget gives it a single-use confirmation link, and only you, signed in to Living Budget, can accept, edit, or decline the change.",
    sections: [
      { heading: "How request_decision works", paragraphs: ["When an assistant calls request_decision, Living Budget creates a single-use confirmation link that lasts 15 minutes. You open the link in Living Budget and decide there."] },
      { heading: "Check the result", paragraphs: ["The assistant can use get_decision to see whether the decision is waiting, expired, accepted, or declined, and which new budget version was created."] },
      { heading: "AI does not set the amounts", paragraphs: ["The same numbers always give the same proposal. Each proposal shows the math behind it in plain words, or you can type your own amount."] },
      { heading: "Locked bills stay locked", paragraphs: ["Even an accepted proposal never changes a locked bill."] },
    ],
    related: ["ai-assistant-tools-read-and-add", "version-history-for-budget-decisions", "what-is-a-locked-bill", "monthly-budget-checkup"],
  },
  {
    slug: "browser-based-setup-nothing-to-install",
    category: "ai",
    question: "Do I need to download or install Living Budget?",
    short: "No. Living Budget is a web app that runs in any phone or computer browser at livingbudget.com, with nothing to download or install.",
    sections: [
      { heading: "Use it in your browser", paragraphs: ["Open livingbudget.com on your phone, tablet, or computer and sign in. Updates happen on the site, so you always have the current version."] },
      { heading: "Add it to your home screen if you like", paragraphs: ["If you want an app icon, your browser can add Living Budget to your home screen. This is optional, and everything works in the browser without it."] },
      { heading: "Works for households and businesses", paragraphs: ["Personal and Business both run in the browser, and so do the free Budget Checkup tool and the AI connector setup."] },
    ],
    related: ["pricing-and-30-day-free-trial", "import-csv-vs-automatic-bank-sync", "connect-living-budget-to-claude-mcp", "privacy-and-security"],
  },
  {
    slug: "pricing-and-30-day-free-trial",
    category: "ai",
    question: "How much does Living Budget cost, and how does the 30-day free trial work?",
    short: "Personal is $4.99/mo or $48.00/yr, Business Single Entity is $29.00/mo or $278.00/yr, and Business Multi-Entity is $59.00/mo or $566.00/yr. Households can also start on a Free plan with no card. Every paid plan starts with a 30-day free trial, which needs a card, and you can cancel anytime.",
    sections: [
      { heading: "Free", paragraphs: ["A household can start on the Free plan with no card. It includes guided setup, your debt list and debt-free date, a forecast for this month and next, file imports, and a budget checkup whenever you run one."] },
      { heading: "Personal", paragraphs: ["Personal is $4.99/mo or $48.00/yr. It includes manual entry plus CSV, Excel, OFX, QFX, and QIF imports. Automatic bank and card sync is coming soon, with 2 accounts included and +$1.00/mo or +$12.00/yr per extra account."] },
      { heading: "Business", paragraphs: ["Business Single Entity is $29.00/mo or $278.00/yr for one operating company. Business Multi-Entity is $59.00/mo or $566.00/yr for multiple entities or divisions."] },
      { heading: "The trial", paragraphs: ["Your 30-day free trial starts at checkout. If you cancel before the trial ends, you are not charged.", "If you cancel after a paid period has started, your paid features stay on until the end of the period you already paid for."] },
    ],
    related: ["single-entity-vs-multi-entity-budget", "browser-based-setup-nothing-to-install", "export-pdf-excel-and-close-account", "import-csv-vs-automatic-bank-sync"],
  },
  {
    slug: "export-pdf-excel-and-close-account",
    category: "ai",
    question: "How do I export my budget to PDF or Excel, and how do I close my account?",
    short: "You can download your transactions and budget details to Excel or CSV, and checkup reports as PDF. To close your account, use the close account option on your Account page, or email support@livingbudget.com.",
    sections: [
      { heading: "Export to Excel or CSV", paragraphs: ["On the Transactions screen, download the current month or the last 12 months as Excel or CSV. Business budgets can also download sales, overhead, books by month, and checkup changes."] },
      { heading: "Checkup reports as PDF", paragraphs: ["Checkup reports can be downloaded as PDF, which is handy for sharing with a partner or bookkeeper."] },
      { heading: "Close your account", paragraphs: ["When you close your account, the budgets you own are closed: records are deleted, any paid plan is canceled right away with no further charges, and bank links are removed. Download anything you want to keep first."] },
      { heading: "Ask for help", paragraphs: ["You can also email support@livingbudget.com to ask for a copy of your data or to delete your account and data. A real person replies within one business day."] },
    ],
    related: ["privacy-and-security", "pricing-and-30-day-free-trial", "version-history-for-budget-decisions", "read-only-access-for-partners-and-bookkeepers"],
  },
  {
    slug: "privacy-and-security",
    category: "ai",
    question: "How does Living Budget protect my privacy and security?",
    short: "Living Budget stores your password only as a secure hash, offers optional two-step sign-in with an authenticator app, and leaves card details to Stripe. Living Budget does not sell your personal data.",
    sections: [
      { heading: "Sign-in protection", paragraphs: ["Your password is stored only as a secure hash, never as plain text. You can turn on two-step sign-in so a code from an authenticator app is needed each time you sign in, with recovery codes in case you lose your phone."] },
      { heading: "Payments", paragraphs: ["Card details are handled by Stripe, our payment processor. Living Budget keeps your plan and billing status, not your full card number."] },
      { heading: "AI connections", paragraphs: ["Assistant connections use OAuth 2.1, are limited to the workspace you choose, and can be revoked anytime."] },
      { heading: "Your data", paragraphs: ["We do not sell your personal data. You can ask for a copy of your data or ask us to delete your account and data."] },
    ],
    related: ["ai-assistant-tools-read-and-add", "export-pdf-excel-and-close-account", "read-only-access-for-partners-and-bookkeepers", "browser-based-setup-nothing-to-install"],
  },
  {
    slug: "import-csv-vs-automatic-bank-sync",
    category: "ai",
    question: "Can I import a CSV, or does Living Budget sync with my bank automatically?",
    short: "You can import CSV, Excel, OFX, QFX, or QIF files today, or type transactions by hand. Automatic bank and card sync is coming soon.",
    sections: [
      { heading: "Import a file", paragraphs: ["Download your transactions from your bank or card website, then import the file in Living Budget. Up to 12 months of history can come in at once, and importing the same file twice adds nothing twice."] },
      { heading: "Business books", paragraphs: ["Business loads your books from a profit and loss by month exported from your accounting software as a CSV or Excel file."] },
      { heading: "Automatic sync", paragraphs: ["Automatic bank and card sync is coming soon. On Personal, it will include 2 accounts, with +$1.00/mo or +$12.00/yr per extra account."] },
      { heading: "Manual entry", paragraphs: ["You can also add, edit, split, and remove transactions by hand at any time."] },
    ],
    related: ["csv-bank-imports-vs-bank-sync", "avoid-double-counting-credit-card-payments", "pricing-and-30-day-free-trial", "browser-based-setup-nothing-to-install"],
  },
];

export const answerUrl = (slug: string) => `https://livingbudget.com/answers/${slug}`;
export const answerBySlug = (slug: string) => ANSWERS.find((a) => a.slug === slug);
export const categoryOf = (id: AnswerCategoryId) => ANSWER_CATEGORIES.find((c) => c.id === id)!;
