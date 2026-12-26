import type { Metadata } from "next";
import { openDecisionLink } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant, messageOf, requireUser } from "@/lib/server";
import { answerDecision } from "../../assistant-actions";

export const metadata: Metadata = { title: "Decide a suggestion | Living Budget" };

export const dynamic = "force-dynamic";

const DONE: Record<string, string> = {
  accepted: "Accepted. Your budget was updated as a new version. You can go back to your assistant.",
  edited_accepted: "Accepted with your amount. Your budget was updated as a new version. You can go back to your assistant.",
  declined: "Declined. Living Budget will remember, so it does not suggest the same amount again.",
  cancelled: "Nothing was changed.",
};

export default async function Decide({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string; token: string }>;
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const { tenant, token } = await params;
  const q = await searchParams;
  await requireUser(`/app/${tenant}/decide/${token}`);
  let link: Awaited<ReturnType<typeof openDecisionLink>>;
  try {
    link = await inTenant(tenant, (tx, c) => openDecisionLink(tx, c, token));
  } catch (e) {
    return (
      <>
        <h1>Decide a suggestion</h1>
        <p className="error">{messageOf(e)} Make sure you are signed in as the person who connected the assistant.</p>
      </>
    );
  }
  const p = link.proposal;
  const budgetPath = `/app/${tenant}/${p.mode === "business" ? "plan" : "budget"}/${p.budgetId}`;
  const done = q.done && DONE[q.done];

  return (
    <>
      <h1>{p.title}</h1>
      <p className="muted">
        {p.budgetName}. {link.clientName} asked you to {link.action === "accept" ? "accept" : "decline"} this suggestion. Nothing has changed until you choose
        below.
      </p>
      <ErrorNote error={q.error} />
      {done ? <p className="note">{done}</p> : null}
      <div className="card">
        {p.fromCents !== null && p.toCents !== null ? (
          <p className="big">
            {usd(p.fromCents)} → {usd(p.toCents)}
          </p>
        ) : null}
        <p>{p.ruleText}</p>
        {p.explanation ? <p className="muted">{p.explanation}</p> : null}
        <p className="muted">These amounts come from Living Budget&apos;s checkup. Accepting re-checks them against your latest figures first.</p>
      </div>
      {link.usable && !done ? (
        <form className="row" action={answerDecision.bind(null, tenant, token)}>
          <button type="submit" name="how" value="accept" className={link.action === "accept" ? undefined : "plain"}>
            Accept
          </button>
          {p.toCents !== null ? (
            <>
              <label>
                Or my amount
                <input name="amount" inputMode="decimal" placeholder={usd(p.toCents)} />
              </label>
              <button className="plain" type="submit" name="how" value="edit">
                Accept my amount
              </button>
            </>
          ) : null}
          <button type="submit" name="how" value="decline" className={link.action === "decline" ? undefined : "plain"}>
            Decline
          </button>
          <button className="plain" type="submit" name="how" value="cancel">
            Not now
          </button>
        </form>
      ) : !done ? (
        <p className="note">
          {link.outcome ? "This link was already used." : link.expired ? "This link has ended." : "This suggestion was already decided or replaced."} You can review
          suggestions in <a href={budgetPath}>your budget</a>.
        </p>
      ) : null}
      <p>
        <a href={budgetPath}>Open the budget</a>
      </p>
    </>
  );
}
