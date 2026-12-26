import type { Metadata } from "next";
import { canEditBudget, listGoals, myWhys, type GoalRow } from "@livingbudget/core";
import { finishGoal, recordToGoal, saveGoal, saveNewGoal, scheduleForGoal } from "../goal-actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { usd } from "@/lib/money";
import { inTenant, todayIn } from "@/lib/server";
import { WhyList } from "@/lib/why-list";

export const metadata: Metadata = { title: "Savings goals | Living Budget" };

const dollars = (c: bigint) => `${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`;
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

function Status({ g }: { g: GoalRow }) {
  const p = g.pace;
  if (g.status === "reached" || p.status === "reached") return <p className="good">Reached.</p>;
  const pace = g.paceMonths > 0 ? `You have put in about ${usd(p.paceCents > 0n ? p.paceCents : 0n)} a month lately.` : "Your pace shows after the first full month.";
  if (p.status === "no_date") return <p className="muted">{pace} {p.projectedMonth ? `At that pace you get there in ${monthName(p.projectedMonth)}.` : ""}</p>;
  return (
    <p>
      To reach it by {longDate(g.targetDate!)}, put in <strong>{usd(p.monthlyNeededCents!)}</strong> a month for {p.monthsLeft} {p.monthsLeft === 1 ? "month" : "months"}.{" "}
      <span className={g.paceMonths === 0 ? "muted" : p.status === "on_track" ? "good" : "bad"}>
        {pace}
        {g.paceMonths > 0 ? (p.status === "on_track" ? " You are on track." : p.projectedMonth ? ` At that pace you get there in ${monthName(p.projectedMonth)}.` : " At that pace you will not get there.") : ""}
      </span>
    </p>
  );
}

export default async function GoalsPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT timezone, mode FROM tenants`;
    const today = todayIn(t!.timezone as string);
    const goals = await listGoals(tx, today);
    const taken = new Set(goals.map((g) => g.categoryId));
    const cats = (await tx`SELECT id, name FROM categories WHERE active AND kind IN ('savings', 'goal') ORDER BY name, id`)
      .filter((r) => !taken.has(r.id as string))
      .map((r) => ({ id: r.id as string, name: r.name as string }));
    return { business: t!.mode === "business", today, goals, cats, whys: await myWhys(tx, c), edit: canEditBudget(c) };
  });

  return (
    <>
      <h1>Savings goals</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <WhyList whys={data.whys} kinds={["savings", "steady"]} />
      <p className="muted">
        {data.business
          ? "Record money here when you set it aside. Your cash forecast already plans for the monthly amount."
          : "Money counts toward a goal when it is in the goal's category: categorize your transfers to savings to it. You can also record money you set aside some other way."}
      </p>

      {data.goals.length === 0 ? <p className="muted">No goals yet.</p> : null}
      {data.goals.map((g) => (
        <div className="card" key={g.id}>
          <h2>
            {g.name} <span className="muted">{g.category !== g.name ? `(${g.category})` : ""}</span>
          </h2>
          <p>
            <strong>{usd(g.savedCents)}</strong> of {usd(g.targetCents)} saved ({g.pace.pct}%)
            {g.pace.remainingCents > 0n ? <span className="muted">, {usd(g.pace.remainingCents)} to go</span> : null}
          </p>
          <div style={{ background: "#ecd9cf", borderRadius: 6, height: 10, overflow: "hidden" }} role="progressbar" aria-valuenow={g.pace.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.name} progress`}>
            <div style={{ width: `${g.pace.pct}%`, height: "100%", background: "var(--good)" }} />
          </div>
          <Status g={g} />
          {g.schedule ? (
            <p className="muted">
              Monthly schedule in the plan: {usd(g.schedule.amountCents)}
              {g.schedule.locked ? ", locked" : ""}.
            </p>
          ) : null}
          {data.edit && g.status === "active" ? (
            <>
              <div className="row">
                {g.targetDate && g.pace.status !== "reached" && !g.schedule?.locked && g.schedule?.amountCents !== g.pace.monthlyNeededCents ? (
                  <form action={scheduleForGoal.bind(null, tenant)}>
                    <input type="hidden" name="id" value={g.id} />
                    <button type="submit">{g.schedule ? "Update the monthly schedule" : `Add ${usd(g.pace.monthlyNeededCents ?? 0n)} a month to the plan`}</button>
                  </form>
                ) : null}
                <form action={finishGoal.bind(null, tenant)}>
                  <input type="hidden" name="id" value={g.id} />
                  <input type="hidden" name="status" value="reached" />
                  <button type="submit" className="plain">
                    Mark reached
                  </button>
                </form>
              </div>
              <details style={{ marginTop: 8 }}>
                <summary>Record money set aside</summary>
                <form className="row" action={recordToGoal.bind(null, tenant)} style={{ marginTop: 8 }}>
                  <input type="hidden" name="id" value={g.id} />
                  <label>
                    <select name="direction" aria-label="Add or take out">
                      <option value="in">Add</option>
                      <option value="out">Take out</option>
                    </select>
                  </label>
                  <label>
                    Amount
                    <input name="amount" required inputMode="decimal" placeholder="100.00" style={{ width: 110 }} />
                  </label>
                  <label>
                    Note (optional)
                    <input name="note" maxLength={200} placeholder="Birthday cash" />
                  </label>
                  <button type="submit">Record</button>
                </form>
              </details>
              <details style={{ marginTop: 8 }}>
                <summary>Edit or stop</summary>
                <form className="row" action={saveGoal.bind(null, tenant)} style={{ marginTop: 8 }}>
                  <input type="hidden" name="id" value={g.id} />
                  <GoalFields g={g} />
                  <button type="submit">Save</button>
                </form>
                <form action={finishGoal.bind(null, tenant)} style={{ marginTop: 8 }}>
                  <input type="hidden" name="id" value={g.id} />
                  <input type="hidden" name="status" value="stopped" />
                  <button type="submit" className="danger">
                    Stop this goal
                  </button>
                </form>
              </details>
            </>
          ) : g.status === "reached" && data.edit ? (
            <form action={finishGoal.bind(null, tenant)}>
              <input type="hidden" name="id" value={g.id} />
              <input type="hidden" name="status" value="stopped" />
              <button type="submit" className="plain">
                Put away
              </button>
            </form>
          ) : null}
        </div>
      ))}

      {data.edit ? (
        <div className="card">
          <h2>Add a goal</h2>
          <form className="row" action={saveNewGoal.bind(null, tenant)}>
            <GoalFields />
            {data.cats.length ? (
              <label>
                Category
                <select name="category" defaultValue="">
                  <option value="">A new goal category</option>
                  {data.cats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="submit">Add goal</button>
          </form>
        </div>
      ) : (
        <p className="muted">Only an owner or editor can change goals.</p>
      )}
    </>
  );
}

function GoalFields({ g }: { g?: GoalRow }) {
  return (
    <>
      <label>
        Name
        <input name="name" required maxLength={80} defaultValue={g?.name} placeholder="Emergency fund" />
      </label>
      <label>
        Target
        <input name="target" required inputMode="decimal" defaultValue={g ? dollars(g.targetCents) : undefined} placeholder="5000.00" style={{ width: 120 }} />
      </label>
      <label>
        By (optional)
        <input name="date" type="date" defaultValue={g?.targetDate ?? undefined} />
      </label>
      <label>
        Already saved
        <input name="saved" inputMode="decimal" defaultValue={g ? dollars(g.startSavedCents) : undefined} placeholder="0.00" style={{ width: 120 }} />
      </label>
    </>
  );
}
