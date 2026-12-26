import type { Dashboard } from "@livingbudget/core";
import { usd } from "./money";

// The words on the customer's dashboard. Wins lead, and each is a plain fact from the numbers.
// Anything that could hurt (cash running short, a debt past due) is said once, kindly and with
// its date. Anything else to improve is one small step. Nothing here works out money: it only
// adds up and compares what the dashboard was given.

export interface Row {
  name: string;
  value: string;
  percent: number;
  note: string;
}
export interface DashDial {
  id: string;
  tone: "teal" | "violet" | "amber" | "blue";
  name: string;
  percent: number | null;
  value: string;
  of: string;
  note: string;
  /** The card, or where to start when there is nothing to show yet. */
  card: { sub: string; rows: Row[]; text: string; href: string; cta: string } | { href: string; cta: string };
}
interface Link {
  href: string;
  cta: string;
}
export interface DashboardView {
  headline: string;
  wins: string[];
  headsUp: ({ title: string; text: string } & Link)[];
  dials: DashDial[];
  /** The dial open at first. */
  start: string | null;
  step: ({ text: string } & Link) | null;
  quick: Link[];
}

/** A whole percent, rounded down so nothing reads as finished early; anything above zero shows at least 1. */
export function percent(part: bigint | number, whole: bigint | number): number {
  const [p, w] = [BigInt(part), BigInt(whole)];
  if (p <= 0n || w <= 0n) return 0;
  return Math.max(1, Number((p * 100n) / w));
}

const at = (d: string) => new Date(`${d.length === 7 ? `${d}-15` : d}T12:00:00Z`);
const day = (d: string) => at(d).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const month = (m: string) => at(m).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
const monthYear = (m: string) => at(m).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const names = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const within = (r: { plannedCents: bigint; actualCents: bigint }) => r.actualCents <= r.plannedCents;
const cap = (n: number) => Math.min(n, 100);

/** The most rows a card shows; the full list is one click away. */
const ROWS = 6;

