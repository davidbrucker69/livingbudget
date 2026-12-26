import type { Metadata } from "next";
import { importBooksAction } from "../actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { inTenant } from "@/lib/server";

export const metadata: Metadata = { title: "Load your books | Living Budget" };

export default async function BooksPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx) => ({
    entities: await tx`SELECT id, name FROM legal_entities WHERE active ORDER BY name`,
    loaded: await tx`SELECT to_char(min(month), 'Mon YYYY') AS first, to_char(max(month), 'Mon YYYY') AS last, count(DISTINCT account_id)::int AS accounts FROM ledger_monthly_totals`,
  }));
  const l = data.loaded[0];
  return (
    <>
      <h1>Load your books</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      {l && l.accounts ? (
        <p className="muted">
          Loaded so far: {String(l.accounts)} accounts, {l.first as string} to {l.last as string}.
        </p>
      ) : null}
      <p className="muted">
        Export a profit and loss by month from your accounting software (CSV or Excel), with this year so far and all of last year. Load a month again
        to replace it.
      </p>
      <form className="stack" action={importBooksAction.bind(null, tenant)}>
        <label>
          Company
          <select name="entity" required>
            {data.entities.map((e) => (
              <option key={e.id as string} value={e.id as string}>
                {e.name as string}
              </option>
            ))}
          </select>
        </label>
        <label>
          File
          <input name="file" type="file" accept=".csv,.xlsx" required />
        </label>
        <button type="submit">Load</button>
      </form>
      <p>
        <a href={`/app/${tenant}`}>Back</a>
      </p>
    </>
  );
}
