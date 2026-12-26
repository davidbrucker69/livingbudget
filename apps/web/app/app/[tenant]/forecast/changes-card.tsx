import type { PlannedChange } from "@livingbudget/core";
import { dropChange, saveChange } from "../debt-actions";
import { longDate } from "@/lib/dates";
import { usd } from "@/lib/money";

/** Dated changes ahead: what is listed, and one more. */
export function ChangesCard({ tenant, changes, edit, today, intro, placeholder }: { tenant: string; changes: readonly PlannedChange[]; edit: boolean; today: string; intro: string; placeholder: string }) {
  return (
    <div className="card">
      <h2>Changes ahead</h2>
      <p className="muted">{intro}</p>
      {changes.map((x) => (
        <form key={x.id} className="row" action={dropChange.bind(null, tenant)} style={{ marginBottom: 8, alignItems: "center" }}>
          <input type="hidden" name="id" value={x.id} />
          <span>
            <strong>{x.name}</strong>: {usd(x.amountCents < 0n ? -x.amountCents : x.amountCents)} {x.amountCents < 0n ? "going out" : "coming in"} {x.once ? `on ${longDate(x.startsOn)}` : `every month from ${longDate(x.startsOn)}${x.endsOn ? ` to ${longDate(x.endsOn)}` : ""}`}
          </span>
          {edit ? (
            <button type="submit" className="plain" aria-label={`Remove ${x.name}`}>
              Remove
            </button>
          ) : null}
        </form>
      ))}
      {edit ? (
        <form className="row" action={saveChange.bind(null, tenant)}>
          <label>
            What is changing?
            <input name="name" required maxLength={60} placeholder={placeholder} />
          </label>
          <label>
            Money
            <select name="direction">
              <option value="out">Going out</option>
              <option value="in">Coming in</option>
            </select>
          </label>
          <label>
            Amount
            <input name="amount" required inputMode="decimal" placeholder="600.00" style={{ width: 120 }} />
          </label>
          <label>
            How often
            <select name="once">
              <option value="once">One time</option>
              <option value="monthly">Every month</option>
            </select>
          </label>
          <label>
            On or starting
            <input name="starts" type="date" required min={today} />
          </label>
          <label>
            Last date (optional)
            <input name="ends" type="date" />
          </label>
          <button type="submit">Add</button>
        </form>
      ) : null}
    </div>
  );
}