export function dashboardView(d: Dashboard, home: string): DashboardView {
  const thisMonth = month(d.today);
  const at0 = { forecast: `${home}/forecast`, debts: `${home}/debts`, goals: `${home}/goals`, bills: `${home}/bills`, setup: `${home}/setup` };
  const dials: DashDial[] = [];
  const wins: { key: string; text: string }[] = [];
  const cashNote = d.cash ? `Counts the ${usd(d.cash.amountCents)} in cash you entered ${day(d.cash.on)}` : "";

  // Saved
  const s = d.saved;
  const reached = s?.goals.filter((g) => g.reached) ?? [];
  if (reached.length) wins.push({ key: "goal", text: `${names(reached.slice(0, 3).map((g) => g.name))}: goal reached` });
  if (s && s.monthCents > 0n) wins.push({ key: "added", text: `${usd(s.monthCents)} ${d.business ? "set aside" : "went into savings"} in ${thisMonth}` });
  const next = s?.goals.filter((g) => !g.reached && g.projectedMonth).sort((a, b) => (a.projectedMonth! < b.projectedMonth! ? -1 : 1))[0];
  const savedDial: DashDial = s
    ? {
        id: "saved", tone: "teal", name: "Saved", percent: percent(s.countedCents, s.targetCents), value: usd(s.savedCents),
        of: `${percent(s.countedCents, s.targetCents)}% of ${usd(s.targetCents)}`,
        note: s.monthCents > 0n ? `${usd(s.monthCents)} added in ${thisMonth}` : plural(s.goals.length, "goal"),
        card: {
          sub: plural(s.goals.length, "goal"),
          rows: s.goals.slice(0, ROWS).map((g) => ({
            name: g.name, value: `${usd(g.savedCents)} of ${usd(g.targetCents)}`, percent: cap(percent(g.savedCents, g.targetCents)),
            note: g.reached ? "Reached" : g.monthCents > 0n ? `${usd(g.monthCents)} added in ${thisMonth}` : `${usd(g.targetCents - g.savedCents)} to go`,
          })),
          text: next ? `At your recent pace, ${next.name} is ready in ${monthYear(next.projectedMonth!)}.` : "Every bit you set aside moves this dial.",
          href: at0.goals, cta: "Add to savings",
        },
      }
    : { id: "saved", tone: "teal", name: "Saved", percent: null, value: "", of: "", note: "Name something to save for", card: { href: at0.goals, cta: "Add a goal" } };

  // Debt paid down
  const b = d.debt;
  const paidOff = b?.debts.filter((x) => x.paidOff) ?? [];
  if (paidOff.length) wins.push({ key: "paidoff", text: `${names(paidOff.slice(0, 3).map((x) => x.name))} ${paidOff.length === 1 ? "is" : "are"} paid off` });
  if (b && b.paidCents > 0n) wins.push({ key: "debt", text: `${usd(b.paidCents)} of debt is paid down` });
  const open = b?.debts.some((x) => !x.paidOff) ?? false;
  const freeBy = b && open ? (b.freeMonth ? `Debt free in ${monthYear(b.freeMonth)}` : "Ready for a payoff plan") : "Every debt is paid off";
  const debtDial: DashDial = b
    ? {
        id: "debt", tone: "violet", name: "Debt paid down", percent: percent(b.paidCents, b.startCents), value: usd(b.paidCents),
        of: `${percent(b.paidCents, b.startCents)}% of ${usd(b.startCents)}`, note: freeBy,
        card: {
          sub: paidOff.length ? `${paidOff.length} of ${b.debts.length} paid off` : plural(b.debts.length, "debt"),
          rows: b.debts.slice(0, ROWS).map((x) => ({
            name: x.name, value: x.paidOff ? "Paid off" : `${usd(x.leftCents)} to go`, percent: cap(percent(x.startCents - x.leftCents, x.startCents)),
            note: x.paidOff ? `All ${usd(x.startCents)} of it` : x.leftCents > x.startCents ? `${usd(x.leftCents - x.startCents)} more than when you added it` : `${usd(x.startCents - x.leftCents)} paid down`,
          })),
          text: !open ? "Nothing left to pay here. That is a big deal." : b.freeMonth ? `Stay with your plan and you are debt free in ${monthYear(b.freeMonth)}. That is an estimate, with no new charges.` : "At these payments, the balances do not go down to zero yet. Try an extra amount to see what changes that.",
          href: at0.debts, cta: open ? "Update a balance" : "See your debts",
        },
      }
    : { id: "debt", tone: "violet", name: "Debt paid down", percent: null, value: "", of: "", note: "List what you owe, if anything", card: { href: at0.debts, cta: "Add a debt" } };

  if (d.business) {
    // Sales and overhead, from the books
    const k = d.books;
    const load = { href: `${home}/${d.hasPlan ? "books" : "setup"}`, cta: d.hasPlan ? "Load your books" : "Start your plan" };
    const ahead = k ? k.salesCents - k.planSalesCents : 0n;
    if (k && k.salesCents > 0n) wins.unshift({ key: "sales", text: ahead >= 0n && k.planSalesCents > 0n ? `Sales are ${ahead > 0n ? `${usd(ahead)} ahead of` : "right on"} plan through ${month(k.through)}` : `${usd(k.salesCents)} in sales through ${month(k.through)}` });
    dials.push(
      k
        ? {
            id: "sales", tone: "teal", name: "Sales", percent: k.planSalesCents > 0n ? percent(k.salesCents, k.planSalesCents) : null, value: usd(k.salesCents),
            of: k.planSalesCents > 0n ? `${percent(k.salesCents, k.planSalesCents)}% of plan through ${month(k.through)}` : `Through ${month(k.through)}`,
            note: k.planSalesCents <= 0n ? "No sales planned yet" : ahead > 0n ? `${usd(ahead)} ahead` : ahead < 0n ? `${usd(-ahead)} to catch up` : "Right on plan",
            card: {
              sub: k.planSalesCents > 0n ? `${usd(k.salesCents)} of ${usd(k.planSalesCents)} planned through ${month(k.through)}` : `Through ${month(k.through)}`,
              rows: k.months.map((m) => ({ name: month(m.month), value: `${usd(m.salesCents)} of ${usd(m.planCents)}`, percent: cap(percent(m.salesCents, m.planCents)), note: m.salesCents >= m.planCents ? `${usd(m.salesCents - m.planCents)} ahead` : `${usd(m.planCents - m.salesCents)} under plan` })),
              text: `From the books you loaded, through ${monthYear(k.through)}.`, ...load,
            },
          }
        : { id: "sales", tone: "teal", name: "Sales", percent: null, value: "", of: "", note: "See sales next to your plan", card: load },
    );

    const cm = d.cashMonths;
    const good = cm.filter((m) => m.lowCents >= 0n).length;
    const low = cm.length ? cm.reduce((a, x) => (x.lowCents < a.lowCents ? x : a)) : null;
    if (low && good === cm.length && d.cash?.fresh) wins.push({ key: "cash", text: `Cash stays above zero through ${monthYear(cm.at(-1)!.month)}` });
    dials.push(
      low
        ? {
            id: "cash", tone: "amber", name: "Cash ahead", percent: percent(good, cm.length), value: `${good} of ${cm.length}`, of: "Months above zero",
            note: low.lowCents >= 0n ? `Lowest: ${usd(low.lowCents)} in ${month(low.month)}` : `${month(low.month)} needs a plan`,
            card: {
              sub: `${good} of ${cm.length} months stay above zero`,
              rows: cm.slice(0, 3).map((m) => ({ name: month(m.month), value: `${usd(m.endCents)} at month end`, percent: m.lowCents >= 0n ? 100 : 0, note: `Lowest ${usd(m.lowCents)} on ${day(m.lowOn)}` })),
              text: `${cashNote}, plus payroll, bills and what customers owe you. An estimate.`, href: at0.forecast, cta: "See the cash forecast",
            },
          }
        : { id: "cash", tone: "amber", name: "Cash ahead", percent: null, value: "", of: "", note: "See if cash lasts through your slow months", card: d.canForecast ? { href: at0.forecast, cta: "Add today's cash" } : { href: at0.setup, cta: "Set up your plan" } },
    );

    const lines = k?.overhead ?? [];
    const okLines = lines.filter(within);
    if (lines.length && okLines.length * 2 >= lines.length) wins.push({ key: "overhead", text: okLines.length === lines.length ? "Every overhead line is within plan" : `${okLines.length} of ${lines.length} overhead lines are within plan` });
    dials.push(
      lines.length
        ? {
            id: "overhead", tone: "blue", name: "Overhead on plan", percent: percent(okLines.length, lines.length), value: `${okLines.length} of ${lines.length}`, of: "Lines within plan", note: `Through ${month(k!.through)}`,
            card: { sub: `${okLines.length} of ${lines.length} lines through ${month(k!.through)}`, ...planRows(lines, "line"), href: `${home}/plan/${k!.budgetId}`, cta: "See the whole plan" },
          }
        : { id: "overhead", tone: "blue", name: "Overhead on plan", percent: null, value: "", of: "", note: "See each cost next to your plan", card: load },
      // Default chosen here: four dials. Debt is shown when there is any, otherwise savings goals.
      b || !s ? debtDial : savedDial,
    );
  } else {
    // Bills covered
    const bills = d.bills?.bills ?? [];
    const covered = bills.filter((x) => x.covered).length;
    const known = bills.length > 0 && !!d.cash && d.canForecast;
    if (known && covered === bills.length && d.cash!.fresh) wins.push({ key: "bills", text: `${bills.length === 1 ? "Your bill is" : `All ${bills.length} bills are`} covered through ${day(d.bills!.through)}` });
    const firstOpen = bills.find((x) => !x.covered);
    const lastCovered = bills.filter((x) => x.covered).at(-1);
    // The bill that needs a plan is always on the card.
    const shown = firstOpen ? [...bills.filter((x) => x.covered).slice(0, 3), ...bills.filter((x) => !x.covered).slice(0, 3)] : bills.slice(0, ROWS);
    const billsDial: DashDial = known
      ? {
          id: "bills", tone: "amber", name: "Bills covered", percent: percent(covered, bills.length), value: `${covered} of ${bills.length}`,
          of: covered === bills.length ? `Through ${day(d.bills!.through)}` : lastCovered ? `Covered through ${day(lastCovered.dueOn)}` : `By ${day(d.bills!.through)}`,
          note: firstOpen ? `${firstOpen.name}, ${day(firstOpen.dueOn)}, needs a plan` : `Next: ${bills[0]!.name}, ${day(bills[0]!.dueOn)}`,
          card: {
            sub: `${covered} of ${bills.length} through ${day(d.bills!.through)}`,
            rows: shown.map((x) => ({ name: `${x.name}, ${day(x.dueOn)}`, value: usd(x.amountCents), percent: x.covered ? 100 : 0, note: x.covered ? "Covered" : "Needs a plan" })),
            text: `${cashNote}, and the paydays and spending in your plan. An estimate.`, href: at0.forecast, cta: "Update cash",
          },
        }
      : {
          id: "bills", tone: "amber", name: "Bills covered", percent: null, value: "", of: "", note: "See if cash lasts to the next bill",
          card: !bills.length ? { href: at0.bills, cta: "Add a bill" } : !d.canForecast ? { href: at0.setup, cta: "Set up your plan" } : { href: at0.forecast, cta: "Add today's cash" },
        };

    // Spending on plan
    const p = d.spending;
    const ok = p?.rows.filter(within) ?? [];
    if (p && ok.length * 2 >= p.rows.length) wins.push({ key: "spending", text: `${ok.length === p.rows.length ? "Every spending category is" : `${ok.length} of ${p.rows.length} spending categories ${ok.length === 1 ? "is" : "are"}`} within plan${p.current ? "" : ` for ${month(p.month)}`}` });
    const spendDial: DashDial = p
      ? {
          id: "spending", tone: "blue", name: "Spending on plan", percent: percent(ok.length, p.rows.length), value: `${ok.length} of ${p.rows.length}`, of: "Categories within plan",
          note: p.current ? (p.daysLeft ? `${plural(p.daysLeft, "day")} left in ${month(p.month)}` : `Last day of ${month(p.month)}`) : `In ${month(p.month)}`,
          card: {
            sub: `${ok.length} of ${p.rows.length} categories in ${month(p.month)}`, ...planRows(p.rows, "category", p.uncategorized),
            href: p.uncategorized ? `${home}/transactions` : `${home}/budget/${p.budgetId}?month=${p.month}`, cta: p.uncategorized ? "Pick categories" : "See the whole month",
          },
        }
      : { id: "spending", tone: "blue", name: "Spending on plan", percent: null, value: "", of: "", note: d.hasPlan ? "Bring in this month's spending" : "Give each category an amount", card: d.hasPlan ? { href: `${home}/banks`, cta: "Link a bank" } : { href: at0.setup, cta: "Make a budget" } };

    // Default chosen here: once other dials are live, a household with no debt is not asked about it.
    const live = !!s || known || !!p;
    dials.push(savedDial, ...(b || !live ? [debtDial] : []), billsDial, spendDial);
  }

  // Plain news, said kindly, with the date
  const headsUp: DashboardView["headsUp"] = [];
  if (d.short) {
    const x = d.short;
    const soon = x.days <= 1;
    headsUp.push({
      title: `Cash could run short around ${day(x.on)}${x.because ? `, when ${x.because} is due` : ""}`,
      text: [
        `The low point that month is ${usd(x.lowCents < 0n ? -x.lowCents : x.lowCents)} below zero, on ${day(x.lowOn)}.`,
        soon ? "That is soon, so hold off on anything that can wait." : `You have ${plural(x.days, "day")} to get ahead of it.`,
        x.holdCovers ? "Holding off on savings and extra debt payments would cover it." : "",
      ].filter(Boolean).join(" "),
      href: at0.forecast, cta: "See your options",
    });
  }
  if (b?.pastDue.length) {
    headsUp.push({
      title: `${names(b.pastDue)} ${b.pastDue.length === 1 ? "is" : "are"} marked past due`,
      text: "It happens, and there is a way through. If you have caught up, mark it on your debts page.",
      href: at0.debts, cta: "Open debts",
    });
  }

  // The best news leads; the rest follow as a list.
  const lead = (d.business ? ["sales", "paidoff", "debt", "goal", "cash", "added", "overhead"] : ["paidoff", "goal", "debt", "added", "bills", "spending"]).map((key) => wins.find((w) => w.key === key)).find((w) => w && !(w.key === "sales" && d.books!.salesCents < d.books!.planSalesCents));
  const rest = wins.filter((w) => w !== lead);
  if (d.hasPlan && wins.length < 4) rest.push({ key: "plan", text: "Your plan is in place" });
  const headline = lead ? lead.text : s && s.savedCents > 0n ? `You have ${usd(s.savedCents)} saved toward your goals` : d.hasPlan ? "Your plan is in place, and that is a real start" : d.isNew ? "Your dashboard is ready for its first win" : "You have made a start";

  return {
    headline,
    wins: rest.filter((w) => lead || w.key !== "plan" || (s && s.savedCents > 0n)).map((w) => w.text).slice(0, 5),
    headsUp,
    dials,
    start: d.short ? (d.business ? "cash" : (dials.find((x) => x.id === "bills" && "rows" in x.card)?.id ?? null)) : (dials.find((x) => "rows" in x.card)?.id ?? null),
    step: headsUp.length || d.isNew ? null : smallStep(d, home),
    quick: d.isNew
      ? []
      : d.business
        ? [{ href: `${home}/books`, cta: "Load your books" }, { href: at0.forecast, cta: "Update cash" }, { href: at0.debts, cta: "Update a debt" }, { href: at0.goals, cta: "Add to savings" }]
        : [{ href: at0.forecast, cta: "Update cash" }, { href: at0.goals, cta: "Add to savings" }, { href: at0.debts, cta: "Update a debt" }, { href: `${home}/transactions`, cta: "Add spending" }],
  };
}

