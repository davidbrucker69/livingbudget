import { dayLabel } from "./export/labels";

type Checkup = { id: string; runAt: Date; kind: string; proposals: number; accepted: number };

/** The list of checkup reports (PDF), newest first. */
export function CheckupReports({ tenant, checkups, timezone }: { tenant: string; checkups: readonly Checkup[]; timezone: string }) {
  if (checkups.length === 0) return <p className="muted">No checkups yet. Each checkup you run gets a PDF report here.</p>;
  return (
    <table>
      <tbody>
        {checkups.map((r) => (
          <tr key={r.id}>
            <td>
              {dayLabel(r.runAt, timezone)} <span className="muted">{r.kind === "scheduled" ? "on schedule" : "by hand"}</span>
            </td>
            <td className="muted hide">
              {r.proposals === 1 ? "1 suggestion" : `${r.proposals} suggestions`}, {r.accepted} accepted
            </td>
            <td className="num">
              <a href={`/app/${tenant}/checkups/${r.id}/pdf`} download>
                PDF report
              </a>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Download links for one file in Excel and as CSV tables. */
export function DownloadLinks({ href, csv }: { href: string; csv: readonly { table: string; label: string }[] }) {
  const sep = href.includes("?") ? "&" : "?";
  return (
    <p>
      <a href={href} download>
        Excel (.xlsx)
      </a>
      {csv.map((c) => (
        <span key={c.table}>
          {" "}
          ·{" "}
          <a href={`${href}${sep}format=csv&table=${c.table}`} download>
            {c.label} (.csv)
          </a>
        </span>
      ))}
    </p>
  );
}
