import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { myTenants, SCOPE_LABELS } from "@livingbudget/core";
import { ErrorNote } from "@/lib/error";
import { requireUser, sql } from "@/lib/server";
import { answerAuthorize } from "./actions";
import { AUTHORIZE_FIELDS, checkAuthorize, type AuthorizeParams } from "./request";

export const metadata: Metadata = { title: "Connect an assistant | Living Budget" };

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function Authorize({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const p: AuthorizeParams = {};
  for (const k of AUTHORIZE_FIELDS) p[k] = one(raw[k]);
  const query = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined) as [string, string][]).toString();
  const { userId } = await requireUser(`/oauth/authorize?${query}`);

  const checked = await checkAuthorize(p);
  if (checked.kind === "redirect_error") redirect(checked.to);
  if (checked.kind === "page_error") {
    return (
      <>
        <h1>Connect an assistant</h1>
        <p className="error">{checked.message}</p>
      </>
    );
  }
  if (checked.kind !== "ok") return null;
  const tenants = await myTenants(sql(), userId);
  const returnHost = new URL(checked.redirectUri).host;
  const docHost = checked.client.kind === "metadata_document" ? new URL(checked.client.clientId).host : null;

  return (
    <>
      <h1>Connect {checked.client.name} to Living Budget</h1>
      <ErrorNote error={one(raw.error)} />
      <p>
        <strong>{checked.client.name}</strong> is asking to use Living Budget for you.
        {docHost ? <> It is published at {docHost}.</> : <> It registered itself and is not verified.</>} After you allow it, you go back to{" "}
        <strong>{returnHost}</strong>.
      </p>
      {tenants.length === 0 ? (
        <p className="note">
          You have no budget yet. <a href="/app">Start one</a>, then connect again from your assistant.
        </p>
      ) : (
        <form className="stack" action={answerAuthorize}>
          {AUTHORIZE_FIELDS.map((k) => (p[k] !== undefined ? <input key={k} type="hidden" name={k} value={p[k]} /> : null))}
          <fieldset className="card">
            <legend>Which household or business?</legend>
            {tenants.map((t, i) => (
              <label key={t.tenantId} className="check">
                <input type="radio" name="tenant" value={t.tenantId} defaultChecked={i === 0} required /> {t.name}{" "}
                <span className="muted">({t.mode === "business" ? "business" : "household"}, you are {t.role.replace("_", "-")})</span>
              </label>
            ))}
            <p className="muted">One connection reaches one household or business. Connect again for another.</p>
          </fieldset>
          <fieldset className="card">
            <legend>What it may do</legend>
            {checked.scopes.map((s) => (
              <label key={s} className="check">
                <input type="checkbox" name="scope_pick" value={s} defaultChecked /> {SCOPE_LABELS[s]}
              </label>
            ))}
            <p className="muted">
              It never changes your budget on its own. Every change is confirmed by you in Living Budget, and the amounts always come from
              Living Budget&apos;s checkup. You can end the connection at any time under Connected assistants.
            </p>
          </fieldset>
          <div className="row">
            <button type="submit" name="answer" value="allow">
              Allow
            </button>
            <button className="plain" type="submit" name="answer" value="deny" formNoValidate>
              Don&apos;t allow
            </button>
          </div>
        </form>
      )}
    </>
  );
}