/** Plan rows for a card: what is over first, then what is closest to its plan. */
function planRows(rows: readonly { name: string; plannedCents: bigint; actualCents: bigint }[], what: "category" | "line", uncategorized = 0): { rows: Row[]; text: string } {
  const good = rows.filter(within).sort((a, b) => (a.plannedCents - a.actualCents < b.plannedCents - b.actualCents ? -1 : 1));
  const over = rows.filter((r) => !within(r)).sort((a, b) => (a.actualCents - a.plannedCents > b.actualCents - b.plannedCents ? -1 : 1));
  // Good news leads on the card too, with room kept for what is over.
  const list = [...good.slice(0, Math.max(3, ROWS - over.length)), ...over.slice(0, 3)];
  const more = rows.length - list.length;
  const rest = more === 1 ? `1 more ${what} is on your full list.` : more ? `${more} more ${what === "line" ? "lines" : "categories"} are on your full list.` : "";
  return {
    rows: list.map((r) => ({
      name: r.name, value: `${usd(r.actualCents)} of ${usd(r.plannedCents)}`, percent: r.plannedCents > 0n ? cap(percent(r.actualCents, r.plannedCents)) : r.actualCents > 0n ? 100 : 0,
      note: within(r) ? (r.actualCents === r.plannedCents ? "Right on plan" : `${usd(r.plannedCents - r.actualCents)} left`) : `${usd(r.actualCents - r.plannedCents)} over plan`,
    })),
    text: uncategorized ? `${plural(uncategorized, "purchase")} still ${uncategorized === 1 ? "needs" : "need"} a category, so this can change.` : rest || "That is all of them.",
  };
}

