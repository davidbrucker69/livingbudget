import type { ForecastMonth } from "@livingbudget/engine";
import { monthLabel } from "@livingbudget/engine";
import { shortDate } from "@/lib/dates";
import { usd } from "@/lib/money";

const GROUPS: [string, string][] = [
  ["jobs", "Job costs"],
  ["payroll", "Payroll"],
  ["overhead", "Overhead"],
  ["owner", "Your pay"],
  ["tax", "Income taxes"],
];

/** Cash for a business, month by month. Columns with nothing in them are left out. */
export function BusinessCashTable({ rows }: { rows: readonly ForecastMonth[] }) {
  type Col = { label: string; of: (m: ForecastMonth) => bigint };
  const all: Col[] = [
    { label: "Customers pay", of: (m) => m.incomeCents },
    ...GROUPS.map(([k, label]): Col => ({ label, of: (m) => m.groups[k] ?? 0n })),
    { label: "Debt payments", of: (m) => m.debtCents },
    { label: "Goals", of: (m) => m.savingsCents },
    { label: "Changes", of: (m) => m.changesCents },
  ];
  const cols = all.filter((c, i) => i === 0 || rows.some((m) => c.of(m) !== 0n));
  return (
    <div className="table-scroll">
      <table className="forecast" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader">Month</th>
            {cols.map((c) => (
              <th className="num" role="columnheader" key={c.label}>
                {c.label}
              </th>
            ))}
            <th className="num" role="columnheader">Cash at end</th>
            <th className="num" role="columnheader">Lowest</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((m) => (
            <tr key={m.month} role="row">
              <td className="month" role="cell">
                {monthLabel(m.month)}
                {m.partial ? <span className="muted"> (rest of)</span> : null}
              </td>
              {cols.map((c) => (
                <td className="num" role="cell" data-label={c.label} key={c.label}>
                  {usd(c.of(m))}
                </td>
              ))}
              <td className={`num end ${m.endCashCents < 0n ? "bad" : ""}`} role="cell" data-label="Cash at end">
                {usd(m.endCashCents)}
              </td>
              <td className={`num ${m.lowCents < 0n ? "bad" : "muted"}`} role="cell" data-label="Lowest">
                {usd(m.lowCents)}
                <br />
                <span className="muted">{shortDate(m.lowOn)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
