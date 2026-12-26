import type { Metadata } from "next";
import { importFile } from "../actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { inTenant } from "@/lib/server";

export const metadata: Metadata = { title: "Import a bank file | Living Budget" };

export default async function ImportPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const accounts = await inTenant(tenant, (tx) => tx`SELECT id, name FROM accounts WHERE active ORDER BY name`);
  return (
    <>
      <h1>Import a bank file</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />
      <p className="muted">
        CSV, Excel (.xlsx), OFX, QFX or QIF, up to 10 MB. A file imported twice adds nothing twice. Transfers between your own accounts are found and left out of
        spending.
      </p>
      <form className="stack" action={importFile.bind(null, tenant)}>
        <label>
          Account
          <select name="account" required>
            {accounts.map((a) => (
              <option key={a.id as string} value={a.id as string}>
                {a.name as string}
              </option>
            ))}
          </select>
        </label>
        <label>
          File
          <input name="file" type="file" accept=".csv,.tsv,.txt,.xlsx,.ofx,.qfx,.qif" required />
        </label>
        <button type="submit">Import</button>
      </form>
      <p>
        <a href={`/app/${tenant}`}>Back</a>
      </p>
    </>
  );
}