/** One light suggestion, never a list. */
function smallStep(d: Dashboard, home: string): DashboardView["step"] {
  const rows = d.business ? (d.books?.overhead ?? []) : d.spending?.current ? d.spending.rows : [];
  const over = rows.filter((r) => !within(r)).sort((a, b) => (a.actualCents - a.plannedCents > b.actualCents - b.plannedCents ? -1 : 1))[0];
  if (over) {
    const by = over.actualCents - over.plannedCents;
    // The smallest amount left that covers it, so the suggestion is not always the grocery money.
    const spare = rows.filter((r) => r.plannedCents - r.actualCents >= by).sort((a, b) => (a.plannedCents - a.actualCents < b.plannedCents - b.actualCents ? -1 : 1))[0];
    const room = spare ? `${spare.name} still has ${usd(spare.plannedCents - spare.actualCents)} left, if you want to even it out.` : "If that is the new normal, give it a bigger number and let the plan fit real life.";
    if (d.business) return { text: `${over.name} is ${usd(by)} over plan through ${month(d.books!.through)}. ${room}`, href: `${home}/plan/${d.books!.budgetId}`, cta: "Look at your plan" };
    return { text: `${over.name} is ${usd(by)} over plan in ${month(d.spending!.month)}. ${room}`, href: `${home}/budget/${d.spending!.budgetId}?month=${d.spending!.month}`, cta: `Look at ${month(d.spending!.month)}` };
  }
  if (d.waiting) return { text: `${plural(d.waiting.count, "suggestion")} from your last checkup ${d.waiting.count === 1 ? "is" : "are"} waiting for your yes or no.`, href: `${home}/${d.business ? "plan" : "budget"}/${d.waiting.budgetId}`, cta: "Take a look" };
  if (d.canForecast && d.cash && !d.cash.fresh) return { text: `You last entered your cash on ${day(d.cash.on)}. A fresh number keeps your dials honest.`, href: `${home}/forecast`, cta: "Update cash" };
  if (!d.saved && d.hasPlan) return { text: "Name one thing you are saving for. Even a small goal gives you something to cheer about.", href: `${home}/goals`, cta: "Add a goal" };
  return null;
}
