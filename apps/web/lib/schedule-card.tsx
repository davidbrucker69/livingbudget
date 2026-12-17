import { scheduleCheckups } from "@/app/app/[tenant]/actions";

type Settings = { live_on?: unknown; frequency?: unknown; run_day?: unknown } | undefined;

/** Scheduled checkups for one budget. Shown only where the plan includes them. */
export function ScheduleCard({ tenant, budget, back, settings }: { tenant: string; budget: string; back: string; settings: Settings }) {
  const on = !!settings?.live_on;
  const frequency = (settings?.frequency as string | undefined) ?? "monthly";
  const runDay = Number(settings?.run_day ?? 10);
  return (
    <div className="card">
      <form className="row" action={scheduleCheckups.bind(null, tenant, budget, back)}>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" name="on" defaultChecked={on} /> Run checkups on a schedule
        </label>
        <label>
          How often
          <select name="frequency" defaultValue={frequency}>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
          </select>
        </label>
        <label>
          Day (weekday 1 to 7 for weekly, else 1 to 28)
          <input name="runDay" type="number" min={1} max={28} defaultValue={runDay} />
        </label>
        <button className="plain" type="submit">
          Save
        </button>
      </form>
      <p className="muted">A scheduled checkup only proposes. Nothing changes until you accept it.</p>
    </div>
  );
}
